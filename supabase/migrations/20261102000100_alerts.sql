-- =============================================================================
-- InsiderPulse — alerts: preferences, per-company mute, a log of every push
-- -----------------------------------------------------------------------------
-- Six alert kinds. Two already existed on profiles (whale buys market-wide,
-- filing reports for watched companies); four are new:
--
--   watched_buy        an officer or director bought a company you watch
--   cluster_buy        three or more insiders bought the same stock in 10 days
--   earnings_tomorrow  a company you watch reports next session
--   earnings_result    a company you watch just reported (beat / miss)
--
--   alert_preferences      one row per user: the four new switches, quiet hours,
--                          a daily cap and the user's time zone
--   watchlists.muted       watch a company without alerts from it
--   alert_log              every push sent, with a dedupe key per event, so the
--                          same event never fires twice and a Notifications tab
--                          can read it back later
--   claim_alerts()         the one gate every send goes through: it applies the
--                          dedupe key, quiet hours and the daily cap, writes the
--                          log row and returns the devices to actually message
--   alert_recipients()     who wants a given kind (and company)
--   cluster_buy_candidates(), earnings_tomorrow_candidates(),
--   earnings_results_to_alert()  what to alert about
-- =============================================================================

-- 1. Preferences ----------------------------------------------------------------------

create table if not exists public.alert_preferences (
  user_id           uuid        primary key references auth.users (id) on delete cascade,
  watched_buys      boolean     not null default true,
  earnings_tomorrow boolean     not null default true,
  earnings_results  boolean     not null default true,
  cluster_buys      boolean     not null default false,
  quiet_hours       boolean     not null default true,
  quiet_start       smallint    not null default 22,
  quiet_end         smallint    not null default 7,
  timezone          text        not null default 'America/New_York',
  daily_cap         smallint    not null default 10,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  constraint alert_preferences_quiet_start check (quiet_start between 0 and 23),
  constraint alert_preferences_quiet_end   check (quiet_end between 0 and 23),
  constraint alert_preferences_daily_cap   check (daily_cap between 1 and 50)
);

comment on table  public.alert_preferences is 'Per-user alert switches, quiet hours and daily cap (whale / filing switches live on profiles).';
comment on column public.alert_preferences.quiet_hours is 'When true, nothing is sent between quiet_start and quiet_end local time.';
comment on column public.alert_preferences.timezone    is 'IANA zone used for quiet hours and the daily cap, e.g. America/New_York.';

drop trigger if exists alert_preferences_set_updated_at on public.alert_preferences;
create trigger alert_preferences_set_updated_at
  before update on public.alert_preferences
  for each row execute function public.set_updated_at();

alter table public.alert_preferences enable row level security;
drop policy if exists "Users read their alert preferences" on public.alert_preferences;
create policy "Users read their alert preferences"
  on public.alert_preferences for select to authenticated using (user_id = (select auth.uid()));
drop policy if exists "Users create their alert preferences" on public.alert_preferences;
create policy "Users create their alert preferences"
  on public.alert_preferences for insert to authenticated with check (user_id = (select auth.uid()));
drop policy if exists "Users update their alert preferences" on public.alert_preferences;
create policy "Users update their alert preferences"
  on public.alert_preferences for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

revoke all on public.alert_preferences from anon;
grant select, insert, update on public.alert_preferences to authenticated;
grant all on public.alert_preferences to service_role;

alter table public.watchlists add column if not exists muted boolean not null default false;
comment on column public.watchlists.muted is 'Watch the company without receiving alerts about it.';

-- Users may flip only the mute flag on their own rows.
drop policy if exists "Users mute their own watchlist rows" on public.watchlists;
create policy "Users mute their own watchlist rows"
  on public.watchlists for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
grant update (muted) on public.watchlists to authenticated;

-- 2. Log ------------------------------------------------------------------------------

create table if not exists public.alert_log (
  id          bigint      generated always as identity primary key,
  user_id     uuid        not null references auth.users (id) on delete cascade,
  company_id  uuid        references public.companies (id) on delete set null,
  kind        text        not null,
  dedupe_key  text        not null,
  title       text        not null,
  body        text        not null,
  data        jsonb       not null default '{}'::jsonb,
  sent_at     timestamptz not null default now(),
  constraint alert_log_kind check (kind in (
    'whale', 'watched_buy', 'cluster_buy', 'earnings_tomorrow', 'earnings_result', 'filing_report', 'test')),
  constraint alert_log_user_event unique (user_id, dedupe_key)
);

comment on table  public.alert_log is 'Every push notification sent, one row per user and event.';
comment on column public.alert_log.dedupe_key is 'Identifies the event (e.g. accession:0001234-26-000001); unique per user.';

