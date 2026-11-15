-- =============================================================================
-- InsiderPulse — Congress trades (House Periodic Transaction Reports)
-- -----------------------------------------------------------------------------
-- Members of Congress report their stock trades within 45 days, as PDFs
-- published by the Clerk of the House. A scheduled script
-- (scripts/congress-sync.mjs, run by .github/workflows/congress-sync.yml)
-- downloads and reads them and posts the rows to the sync-congress Edge
-- Function, which stores them here. Phones only read.
--
--   congress_members        one row per person (House now; Senate later)
--   congress_filings        one row per report, read or not: a scanned paper
--                           filing is kept as "unparsed" with its link
--   congress_transactions   one row per trade as filed. Amounts are the legal
--                           ranges (amount_min .. amount_max), never a point
--                           value. company_id is set when the filed ticker
--                           is a company the app covers.
--   ingest_congress_filings()  the only writer (service role)
--   congress_known_filings()   which reports are already stored (service role)
--
-- Security model: same as the other public data. RLS on; anon and
-- authenticated may only select; the service role writes.
-- =============================================================================

create table if not exists public.congress_members (
  id            uuid        primary key default gen_random_uuid(),
  -- "house:pa:smucker:lloyd": chamber, state, last name, first given name.
  member_key    text        not null unique,
  chamber       text        not null default 'house',
  -- From the Clerk's member list; null for a former member or a candidate.
  bioguide_id   text        unique,
  first_name    text        not null,
  last_name     text        not null,
  full_name     text        not null,
  -- 'D', 'R' or 'I' from the Clerk's member list; null when the person is not on it.
  party         text,
  state         varchar(2)  not null,
  district      text,
  -- Kept current by the ingest: how many trades of theirs are stored, and the newest report.
  trade_count   integer     not null default 0,
  last_filed    date,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  constraint congress_members_chamber check (chamber in ('house', 'senate')),
  constraint congress_members_party   check (party is null or party in ('D', 'R', 'I')),
  constraint congress_members_state   check (state ~ '^[A-Z]{2}$')
);

comment on table public.congress_members is 'Members of Congress (and other filers) whose Periodic Transaction Reports are stored.';

create table if not exists public.congress_filings (
  id                uuid        primary key default gen_random_uuid(),
  chamber           text        not null default 'house',
  -- The Clerk's document number.
  doc_id            text        not null,
  member_id         uuid        not null references public.congress_members (id) on delete cascade,
  filing_year       smallint    not null,
  filed_date        date        not null,
  -- The original PDF.
  source_url        text        not null,
  -- 'parsed': its rows are in congress_transactions. 'unparsed': it could not be read; see the PDF.
  status            text        not null,
  -- Why it could not be read: 'scanned' (paper, no text), 'unrecognized', 'table'.
  unparsed_reason   text,
  unparsed_detail   text,
  transaction_count integer     not null default 0,
  parser_version    smallint    not null default 1,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  unique (chamber, doc_id),
  constraint congress_filings_chamber check (chamber in ('house', 'senate')),
  constraint congress_filings_status  check (status in ('parsed', 'unparsed')),
  constraint congress_filings_reason  check (
    (status = 'parsed' and unparsed_reason is null)
    or (status = 'unparsed' and unparsed_reason in ('scanned', 'unrecognized', 'table'))),
  constraint congress_filings_source_https check (source_url like 'https://%')
);

comment on table public.congress_filings is 'Periodic Transaction Reports, read or not. An unparsed report keeps its link and reason; nothing is guessed.';

