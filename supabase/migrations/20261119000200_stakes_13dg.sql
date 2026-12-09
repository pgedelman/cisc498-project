-- =============================================================================
-- InsiderPulse — 5% stakes (SEC Schedule 13D and 13G)
-- -----------------------------------------------------------------------------
-- Whoever comes to own more than 5% of a class of a listed company's shares
-- files a Schedule 13D (an activist: may seek to influence the company, and
-- says why in Item 4, "Purpose of Transaction") or a 13G (passive holders).
-- Amendments report changes. The sync-stakes Edge Function (scheduled below)
-- reads EDGAR's daily form index, keeps the filings about companies the app
-- has, parses each one (structured XML since December 2024; the HTML or text
-- document before), and stores it here. Phones only read.
--
--   stake_filings          one row per filing (accession), with the subject
--                          company linked by CIK when the app has it. A filing
--                          the parser could not read is stored with its link
--                          (parse_status 'unparsed'), never guessed.
--   stake_sync_state       one row: how far the daily run and the two-year
--                          backfill have got (service role only)
--   ingest_stake_filings() the only writer (service role)
--   stake_sync_status()    what the sync needs to pick up where it left off
--
-- Security model: same as the other public data. RLS on; anon and
-- authenticated may only select stake_filings; the service role writes.
-- =============================================================================

create table if not exists public.stake_filings (
  id                uuid         primary key default gen_random_uuid(),
  accession_number  text         not null unique,
  -- As filed: "SCHEDULE 13D", "SCHEDULE 13G/A", "SC 13D/A" (before Dec 2024).
  form              text         not null,
  schedule          text         not null,
  is_amendment      boolean      not null default false,
  amendment_no      integer,
  -- The reporting person who filed (ten digits), and the name as written.
  filer_cik         text,
  filer_name        text         not null,
  -- Every reporting person on the cover pages: [{name, cik, percent, shares}].
  filers            jsonb        not null default '[]'::jsonb,
  subject_cik       text         not null,
  subject_name      text         not null,
  company_id        uuid         references public.companies (id) on delete set null,
  cusip             text,
  class_title       text,
  -- The largest stake on any cover page (a group's shared stake is on each member's page).
  percent_of_class  numeric(7, 3),
  shares            numeric,
  event_date        date,
  filed_date        date         not null,
  accepted_at       timestamptz,
  -- 13D only: Item 4 as written, cut to an excerpt (at most 1500 characters).
  purpose           text,
  source_format     text         not null,
  parse_status      text         not null,
  parse_note        text,
  filing_url        text         not null,
  document_url      text,
  parser_version    smallint     not null,
  created_at        timestamptz  not null default now(),
  updated_at        timestamptz  not null default now(),
  constraint stake_filings_accession_format check (accession_number ~ '^\d{10}-\d{2}-\d{6}$'),
  constraint stake_filings_schedule check (schedule in ('13D', '13G')),
  constraint stake_filings_subject_cik check (subject_cik ~ '^\d{10}$'),
  constraint stake_filings_filer_cik check (filer_cik is null or filer_cik ~ '^\d{10}$'),
  constraint stake_filings_percent check (percent_of_class is null or (percent_of_class >= 0 and percent_of_class <= 100)),
  constraint stake_filings_shares check (shares is null or shares >= 0),
  constraint stake_filings_source_format check (source_format in ('xml', 'html', 'text')),
  constraint stake_filings_parse_status check (parse_status in ('parsed', 'partial', 'unparsed')),
  constraint stake_filings_purpose_length check (purpose is null or length(purpose) <= 1600),
  constraint stake_filings_url check (filing_url like 'https://www.sec.gov/Archives/edgar/data/%')
);

comment on table public.stake_filings is 'Schedule 13D / 13G filings (5% stakes) about companies the app has, one row per accession.';