create index if not exists alert_log_user_sent_idx on public.alert_log (user_id, sent_at desc);

alter table public.alert_log enable row level security;
drop policy if exists "Users read their alerts" on public.alert_log;
create policy "Users read their alerts"
  on public.alert_log for select to authenticated using (user_id = (select auth.uid()));

revoke all on public.alert_log from anon, authenticated;
grant select on public.alert_log to authenticated;
grant all on public.alert_log to service_role;

-- 3. The app's view of its settings -----------------------------------------------------

/** All six switches plus quiet hours and cap as one object; creates the row on first read. */
create or replace function public.get_alert_preferences()
returns jsonb
language plpgsql
volatile
security invoker
set search_path = ''
as $$
declare
  result jsonb;
begin
  insert into public.alert_preferences (user_id) values (auth.uid()) on conflict (user_id) do nothing;
  select jsonb_build_object(
           'whale_alerts',      p.whale_alerts_enabled,
           'filing_reports',    p.report_alerts_enabled,
           'watched_buys',      a.watched_buys,
           'earnings_tomorrow', a.earnings_tomorrow,
           'earnings_results',  a.earnings_results,
           'cluster_buys',      a.cluster_buys,
           'quiet_hours',       a.quiet_hours,
           'quiet_start',       a.quiet_start,
           'quiet_end',         a.quiet_end,
           'timezone',          a.timezone,
           'daily_cap',         a.daily_cap)
    into result
    from public.profiles p
    join public.alert_preferences a on a.user_id = p.id
   where p.id = auth.uid();
  return result;
end;
$$;

/** Updates whichever keys are present; returns the new settings. */
create or replace function public.set_alert_preferences(p jsonb)
returns jsonb
language plpgsql
volatile
security invoker
set search_path = ''
as $$
declare
  tz text := p ->> 'timezone';
begin
  if p is null or jsonb_typeof(p) <> 'object' then
    raise exception 'settings must be a JSON object' using errcode = '22023';
  end if;
  if tz is not null then
    -- Raises invalid_parameter_value for an unknown zone.
    perform now() at time zone tz;
  end if;

  insert into public.alert_preferences (user_id) values (auth.uid()) on conflict (user_id) do nothing;

  update public.profiles
     set whale_alerts_enabled  = coalesce((p ->> 'whale_alerts')::boolean,   whale_alerts_enabled),
         report_alerts_enabled = coalesce((p ->> 'filing_reports')::boolean, report_alerts_enabled)
   where id = auth.uid();

  update public.alert_preferences
     set watched_buys      = coalesce((p ->> 'watched_buys')::boolean,      watched_buys),
         earnings_tomorrow = coalesce((p ->> 'earnings_tomorrow')::boolean, earnings_tomorrow),
         earnings_results  = coalesce((p ->> 'earnings_results')::boolean,  earnings_results),
         cluster_buys      = coalesce((p ->> 'cluster_buys')::boolean,      cluster_buys),
         quiet_hours       = coalesce((p ->> 'quiet_hours')::boolean,       quiet_hours),
         quiet_start       = coalesce((p ->> 'quiet_start')::smallint,      quiet_start),
         quiet_end         = coalesce((p ->> 'quiet_end')::smallint,        quiet_end),
         timezone          = coalesce(tz,                                   timezone),
         daily_cap         = coalesce((p ->> 'daily_cap')::smallint,        daily_cap)
   where user_id = auth.uid();

  return public.get_alert_preferences();
end;
$$;

/** Mute or unmute one watched company. */
create or replace function public.set_watchlist_muted(p_watchlist_id uuid, p_muted boolean)
returns void
language sql
volatile
security invoker
set search_path = ''
as $$
  update public.watchlists set muted = p_muted where id = p_watchlist_id and user_id = auth.uid();
$$;

revoke execute on function public.get_alert_preferences(), public.set_alert_preferences(jsonb),
  public.set_watchlist_muted(uuid, boolean) from public, anon;
grant execute on function public.get_alert_preferences(), public.set_alert_preferences(jsonb),
  public.set_watchlist_muted(uuid, boolean) to authenticated, service_role;

-- 4. Who gets what --------------------------------------------------------------------

/**
 * Devices that want an alert of this kind. Market-wide kinds ignore p_company_id;
 * watched kinds need it and honour the per-company mute. Users without a
 * preferences row get the defaults (watched kinds on, cluster buys off).
 */
