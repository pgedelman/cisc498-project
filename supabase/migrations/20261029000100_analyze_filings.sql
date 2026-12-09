-- =============================================================================
-- InsiderPulse — analyze-filings support
-- -----------------------------------------------------------------------------
--   * which companies get 10-K / 10-Q reports (the scope)
--   * save_filing_report(): writes a report, its items and metrics and scores
--     it in one transaction
--   * record_filing_failure(): retry bookkeeping
--   * report alerts: a per-user switch and the recipients of one company's report
--   * the schedule: analyze-filings every 5 minutes (one filing per run, which
--     keeps each run inside the Edge Function CPU limit)
-- =============================================================================

-- 1. Bookkeeping columns -----------------------------------------------------------

alter table public.companies
  add column if not exists filings_checked_at timestamptz;

comment on column public.companies.filings_checked_at is
  'Last time analyze-filings looked for new 10-K / 10-Q filings of this company.';

alter table public.profiles
  add column if not exists report_alerts_enabled boolean not null default true;

comment on column public.profiles.report_alerts_enabled is
  'Push a notification when a watchlisted company''s new 10-K / 10-Q report is ready.';

-- 2. Scope ------------------------------------------------------------------------
-- Companies on anyone's watchlist, plus companies with a discretionary
-- open-market insider buy in the last 90 days. Watchlisted companies first,
-- then the ones checked longest ago.

create or replace function public.analysis_scope_companies(p_limit integer, p_stale_hours integer default 12)
returns table (id uuid, ticker varchar(10), cik varchar(10), company_name text, watchlisted boolean)
language sql
stable
security invoker
set search_path = ''
as $$
  with scope as (
    select w.company_id, true as watchlisted from public.watchlists w
    union
    select t.company_id, false from public.insider_transactions t
     where t.signal_direction = 1
       and t.transaction_date >= current_date - 90
  ), ranked as (
    select s.company_id, bool_or(s.watchlisted) as watchlisted from scope s group by s.company_id
  )
  select c.id, c.ticker, c.cik, c.company_name, r.watchlisted
    from ranked r
    join public.companies c on c.id = r.company_id
   where c.filings_checked_at is null
      or c.filings_checked_at <= now() - make_interval(hours => greatest(coalesce(p_stale_hours, 12), 0))
   order by r.watchlisted desc, c.filings_checked_at nulls first, c.ticker
   limit least(greatest(coalesce(p_limit, 10), 1), 500);
$$;

-- 3. Saving a report ----------------------------------------------------------------

