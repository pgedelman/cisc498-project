-- =============================================================================
-- InsiderPulse — earnings calendar and results (Finnhub free tier, cached)
-- -----------------------------------------------------------------------------
-- Phones never call Finnhub for this: the backend (analyze-filings, mode
-- "earnings", hourly) stores the market-wide earnings calendar, past results
-- per company and company logos, and the app reads them here.
--
--   earnings_events            one row per company and fiscal quarter: report date,
--                              EPS / revenue estimate and actual
--   companies.logo_url         from Finnhub's company profile
--   get_earnings_calendar()    the Earnings tab (with insider buying before the date)
--   get_company_earnings()     a company's last and next reports
-- =============================================================================

alter table public.companies
  add column if not exists logo_url           text,
  add column if not exists industry           text,
  add column if not exists profile_checked_at timestamptz,
  add column if not exists earnings_checked_at timestamptz;

alter table public.companies drop constraint if exists companies_logo_url_https;
alter table public.companies
  add constraint companies_logo_url_https check (logo_url is null or logo_url like 'https://%');

create table if not exists public.earnings_events (
  company_id        uuid        not null references public.companies (id) on delete cascade,
  fiscal_year       smallint    not null,
  fiscal_quarter    smallint    not null,
  -- Day the results are (or were) announced; unknown for some past quarters.
  report_date       date,
  -- bmo: before market open · amc: after market close · dmh: during market hours
  hour              text,
  period_end        date,
  eps_estimate      numeric,
  eps_actual        numeric,
  revenue_estimate  numeric,
  revenue_actual    numeric,
  eps_surprise_pct  numeric generated always as (
    case when eps_actual is not null and eps_estimate is not null and eps_estimate <> 0
         then round((eps_actual - eps_estimate) / abs(eps_estimate), 4) end
  ) stored,
  updated_at        timestamptz not null default now(),
  primary key (company_id, fiscal_year, fiscal_quarter),
  constraint earnings_events_quarter check (fiscal_quarter between 1 and 4),
  constraint earnings_events_hour check (hour is null or hour in ('bmo', 'amc', 'dmh'))
);

comment on table public.earnings_events is 'Earnings dates, estimates and results per company and fiscal quarter (Finnhub).';

create index if not exists earnings_events_date_idx on public.earnings_events (report_date);

drop trigger if exists earnings_events_set_updated_at on public.earnings_events;
create trigger earnings_events_set_updated_at
  before update on public.earnings_events
  for each row execute function public.set_updated_at();

alter table public.earnings_events enable row level security;
drop policy if exists "Earnings are publicly readable" on public.earnings_events;
create policy "Earnings are publicly readable"
  on public.earnings_events for select to anon, authenticated using (true);
revoke all on public.earnings_events from anon, authenticated;
grant select on public.earnings_events to anon, authenticated;
grant all on public.earnings_events to service_role;

-- Stores calendar or history rows; a later value never erases a known one with null.
create or replace function public.upsert_earnings_events(p_rows jsonb)
returns integer
language sql
security invoker
set search_path = ''
as $$
  with incoming as (
    select * from jsonb_to_recordset(coalesce(p_rows, '[]'::jsonb)) as x(
      company_id uuid, fiscal_year smallint, fiscal_quarter smallint, report_date date, hour text, period_end date,
      eps_estimate numeric, eps_actual numeric, revenue_estimate numeric, revenue_actual numeric)
    where x.fiscal_quarter between 1 and 4
  ), upserted as (
    insert into public.earnings_events as e (
      company_id, fiscal_year, fiscal_quarter, report_date, hour, period_end,
      eps_estimate, eps_actual, revenue_estimate, revenue_actual)
    select distinct on (company_id, fiscal_year, fiscal_quarter)
           company_id, fiscal_year, fiscal_quarter, report_date,
           case when hour in ('bmo', 'amc', 'dmh') then hour end, period_end,
           eps_estimate, eps_actual, revenue_estimate, revenue_actual
      from incoming
     order by company_id, fiscal_year, fiscal_quarter, report_date desc nulls last
    on conflict (company_id, fiscal_year, fiscal_quarter) do update set
      report_date      = coalesce(excluded.report_date, e.report_date),
      hour             = coalesce(excluded.hour, e.hour),
      period_end       = coalesce(excluded.period_end, e.period_end),
      eps_estimate     = coalesce(excluded.eps_estimate, e.eps_estimate),
      eps_actual       = coalesce(excluded.eps_actual, e.eps_actual),
      revenue_estimate = coalesce(excluded.revenue_estimate, e.revenue_estimate),
      revenue_actual   = coalesce(excluded.revenue_actual, e.revenue_actual)
    returning 1
  )
  select count(*)::integer from upserted;
$$;

-- Companies to refresh: profile (logo) never fetched, or earnings history
-- oldest first; watchlisted and soon-reporting companies first.
create or replace function public.earnings_refresh_candidates(p_kind text, p_limit integer)
returns table (id uuid, ticker varchar(10))
language sql
stable
security invoker
set search_path = ''
as $$
  select c.id, c.ticker
    from public.companies c
   where (p_kind = 'profile' and c.profile_checked_at is null)
      or (p_kind = 'history' and (c.earnings_checked_at is null or c.earnings_checked_at < now() - interval '7 days'))
   order by exists (select 1 from public.watchlists w where w.company_id = c.id) desc,
            exists (select 1 from public.earnings_events e
                     where e.company_id = c.id and e.report_date between current_date - 7 and current_date + 14) desc,
            c.market_cap desc nulls last,
            c.ticker
   limit least(greatest(coalesce(p_limit, 10), 1), 200);