create or replace function public.alert_recipients(p_kind text, p_company_id uuid default null)
returns table (user_id uuid, token text)
language sql
stable
security invoker
set search_path = ''
as $$
  select distinct on (p.expo_push_token) p.id, p.expo_push_token
    from public.profiles p
    left join public.alert_preferences a on a.user_id = p.id
   where p.expo_push_token is not null
     and case p_kind
           when 'whale'       then p.whale_alerts_enabled
           when 'cluster_buy' then coalesce(a.cluster_buys, false)
           when 'test'        then true
           else p_company_id is not null
                and exists (select 1 from public.watchlists w
                             where w.user_id = p.id and w.company_id = p_company_id and not w.muted)
                and case p_kind
                      when 'watched_buy'       then coalesce(a.watched_buys, true)
                      when 'earnings_tomorrow' then coalesce(a.earnings_tomorrow, true)
                      when 'earnings_result'   then coalesce(a.earnings_results, true)
                      when 'filing_report'     then p.report_alerts_enabled
                      else false
                    end
         end
   order by p.expo_push_token, p.id;
$$;

/** True when the user's local time is inside their quiet window. */
create or replace function public.in_quiet_hours(p_prefs public.alert_preferences, p_at timestamptz default now())
returns boolean
language sql
immutable
set search_path = ''
as $$
  select p_prefs.quiet_hours
     and case when p_prefs.quiet_start = p_prefs.quiet_end then false
              when p_prefs.quiet_start < p_prefs.quiet_end
                then extract(hour from p_at at time zone p_prefs.timezone) >= p_prefs.quiet_start
                 and extract(hour from p_at at time zone p_prefs.timezone) <  p_prefs.quiet_end
              else extract(hour from p_at at time zone p_prefs.timezone) >= p_prefs.quiet_start
                or extract(hour from p_at at time zone p_prefs.timezone) <  p_prefs.quiet_end
         end;
$$;

/**
 * The gate every push goes through. For each candidate device it skips the
 * event if that user already got it (dedupe key), if they are in quiet hours,
 * or if they hit their daily cap; otherwise it writes the log row and returns
 * the device. Writing before sending means a crash can only lose a push,
 * never double it. Test alerts bypass quiet hours and the cap.
 *
 *   p_recipients: [{"user_id": "...", "token": "ExponentPushToken[...]"}]
 */
create or replace function public.claim_alerts(
  p_kind       text,
  p_dedupe_key text,
  p_company_id uuid,
  p_title      text,
  p_body       text,
  p_data       jsonb,
  p_recipients jsonb
)
returns table (user_id uuid, token text)
language plpgsql
volatile
security invoker
set search_path = ''
as $$
#variable_conflict use_column
declare
  r        record;
  prefs    public.alert_preferences;
  sent     integer;
  inserted bigint;
begin
  for r in
    select (e ->> 'user_id')::uuid as uid, e ->> 'token' as tok
      from jsonb_array_elements(coalesce(p_recipients, '[]'::jsonb)) e
     where e ->> 'user_id' is not null and e ->> 'token' is not null
  loop
    select * into prefs from public.alert_preferences a where a.user_id = r.uid;
    if not found then
      prefs := row(r.uid, true, true, true, false, true, 22, 7, 'America/New_York', 10, now(), now())::public.alert_preferences;
    end if;

    if p_kind <> 'test' then
      if public.in_quiet_hours(prefs) then continue; end if;
      select count(*) into sent
        from public.alert_log l
       where l.user_id = r.uid
         and l.kind <> 'test'
         and (l.sent_at at time zone prefs.timezone)::date = (now() at time zone prefs.timezone)::date;
      if sent >= prefs.daily_cap then continue; end if;
    end if;

    insert into public.alert_log (user_id, company_id, kind, dedupe_key, title, body, data)
    values (r.uid, p_company_id, p_kind, p_dedupe_key, p_title, p_body, coalesce(p_data, '{}'::jsonb))
    on conflict (user_id, dedupe_key) do nothing
    returning id into inserted;
    if inserted is null then continue; end if;

    claim_alerts.user_id := r.uid;
    claim_alerts.token := r.tok;
    return next;
  end loop;
end;
$$;

-- 5. What to alert about ------------------------------------------------------------