create or replace function public.save_filing_report(
  p_filing_id uuid,
  p_filing    jsonb,
  p_report    jsonb,
  p_items     jsonb,
  p_metrics   jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  f         public.filings%rowtype;
  v_report  uuid;
  v_prior   uuid;
  v_score   smallint;
begin
  select * into f from public.filings where id = p_filing_id for update;
  if not found then
    raise exception 'filing % not found', p_filing_id;
  end if;

  update public.filings
     set fiscal_year   = coalesce((p_filing ->> 'fiscal_year')::smallint, fiscal_year),
         fiscal_period = coalesce(p_filing ->> 'fiscal_period', fiscal_period),
         period_end    = coalesce((p_filing ->> 'period_end')::date, period_end),
         status        = 'analyzed',
         error         = null
   where id = p_filing_id
   returning * into f;

  -- Re-analysing a filing replaces its report.
  delete from public.filing_reports where filing_id = p_filing_id;

  -- The report of the previous period of the same kind (10-K with 10-K, 10-Q with 10-Q).
  select r.id into v_prior
    from public.filing_reports r
    join public.filings pf on pf.id = r.filing_id
   where r.company_id = f.company_id
     and left(pf.form, 4) = left(f.form, 4)
     and coalesce(pf.period_end, pf.filed_at::date) < coalesce(f.period_end, f.filed_at::date)
   order by pf.period_end desc nulls last, pf.filed_at desc
   limit 1;

  insert into public.filing_reports (
    filing_id, company_id, prior_report_id, status, summary, outlook,
    risk_factors_unchanged, risk_similarity, risk_changed_share, mdna_similarity,
    new_risks, changed_risks, removed_risks, unchanged_risks,
    model, prompt_version, input_tokens, output_tokens, cost_usd
  ) values (
    p_filing_id, f.company_id, v_prior, coalesce(p_report ->> 'status', 'published'),
    p_report ->> 'summary', p_report ->> 'outlook',
    coalesce((p_report ->> 'risk_factors_unchanged')::boolean, false),
    (p_report ->> 'risk_similarity')::numeric, (p_report ->> 'risk_changed_share')::numeric,
    (p_report ->> 'mdna_similarity')::numeric,
    coalesce((p_report ->> 'new_risks')::smallint, 0), coalesce((p_report ->> 'changed_risks')::smallint, 0),
    coalesce((p_report ->> 'removed_risks')::smallint, 0), coalesce((p_report ->> 'unchanged_risks')::smallint, 0),
    p_report ->> 'model', p_report ->> 'prompt_version',
    coalesce((p_report ->> 'input_tokens')::integer, 0), coalesce((p_report ->> 'output_tokens')::integer, 0),
    coalesce((p_report ->> 'cost_usd')::numeric, 0)
  ) returning id into v_report;

  -- A later period analysed before this one (backfill runs newest first) now
  -- compares with this report, unless another report sits between the two.
  update public.filing_reports n
     set prior_report_id = v_report
    from public.filings nf
   where nf.id = n.filing_id
     and n.company_id = f.company_id
     and n.id <> v_report
     and left(nf.form, 4) = left(f.form, 4)
     and coalesce(nf.period_end, nf.filed_at::date) > coalesce(f.period_end, f.filed_at::date)
     and not exists (
       select 1
         from public.filing_reports o
         join public.filings ofl on ofl.id = o.filing_id
        where o.company_id = f.company_id
          and o.id not in (v_report, n.id)
          and left(ofl.form, 4) = left(f.form, 4)
          and coalesce(ofl.period_end, ofl.filed_at::date) > coalesce(f.period_end, f.filed_at::date)
          and coalesce(ofl.period_end, ofl.filed_at::date) < coalesce(nf.period_end, nf.filed_at::date));

  insert into public.report_items (
    report_id, kind, change, severity, category, title, why_it_matters, quote,
    section, quote_start, quote_end, page, verified, sort_order
  )
  select v_report, x.kind, x.change, x.severity, coalesce(x.category, 'other'), x.title, x.why_it_matters, x.quote,
         x.section, x.quote_start, x.quote_end, x.page, coalesce(x.verified, false), coalesce(x.sort_order, 0)
    from jsonb_to_recordset(coalesce(p_items, '[]'::jsonb)) as x(
      kind text, change text, severity text, category text, title text, why_it_matters text, quote text,
      section text, quote_start integer, quote_end integer, page smallint, verified boolean, sort_order smallint);

  delete from public.report_metrics where filing_id = p_filing_id;
  insert into public.report_metrics (
    filing_id, metric, value, unit, period_start, period_end, prior_value, prior_period_end,
    yoy_value, yoy_period_end, concept
  )
  select p_filing_id, m.metric, m.value, m.unit, m.period_start, m.period_end, m.prior_value, m.prior_period_end,
         m.yoy_value, m.yoy_period_end, m.concept
    from jsonb_to_recordset(coalesce(p_metrics, '[]'::jsonb)) as m(
      metric text, value numeric, unit text, period_start date, period_end date, prior_value numeric,
      prior_period_end date, yoy_value numeric, yoy_period_end date, concept text);

  v_score := public.compute_report_score(v_report);
  return jsonb_build_object(
    'report_id', v_report,
    'prior_report_id', v_prior,
    'report_score', v_score,
    'score_label', (select score_label from public.filing_reports where id = v_report));
end;
$$;

comment on function public.save_filing_report(uuid, jsonb, jsonb, jsonb, jsonb) is
  'Stores an analysed filing (report, items, metrics), links the prior period''s report and computes the Report Score, atomically.';

-- One failed attempt; the filing is given up on after p_max_attempts.
create or replace function public.record_filing_failure(p_filing_id uuid, p_error text, p_max_attempts integer default 3)
returns text
language sql
security definer
set search_path = ''
as $$
  update public.filings
     set attempts = attempts + 1,
         error    = left(p_error, 1000),
         status   = case when attempts + 1 >= greatest(p_max_attempts, 1) then 'failed' else status end
   where id = p_filing_id
  returning status;
$$;

-- 4. Report alerts ------------------------------------------------------------------

create or replace function public.report_alert_recipients(p_company_id uuid)
returns table (user_id uuid, token text)
language sql
stable
security invoker
set search_path = ''
as $$
  select distinct on (p.expo_push_token) p.id, p.expo_push_token
    from public.watchlists w
    join public.profiles p on p.id = w.user_id
   where w.company_id = p_company_id
     and p.report_alerts_enabled
     and p.expo_push_token is not null
   order by p.expo_push_token, p.id;
$$;

revoke execute on function public.analysis_scope_companies(integer, integer) from public, anon, authenticated;
revoke execute on function public.save_filing_report(uuid, jsonb, jsonb, jsonb, jsonb) from public, anon, authenticated;
revoke execute on function public.record_filing_failure(uuid, text, integer) from public, anon, authenticated;
revoke execute on function public.report_alert_recipients(uuid) from public, anon, authenticated;
grant execute on function public.analysis_scope_companies(integer, integer), public.save_filing_report(uuid, jsonb, jsonb, jsonb, jsonb),
  public.record_filing_failure(uuid, text, integer), public.report_alert_recipients(uuid) to service_role;

-- 5. Schedule -----------------------------------------------------------------------
-- Same Vault secrets as the Form 4 job; a no-op until they exist.

do $outer$
begin
  if not exists (select 1 from pg_extension where extname = 'pg_cron')
     or not exists (select 1 from pg_extension where extname = 'pg_net') then
    raise notice 'pg_cron / pg_net not installed; skipping job scheduling.';
    return;
  end if;

  perform cron.schedule(
    'insiderpulse-analyze-filings',
    '*/5 * * * *',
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
        body := jsonb_build_object('mode', 'auto'),
        timeout_milliseconds := 150000
      )
      where exists (select 1 from vault.decrypted_secrets where name = 'insiderpulse_project_url')
        and exists (select 1 from vault.decrypted_secrets where name = 'insiderpulse_ingest_secret');
    $job$
  );
  -- Created paused: the job spends API credit (or quota), so it is switched on by hand:
  --   select cron.alter_job((select jobid from cron.job where jobname = 'insiderpulse-analyze-filings'), active := true);
  perform cron.alter_job((select jobid from cron.job where jobname = 'insiderpulse-analyze-filings'), active := false);
exception
  when others then
    raise warning 'InsiderPulse job scheduling skipped: %', sqlerrm;
end;
$outer$;

notify pgrst, 'reload schema';
