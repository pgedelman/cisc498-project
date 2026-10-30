-- =============================================================================
-- InsiderPulse — data for the redesigned app
-- -----------------------------------------------------------------------------
--   market_prices        daily closes of the index ETFs on Home (SPY, QQQ, DIA)
--   get_market_history() their closes for the Home cards
--   get_report_feed()    now also returns the company logo
--   get_company_financials()  revenue and net income per analysed filing (report bar chart)
--   get_sparklines()     now also returns the dates of the closes (to place insider-trade dots)
-- =============================================================================

create table if not exists public.market_prices (
  symbol text          not null,
  day    date          not null,
  close  numeric(14,4) not null,
  primary key (symbol, day),
  constraint market_prices_symbol check (symbol in ('SPY', 'QQQ', 'DIA')),
  constraint market_prices_close_positive check (close > 0)
);

alter table public.market_prices enable row level security;
drop policy if exists "Market prices are publicly readable" on public.market_prices;
create policy "Market prices are publicly readable" on public.market_prices for select to anon, authenticated using (true);
revoke all on public.market_prices from anon, authenticated;
grant select on public.market_prices to anon, authenticated;
grant all on public.market_prices to service_role;

-- The day's bars also update the three index ETFs.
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

  insert into public.market_prices (symbol, day, close)
  select x.ticker, p_day, x.close
    from jsonb_to_recordset(coalesce(p_bars, '[]'::jsonb)) as x(ticker text, close numeric)
   where x.ticker in ('SPY', 'QQQ', 'DIA') and x.close > 0
  on conflict (symbol, day) do update set close = excluded.close;

  insert into public.price_days (day, bars) values (p_day, jsonb_array_length(coalesce(p_bars, '[]'::jsonb)))
  on conflict (day) do update set bars = excluded.bars, fetched_at = now();
  return n;
end;
$$;

create or replace function public.get_market_history(days integer default 30)
returns table (symbol text, closes numeric[], last_day date)
language sql
stable
security invoker
set search_path = ''
as $$
  select m.symbol, array_agg(m.close order by m.day), max(m.day)
    from public.market_prices m
   where m.day >= current_date - least(greatest(coalesce(days, 30), 5), 3700)
   group by m.symbol;
$$;

grant execute on function public.get_market_history(integer) to anon, authenticated, service_role;

-- Same feed as before, plus the logo (the return type changes, so the function is replaced).
drop function if exists public.get_report_feed(integer, timestamptz);
create function public.get_report_feed(max_rows integer default 20, before timestamptz default null)
returns table (
  report_id      uuid,
  company_id     uuid,
  ticker         varchar(10),
  company_name   text,
  logo_url       text,
  form           text,
  fiscal_year    smallint,
  fiscal_period  text,
  filed_at       timestamptz,
  report_score   smallint,
  score_label    text,
  prior_score    smallint,
  new_risks      smallint,
  removed_risks  smallint,
  biggest_change text,
  revenue_yoy    numeric
)
language sql
stable
security invoker
set search_path = ''
as $$
  select r.id, c.id, c.ticker, c.company_name, c.logo_url, f.form, f.fiscal_year, f.fiscal_period, f.filed_at,
         r.report_score, r.score_label, p.report_score, r.new_risks, r.removed_risks,
         (select i.title from public.report_items i
           where i.report_id = r.id and i.verified
             and ((i.kind = 'risk' and i.change = 'new') or i.kind = 'positive')
           order by (i.kind = 'risk') desc,
                    case i.severity when 'high' then 0 when 'medium' then 1 else 2 end,
                    i.sort_order
           limit 1),
         (select round((m.value - m.yoy_value) / abs(m.yoy_value), 4) from public.report_metrics m
           where m.filing_id = f.id and m.metric = 'revenue' and m.yoy_value is not null and m.yoy_value <> 0)
    from public.filing_reports r
    join public.filings f   on f.id = r.filing_id
    join public.companies c on c.id = r.company_id
    left join public.filing_reports p on p.id = r.prior_report_id
   where before is null or f.filed_at < before
   order by f.filed_at desc
   limit least(greatest(coalesce(max_rows, 20), 1), 100);
$$;

grant execute on function public.get_report_feed(integer, timestamptz) to anon, authenticated, service_role;

drop function if exists public.get_sparklines(uuid[], integer);
create function public.get_sparklines(company_ids uuid[], points integer default 30)
returns table (company_id uuid, days date[], closes numeric[], last_day date)
language sql
stable
security invoker
set search_path = ''
as $$
  select x.company_id, array_agg(x.day order by x.day), array_agg(x.close order by x.day), max(x.day)
    from (
      select p.company_id, p.day, p.close,
             row_number() over (partition by p.company_id order by p.day desc) as rn
        from public.daily_prices p
       where p.company_id = any(company_ids[1:200])
         and p.day >= current_date - 150
    ) x
   where x.rn <= least(greatest(coalesce(points, 30), 5), 100)
   group by x.company_id;
$$;

grant execute on function public.get_sparklines(uuid[], integer) to anon, authenticated, service_role;

-- Revenue and net income of a company's analysed filings, oldest first (10-Q: the quarter; 10-K: the year).
create or replace function public.get_company_financials(target_company_id uuid, max_rows integer default 8)
returns table (form text, fiscal_year smallint, fiscal_period text, period_end date, revenue numeric, net_income numeric)
language sql
stable
security invoker
set search_path = ''
as $$
  select * from (
    select f.form, f.fiscal_year, f.fiscal_period, f.period_end,
           (select m.value from public.report_metrics m where m.filing_id = f.id and m.metric = 'revenue'),
           (select m.value from public.report_metrics m where m.filing_id = f.id and m.metric = 'net_income')
      from public.filings f
      join public.filing_reports r on r.filing_id = f.id
     where f.company_id = target_company_id
       and f.form in ('10-K', '10-Q')
     order by f.period_end desc nulls last
     limit least(greatest(coalesce(max_rows, 8), 1), 20)
  ) x
  order by x.period_end;
$$;

grant execute on function public.get_company_financials(uuid, integer) to anon, authenticated, service_role;

notify pgrst, 'reload schema';
