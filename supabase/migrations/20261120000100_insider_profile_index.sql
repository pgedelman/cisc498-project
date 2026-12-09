-- =============================================================================
-- Insider profile: one person's filings by SEC number
--
-- The insider page reads every filing by one person (fetchInsiderTrades):
--   where insider_cik = $1 order by filing_date desc, id desc limit 300
-- No index covers insider_cik, so Postgres reads the whole table for it
-- (measured 2026-11-19, EXPLAIN ANALYZE: Seq Scan on insider_transactions,
-- 49,751 rows removed by the filter, 10.9 ms warm), and that grows with every
-- filing ingested. With this index the same read is a few index pages.
-- Every row in the table carries an insider_cik today; rows without one are
-- left out of the index (the profile reads those by name, a rare path that
-- the trigram index on reporting_owner_name already serves).
-- Nothing else changes: no new table, function or policy. The app works the
-- same before and after this is applied.
-- =============================================================================

create index if not exists insider_transactions_insider_cik_idx
  on public.insider_transactions (insider_cik, filing_date desc, id desc)
  where insider_cik is not null;
