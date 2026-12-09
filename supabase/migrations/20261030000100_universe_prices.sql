-- =============================================================================
-- InsiderPulse — index universe, daily prices, dollar leaderboard
-- -----------------------------------------------------------------------------
-- The app shows the S&P 1500 (S&P 500, MidCap 400, SmallCap 600) plus the
-- Nasdaq-100 and the Dow 30. Form 4 ingestion still covers the whole market;
-- these flags decide what the app lists and which filings get reports.
--
--   companies.indexes         index codes: SP500, SP400, SP600, NDX, DJIA
--   companies.in_universe     true when the company is in any of them
--   set_index_members()       replaces the flags (scripts/update-index-members.mjs)
--   daily_prices              end-of-day closes for universe companies (charts)
--   price_days                days already fetched from the price source
--   get_price_history()       one company's closes
--   get_sparklines()          the last 30 closes of several companies
--   get_insider_leaders()     companies ranked by dollars insiders bought / sold
-- =============================================================================

-- 1. Universe -------------------------------------------------------------------

alter table public.companies
  add column if not exists indexes text[] not null default '{}';

alter table public.companies
  add column if not exists in_universe boolean generated always as (cardinality(indexes) > 0) stored;

alter table public.companies drop constraint if exists companies_indexes_known;
alter table public.companies
  add constraint companies_indexes_known check (indexes <@ array['SP500', 'SP400', 'SP600', 'NDX', 'DJIA']::text[]);

create index if not exists companies_in_universe_idx on public.companies (ticker) where in_universe;

comment on column public.companies.indexes is 'Index memberships: SP500, SP400, SP600, NDX, DJIA.';

-- Replaces every company's index flags with the given lists: [{"cik": "0000320193", "indexes": ["SP500","NDX","DJIA"]}].
create or replace function public.set_index_members(p_members jsonb)
returns integer
language plpgsql
security invoker
set search_path = ''
as $$
declare
  n integer;
begin
  with m as (
    select x.cik, array_agg(distinct i order by i) as indexes
      from jsonb_to_recordset(coalesce(p_members, '[]'::jsonb)) as x(cik text, indexes text[]), unnest(x.indexes) as i
     group by x.cik
  )
  update public.companies c
     set indexes = coalesce(m.indexes, '{}')
    from public.companies c2
    left join m on m.cik = c2.cik
   where c2.id = c.id
     and c.indexes is distinct from coalesce(m.indexes, '{}');
  select count(*) into n from public.companies where in_universe;
  return n;
end;
$$;

revoke execute on function public.set_index_members(jsonb) from public, anon, authenticated;
grant execute on function public.set_index_members(jsonb) to service_role;

-- Filing reports and earnings refreshes cover the universe (watchlisted companies first).
create or replace function public.analysis_scope_companies(p_limit integer, p_stale_hours integer default 12)
returns table (id uuid, ticker varchar(10), cik varchar(10), company_name text, watchlisted boolean)
language sql
stable
security invoker
set search_path = ''
as $$
  select c.id, c.ticker, c.cik, c.company_name,
         exists (select 1 from public.watchlists w where w.company_id = c.id) as watchlisted
    from public.companies c
   where c.in_universe
     and (c.filings_checked_at is null
          or c.filings_checked_at <= now() - make_interval(hours => greatest(coalesce(p_stale_hours, 12), 0)))
   order by watchlisted desc, c.filings_checked_at nulls first, c.ticker
   limit least(greatest(coalesce(p_limit, 10), 1), 500);
$$;

create or replace function public.earnings_refresh_candidates(p_kind text, p_limit integer)
returns table (id uuid, ticker varchar(10))
language sql
stable
security invoker
set search_path = ''
as $$
  select c.id, c.ticker
    from public.companies c
   where c.in_universe
     and ((p_kind = 'profile' and c.profile_checked_at is null)
       or (p_kind = 'history' and (c.earnings_checked_at is null or c.earnings_checked_at < now() - interval '7 days')))
   order by exists (select 1 from public.watchlists w where w.company_id = c.id) desc,
            exists (select 1 from public.earnings_events e
                     where e.company_id = c.id and e.report_date between current_date - 7 and current_date + 14) desc,
            c.market_cap desc nulls last,
            c.ticker
   limit least(greatest(coalesce(p_limit, 10), 1), 200);
