-- =============================================================================
-- InsiderPulse — Funds (SEC Form 13F holdings)
-- -----------------------------------------------------------------------------
-- Large investment managers report their long US-listed positions each
-- quarter on Form 13F, within 45 days of the quarter's end. The sync-funds
-- Edge Function (scheduled below with pg_cron) reads the reports of a short
-- list of firms from EDGAR, adds each security's rows together, maps CUSIPs
-- to tickers and sectors, and stores the result here. Phones only read.
--
--   funds            one row per firm on the candidate list. `tracked` is set
--                    by the selection rule (supabase/functions/_shared/form13f.ts):
--                    only tracked funds are shown.
--   fund_quarters    one row per firm and quarter: the figures of that
--                    quarter's portfolio and what changed against the one before
--   fund_filings     one row per 13F-HR or 13F-HR/A, in effect or superseded
--   securities       one row per CUSIP: ticker, sector, and the company in the
--                    app when there is one
--   fund_holdings    one row per firm, quarter and security (options apart)
--   ingest_fund_filings()   the only writer (service role)
--   fund_known_filings()    which reports are stored (service role)
--   fund_sync_state()       what the sync needs to pick up where it left off
--
-- 13F values are the reported market value at the quarter's end. Put and
-- call options are listed with the value of the shares under them: they are
-- stored with kind 'put' or 'call', have no weight, and are in no total.
--
-- Security model: same as the other public data. RLS on; anon and
-- authenticated may only select; the service role writes.
-- =============================================================================

create table if not exists public.funds (
  id              uuid        primary key default gen_random_uuid(),
  -- The filer's SEC number, ten digits.
  cik             text        not null unique,
  -- For links: insiderpulse://funds/berkshire-hathaway
  slug            text        not null unique,
  name            text        not null,
  -- Who runs the money, only where that is beyond doubt.
  manager         text,
  descriptor      text,
  website         text,
  logo_url        text,
  -- 'rule': followed while it passes the selection rule. 'exception': followed by name.
  kind            text        not null default 'rule',
  -- Shown on an exception's page: why its list reads differently.
  note            text,
  tracked         boolean     not null default false,
  -- 1 = the largest fund that passes the rule; null for exceptions and funds not followed.
  selection_rank  integer,
  -- Why the rule did not pass, in a few words (for the health checks; not shown).
  selection_note  text,
  -- Kept current by the ingest from the newest quarter on record.
  latest_period   date,
  latest_filed    date,
  total_value     numeric,
  positions       integer,
  top10_pct       numeric,
  headline        jsonb,
  -- The three largest positions: [{cusip, ticker, name, weight, company_id, logo_url}]
  top_holdings    jsonb       not null default '[]'::jsonb,
  -- When the sync last looked for new filings.
  checked_at      timestamptz,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  constraint funds_cik   check (cik ~ '^\d{10}$'),
  constraint funds_slug  check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  constraint funds_kind  check (kind in ('rule', 'exception')),
  constraint funds_logo_https check (logo_url is null or logo_url like 'https://%')
);

comment on table public.funds is 'Investment firms whose Form 13F holdings may be shown. Only rows with tracked = true are.';

create table if not exists public.fund_quarters (
  fund_id        uuid        not null references public.funds (id) on delete cascade,
  -- The quarter's last day.
  period         date        not null,
  -- When these holdings became public: the day the newest filing in effect was filed.
  filed_date     date        not null,
  first_filed    date        not null,
  amended        boolean     not null default false,
  -- Reported value of the long positions, in dollars. Options are not in it.
  total_value    numeric     not null,
  positions      integer     not null,
  options_value  numeric     not null default 0,
  options_count  integer     not null default 0,
  -- Share of total_value in the largest 1, 5 and 10 positions (0 to 1).
  top1_pct       numeric     not null,
  top5_pct       numeric     not null,
  top10_pct      numeric     not null,
  -- Share of the previous quarter's positions still held; null without a previous quarter.
  retained_pct   numeric,
  -- Counts and largest moves against the previous quarter (QuarterHeadline in form13f.ts); null without one.
  headline       jsonb,
  updated_at     timestamptz not null default now(),
  primary key (fund_id, period),
  constraint fund_quarters_value check (total_value >= 0 and positions >= 0)
);

