-- =============================================================================
-- InsiderPulse — Fetch results first for companies that have just reported
-- -----------------------------------------------------------------------------
-- earnings_refresh_candidates('history') picked companies whose results were
-- never fetched or were fetched more than 7 days ago. A company checked a few
-- days before its report was therefore skipped for the rest of the week it
-- reported in, and after any pause of the hourly job the companies that
-- reported meanwhile queued behind every company that was merely "due".
--
-- Now a company whose report date has passed (last 21 days) without a stored
-- result goes to the front of the queue and is retried every 6 hours until
-- the result lands. Everything else keeps the weekly rhythm. Index companies
-- (the ones the app lists) come before the rest.
-- =============================================================================

create or replace function public.earnings_refresh_candidates(p_kind text, p_limit integer)
returns table (id uuid, ticker varchar(10))
language sql
stable
security invoker
set search_path = ''
as $$
  with late as (
    select distinct e.company_id
      from public.earnings_events e
     where e.report_date between current_date - 21 and current_date
       and e.eps_actual is null
  )
  select c.id, c.ticker
    from public.companies c
    left join late l on l.company_id = c.id
   where (p_kind = 'profile' and c.profile_checked_at is null)
      or (p_kind = 'history' and (
            c.earnings_checked_at is null
            or c.earnings_checked_at < now() - interval '7 days'
            or (l.company_id is not null and c.earnings_checked_at < now() - interval '6 hours')))
   order by (p_kind = 'history' and l.company_id is not null) desc,
            c.in_universe desc,
            exists (select 1 from public.watchlists w where w.company_id = c.id) desc,
            exists (select 1 from public.earnings_events e
                     where e.company_id = c.id and e.report_date between current_date - 7 and current_date + 14) desc,
            c.market_cap desc nulls last,
            c.ticker
   limit least(greatest(coalesce(p_limit, 10), 1), 200);
$$;

revoke execute on function public.earnings_refresh_candidates(text, integer) from public, anon, authenticated;
grant execute on function public.earnings_refresh_candidates(text, integer) to service_role;

notify pgrst, 'reload schema';
