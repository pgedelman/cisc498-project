-- =============================================================================
-- InsiderPulse — Sync health
-- -----------------------------------------------------------------------------
-- Paste into the Supabase SQL Editor (Dashboard > SQL Editor) when the app
-- says "Updated <date>, N days ago" or Just reported shows "Results pending".
-- It only reads. Each query answers one question; run them top to bottom.
-- =============================================================================

-- 1. How old is each stream? (The app shows a line when these get old.)
select 'insider trades (Form 4)' as stream, max(filing_date)::text as newest, now() - max(filing_date) as age
  from public.insider_transactions
union all
select 'earnings results', max(report_date)::text, now() - max(report_date)::timestamptz
  from public.earnings_events where eps_actual is not null and report_date is not null
union all
select 'earnings calendar (last write)', max(updated_at)::text, now() - max(updated_at)
  from public.earnings_events
union all
select 'daily prices', max(day)::text, now() - max(day)::timestamptz
  from public.daily_prices
union all
select 'filing reports', max(created_at)::text, now() - max(created_at)
  from public.filing_reports;

-- 2. Are the jobs switched on? `active` must be true for a job to run.
--    Four jobs are created paused on purpose (they spend API quota):
--    insiderpulse-analyze-filings, insiderpulse-fetch-earnings,
--    insiderpulse-fetch-prices, insiderpulse-earnings-tomorrow.
select jobid, jobname, schedule, active
  from cron.job
 where jobname like 'insiderpulse-%'
 order by jobname;

-- 3. Did the jobs run, and when did each last succeed? (History is kept for 7 days.)
select j.jobname,
       count(*) filter (where d.start_time > now() - interval '24 hours') as runs_24h,
       max(d.start_time) filter (where d.status = 'succeeded') as last_succeeded,
       max(d.start_time) filter (where d.status <> 'succeeded') as last_failed,
       (array_agg(d.return_message order by d.start_time desc) filter (where d.status <> 'succeeded'))[1] as last_error
  from cron.job j
  left join cron.job_run_details d on d.jobid = j.jobid
 where j.jobname like 'insiderpulse-%'
 group by j.jobname
 order by j.jobname;

-- 4. Do the two Vault secrets the jobs read exist? Without both, every job is a silent no-op.
select name, created_at, updated_at
  from vault.secrets
 where name in ('insiderpulse_project_url', 'insiderpulse_ingest_secret');

-- 5. What did the Edge Functions answer? pg_cron only sends the request; the answer lands here.
--    401 = the Vault secret no longer matches the function's INGEST_SECRET.
--    404 = the function is not deployed.  500 with "Missing required environment variable" = a function secret is unset.
--    502 with an "error" about HTTP 403 or 429 = the SEC is refusing the SEC_USER_AGENT or throttling.
select created, status_code, timed_out, error_msg, left(content::text, 300) as body
  from net._http_response
 order by created desc
 limit 20;

-- 6. Is a run stuck holding the lease? (It expires by itself after about two minutes.)
select name, holder, expires_at, expires_at > now() as held
  from public.ingestion_lease;

-- 7. Which recent days has the Form 4 backfill finished? Days after the newest
--    trade should move from pending/partial to done within a few runs of the job.
select day, status, form4_count, updated_at
  from public.edgar_days
 order by day desc
 limit 20;

-- 8. How many of the past week's earnings reports still have no result?
select report_date,
       count(*) as reports,
       count(*) filter (where eps_actual is null) as without_result
  from public.earnings_events e
  join public.companies c on c.id = e.company_id and c.in_universe
 where report_date between current_date - 10 and current_date
 group by report_date
 order by report_date desc;