comment on table public.fund_quarters is 'One 13F quarter per fund: the size and concentration of the portfolio and what changed.';

create table if not exists public.fund_filings (
  id                uuid        primary key default gen_random_uuid(),
  fund_id           uuid        not null references public.funds (id) on delete cascade,
  accession         text        not null unique,
  form              text        not null,
  -- For an amendment: it restates the whole report, or adds holdings to it.
  amendment_type    text,
  period            date        not null,
  filed_date        date        not null,
  -- The filing's index page on EDGAR.
  source_url        text        not null,
  -- False for a report a later one replaced.
  in_effect         boolean     not null default true,
  row_count         integer     not null default 0,
  -- The summary page's own totals, as filed (thousands of dollars before 2023).
  entry_total_filed integer,
  value_total_filed numeric,
  -- The table's rows add up to the summary page's total.
  totals_match      boolean,
  -- Values were written in thousands although the filing is from the dollars era.
  thousands_assumed boolean     not null default false,
  parser_version    smallint    not null default 1,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  constraint fund_filings_form      check (form in ('13F-HR', '13F-HR/A')),
  constraint fund_filings_amendment check (amendment_type is null or amendment_type in ('restatement', 'new-holdings')),
  constraint fund_filings_accession check (accession ~ '^\d{10}-\d{2}-\d{6}$'),
  constraint fund_filings_source    check (source_url like 'https://www.sec.gov/%')
);

comment on table public.fund_filings is 'Form 13F-HR reports and amendments read for each fund, in effect or superseded.';

create table if not exists public.securities (
  -- Nine characters, as on the 13F.
  cusip         text        primary key,
  ticker        text,
  name          text,
  figi          text,
  -- OpenFIGI's type: 'Common Stock', 'ADR', 'ETP', ...
  security_type text,
  -- One of the app's sectors, or null (shown as "Unclassified").
  sector        text,
  -- The issuer's SIC code and SEC number, when known.
  sic           text,
  issuer_cik    text,
  -- Set when the ticker is a company in public.companies.
  company_id    uuid        references public.companies (id) on delete set null,
  -- 'openfigi' or 'sec-name'; null while no ticker was found.
  mapped_by     text,
  -- When a ticker and sector were last looked up (null: not yet).
  checked_at    timestamptz,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  constraint securities_cusip check (cusip ~ '^[0-9A-Z*@#]{9}$'),
  constraint securities_sector check (sector is null or sector in (
    'Technology', 'Communication Services', 'Consumer Discretionary', 'Consumer Staples', 'Health Care',
    'Financials', 'Industrials', 'Energy', 'Materials', 'Real Estate', 'Utilities', 'Funds & other'))
);

comment on table public.securities is 'CUSIPs seen in 13F reports, mapped to a ticker, a sector and (when the app covers it) a company.';

create table if not exists public.fund_holdings (
  id             bigint generated always as identity primary key,
  fund_id        uuid        not null references public.funds (id) on delete cascade,
  period         date        not null,
  cusip          text        not null references public.securities (cusip),
  -- 'long': shares or notes held. 'put' / 'call': options, listed with the value of the shares under them.
  kind           text        not null default 'long',
  -- 'SH': shares. 'PRN': principal amount (convertible notes).
  share_type     text        not null default 'SH',
  -- Dollars, at the quarter's end.
  value          numeric     not null,
  shares         numeric     not null,
  -- Share of the fund's total_value (0 to 1); null for options.
  weight         numeric,
  -- As filed.
  issuer_name    text        not null,
  title_of_class text,
  -- How many filed rows were added together.
  source_rows    integer     not null default 1,
  unique (fund_id, period, cusip, kind, share_type),
  foreign key (fund_id, period) references public.fund_quarters (fund_id, period) on delete cascade,
  constraint fund_holdings_kind   check (kind in ('long', 'put', 'call')),
  constraint fund_holdings_type   check (share_type in ('SH', 'PRN')),
  constraint fund_holdings_value  check (value >= 0 and shares >= 0),
  constraint fund_holdings_weight check ((kind = 'long') = (weight is not null))
);

