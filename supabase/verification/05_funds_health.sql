-- =============================================================================
-- InsiderPulse — Funds (13F) health
-- -----------------------------------------------------------------------------
-- Paste into the Supabase SQL Editor after loading the first batches
-- (scripts/funds-load.mjs) or when the Funds view looks old or empty.
-- It only reads. Each query answers one question; run them top to bottom.
-- =============================================================================

-- 1. How much is stored, and how fresh is it?
select (select count(*) from public.funds)                        as firms_listed,
       (select count(*) from public.funds where tracked)          as firms_followed,
       (select count(*) from public.fund_quarters)                as quarters,
       (select count(*) from public.fund_holdings)                as holdings,
       (select count(*) from public.securities)                   as securities,
       (select max(period) from public.fund_quarters)             as newest_quarter,
       (select max(filed_date) from public.fund_filings)          as newest_filing,
       (select max(checked_at) from public.funds)                 as last_sync_look,
       (select min(checked_at) from public.funds where tracked)   as longest_unchecked;

-- 2. The followed firms, largest first: do the figures look like the firm?
--    selection_rank is null for the two named exceptions.
select selection_rank as rank, name, manager, kind, latest_period as as_of, latest_filed as filed,
       round(total_value / 1e9, 2) as value_bn, positions, round(top10_pct * 100, 1) as top10_pct,
       (select count(*) from public.fund_quarters q where q.fund_id = f.id) as quarters,
       logo_url is not null as has_logo
  from public.funds f
 where tracked
 order by total_value desc nulls last;

-- 3. Listed but not followed, and why (the rule's own words).
select name, round(total_value / 1e9, 2) as value_bn, positions, round(top10_pct * 100, 1) as top10_pct,
       coalesce(selection_note, 'passes, but 25 larger firms do too') as why_not
  from public.funds
 where not tracked
 order by total_value desc nulls last;

-- 4. A quarter's long positions must add up to its total, and its weights to 1.
--    Any row here means a payload was stored wrongly: load that quarter again.
select f.name, q.period, q.total_value,
       sum(h.value) filter (where h.kind = 'long')  as holdings_value,
       round(sum(h.weight), 6)                      as weights,
       count(*) filter (where h.kind = 'long')      as rows, q.positions
  from public.fund_quarters q
  join public.funds f on f.id = q.fund_id
  left join public.fund_holdings h on h.fund_id = q.fund_id and h.period = q.period
 group by f.name, q.fund_id, q.period, q.total_value, q.positions
having abs(coalesce(sum(h.value) filter (where h.kind = 'long'), 0) - q.total_value) > 1
    or abs(coalesce(sum(h.weight), 0) - 1) > 0.000001
    or count(*) filter (where h.kind = 'long') <> q.positions
 order by q.period desc;

-- 5. Filings whose table does not add up to their own summary page, or that
--    wrote thousands after the 2023 change to dollars. A few are expected
--    (filers make mistakes); many at once means the parser needs a look.
select f.name, g.period, g.form, g.accession, g.row_count, g.entry_total_filed, g.value_total_filed,
       g.totals_match, g.thousands_assumed, g.source_url
  from public.fund_filings g
  join public.funds f on f.id = g.fund_id
 where g.totals_match is false or g.thousands_assumed or g.row_count <> g.entry_total_filed
 order by g.filed_date desc
 limit 40;

-- 6. Amendments, and which filing is in effect for each amended quarter.
select f.name, g.period, g.form, g.amendment_type, g.filed_date, g.in_effect, g.row_count
  from public.fund_filings g
  join public.funds f on f.id = g.fund_id
 where exists (select 1 from public.fund_filings a where a.fund_id = g.fund_id and a.period = g.period and a.form = '13F-HR/A')
 order by f.name, g.period desc, g.filed_date;

-- 7. Coverage in the followed firms' latest quarters, by reported value:
--    how much has a ticker, a sector, and a company in the app.
select round(100.0 * sum(h.value) filter (where s.ticker is not null) / nullif(sum(h.value), 0), 1)     as ticker_pct,
       round(100.0 * sum(h.value) filter (where s.sector is not null) / nullif(sum(h.value), 0), 1)     as sector_pct,
       round(100.0 * sum(h.value) filter (where s.company_id is not null) / nullif(sum(h.value), 0), 1) as company_pct,
       count(distinct h.cusip) as securities
  from public.fund_holdings h
  join public.funds f on f.id = h.fund_id and f.tracked and f.latest_period = h.period
  join public.securities s on s.cusip = h.cusip
 where h.kind = 'long';

-- 8. The largest positions still without a ticker or a sector: candidates to
--    look at by hand (a new listing OpenFIGI does not know yet, a foreign issuer).
select s.cusip, s.name, s.ticker, s.security_type, s.sic, s.sector, s.mapped_by, s.checked_at,
       round(sum(h.value) / 1e6, 1) as value_mn, count(distinct h.fund_id) as funds
  from public.securities s
  join public.fund_holdings h on h.cusip = s.cusip and h.kind = 'long'
  join public.funds f on f.id = h.fund_id and f.tracked and f.latest_period = h.period
 where s.ticker is null or s.sector is null
 group by s.cusip
 order by sum(h.value) desc
 limit 30;

-- 9. Sector mix across every followed firm's latest quarter. "Unclassified" should be small.
select coalesce(s.sector, 'Unclassified') as sector, round(sum(h.value) / 1e9, 2) as value_bn,
       round(100.0 * sum(h.value) / sum(sum(h.value)) over (), 1) as pct, count(*) as positions
  from public.fund_holdings h
  join public.funds f on f.id = h.fund_id and f.tracked and f.latest_period = h.period
  join public.securities s on s.cusip = h.cusip
 where h.kind = 'long'
 group by 1
 order by sum(h.value) desc;

-- 10. Options are listed apart and are in no total: which firms report them?
select f.name, q.period, q.options_count, round(q.options_value / 1e9, 2) as underlying_value_bn,
       round(q.total_value / 1e9, 2) as long_value_bn
  from public.fund_quarters q
  join public.funds f on f.id = q.fund_id and f.latest_period = q.period
 where q.options_count > 0
 order by q.options_value desc;

-- 11. Is the daily job scheduled and did its last runs succeed? (Needs pg_cron.)
select j.jobname, j.schedule, d.status, d.start_time, left(d.return_message, 120) as message
  from cron.job j
  left join lateral (select * from cron.job_run_details r where r.jobid = j.jobid order by r.start_time desc limit 3) d on true
 where j.jobname = 'insiderpulse-sync-funds';

-- 12. Are the tables readable by the app, and only readable? Both must be true.
select has_table_privilege('anon', 'public.fund_holdings', 'select')      as anon_can_read,
       not has_table_privilege('anon', 'public.fund_holdings', 'insert')  as anon_cannot_write;

-- If a firm's quarter is missing: ask the function for a status, or for that firm alone
-- (replace the URL and secret; "quarters": 9 reads two years back):
--   curl -sS -X POST "$SUPABASE_URL/functions/v1/sync-funds" -H "x-ingest-secret: $INGEST_SECRET" \
--        -H "Content-Type: application/json" -d '{"mode":"status"}'
--   ... -d '{"mode":"sync","ciks":["0001067983"],"quarters":9}'
--   A 500 naming SEC_USER_AGENT = the function secret is missing; a 502 about HTTP 403 = the SEC is
--   refusing the User-Agent (it must name a contact address) or throttling: wait ten minutes.
