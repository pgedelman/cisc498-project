-- =============================================================================
-- InsiderPulse — 5% stakes (Schedule 13D / 13G) health
-- -----------------------------------------------------------------------------
-- Paste into the Supabase SQL Editor after the first sync-stakes calls, or
-- when Insiders › Stakes looks old or empty. It only reads. Each query
-- answers one question; run them top to bottom.
-- =============================================================================

-- 1. How much is stored, how fresh, and how far the backfill has got.
select (select count(*) from public.stake_filings)                               as filings,
       (select count(*) from public.stake_filings where company_id is not null)  as linked_to_a_company,
       (select count(*) from public.stake_filings where schedule = '13D')        as activist_13d,
       (select count(*) from public.stake_filings where schedule = '13G')        as passive_13g,
       (select min(filed_date) from public.stake_filings)                        as oldest_filed,
       (select max(filed_date) from public.stake_filings)                        as newest_filed,
       s.newest_day_done, s.backfill_next_day, s.backfill_until,
       greatest(0, s.backfill_next_day - s.backfill_until + 1)                   as backfill_days_left,
       s.updated_at                                                              as last_sync_write
  from public.stake_sync_state s;

-- 2. Did the daily run keep up? The last 15 EDGAR days with filings stored.
--    A business day missing here, older than newest_day_done, had no stakes about the app's companies.
select filed_date, count(*) as filings, count(*) filter (where schedule = '13D') as d13,
       count(*) filter (where parse_status <> 'parsed') as not_fully_read
  from public.stake_filings
 group by filed_date
 order by filed_date desc
 limit 15;

-- 3. How well the parser read them, by format. 'unparsed' rows are stored with their link only.
select source_format, parse_status, count(*) as filings, min(filed_date) as oldest, max(filed_date) as newest
  from public.stake_filings
 group by source_format, parse_status
 order by source_format, parse_status;

-- 4. The newest filings the parser could not read fully, with the reason and the link to check by hand.
select filed_date, form, filer_name, subject_name, percent_of_class, parse_status, parse_note, filing_url
  from public.stake_filings
 where parse_status <> 'parsed'
 order by filed_date desc
 limit 25;

-- 5. Figures that cannot be right. Any row here means the parser misread a filing.
select accession_number, form, filer_name, subject_name, percent_of_class, shares, event_date, filed_date
  from public.stake_filings
 where percent_of_class > 100 or percent_of_class < 0 or shares < 0
    or event_date > filed_date + 1 or event_date < filed_date - 400
 order by filed_date desc;

-- 6. The app's view: the newest activist (13D) stakes in companies the app has.
select f.filed_date, f.form, f.filer_name, c.ticker, f.percent_of_class, left(f.purpose, 120) as purpose
  from public.stake_filings f
  join public.companies c on c.id = f.company_id
 where f.schedule = '13D'
 order by f.filed_date desc, f.accession_number desc
 limit 20;

-- 7. Filings about a company the app has that did not link (the CIK differs): should be empty.
select f.subject_cik, f.subject_name, count(*)
  from public.stake_filings f
  join public.companies c on lpad(c.cik, 10, '0') = f.subject_cik
 where f.company_id is null
 group by f.subject_cik, f.subject_name;

-- 8. The scheduled job and its last runs.
select jobname, schedule, active from cron.job where jobname = 'insiderpulse-sync-stakes';
select status, return_message, start_time
  from cron.job_run_details
 where jobid = (select jobid from cron.job where jobname = 'insiderpulse-sync-stakes')
 order by start_time desc
 limit 5;