$$;

-- The Earnings tab lists universe companies only.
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
   where c.in_universe
     and e.report_date between from_date and least(to_date, from_date + 31)
   order by e.report_date, c.market_cap desc nulls last, c.ticker
   limit 500;
$$;

-- 2. Daily prices -----------------------------------------------------------------

create table if not exists public.daily_prices (
  company_id uuid    not null references public.companies (id) on delete cascade,
  day        date    not null,
  close      numeric(14,4) not null,
  volume     bigint,
  primary key (company_id, day),
  constraint daily_prices_close_positive check (close > 0)
);

comment on table public.daily_prices is 'End-of-day closing prices of universe companies (charts and sparklines).';

create index if not exists daily_prices_day_idx on public.daily_prices (day);

alter table public.daily_prices enable row level security;
drop policy if exists "Prices are publicly readable" on public.daily_prices;
create policy "Prices are publicly readable" on public.daily_prices for select to anon, authenticated using (true);
revoke all on public.daily_prices from anon, authenticated;
grant select on public.daily_prices to anon, authenticated;
grant all on public.daily_prices to service_role;

-- Days already fetched from the price source, holidays included (0 bars), so they are not asked for again.
create table if not exists public.price_days (
  day        date        primary key,
  bars       integer     not null default 0,
  fetched_at timestamptz not null default now()
);

alter table public.price_days enable row level security;
revoke all on public.price_days from anon, authenticated;
grant all on public.price_days to service_role;

-- Stores one day's bars for the companies we know: [{"ticker": "AAPL", "close": 231.5, "volume": 4.1e7}].
create or replace function public.upsert_daily_prices(p_day date, p_bars jsonb)
returns integer
language plpgsql
security invoker
set search_path = ''
as $$
declare
  n integer;
begin
  with bars as (
    select upper(replace(x.ticker, '.', '-')) as ticker, x.close, x.volume
      from jsonb_to_recordset(coalesce(p_bars, '[]'::jsonb)) as x(ticker text, close numeric, volume numeric)
     where x.close > 0
  ), inserted as (
    insert into public.daily_prices as p (company_id, day, close, volume)
    select distinct on (c.id) c.id, p_day, b.close, b.volume::bigint
      from bars b
      join public.companies c on c.ticker = b.ticker and c.in_universe
     order by c.id
    on conflict (company_id, day) do update set close = excluded.close, volume = excluded.volume
    returning 1
  )
  select count(*)::integer into n from inserted;
  insert into public.price_days (day, bars) values (p_day, jsonb_array_length(coalesce(p_bars, '[]'::jsonb)))
  on conflict (day) do update set bars = excluded.bars, fetched_at = now();
  return n;
end;
$$;

create or replace function public.fetched_price_days(p_from date)
returns setof date
language sql
stable
security invoker
set search_path = ''
as $$
  select d.day from public.price_days d where d.day >= p_from;
$$;

revoke execute on function public.upsert_daily_prices(date, jsonb) from public, anon, authenticated;
revoke execute on function public.fetched_price_days(date) from public, anon, authenticated;
grant execute on function public.upsert_daily_prices(date, jsonb), public.fetched_price_days(date) to service_role;

create or replace function public.get_price_history(target_company_id uuid, days integer default 365)
returns table (day date, close numeric)
language sql
stable
security invoker
set search_path = ''
as $$
  select p.day, p.close
    from public.daily_prices p
   where p.company_id = target_company_id
     and p.day >= current_date - least(greatest(coalesce(days, 365), 5), 3700)
   order by p.day;
$$;