-- The feed (newest first, by kind), a company's holders, and the filer's history.
create index if not exists stake_filings_filed_idx    on public.stake_filings (filed_date desc, accession_number desc);
create index if not exists stake_filings_company_idx  on public.stake_filings (company_id, filed_date desc) where company_id is not null;
create index if not exists stake_filings_schedule_idx on public.stake_filings (schedule, filed_date desc) where company_id is not null;
create index if not exists stake_filings_filer_idx    on public.stake_filings (filer_cik, filed_date desc);
create index if not exists stake_filings_subject_idx  on public.stake_filings (subject_cik);

drop trigger if exists stake_filings_set_updated_at on public.stake_filings;
create trigger stake_filings_set_updated_at
  before update on public.stake_filings
  for each row execute function public.set_updated_at();

create table if not exists public.stake_sync_state (
  id                 smallint     primary key default 1,
  -- The newest EDGAR day the daily run has finished (every kept filing stored).
  newest_day_done    date,
  -- The next day the backfill reads, walking back one day at a time, and where it stops.
  backfill_next_day  date,
  backfill_until     date,
  updated_at         timestamptz  not null default now(),
  constraint stake_sync_state_one_row check (id = 1)
);

comment on table public.stake_sync_state is 'Where sync-stakes has got to: the daily run and the two-year backfill (service role only).';

alter table public.stake_filings    enable row level security;
alter table public.stake_sync_state enable row level security;

drop policy if exists "Stake filings are publicly readable" on public.stake_filings;
create policy "Stake filings are publicly readable"
  on public.stake_filings for select to anon, authenticated using (true);

revoke all on public.stake_filings, public.stake_sync_state from anon, authenticated;
grant select on public.stake_filings to anon, authenticated;
grant all on public.stake_filings, public.stake_sync_state to service_role;

-- -----------------------------------------------------------------------------
-- stake_sync_status(p_accessions): where the sync has got to, which of the
-- given filings are stored already (at the current parser version or later),
-- and the CIKs of the companies the app has (to keep only filings about them).
-- -----------------------------------------------------------------------------
create or replace function public.stake_sync_status(p_accessions text[] default '{}', p_parser_version integer default 1)
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  select jsonb_build_object(
    'state', (select to_jsonb(s) - 'id' from public.stake_sync_state s where s.id = 1),
    'known', coalesce((select jsonb_agg(f.accession_number)
                         from public.stake_filings f
                        where f.accession_number = any (p_accessions)
                          and f.parser_version >= p_parser_version), '[]'::jsonb),
    'company_ciks', coalesce((select jsonb_agg(distinct lpad(c.cik, 10, '0')) from public.companies c where c.cik ~ '^\d+$'), '[]'::jsonb),
    'stored', (select count(*) from public.stake_filings),
    'linked', (select count(*) from public.stake_filings where company_id is not null),
    'newest_filed', (select max(filed_date) from public.stake_filings),
    'oldest_filed', (select min(filed_date) from public.stake_filings)
  );
$$;

-- -----------------------------------------------------------------------------
-- ingest_stake_filings(p_payload): the only writer.
--   {"filings": [ {accession_number, form, schedule, ...}, ... ],
--    "state":   {"newest_day_done": "2026-11-18", "backfill_next_day": "...", "backfill_until": "..."}}
-- Filings are upserted by accession (a newer parse replaces an older one),
-- linked to the app's company by subject CIK. State keys that are present are
-- set; absent keys are left as they were. Returns counts.
-- -----------------------------------------------------------------------------
create or replace function public.ingest_stake_filings(p_payload jsonb)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_filings integer := 0;
  v_linked  integer := 0;
  v_state   jsonb := p_payload -> 'state';