create table if not exists public.congress_transactions (
  id                uuid        primary key default gen_random_uuid(),
  filing_id         uuid        not null references public.congress_filings (id) on delete cascade,
  -- Position in the report (1-based).
  row_no            integer     not null,
  member_id         uuid        not null references public.congress_members (id) on delete cascade,
  -- Set when the filed ticker is a company in public.companies.
  company_id        uuid        references public.companies (id) on delete set null,
  ticker            text,
  asset_name        text        not null,
  -- The House's two-letter asset code ('ST', 'OP', 'GS', ...).
  asset_type        text,
  asset_class       text        not null,
  -- Whose account: the member, their spouse, a joint account, a dependent child.
  owner             text        not null,
  action            text        not null,
  -- A sale of part of the holding.
  partial           boolean     not null default false,
  transaction_date  date        not null,
  notification_date date,
  -- The report's filing date, repeated here so lists sort without a join.
  filed_date        date        not null,
  -- The legal range as filed. amount_max is null for "Over $50,000,000".
  amount_min        numeric     not null,
  amount_max        numeric,
  -- The row says it corrects an earlier report.
  is_amendment      boolean     not null default false,
  -- A later amended row describes the same trade; lists leave this one out.
  superseded        boolean     not null default false,
  description       text,
  subholding_of     text,
  -- 'exact-amount', 'unusual-range', 'traded-after-notified', 'unlikely-date'.
  flags             text[]      not null default '{}',
  -- owner | ticker or asset | action | day: what makes two rows the same trade.
  trade_key         text        not null,
  created_at        timestamptz not null default now(),
  unique (filing_id, row_no),
  constraint congress_transactions_class  check (asset_class in ('stock', 'option', 'bond', 'fund', 'crypto', 'other')),
  constraint congress_transactions_owner  check (owner in ('self', 'spouse', 'joint', 'dependent')),
  constraint congress_transactions_action check (action in ('purchase', 'sale', 'exchange')),
  constraint congress_transactions_amount check (amount_min >= 0 and (amount_max is null or amount_max >= amount_min))
);

comment on table  public.congress_transactions is 'Trades reported by members of Congress, one row per line of a Periodic Transaction Report.';
comment on column public.congress_transactions.amount_min is 'Lower end of the legal range as filed. The exact amount is not disclosed.';
comment on column public.congress_transactions.amount_max is 'Upper end of the legal range; null when open-ended.';

create index if not exists congress_transactions_feed_idx
  on public.congress_transactions (filed_date desc, transaction_date desc, id desc)
  where asset_class = 'stock' and not superseded;
create index if not exists congress_transactions_member_idx
  on public.congress_transactions (member_id, transaction_date desc);
create index if not exists congress_transactions_company_idx
  on public.congress_transactions (company_id, transaction_date desc)
  where company_id is not null;
create index if not exists congress_transactions_unlinked_idx
  on public.congress_transactions (ticker)
  where company_id is null and ticker is not null;
create index if not exists congress_filings_member_idx
  on public.congress_filings (member_id, filed_date desc);
create index if not exists congress_members_name_idx
  on public.congress_members (lower(full_name));

drop trigger if exists congress_members_set_updated_at on public.congress_members;
create trigger congress_members_set_updated_at
  before update on public.congress_members
  for each row execute function public.set_updated_at();
drop trigger if exists congress_filings_set_updated_at on public.congress_filings;
create trigger congress_filings_set_updated_at
  before update on public.congress_filings
  for each row execute function public.set_updated_at();

-- Row Level Security: world-readable, written by the service role only.
alter table public.congress_members      enable row level security;
alter table public.congress_filings      enable row level security;
alter table public.congress_transactions enable row level security;

drop policy if exists "Congress members are publicly readable" on public.congress_members;
create policy "Congress members are publicly readable"
  on public.congress_members for select to anon, authenticated using (true);
drop policy if exists "Congress filings are publicly readable" on public.congress_filings;
create policy "Congress filings are publicly readable"
  on public.congress_filings for select to anon, authenticated using (true);
drop policy if exists "Congress transactions are publicly readable" on public.congress_transactions;
create policy "Congress transactions are publicly readable"
  on public.congress_transactions for select to anon, authenticated using (true);

revoke all on public.congress_members, public.congress_filings, public.congress_transactions from anon, authenticated;
grant select on public.congress_members, public.congress_filings, public.congress_transactions to anon, authenticated;
grant all on public.congress_members, public.congress_filings, public.congress_transactions to service_role;

-- A filed ticker and a company's ticker are the same when they differ only in
-- how a share class is written: "BRK.B", "BRK/B" and "BRK-B".
create or replace function public.congress_ticker_form(p_ticker text)
returns text
language sql
immutable
set search_path = ''
as $$
  select nullif(regexp_replace(upper(coalesce(p_ticker, '')), '[./]', '-', 'g'), '');