-- The last `points` closes of each company, oldest first (sparklines in lists).
create or replace function public.get_sparklines(company_ids uuid[], points integer default 30)
returns table (company_id uuid, closes numeric[], last_day date)
language sql
stable
security invoker
set search_path = ''
as $$
  select x.company_id, array_agg(x.close order by x.day), max(x.day)
    from (
      select p.company_id, p.day, p.close,
             row_number() over (partition by p.company_id order by p.day desc) as rn
        from public.daily_prices p
       where p.company_id = any(company_ids[1:200])
         and p.day >= current_date - 120
    ) x
   where x.rn <= least(greatest(coalesce(points, 30), 5), 90)
   group by x.company_id;
$$;

grant execute on function public.get_price_history(uuid, integer), public.get_sparklines(uuid[], integer)
  to anon, authenticated, service_role;

-- 3. Insider leaderboard by dollars --------------------------------------------------
-- Discretionary open-market trades of $10K+ in the last `days` days, universe only.

create or replace function public.get_insider_leaders(direction integer default 1, days integer default 90, max_rows integer default 40)
returns table (
  company_id      uuid,
  ticker          varchar(10),
  company_name    text,
  logo_url        text,
  buy_value       numeric,
  sell_value      numeric,
  buyers          integer,
  sellers         integer,
  trades          integer,
  last_trade_date date
)
language sql
stable
security invoker
set search_path = ''
as $$
  select c.id, c.ticker, c.company_name, c.logo_url,
         coalesce(sum(t.total_value) filter (where t.signal_direction = 1), 0),
         coalesce(sum(t.total_value) filter (where t.signal_direction = -1), 0),
         count(distinct coalesce(t.insider_cik, t.reporting_owner_name)) filter (where t.signal_direction = 1)::integer,
         count(distinct coalesce(t.insider_cik, t.reporting_owner_name)) filter (where t.signal_direction = -1)::integer,
         count(*)::integer,
         max(t.transaction_date)
    from public.insider_transactions t
    join public.companies c on c.id = t.company_id
   where c.in_universe
     and t.signal_direction <> 0
     and t.total_value >= 10000
     and t.transaction_date >= current_date - least(greatest(coalesce(days, 90), 1), 365)
   group by c.id
  having (case when coalesce(direction, 1) >= 0
               then coalesce(sum(t.total_value) filter (where t.signal_direction = 1), 0)
               else coalesce(sum(t.total_value) filter (where t.signal_direction = -1), 0) end) > 0
   order by case when coalesce(direction, 1) >= 0
                 then coalesce(sum(t.total_value) filter (where t.signal_direction = 1), 0)
                 else coalesce(sum(t.total_value) filter (where t.signal_direction = -1), 0) end desc
   limit least(greatest(coalesce(max_rows, 40), 1), 100);
$$;

grant execute on function public.get_insider_leaders(integer, integer, integer) to anon, authenticated, service_role;

-- 4. Price job (paused like the others) ------------------------------------------------

do $outer$
begin
  if not exists (select 1 from pg_extension where extname = 'pg_cron')
     or not exists (select 1 from pg_extension where extname = 'pg_net') then
    raise notice 'pg_cron / pg_net not installed; skipping job scheduling.';
    return;
  end if;

  -- Weekdays 22:31 UTC, after the US close.
  perform cron.schedule(
    'insiderpulse-fetch-prices',
    '31 22 * * 1-5',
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
        body := jsonb_build_object('mode', 'prices'),
        timeout_milliseconds := 150000
      )
      where exists (select 1 from vault.decrypted_secrets where name = 'insiderpulse_project_url')
        and exists (select 1 from vault.decrypted_secrets where name = 'insiderpulse_ingest_secret');
    $job$
  );
  -- Created paused; switch on by hand:
  --   select cron.alter_job((select jobid from cron.job where jobname = 'insiderpulse-fetch-prices'), active := true);
  perform cron.alter_job((select jobid from cron.job where jobname = 'insiderpulse-fetch-prices'), active := false);
exception
  when others then
    raise warning 'InsiderPulse job scheduling skipped: %', sqlerrm;
end;
$outer$;

notify pgrst, 'reload schema';