begin
  with incoming as (
    select *
      from jsonb_to_recordset(coalesce(p_payload -> 'filings', '[]'::jsonb)) as x(
        accession_number text, form text, schedule text, is_amendment boolean, amendment_no integer,
        filer_cik text, filer_name text, filers jsonb, subject_cik text, subject_name text,
        cusip text, class_title text, percent_of_class numeric, shares numeric,
        event_date date, filed_date date, accepted_at timestamptz, purpose text,
        source_format text, parse_status text, parse_note text, filing_url text, document_url text,
        parser_version smallint)
  ), cleaned as (
    select distinct on (i.accession_number)
           i.accession_number, i.form, i.schedule, coalesce(i.is_amendment, false) as is_amendment, i.amendment_no,
           nullif(i.filer_cik, '') as filer_cik, coalesce(nullif(i.filer_name, ''), 'Unknown filer') as filer_name,
           coalesce(i.filers, '[]'::jsonb) as filers, i.subject_cik, coalesce(i.subject_name, '') as subject_name,
           (select c.id from public.companies c where c.cik ~ '^\d+$' and lpad(c.cik, 10, '0') = i.subject_cik
             order by c.in_universe desc, c.created_at limit 1) as company_id,
           nullif(i.cusip, '') as cusip, nullif(i.class_title, '') as class_title,
           case when i.percent_of_class between 0 and 100 then i.percent_of_class end as percent_of_class,
           case when i.shares >= 0 then i.shares end as shares,
           i.event_date, i.filed_date, i.accepted_at, left(nullif(i.purpose, ''), 1600) as purpose,
           i.source_format, i.parse_status, nullif(i.parse_note, '') as parse_note, i.filing_url, nullif(i.document_url, '') as document_url,
           i.parser_version
      from incoming i
     where i.accession_number ~ '^\d{10}-\d{2}-\d{6}$'
       and i.schedule in ('13D', '13G')
       and i.subject_cik ~ '^\d{10}$'
       and i.filed_date is not null
       and i.filing_url like 'https://www.sec.gov/Archives/edgar/data/%'
       and i.source_format in ('xml', 'html', 'text')
       and i.parse_status in ('parsed', 'partial', 'unparsed')
       and i.parser_version is not null
     order by i.accession_number, i.parser_version desc
  ), upserted as (
    insert into public.stake_filings as f (
      accession_number, form, schedule, is_amendment, amendment_no, filer_cik, filer_name, filers,
      subject_cik, subject_name, company_id, cusip, class_title, percent_of_class, shares,
      event_date, filed_date, accepted_at, purpose, source_format, parse_status, parse_note,
      filing_url, document_url, parser_version)
    select accession_number, form, schedule, is_amendment, amendment_no,
           case when filer_cik ~ '^\d{10}$' then filer_cik end, filer_name, filers,
           subject_cik, subject_name, company_id, cusip, class_title, percent_of_class, shares,
           event_date, filed_date, accepted_at, purpose, source_format, parse_status, parse_note,
           filing_url, document_url, parser_version
      from cleaned
    on conflict (accession_number) do update
       set form = excluded.form, schedule = excluded.schedule, is_amendment = excluded.is_amendment,
           amendment_no = excluded.amendment_no, filer_cik = excluded.filer_cik, filer_name = excluded.filer_name,
           filers = excluded.filers, subject_cik = excluded.subject_cik, subject_name = excluded.subject_name,
           company_id = excluded.company_id, cusip = excluded.cusip, class_title = excluded.class_title,
           percent_of_class = excluded.percent_of_class, shares = excluded.shares, event_date = excluded.event_date,
           filed_date = excluded.filed_date, accepted_at = excluded.accepted_at, purpose = excluded.purpose,
           source_format = excluded.source_format, parse_status = excluded.parse_status, parse_note = excluded.parse_note,
           filing_url = excluded.filing_url, document_url = excluded.document_url, parser_version = excluded.parser_version
     where f.parser_version <= excluded.parser_version
    returning (f.company_id is not null) as linked
  )
  select count(*), count(*) filter (where linked) into v_filings, v_linked from upserted;

  if v_state is not null and jsonb_typeof(v_state) = 'object' then
    insert into public.stake_sync_state (id) values (1) on conflict (id) do nothing;
    update public.stake_sync_state s
       set newest_day_done   = case when v_state ? 'newest_day_done'   then (v_state ->> 'newest_day_done')::date   else s.newest_day_done end,
           backfill_next_day = case when v_state ? 'backfill_next_day' then (v_state ->> 'backfill_next_day')::date else s.backfill_next_day end,
           backfill_until    = case when v_state ? 'backfill_until'    then (v_state ->> 'backfill_until')::date    else s.backfill_until end,
           updated_at        = now()
     where s.id = 1;
  end if;

  return jsonb_build_object('filings', v_filings, 'linked', v_linked);