$$;

revoke execute on function public.upsert_earnings_events(jsonb) from public, anon, authenticated;
revoke execute on function public.earnings_refresh_candidates(text, integer) from public, anon, authenticated;
grant execute on function public.upsert_earnings_events(jsonb), public.earnings_refresh_candidates(text, integer) to service_role;

-- The Earnings tab: everyone reporting between two dates, biggest companies
-- first within a day, with what insiders did in the 30 days before.
create or replace function public.get_earnings_calendar(from_date date default current_date, to_date date default current_date + 7)
returns table (
  company_id       uuid,
  ticker           varchar(10),
  company_name     text,
  logo_url         text,
  market_cap       numeric,
  report_date      date,
  hour             text,
  fiscal_year      smallint,
  fiscal_quarter   smallint,
  eps_estimate     numeric,
  eps_actual       numeric,
  eps_surprise_pct numeric,
  revenue_estimate numeric,
  revenue_actual   numeric,
  insider_buys_30d integer,
  insider_sells_30d integer,
  report_id        uuid,
  report_score     smallint
)
language sql
stable
security invoker
set search_path = ''
as $$
  select c.id, c.ticker, c.company_name, c.logo_url, c.market_cap,
         e.report_date, e.hour, e.fiscal_year, e.fiscal_quarter,
         e.eps_estimate, e.eps_actual, e.eps_surprise_pct, e.revenue_estimate, e.revenue_actual,
         (select count(*)::integer from public.insider_transactions t
           where t.company_id = c.id and t.signal_direction = 1
             and t.transaction_date >= e.report_date - 30 and t.transaction_date < e.report_date),
         (select count(*)::integer from public.insider_transactions t
           where t.company_id = c.id and t.signal_direction = -1
             and t.transaction_date >= e.report_date - 30 and t.transaction_date < e.report_date),
         r.id, r.report_score
    from public.earnings_events e
    join public.companies c on c.id = e.company_id
    left join lateral (
      select fr.id, fr.report_score
        from public.filing_reports fr
        join public.filings f on f.id = fr.filing_id
       where fr.company_id = c.id
       order by f.period_end desc nulls last, f.filed_at desc
       limit 1
    ) r on true
   where e.report_date between from_date and least(to_date, from_date + 31)
   order by e.report_date, c.market_cap desc nulls last, c.ticker
   limit 500;
$$;

create or replace function public.get_company_earnings(target_company_id uuid)
returns table (
  fiscal_year      smallint,
  fiscal_quarter   smallint,
  report_date      date,
  hour             text,
  period_end       date,
  eps_estimate     numeric,
  eps_actual       numeric,
  eps_surprise_pct numeric,
  revenue_estimate numeric,
  revenue_actual   numeric
)
language sql
stable
security invoker
set search_path = ''
as $$
  select e.fiscal_year, e.fiscal_quarter, e.report_date, e.hour, e.period_end,
         e.eps_estimate, e.eps_actual, e.eps_surprise_pct, e.revenue_estimate, e.revenue_actual
    from public.earnings_events e
   where e.company_id = target_company_id
   order by e.fiscal_year desc, e.fiscal_quarter desc
   limit 12;
$$;

grant execute on function public.get_earnings_calendar(date, date), public.get_company_earnings(uuid)
  to anon, authenticated, service_role;

-- Hourly: today's calendar plus a batch of logos and past results.
do $outer$
begin
  if not exists (select 1 from pg_extension where extname = 'pg_cron')
     or not exists (select 1 from pg_extension where extname = 'pg_net') then
    raise notice 'pg_cron / pg_net not installed; skipping job scheduling.';
    return;
  end if;

  perform cron.schedule(
    'insiderpulse-fetch-earnings',
    '23 * * * *',
    $job$
      select net.http_post(
        url := (select decrypted_secret from vault.decrypted_secrets
                 where name = 'insiderpulse_project_url' limit 1)
               || '/functions/v1/analyze-filings',
        headers := jsonb_build_object(
          'Content-Type', 'application/json',
          'x-ingest-secret', (select decrypted_secret from vault.decrypted_secrets
                               where name = 'insiderpulse_ingest_secret' limit 1)
        ),
        body := jsonb_build_object('mode', 'earnings'),
        timeout_milliseconds := 150000
      )
      where exists (select 1 from vault.decrypted_secrets where name = 'insiderpulse_project_url')
        and exists (select 1 from vault.decrypted_secrets where name = 'insiderpulse_ingest_secret');
    $job$
  );
  -- Created paused: the job spends API credit (or quota), so it is switched on by hand:
  --   select cron.alter_job((select jobid from cron.job where jobname = 'insiderpulse-fetch-earnings'), active := true);
  perform cron.alter_job((select jobid from cron.job where jobname = 'insiderpulse-fetch-earnings'), active := false);
exception
  when others then
    raise warning 'InsiderPulse job scheduling skipped: %', sqlerrm;
end;
$outer$;

notify pgrst, 'reload schema';