comment on table  public.fund_holdings is 'A fund''s reported positions at a quarter''s end, one row per security. Options are separate rows with no weight.';
comment on column public.fund_holdings.value is 'Reported market value in dollars at the quarter''s end. For an option: the value of the underlying shares.';

create index if not exists fund_holdings_quarter_idx on public.fund_holdings (fund_id, period, value desc);
create index if not exists fund_holdings_cusip_idx   on public.fund_holdings (cusip, period desc);
create index if not exists fund_filings_fund_idx     on public.fund_filings (fund_id, period desc, filed_date desc);
create index if not exists fund_quarters_period_idx  on public.fund_quarters (period desc);
create index if not exists securities_company_idx    on public.securities (company_id) where company_id is not null;
create index if not exists securities_unmapped_idx   on public.securities (checked_at nulls first) where ticker is null or sector is null;
create index if not exists securities_ticker_idx     on public.securities (ticker) where ticker is not null;
create index if not exists funds_tracked_idx         on public.funds (total_value desc nulls last) where tracked;
create index if not exists funds_name_idx            on public.funds (lower(name));

drop trigger if exists funds_set_updated_at on public.funds;
create trigger funds_set_updated_at
  before update on public.funds
  for each row execute function public.set_updated_at();
drop trigger if exists fund_quarters_set_updated_at on public.fund_quarters;
create trigger fund_quarters_set_updated_at
  before update on public.fund_quarters
  for each row execute function public.set_updated_at();
drop trigger if exists fund_filings_set_updated_at on public.fund_filings;
create trigger fund_filings_set_updated_at
  before update on public.fund_filings
  for each row execute function public.set_updated_at();
drop trigger if exists securities_set_updated_at on public.securities;
create trigger securities_set_updated_at
  before update on public.securities
  for each row execute function public.set_updated_at();

-- Row Level Security: world-readable, written by the service role only.
alter table public.funds         enable row level security;
alter table public.fund_quarters enable row level security;
alter table public.fund_filings  enable row level security;
alter table public.securities    enable row level security;
alter table public.fund_holdings enable row level security;

drop policy if exists "Funds are publicly readable" on public.funds;
create policy "Funds are publicly readable"
  on public.funds for select to anon, authenticated using (true);
drop policy if exists "Fund quarters are publicly readable" on public.fund_quarters;
create policy "Fund quarters are publicly readable"
  on public.fund_quarters for select to anon, authenticated using (true);
drop policy if exists "Fund filings are publicly readable" on public.fund_filings;
create policy "Fund filings are publicly readable"
  on public.fund_filings for select to anon, authenticated using (true);
drop policy if exists "Securities are publicly readable" on public.securities;
create policy "Securities are publicly readable"
  on public.securities for select to anon, authenticated using (true);
drop policy if exists "Fund holdings are publicly readable" on public.fund_holdings;
create policy "Fund holdings are publicly readable"
  on public.fund_holdings for select to anon, authenticated using (true);

revoke all on public.funds, public.fund_quarters, public.fund_filings, public.securities, public.fund_holdings from anon, authenticated;
grant select on public.funds, public.fund_quarters, public.fund_filings, public.securities, public.fund_holdings to anon, authenticated;
grant all on public.funds, public.fund_quarters, public.fund_filings, public.securities, public.fund_holdings to service_role;

-- Which reports are stored, so the sync only reads new ones. A report read by
-- an older parser is listed with its version so the sync can read it again.
create or replace function public.fund_known_filings()
returns table (cik text, accession text, period date, parser_version smallint)
language sql
stable
security invoker
set search_path = ''
as $$
  select f.cik, g.accession, g.period, g.parser_version
    from public.fund_filings g
    join public.funds f on f.id = g.fund_id;
