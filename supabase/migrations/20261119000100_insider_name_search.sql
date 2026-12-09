-- =============================================================================
-- Search by insider name (header search: "Ryan Cohen", "Buffett", "Sternlicht")
--
-- The app finds insiders with one ilike per word typed on
-- insider_transactions.reporting_owner_name ("%ryan%" and "%cohen%"), so a
-- name matches in either order and in part. Without an index that is a scan of
-- the table; a trigram index lets Postgres answer each "%word%" from the index
-- and combine them. Nothing else changes: no new table, function or policy.
-- The app works the same before and after this is applied.
-- =============================================================================

create extension if not exists pg_trgm with schema extensions;

create index if not exists insider_transactions_owner_name_trgm_idx
  on public.insider_transactions using gin (reporting_owner_name extensions.gin_trgm_ops);
