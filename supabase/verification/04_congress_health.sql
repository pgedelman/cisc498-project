-- =============================================================================
-- InsiderPulse — Congress trades health
-- -----------------------------------------------------------------------------
-- Paste into the Supabase SQL Editor after the first run of
-- scripts/congress-sync.mjs, or when the Congress view looks old or empty.
-- It only reads. Each query answers one question; run them top to bottom.
-- =============================================================================

-- 1. How much is stored, and how old is the newest report?
select (select count(*) from public.congress_members)                           as members,
       (select count(*) from public.congress_filings)                           as filings,
       (select count(*) from public.congress_filings where status = 'unparsed') as unparsed_filings,
       (select count(*) from public.congress_transactions)                      as transactions,
       (select max(filed_date) from public.congress_filings)                    as newest_report,
       (select max(updated_at) from public.congress_filings)                    as last_write;

-- 2. Why could reports not be read? 'scanned' is expected (paper filings).
--    Anything else means the Clerk changed the layout: the parser needs a look.
select filing_year, unparsed_reason, count(*) as filings, min(unparsed_detail) as example
  from public.congress_filings
 where status = 'unparsed'
 group by filing_year, unparsed_reason
 order by filing_year desc, filings desc;

-- 3. A parsed report must have rows, and as many as it says.
select f.doc_id, f.filed_date, f.transaction_count, count(t.id) as stored
  from public.congress_filings f
  left join public.congress_transactions t on t.filing_id = f.id
 where f.status = 'parsed'
 group by f.id
having count(t.id) <> f.transaction_count or count(t.id) = 0
 order by f.filed_date desc
 limit 20;

-- 4. How many stock trades are linked to a company the app covers?
--    (Unlinked ones still show, with the ticker's letters instead of a logo.)
select count(*)                                    as stock_trades,
       count(company_id)                           as linked,
       round(100.0 * count(company_id) / nullif(count(*), 0), 1) as linked_pct
  from public.congress_transactions
 where asset_class = 'stock';

-- 5. The tickers most often left unlinked: candidates to import (Search › Track).
select ticker, count(*) as trades, min(asset_name) as filed_as
  from public.congress_transactions
 where asset_class = 'stock' and company_id is null and ticker is not null
 group by ticker
 order by trades desc
 limit 25;

-- 6. Amounts must be ranges the law defines, or a figure the filer wrote ('exact-amount').
select amount_min, amount_max, count(*) as trades, bool_or('exact-amount' = any (flags)) as written_as_a_figure
  from public.congress_transactions
 group by amount_min, amount_max
 order by amount_min, amount_max nulls last;

-- 7. Rows whose dates look mistyped in the filing (kept as filed; the app shows no delay for them).
select m.full_name, f.doc_id, t.asset_name, t.transaction_date, t.filed_date, t.flags
  from public.congress_transactions t
  join public.congress_filings f on f.id = t.filing_id
  join public.congress_members m on m.id = t.member_id
 where t.transaction_date > t.filed_date or 'unlikely-date' = any (t.flags)
 order by t.filed_date desc
 limit 20;

-- 8. Members without a party: not on the Clerk's list of sitting members (a former member, a candidate).
select full_name, state, district, trade_count, last_filed
  from public.congress_members
 where party is null
 order by last_filed desc nulls last;

-- 9. Is the table readable by the app? Both must be true.
select has_table_privilege('anon', 'public.congress_transactions', 'select') as anon_can_read,
       not has_table_privilege('anon', 'public.congress_transactions', 'insert') as anon_cannot_write;