/** Companies among p_company_ids where p_min+ different insiders bought in the last p_days days. */
create or replace function public.cluster_buy_candidates(p_company_ids uuid[], p_days integer default 10, p_min integer default 3)
returns table (
  company_id       uuid,
  ticker           text,
  company_name     text,
  insiders         integer,
  total_value      numeric,
  latest_accession text
)
language sql
stable
security invoker
set search_path = ''
as $$
  select t.company_id, c.ticker, c.company_name,
         count(distinct coalesce(t.insider_cik, lower(t.reporting_owner_name)))::integer,
         sum(t.total_value),
         (array_agg(t.accession_number order by t.filing_date desc))[1]
    from public.insider_transactions t
    join public.companies c on c.id = t.company_id
   where t.company_id = any (p_company_ids)
     and t.signal_direction = 1
     and t.filing_date >= now() - make_interval(days => greatest(p_days, 1))
   group by t.company_id, c.ticker, c.company_name
  having count(distinct coalesce(t.insider_cik, lower(t.reporting_owner_name))) >= greatest(p_min, 2);
$$;

/** Watched companies reporting on p_day, with insider buying in the 30 days before. */
create or replace function public.earnings_tomorrow_candidates(p_day date)
returns table (
  company_id       uuid,
  ticker           text,
  company_name     text,
  hour             text,
  eps_estimate     numeric,
  insider_buys_30d integer
)
language sql
stable
security invoker
set search_path = ''
as $$
  select c.id, c.ticker, c.company_name, e.hour, e.eps_estimate,
         (select count(*) from public.insider_transactions t
           where t.company_id = c.id and t.signal_direction = 1
             and t.transaction_date >= p_day - 30 and t.transaction_date <= p_day)::integer
    from public.earnings_events e
    join public.companies c on c.id = e.company_id
   where e.report_date = p_day
     and exists (select 1 from public.watchlists w where w.company_id = c.id and not w.muted)
   order by c.market_cap desc nulls last;
$$;

/** Watched companies whose results landed since p_since (the hourly job sends these once per quarter). */
create or replace function public.earnings_results_to_alert(p_since timestamptz)
returns table (
  company_id       uuid,
  ticker           text,
  company_name     text,
  fiscal_year      smallint,
  fiscal_quarter   smallint,
  report_date      date,
  eps_actual       numeric,
  eps_estimate     numeric,
  eps_surprise_pct numeric
)
language sql
stable
security invoker
set search_path = ''
as $$
  select c.id, c.ticker, c.company_name, e.fiscal_year, e.fiscal_quarter, e.report_date,
         e.eps_actual, e.eps_estimate, e.eps_surprise_pct
    from public.earnings_events e
    join public.companies c on c.id = e.company_id
   where e.eps_actual is not null
     and e.updated_at >= p_since
     and e.report_date between current_date - 5 and current_date + 1
     and exists (select 1 from public.watchlists w where w.company_id = c.id and not w.muted)
   order by e.report_date desc, c.market_cap desc nulls last;
$$;

revoke execute on function
  public.alert_recipients(text, uuid),
  public.in_quiet_hours(public.alert_preferences, timestamptz),
  public.claim_alerts(text, text, uuid, text, text, jsonb, jsonb),
  public.cluster_buy_candidates(uuid[], integer, integer),
  public.earnings_tomorrow_candidates(date),
  public.earnings_results_to_alert(timestamptz)
  from public, anon, authenticated;
grant execute on function
  public.alert_recipients(text, uuid),
  public.in_quiet_hours(public.alert_preferences, timestamptz),
  public.claim_alerts(text, text, uuid, text, text, jsonb, jsonb),
  public.cluster_buy_candidates(uuid[], integer, integer),
  public.earnings_tomorrow_candidates(date),
  public.earnings_results_to_alert(timestamptz)
  to service_role;

-- 6. Schedule: "reports tomorrow", evenings before a session ---------------------------
do $$
begin
  if not exists (select 1 from pg_extension where extname = 'pg_cron')
     or not exists (select 1 from pg_extension where extname = 'pg_net') then
    raise notice 'pg_cron / pg_net not installed; skipping job scheduling.';
    return;
  end if;

  -- Sunday to Thursday 21:45 UTC (5:45pm EDT / 4:45pm EST), the evening before a session.
  perform cron.schedule(
    'insiderpulse-earnings-tomorrow',
    '45 21 * * 0-4',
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
        body := jsonb_build_object('mode', 'earnings-tomorrow'),
        timeout_milliseconds := 150000
      )
      where exists (select 1 from vault.decrypted_secrets where name = 'insiderpulse_project_url')
        and exists (select 1 from vault.decrypted_secrets where name = 'insiderpulse_ingest_secret');
    $job$
  );
  -- Created paused; switch on by hand:
  --   select cron.alter_job((select jobid from cron.job where jobname = 'insiderpulse-earnings-tomorrow'), active := true);
  perform cron.alter_job((select jobid from cron.job where jobname = 'insiderpulse-earnings-tomorrow'), active := false);
exception
  when others then
    raise notice 'Scheduling skipped: %', sqlerrm;
end
$$;