$$;

-- Which reports are already stored, so the sync script only downloads new
-- ones. A report read by an older parser, or one that could not be read, is
-- listed with its version so the script can decide to try again.
create or replace function public.congress_known_filings(p_chamber text, p_year integer)
returns table (doc_id text, status text, parser_version smallint)
language sql
stable
security invoker
set search_path = ''
as $$
  select f.doc_id, f.status, f.parser_version
    from public.congress_filings f
   where f.chamber = p_chamber and f.filing_year = p_year;
$$;

-- Stores a batch of reports. Idempotent: sending a report again replaces its
-- rows. The payload is what scripts/congress-sync.mjs builds:
--   { "members": [ { member_key, chamber, bioguide_id, first_name, last_name,
--                    full_name, party, state, district } ],
--     "filings": [ { chamber, doc_id, member_key, filing_year, filed_date,
--                    source_url, status, unparsed_reason, unparsed_detail,
--                    parser_version,
--                    transactions: [ { row_no, ticker, asset_name, asset_type,
--                      asset_class, owner, action, partial, transaction_date,
--                      notification_date, amount_min, amount_max, is_amendment,
--                      description, subholding_of, flags, trade_key } ] } ] }
create or replace function public.ingest_congress_filings(p_payload jsonb)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_members      integer := 0;
  v_filings      integer := 0;
  v_transactions integer := 0;
  v_linked       integer := 0;
  v_filing       jsonb;
  v_filing_id    uuid;
  v_member_id    uuid;
  v_touched      uuid[] := '{}';