$$;

-- What the sync needs to carry on: every fund's newest stored quarter with its
-- figures (the selection rule's input), and the CUSIPs still waiting for a
-- ticker or a sector, those never looked up first.
create or replace function public.fund_sync_state(p_unmapped_limit integer default 200)
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  select jsonb_build_object(
    'funds', coalesce((
      select jsonb_agg(jsonb_build_object(
               'cik', f.cik, 'name', f.name, 'kind', f.kind, 'tracked', f.tracked, 'checked_at', f.checked_at,
               'latest_period', f.latest_period, 'total_value', q.total_value, 'positions', q.positions,
               'top10_pct', q.top10_pct, 'retained_pct', q.retained_pct))
        from public.funds f
        left join public.fund_quarters q on q.fund_id = f.id and q.period = f.latest_period), '[]'::jsonb),
    'unmapped', coalesce((
      select jsonb_agg(u)
        from (select s.cusip, s.name, s.ticker, s.security_type, s.sic, s.issuer_cik
                from public.securities s
               where (s.ticker is null or s.sector is null)
                 and (s.checked_at is null or s.checked_at < now() - interval '30 days')
               order by s.checked_at nulls first, s.cusip
               limit greatest(0, least(p_unmapped_limit, 2000))) u), '[]'::jsonb));
$$;

-- Stores a batch. Idempotent: sending a quarter again replaces its holdings
-- and figures. The payload is what scripts/funds-load.mjs and sync-funds build
-- (QuarterPayload and SecurityRecord in supabase/functions/_shared/form13f.ts):
--   { "funds":      [ { cik, slug, name, manager, descriptor, website, logo_url, kind, note } ],
--     "securities": [ { cusip, ticker, name, figi, security_type, sector, sic, issuer_cik, mapped_by, checked } ],
--     "quarters":   [ { cik, period, filed_date, first_filed, amended, total_value, positions,
--                       options_value, options_count, top1_pct, top5_pct, top10_pct, retained_pct, headline,
--                       filings:  [ { accession, form, amendment_type, filed_date, source_url, in_effect, row_count,
--                                     entry_total_filed, value_total_filed, totals_match, thousands_assumed, parser_version } ],
--                       holdings: [ { cusip, kind, share_type, value, shares, weight, issuer_name, title_of_class, source_rows } ] } ],
--     "selection":  [ { cik, tracked, rank, reason } ],
--     "checked":    [ cik, ... ] }
-- Every part is optional: a call may carry only securities (a ticker found
-- later) or only a selection.
create or replace function public.ingest_fund_filings(p_payload jsonb)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_funds      integer := 0;
  v_securities integer := 0;
  v_quarters   integer := 0;
  v_holdings   integer := 0;
  v_filings    integer := 0;
  v_linked     integer := 0;
  v_quarter    jsonb;
  v_fund_id    uuid;
  v_period     date;
  v_touched    uuid[] := '{}';
begin
  -- 1. Firms. The list's own words always win; figures are kept by step 5.
  with incoming as (
    select * from jsonb_to_recordset(coalesce(p_payload -> 'funds', '[]'::jsonb)) as x(
      cik text, slug text, name text, manager text, descriptor text, website text, logo_url text, kind text, note text)
  ), upserted as (
    insert into public.funds as f (cik, slug, name, manager, descriptor, website, logo_url, kind, note)
    select distinct on (cik)
           cik, slug, name, nullif(manager, ''), nullif(descriptor, ''), nullif(website, ''), nullif(logo_url, ''),
           case when kind = 'exception' then 'exception' else 'rule' end, nullif(note, '')
      from incoming
     where cik ~ '^\d{10}$' and slug is not null and name is not null
     order by cik
    on conflict (cik) do update set
      slug = excluded.slug, name = excluded.name, manager = excluded.manager, descriptor = excluded.descriptor,
      website = excluded.website, logo_url = excluded.logo_url, kind = excluded.kind, note = excluded.note
    returning 1
  )
  select count(*) into v_funds from upserted;

  -- 2. Securities. A later run never erases a known ticker, sector or name with null.
  with incoming as (
    select * from jsonb_to_recordset(coalesce(p_payload -> 'securities', '[]'::jsonb)) as x(
      cusip text, ticker text, name text, figi text, security_type text, sector text, sic text, issuer_cik text, mapped_by text, checked boolean)
  ), upserted as (
    insert into public.securities as s (cusip, ticker, name, figi, security_type, sector, sic, issuer_cik, mapped_by, checked_at)
    select distinct on (cusip)
           cusip, nullif(upper(ticker), ''), nullif(name, ''), nullif(figi, ''), nullif(security_type, ''),
           nullif(sector, ''), nullif(sic, ''), nullif(issuer_cik, ''), nullif(mapped_by, ''),
           case when coalesce(checked, true) then now() end
      from incoming
     where cusip ~ '^[0-9A-Z*@#]{9}$'
     order by cusip
    on conflict (cusip) do update set
      ticker        = coalesce(excluded.ticker, s.ticker),
      name          = coalesce(excluded.name, s.name),
      figi          = coalesce(excluded.figi, s.figi),
      security_type = coalesce(excluded.security_type, s.security_type),
      sector        = coalesce(excluded.sector, s.sector),
      sic           = coalesce(excluded.sic, s.sic),
      issuer_cik    = coalesce(excluded.issuer_cik, s.issuer_cik),
      mapped_by     = coalesce(excluded.mapped_by, s.mapped_by),
      -- Null when the lookups were cut short: the sync asks again next run.
      checked_at    = coalesce(excluded.checked_at, s.checked_at)
    returning 1
  )
  select count(*) into v_securities from upserted;

  -- 3. Quarters, their filings and their holdings.
  for v_quarter in select * from jsonb_array_elements(coalesce(p_payload -> 'quarters', '[]'::jsonb))
  loop
    select f.id into v_fund_id from public.funds f where f.cik = v_quarter ->> 'cik';
    if v_fund_id is null then
      raise exception 'Quarter % names an unknown fund %', v_quarter ->> 'period', v_quarter ->> 'cik';
    end if;
    v_period := (v_quarter ->> 'period')::date;

    insert into public.fund_quarters as q
      (fund_id, period, filed_date, first_filed, amended, total_value, positions, options_value, options_count,
       top1_pct, top5_pct, top10_pct, retained_pct, headline)
    values (
      v_fund_id, v_period,
      (v_quarter ->> 'filed_date')::date,
      coalesce((v_quarter ->> 'first_filed')::date, (v_quarter ->> 'filed_date')::date),
      coalesce((v_quarter ->> 'amended')::boolean, false),
      (v_quarter ->> 'total_value')::numeric,
      (v_quarter ->> 'positions')::integer,
      coalesce((v_quarter ->> 'options_value')::numeric, 0),
      coalesce((v_quarter ->> 'options_count')::integer, 0),
      (v_quarter ->> 'top1_pct')::numeric,
      (v_quarter ->> 'top5_pct')::numeric,
      (v_quarter ->> 'top10_pct')::numeric,
      (v_quarter ->> 'retained_pct')::numeric,
      nullif(v_quarter -> 'headline', 'null'::jsonb))
    on conflict (fund_id, period) do update set
      filed_date = excluded.filed_date, first_filed = excluded.first_filed, amended = excluded.amended,
      total_value = excluded.total_value, positions = excluded.positions,
      options_value = excluded.options_value, options_count = excluded.options_count,
      top1_pct = excluded.top1_pct, top5_pct = excluded.top5_pct, top10_pct = excluded.top10_pct,
      retained_pct = excluded.retained_pct, headline = excluded.headline;
    v_quarters := v_quarters + 1;
    v_touched := v_touched || v_fund_id;

    insert into public.fund_filings as g
      (fund_id, accession, form, amendment_type, period, filed_date, source_url, in_effect, row_count,
       entry_total_filed, value_total_filed, totals_match, thousands_assumed, parser_version)
    select v_fund_id, x.accession, x.form, x.amendment_type, v_period, x.filed_date, x.source_url,
           coalesce(x.in_effect, true), coalesce(x.row_count, 0), x.entry_total_filed, x.value_total_filed,
           x.totals_match, coalesce(x.thousands_assumed, false), coalesce(x.parser_version, 1)
      from jsonb_to_recordset(coalesce(v_quarter -> 'filings', '[]'::jsonb)) as x(
        accession text, form text, amendment_type text, filed_date date, source_url text, in_effect boolean,
        row_count integer, entry_total_filed integer, value_total_filed numeric, totals_match boolean,
        thousands_assumed boolean, parser_version smallint)
    on conflict (accession) do update set
      fund_id = excluded.fund_id, form = excluded.form, amendment_type = excluded.amendment_type,
      period = excluded.period, filed_date = excluded.filed_date, source_url = excluded.source_url,
      in_effect = excluded.in_effect, row_count = excluded.row_count,
      entry_total_filed = excluded.entry_total_filed, value_total_filed = excluded.value_total_filed,
      totals_match = excluded.totals_match, thousands_assumed = excluded.thousands_assumed,
      parser_version = excluded.parser_version;
    v_filings := v_filings + jsonb_array_length(coalesce(v_quarter -> 'filings', '[]'::jsonb));

    -- A CUSIP not sent with the securities still needs its row: the name as filed, to be mapped later.
    insert into public.securities (cusip, name)
    select distinct on (x.cusip) x.cusip, x.issuer_name
      from jsonb_to_recordset(coalesce(v_quarter -> 'holdings', '[]'::jsonb)) as x(cusip text, issuer_name text)
     where x.cusip ~ '^[0-9A-Z*@#]{9}$'
     order by x.cusip
    on conflict (cusip) do nothing;

    delete from public.fund_holdings h where h.fund_id = v_fund_id and h.period = v_period;
    insert into public.fund_holdings
      (fund_id, period, cusip, kind, share_type, value, shares, weight, issuer_name, title_of_class, source_rows)
    select v_fund_id, v_period, x.cusip, coalesce(x.kind, 'long'), coalesce(x.share_type, 'SH'), x.value, x.shares,
           case when coalesce(x.kind, 'long') = 'long' then coalesce(x.weight, 0) end,
           x.issuer_name, nullif(x.title_of_class, ''), coalesce(x.source_rows, 1)
      from jsonb_to_recordset(coalesce(v_quarter -> 'holdings', '[]'::jsonb)) as x(
        cusip text, kind text, share_type text, value numeric, shares numeric, weight numeric,
        issuer_name text, title_of_class text, source_rows integer);
    v_holdings := v_holdings + (select count(*) from public.fund_holdings h where h.fund_id = v_fund_id and h.period = v_period);
  end loop;

  -- 4. Link securities to companies by ticker (also ones from earlier runs whose company has since been added).
  with linked as (
    update public.securities s
       set company_id = c.id
      from public.companies c
     where s.ticker is not null
       and s.company_id is distinct from c.id
       and public.congress_ticker_form(s.ticker) = public.congress_ticker_form(c.ticker)
    returning 1
  )
  select count(*) into v_linked from linked;

  -- 5. Each touched fund's newest quarter, repeated on its row so the list needs one read.
  update public.funds f
     set latest_period = q.period,
         latest_filed  = q.filed_date,
         total_value   = q.total_value,
         positions     = q.positions,
         top10_pct     = q.top10_pct,
         headline      = q.headline,
         top_holdings  = coalesce((
           select jsonb_agg(t order by t.value desc)
             from (select h.cusip, s.ticker, coalesce(c.company_name, s.name, h.issuer_name) as name, h.weight, h.value,
                          s.company_id, c.logo_url
                     from public.fund_holdings h
                     join public.securities s on s.cusip = h.cusip
                     left join public.companies c on c.id = s.company_id
                    where h.fund_id = f.id and h.period = q.period and h.kind = 'long'
                    order by h.value desc, h.cusip
                    limit 3) t), '[]'::jsonb)
    from public.fund_quarters q
   where q.fund_id = f.id
     and q.period = (select max(q2.period) from public.fund_quarters q2 where q2.fund_id = f.id)
     and (f.id = any (v_touched) or v_linked > 0);

  -- 6. Which funds are followed: the rule's answer, worked out by the caller.
  update public.funds f
     set tracked        = coalesce(x.tracked, false),
         selection_rank = x.rank,
         selection_note = x.reason
    from jsonb_to_recordset(coalesce(p_payload -> 'selection', '[]'::jsonb)) as x(cik text, tracked boolean, rank integer, reason text)
   where f.cik = x.cik;

  -- 7. Funds the sync looked at, new filings or not.
  update public.funds f
     set checked_at = now()
   where f.cik in (select jsonb_array_elements_text(coalesce(p_payload -> 'checked', '[]'::jsonb)));

  return jsonb_build_object(
    'funds', v_funds, 'securities', v_securities, 'quarters', v_quarters,
    'filings', v_filings, 'holdings', v_holdings, 'linked', v_linked);
end;
$$;

revoke execute on function public.ingest_fund_filings(jsonb) from public, anon, authenticated;
revoke execute on function public.fund_known_filings() from public, anon, authenticated;
revoke execute on function public.fund_sync_state(integer) from public, anon, authenticated;
grant execute on function public.ingest_fund_filings(jsonb), public.fund_known_filings(), public.fund_sync_state(integer) to service_role;

-- -----------------------------------------------------------------------------
-- Schedule: once a day, POST {"mode":"sync"} to the sync-funds Edge Function.
-- It asks EDGAR for each listed firm's filings, reads any 13F it has not
-- stored, and looks up tickers and sectors still missing. Reports arrive in
-- the six weeks after a quarter ends, most of them on the last day allowed
-- (about Feb 14, May 15, Aug 14 and Nov 14); on other days the job finds
-- nothing new and costs a few dozen small requests.
--
-- It reads the same two Vault secrets as insiderpulse-fetch-sec-filings (see
-- 20260928000700_scheduled_jobs.sql), so nothing new needs storing; until
-- they exist the job is a harmless no-op. On databases without pg_cron /
-- pg_net this block only emits a notice.
-- -----------------------------------------------------------------------------
do $outer$
begin
  if not exists (select 1 from pg_available_extensions where name = 'pg_cron')
     or not exists (select 1 from pg_available_extensions where name = 'pg_net') then
    raise notice 'pg_cron / pg_net not available; skipping the sync-funds schedule.';
    return;
  end if;

  create extension if not exists pg_cron with schema pg_catalog;
  create extension if not exists pg_net  with schema extensions;

  perform cron.schedule(
    'insiderpulse-sync-funds',
    '43 11 * * *',
    $job$
      select net.http_post(
        url := (select decrypted_secret from vault.decrypted_secrets
                 where name = 'insiderpulse_project_url' limit 1)
               || '/functions/v1/sync-funds',
        headers := jsonb_build_object(
          'Content-Type', 'application/json',
          'x-ingest-secret', (select decrypted_secret from vault.decrypted_secrets
                               where name = 'insiderpulse_ingest_secret' limit 1)
        ),
        body := jsonb_build_object('mode', 'sync'),
        timeout_milliseconds := 150000
      )
      where exists (select 1 from vault.decrypted_secrets where name = 'insiderpulse_project_url')
        and exists (select 1 from vault.decrypted_secrets where name = 'insiderpulse_ingest_secret');
    $job$
  );
exception
  when others then
    raise warning 'InsiderPulse sync-funds scheduling skipped: %', sqlerrm;
end;
$outer$;