end;
$$;

-- A company added later (a ticker someone imported) picks up the stakes already stored about it.
create or replace function public.link_stake_filings()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.cik ~ '^\d+$' then
    update public.stake_filings
       set company_id = new.id
     where company_id is null and subject_cik = lpad(new.cik, 10, '0');
  end if;
  return new;
end;
$$;

drop trigger if exists companies_link_stake_filings on public.companies;
create trigger companies_link_stake_filings
  after insert on public.companies
  for each row execute function public.link_stake_filings();

revoke execute on function public.ingest_stake_filings(jsonb) from public, anon, authenticated;
revoke execute on function public.stake_sync_status(text[], integer) from public, anon, authenticated;
revoke execute on function public.link_stake_filings() from public, anon, authenticated;
grant execute on function public.ingest_stake_filings(jsonb), public.stake_sync_status(text[], integer) to service_role;

-- -----------------------------------------------------------------------------
-- Schedule: twice a day, POST {"mode":"sync","max_filings":400} to the sync-stakes Edge Function
-- (a heavy day, such as mid-February when 13G amendments bunch, takes more than one call).
-- Each call first reads the EDGAR days since the last one it finished, then
-- spends what is left of its time walking the backfill back towards two years
-- ago; a filing already stored is not read again, so a call that runs out of
-- time loses nothing. The backfill can be driven faster by hand (see the
-- README): the daily job alone finishes it in a few months.
--
-- It reads the same two Vault secrets as insiderpulse-sync-funds, so nothing
-- new needs storing; until they exist the job is a harmless no-op. On
-- databases without pg_cron / pg_net this block only emits a notice.
-- -----------------------------------------------------------------------------
do $outer$
begin
  if not exists (select 1 from pg_available_extensions where name = 'pg_cron')
     or not exists (select 1 from pg_available_extensions where name = 'pg_net') then
    raise notice 'pg_cron / pg_net not available; skipping the sync-stakes schedule.';
    return;
  end if;

  create extension if not exists pg_cron with schema pg_catalog;
  create extension if not exists pg_net  with schema extensions;

  -- 06:17 UTC, after EDGAR's daily index for the day before is complete, and 18:17 UTC.
  perform cron.schedule(
    'insiderpulse-sync-stakes',
    '17 6,18 * * *',
    $job$
      select net.http_post(
        url := (select decrypted_secret from vault.decrypted_secrets
                 where name = 'insiderpulse_project_url' limit 1)
               || '/functions/v1/sync-stakes',
        headers := jsonb_build_object(
          'Content-Type', 'application/json',
          'x-ingest-secret', (select decrypted_secret from vault.decrypted_secrets
                               where name = 'insiderpulse_ingest_secret' limit 1)
        ),
        body := jsonb_build_object('mode', 'sync', 'max_filings', 400),
        timeout_milliseconds := 150000
      )
      where exists (select 1 from vault.decrypted_secrets where name = 'insiderpulse_project_url')
        and exists (select 1 from vault.decrypted_secrets where name = 'insiderpulse_ingest_secret');
    $job$
  );
exception
  when others then
    raise warning 'InsiderPulse sync-stakes scheduling skipped: %', sqlerrm;
end;
$outer$;