begin
  -- 1. People. A later run never erases a known party or bioguide number with null.
  with incoming as (
    select * from jsonb_to_recordset(coalesce(p_payload -> 'members', '[]'::jsonb)) as x(
      member_key text, chamber text, bioguide_id text, first_name text, last_name text,
      full_name text, party text, state text, district text)
  ), upserted as (
    insert into public.congress_members as m
      (member_key, chamber, bioguide_id, first_name, last_name, full_name, party, state, district)
    select distinct on (member_key)
           member_key, coalesce(chamber, 'house'), nullif(bioguide_id, ''), first_name, last_name, full_name,
           case when party in ('D', 'R', 'I') then party end, upper(state), nullif(district, '')
      from incoming
     where member_key is not null and full_name is not null and state ~* '^[a-z]{2}$'
     order by member_key
    on conflict (member_key) do update set
      bioguide_id = coalesce(excluded.bioguide_id, m.bioguide_id),
      first_name  = excluded.first_name,
      last_name   = excluded.last_name,
      full_name   = excluded.full_name,
      party       = coalesce(excluded.party, m.party),
      district    = coalesce(excluded.district, m.district)
    returning 1
  )
  select count(*) into v_members from upserted;

  -- 2. Reports and their rows.
  for v_filing in select * from jsonb_array_elements(coalesce(p_payload -> 'filings', '[]'::jsonb))
  loop
    select m.id into v_member_id from public.congress_members m where m.member_key = v_filing ->> 'member_key';
    if v_member_id is null then
      raise exception 'Filing % names an unknown member %', v_filing ->> 'doc_id', v_filing ->> 'member_key';
    end if;

    insert into public.congress_filings as f
      (chamber, doc_id, member_id, filing_year, filed_date, source_url, status,
       unparsed_reason, unparsed_detail, transaction_count, parser_version)
    values (
      coalesce(v_filing ->> 'chamber', 'house'),
      v_filing ->> 'doc_id',
      v_member_id,
      (v_filing ->> 'filing_year')::smallint,
      (v_filing ->> 'filed_date')::date,
      v_filing ->> 'source_url',
      v_filing ->> 'status',
      case when v_filing ->> 'status' = 'unparsed' then v_filing ->> 'unparsed_reason' end,
      case when v_filing ->> 'status' = 'unparsed' then left(v_filing ->> 'unparsed_detail', 400) end,
      case when v_filing ->> 'status' = 'parsed' then jsonb_array_length(coalesce(v_filing -> 'transactions', '[]'::jsonb)) else 0 end,
      coalesce((v_filing ->> 'parser_version')::smallint, 1))
    on conflict (chamber, doc_id) do update set
      member_id         = excluded.member_id,
      filing_year       = excluded.filing_year,
      filed_date        = excluded.filed_date,
      source_url        = excluded.source_url,
      status            = excluded.status,
      unparsed_reason   = excluded.unparsed_reason,
      unparsed_detail   = excluded.unparsed_detail,
      transaction_count = excluded.transaction_count,
      parser_version    = excluded.parser_version
    returning f.id into v_filing_id;
    v_filings := v_filings + 1;
    v_touched := v_touched || v_member_id;

    -- Replace the report's rows (a re-read by a newer parser, or the same run sent twice).
    delete from public.congress_transactions t where t.filing_id = v_filing_id;
    if v_filing ->> 'status' = 'parsed' then
      insert into public.congress_transactions
        (filing_id, row_no, member_id, ticker, asset_name, asset_type, asset_class, owner, action, partial,
         transaction_date, notification_date, filed_date, amount_min, amount_max, is_amendment,
         description, subholding_of, flags, trade_key)
      select v_filing_id, x.row_no, v_member_id, nullif(upper(x.ticker), ''), x.asset_name, nullif(x.asset_type, ''),
             x.asset_class, x.owner, x.action, coalesce(x.partial, false),
             x.transaction_date, x.notification_date, (v_filing ->> 'filed_date')::date,
             x.amount_min, x.amount_max, coalesce(x.is_amendment, false),
             nullif(x.description, ''), nullif(x.subholding_of, ''),
             coalesce((select array_agg(value) from jsonb_array_elements_text(coalesce(x.flags, '[]'::jsonb))), '{}'),
             x.trade_key
        from jsonb_to_recordset(coalesce(v_filing -> 'transactions', '[]'::jsonb)) as x(
          row_no integer, ticker text, asset_name text, asset_type text, asset_class text, owner text,
          action text, partial boolean, transaction_date date, notification_date date,
          amount_min numeric, amount_max numeric, is_amendment boolean,
          description text, subholding_of text, flags jsonb, trade_key text);
      v_transactions := v_transactions + (select count(*) from public.congress_transactions t where t.filing_id = v_filing_id);
    end if;
  end loop;

  -- 3. Link rows to companies by ticker (also rows from earlier runs whose company has since been added).
  with linked as (
    update public.congress_transactions t
       set company_id = c.id
      from public.companies c
     where t.company_id is null
       and t.ticker is not null
       and t.asset_class in ('stock', 'option')
       and public.congress_ticker_form(t.ticker) = public.congress_ticker_form(c.ticker)
    returning 1
  )
  select count(*) into v_linked from linked;

  -- 4. Amendments. A row marked as amending replaces the same member's same
  --    trade (account, asset, direction, day) in an earlier report; the
  --    earlier row is kept but left out of lists.
  update public.congress_transactions t
     set superseded = exists (
           select 1
             from public.congress_transactions a
            where a.member_id = t.member_id
              and a.trade_key = t.trade_key
              and a.is_amendment
              and a.filing_id <> t.filing_id
              and (a.filed_date > t.filed_date or (a.filed_date = t.filed_date and not t.is_amendment)))
   where t.member_id = any (v_touched);

  -- 5. Each touched member's counts.
  update public.congress_members m
     set trade_count = (select count(*) from public.congress_transactions t
                         where t.member_id = m.id and not t.superseded),
         last_filed  = (select max(f.filed_date) from public.congress_filings f where f.member_id = m.id)
   where m.id = any (v_touched);

  return jsonb_build_object(
    'members', v_members, 'filings', v_filings, 'transactions', v_transactions, 'linked', v_linked);
end;
$$;

revoke execute on function public.ingest_congress_filings(jsonb) from public, anon, authenticated;
revoke execute on function public.congress_known_filings(text, integer) from public, anon, authenticated;
grant execute on function public.ingest_congress_filings(jsonb), public.congress_known_filings(text, integer) to service_role;
grant execute on function public.congress_ticker_form(text) to anon, authenticated, service_role;
