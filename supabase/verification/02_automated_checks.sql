-- =============================================================================
-- InsiderPulse — automated database checks
-- -----------------------------------------------------------------------------
-- Run with psql (ON_ERROR_STOP=1), e.g. via scripts/verify-db.sh — it uses the
-- psql \ir meta-command. Any failed assertion raises an exception. Everything runs inside a transaction that is
-- rolled back, so no data is left behind.
-- =============================================================================

begin;

-- 1. Role multipliers ---------------------------------------------------------
do $$
declare
  c record;
begin
  for c in
    select * from (values
      ('Chief Executive Officer',               1.5),
      ('President and CEO',                     1.5),
      ('Co-CEO',                                1.5),
      ('Chief Financial Officer & Treasurer',   1.5),
      ('EVP and CFO',                           1.5),
      ('Principal Financial Officer',           1.5),
      ('Chairman & Chief Executive Officer',    1.5),
      ('Director',                              1.0),
      ('Chairman of the Board',                 1.0),
      ('Executive Chair',                       1.0),
      ('President, Director',                   1.0),
      ('10% Owner',                             0.7),
      ('10 percent owner',                      0.7),
      ('Chief Operating Officer',               0.7),
      ('EVP, General Counsel',                  0.7),
      ('SVP, Worldwide Sales',                  0.7),
      ('Senior Vice President, Retail',         0.7),
      ('Principal Accounting Officer',          0.7),
      ('Head of Retail, Officer',               0.7),
      ('Member of 13(d) group',                 0.5),
      ('',                                      0.5),
      (null,                                    0.5)
    ) as t(title, expected)
  loop
    if public.wisi_role_multiplier(c.title) <> c.expected then
      raise exception 'wisi_role_multiplier(%) = %, expected %',
        c.title, public.wisi_role_multiplier(c.title), c.expected;
    end if;
  end loop;
  raise notice 'OK  role multipliers';
end;
$$;

-- 2. Directional factors ------------------------------------------------------
do $$
begin
  assert public.wisi_direction_factor('P') = 1,  'P should be +1';
  assert public.wisi_direction_factor('p') = 1,  'p should be +1';
  assert public.wisi_direction_factor('S') = -1, 'S should be -1';
  assert public.wisi_direction_factor('A') = 0,  'A should be 0';
  assert public.wisi_direction_factor('M') = 0,  'M should be 0';
  assert public.wisi_direction_factor('G') = 0,  'G should be 0';
  assert public.wisi_direction_factor('F') = 0,  'F should be 0';
  assert public.wisi_direction_factor(null) = 0, 'null should be 0';
  raise notice 'OK  direction factors';
end;
$$;

-- 3. Gauge mapping ------------------------------------------------------------
do $$
begin
  assert public.wisi_sentiment_index(0) = 50,         'WISI 0 -> 50';
  assert public.wisi_sentiment_index(null) = 50,      'WISI null -> 50';
  assert public.wisi_sentiment_index(1) = 100,        'huge positive -> 100';
  assert public.wisi_sentiment_index(-1) = 0,         'huge negative -> 0';
  assert public.wisi_sentiment_index(0.001) = 73.1,   '10 bps -> 73.1';
  assert public.wisi_sentiment_index(-0.001) = 26.9,  '-10 bps -> 26.9';
  assert public.wisi_sentiment_label(0) = 'Neutral',  '0 is Neutral';
  assert public.wisi_sentiment_label(0.0005) = 'Bullish',  '+5 bps is Bullish';
  assert public.wisi_sentiment_label(-0.0005) = 'Bearish', '-5 bps is Bearish';
  assert public.wisi_sentiment_label(0.0003) = 'Neutral',  '+3 bps is Neutral';
  assert public.wisi_sentiment_label(-0.0003) = 'Neutral', '-3 bps is Neutral';
  raise notice 'OK  gauge mapping';
end;
$$;

-- 4. Trigger audit (playbook step 1) -----------------------------------------
\ir 01_wisi_trigger_audit.sql

do $$
declare
  failures integer;
  steps    integer;
begin
  select count(*) filter (where not passed), count(*)
    into failures, steps
    from pg_temp.insiderpulse_trigger_audit();
  if steps <> 7 or failures <> 0 then
    raise exception 'Trigger audit failed: % of % steps failed', failures, steps;
  end if;
  raise notice 'OK  trigger audit (% steps)', steps;
end;
$$;

-- 5. Chart RPC ----------------------------------------------------------------
do $$
declare
  v_company uuid;
  r record;
  n integer := 0;
begin
  insert into public.companies (ticker, cik, company_name, market_cap)
  values ('ZZCHART', '9999999998', 'Chart Test Co.', 5000000000)
  returning id into v_company;

  insert into public.insider_transactions
    (company_id, accession_number, filing_date, transaction_date,
     reporting_owner_name, owner_title, transaction_code, shares, price_per_share,
     is_10b5_1, parser_version)
  values
    (v_company, '9999999998-26-000001', now(), current_date, 'A', 'CEO',      'P', 1000, 10, false, 2),
    (v_company, '9999999998-26-000002', now(), current_date, 'B', 'Director', 'S', 500,  20, false, 2),
    (v_company, '9999999998-26-000003', now(), current_date, 'C', 'Director', 'A', 999,  0,  false, 2),
    (v_company, '9999999998-26-000004', now(), (date_trunc('month', current_date) - interval '2 months')::date,
     'D', 'CFO', 'P', 100, 30, false, 2),
    (v_company, '9999999998-26-000005', now(), current_date, 'E', 'CFO',      'S', 100,  50, true,  2),
    -- the total typed into the price field: flagged, and kept out of every series
    (v_company, '9999999998-26-000006', now(), current_date, 'F', '10% Owner', 'S', 1000000, 50000, false, 2);

  for r in select * from public.get_insider_activity(v_company, 12) loop
    n := n + 1;
    if r.period_start = date_trunc('month', current_date)::date then
      assert r.buy_value = 10000 and r.sell_value = 10000 and r.buy_count = 1 and r.sell_count = 1
             and r.routine_sell_value = 5000 and r.routine_sell_count = 1,
        format('current month totals wrong: %s', row_to_json(r));
    elsif r.period_start = (date_trunc('month', current_date) - interval '2 months')::date then
      assert r.buy_value = 3000 and r.sell_value = 0, format('two-months-ago totals wrong: %s', row_to_json(r));
    else
      assert r.buy_value = 0 and r.sell_value = 0, format('empty month not zero: %s', row_to_json(r));
    end if;
  end loop;
  assert n = 12, format('expected 12 months, got %s', n);
  raise notice 'OK  get_insider_activity';
end;
$$;

-- 6. Row Level Security -------------------------------------------------------
do $$
declare
  alice   uuid := gen_random_uuid();
  bob     uuid := gen_random_uuid();
  company uuid;
  n       integer;
begin
  insert into auth.users (id, email) values (alice, 'alice@example.com'), (bob, 'bob@example.com');
  select id into company from public.companies order by ticker limit 1;
  if company is null then
    insert into public.companies (ticker, cik, company_name) values ('ZZRLS', '9999999997', 'RLS Co.')
    returning id into company;
  end if;

  -- Profiles are created automatically for new auth users.
  select count(*) into n from public.profiles where id in (alice, bob);
  assert n = 2, 'handle_new_user trigger did not create profiles';

  -- Alice (authenticated) manages her own watchlist.
  perform set_config('request.jwt.claims', json_build_object('sub', alice, 'role', 'authenticated')::text, true);
  set local role authenticated;

  insert into public.watchlists (company_id) values (company);  -- user_id defaults to auth.uid()
  select count(*) into n from public.watchlists;
  assert n = 1, 'alice should see exactly her own watchlist row';

  begin
    insert into public.watchlists (user_id, company_id) values (bob, company);
    raise exception 'alice inserted a row for bob';
  exception when insufficient_privilege then null;
  end;

  begin
    update public.sentiment_scores set wisi_score = 42;
    raise exception 'authenticated user updated sentiment_scores';
  exception when insufficient_privilege then null;
  end;

  begin
    insert into public.companies (ticker, cik, company_name) values ('HACK', '0000000001', 'Hack');
    raise exception 'authenticated user inserted a company';
  exception when insufficient_privilege then null;
  end;

  update public.profiles set whale_alerts_enabled = false where id = bob;
  get diagnostics n = row_count;
  assert n = 0, 'alice updated bob''s profile';

  update public.profiles
     set expo_push_token = 'ExponentPushToken[abc123]', push_platform = 'ios'
   where id = alice;
  get diagnostics n = row_count;
  assert n = 1, 'alice could not update her own profile';

  select count(*) into n from public.profiles;
  assert n = 1, 'alice should only see her own profile';

  reset role;

  -- Bob cannot see or delete Alice's watchlist.
  perform set_config('request.jwt.claims', json_build_object('sub', bob, 'role', 'authenticated')::text, true);
  set local role authenticated;
  select count(*) into n from public.watchlists;
  assert n = 0, 'bob can see alice''s watchlist';
  delete from public.watchlists;
  get diagnostics n = row_count;
  assert n = 0, 'bob deleted alice''s watchlist';
  reset role;

  -- Anonymous visitors can read market data but nothing private.
  perform set_config('request.jwt.claims', '', true);
  set local role anon;
  select count(*) into n from public.companies;
  assert n > 0, 'anon cannot read companies';
  perform 1 from public.sentiment_scores limit 1;
  perform 1 from public.insider_transactions limit 1;
  begin
    perform 1 from public.watchlists limit 1;
    raise exception 'anon read watchlists';
  exception when insufficient_privilege then null;
  end;
  begin
    perform 1 from public.profiles limit 1;
    raise exception 'anon read profiles';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.recalculate_wisi_score(company);
    raise exception 'anon executed recalculate_wisi_score';
  exception when insufficient_privilege then null;
  end;
  begin
    perform 1 from public.processed_filings limit 1;
    raise exception 'anon read processed_filings';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.claim_ingestion_lease('sec', 'anon', 60);
    raise exception 'anon claimed the ingestion lease';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.ensure_companies('[]'::jsonb);
    raise exception 'anon executed ensure_companies';
  exception when insufficient_privilege then null;
  end;
  perform 1 from public.company_signal_breakdown(company);
  perform 1 from public.company_signal(company);
  reset role;

  -- Alice's watchlist row really exists (checked as the table owner).
  select count(*) into n from public.watchlists where user_id = alice;
  assert n = 1, 'alice''s watchlist row missing';

  raise notice 'OK  row level security';
end;
$$;

-- 7. Constraints --------------------------------------------------------------
do $$
begin
  begin
    insert into public.companies (ticker, cik, company_name) values ('lower', '0000000002', 'Bad ticker');
    raise exception 'lower-case ticker accepted';
  exception when check_violation then null;
  end;
  begin
    insert into public.companies (ticker, cik, company_name) values ('BADCIK', '12345', 'Bad CIK');
    raise exception 'unpadded CIK accepted';
  exception when check_violation then null;
  end;
  begin
    insert into public.profiles (id, expo_push_token)
    select id, 'not-a-token' from auth.users limit 1
    on conflict (id) do update set expo_push_token = excluded.expo_push_token;
    raise exception 'invalid push token accepted';
  exception when check_violation then null;
  end;
  raise notice 'OK  constraints';
end;
$$;

-- 8. Insider Signal -------------------------------------------------------------
do $$
declare
  v_company uuid;
  v_quiet   uuid;
  v_sellers uuid;
  s         record;
  b         record;
  total     numeric;
begin
  insert into public.companies (ticker, cik, company_name) values ('ZZSIG', '9999999990', 'Signal Co.')
  returning id into v_company;

  insert into public.insider_transactions
    (company_id, accession_number, filing_date, transaction_date, reporting_owner_name, insider_cik,
     owner_title, transaction_code, shares, price_per_share, post_transaction_shares,
     is_10b5_1, is_sell_to_cover, parser_version)
  values
    -- CEO buys $1M, growing the holding 50%: 6 x 1.5 x 2.5 x 1.4 = +31.5
    (v_company, '9999999990-26-000001', now(), current_date - 5,   'Alice',  '0000000101', 'Chief Executive Officer', 'P', 10000, 100, 30000, false, false, 2),
    -- Director buys $100k 40 days ago (x0.7 = $70k): 6 x 1.0 x 1.35 x 1.0 = +8.1
    (v_company, '9999999990-26-000002', now(), current_date - 40,  'Bob',    '0000000102', 'Director',                'P', 1000,  100, null,  false, false, 2),
    -- 10b5-1 plan sale and a sell-to-cover sale: ignored
    (v_company, '9999999990-26-000003', now(), current_date - 3,   'Carol',  '0000000103', 'CFO',                     'S', 5000,  100, 1000,  true,  false, 2),
    (v_company, '9999999990-26-000004', now(), current_date - 3,   'Dan',    '0000000104', 'EVP',                     'S', 5000,  100, 1000,  false, true,  2),
    -- SVP sells $200k = 5% of the holding: -3 x 0.7 x 1.80 x 1.0 = -3.8
    (v_company, '9999999990-26-000005', now(), current_date - 10,  'Eve',    '0000000105', 'SVP, Sales',              'S', 2000,  100, 38000, false, false, 2),
    -- too small, too old, not open-market, parsed by v1: ignored
    (v_company, '9999999990-26-000006', now(), current_date - 1,   'Frank',  '0000000106', 'Director',                'P', 50,    100, null,  false, false, 2),
    (v_company, '9999999990-26-000007', now(), current_date - 100, 'George', '0000000107', 'Director',                'P', 5000,  100, null,  false, false, 2),
    (v_company, '9999999990-26-000008', now(), current_date - 2,   'Alice',  '0000000101', 'Chief Executive Officer', 'A', 9999,  0,   null,  false, false, 2),
    (v_company, '9999999990-26-000009', now(), current_date - 2,   'Hank',   '0000000108', 'Director',                'P', 9999,  100, null,  false, false, 1);

  -- Generated columns.
  assert (select signal_direction from public.insider_transactions where accession_number = '9999999990-26-000001') = 1,  'discretionary buy should be +1';
  assert (select signal_direction from public.insider_transactions where accession_number = '9999999990-26-000003') = 0,  '10b5-1 sale should be 0';
  assert (select signal_direction from public.insider_transactions where accession_number = '9999999990-26-000004') = 0,  'sell-to-cover should be 0';
  assert (select signal_direction from public.insider_transactions where accession_number = '9999999990-26-000005') = -1, 'discretionary sale should be -1';
  assert (select signal_direction from public.insider_transactions where accession_number = '9999999990-26-000009') = 0,  'v1 rows never count';
  assert (select stake_change_pct from public.insider_transactions where accession_number = '9999999990-26-000001') = 50, 'buy stake change';
  assert (select stake_change_pct from public.insider_transactions where accession_number = '9999999990-26-000005') = 5,  'sell stake change';

  -- Breakdown: Alice +31.5, Bob +8.1, Eve -3.8.
  total := 0;
  for b in select * from public.company_signal_breakdown(v_company) loop
    total := total + b.points;
    if b.insider_name = 'Alice' then
      assert b.points = 31.5 and b.role_weight = 1.5 and b.size_factor = 2.5 and b.conviction = 1.4 and b.trade_count = 1,
        format('Alice wrong: %s', row_to_json(b));
    elsif b.insider_name = 'Bob' then
      assert b.points = 8.1 and b.size_factor = 1.35 and b.weighted_value = 70000, format('Bob wrong: %s', row_to_json(b));
    elsif b.insider_name = 'Eve' then
      assert b.points = -3.8 and b.direction = -1 and b.conviction = 1.0, format('Eve wrong: %s', row_to_json(b));
    else
      raise exception 'unexpected insider in breakdown: %', row_to_json(b);
    end if;
  end loop;
  assert total = 35.8, format('breakdown total %s', total);

  -- Score = 50 + 35.8 + cluster (+4 for the second buyer) = 89.8, stored by the trigger.
  select * into s from public.company_signal(v_company);
  assert s.score = 89.8 and s.label = 'Strong buying' and s.buyers = 2 and s.sellers = 1
         and s.cluster_points = 4 and s.buy_value = 1100000 and s.sell_value = 200000,
    format('company_signal wrong: %s', row_to_json(s));
  select * into s from public.sentiment_scores where company_id = v_company;
  assert s.signal_score = 89.8 and s.signal_label = 'Strong buying' and s.signal_buyers = 2
         and s.signal_last_trade_date = current_date - 5,
    format('sentiment_scores not updated: %s', row_to_json(s));

  -- Only routine trades: no signal.
  insert into public.companies (ticker, cik, company_name) values ('ZZQUIET', '9999999991', 'Quiet Co.')
  returning id into v_quiet;
  insert into public.insider_transactions
    (company_id, accession_number, filing_date, transaction_date, reporting_owner_name, owner_title,
     transaction_code, shares, price_per_share, is_10b5_1, parser_version)
  values (v_quiet, '9999999991-26-000001', now(), current_date, 'Zed', 'CEO', 'S', 100000, 100, true, 2);
  select * into s from public.sentiment_scores where company_id = v_quiet;
  assert s.signal_score = 50 and s.signal_label = 'No signal', format('quiet company: %s', row_to_json(s));
  assert s.sell_count = 1, 'the spec WISI still counts the plan sale';

  -- Three officers each dumping $1M: 3 x -5.3 - 4 (cluster) = 30.1, Selling.
  insert into public.companies (ticker, cik, company_name) values ('ZZSELL', '9999999992', 'Sell Co.')
  returning id into v_sellers;
  insert into public.insider_transactions
    (company_id, accession_number, filing_date, transaction_date, reporting_owner_name, insider_cik, owner_title,
     transaction_code, shares, price_per_share, parser_version)
  select v_sellers, format('9999999992-26-00000%s', i), now(), current_date, 'Seller ' || i, format('000000020%s', i),
         'EVP', 'S', 10000 + i, 100, 2
    from generate_series(1, 3) as i;
  select * into s from public.company_signal(v_sellers);
  assert s.score = 30.1 and s.label = 'Selling' and s.sellers = 3 and s.cluster_points = -4,
    format('selling company: %s', row_to_json(s));

  -- A fund and its general partner reporting the same $2M purchase count once.
  insert into public.insider_transactions
    (company_id, accession_number, filing_date, transaction_date, reporting_owner_name, insider_cik, owner_title,
     transaction_code, shares, price_per_share, parser_version)
  values
    (v_quiet, '9999999991-26-000002', now(), current_date, 'Fund LP',      '0000000301', '10% Owner',           'P', 20000, 100, 2),
    (v_quiet, '9999999991-26-000003', now(), current_date, 'Fund GP LLC',  '0000000302', '10% Owner',           'P', 20000, 100, 2),
    (v_quiet, '9999999991-26-000004', now(), current_date, 'Jane Partner', '0000000303', 'Director, 10% Owner', 'P', 20000, 100, 2);
  select * into s from public.company_signal(v_quiet);
  assert s.buyers = 1 and s.buy_value = 2000000 and s.cluster_points = 0,
    format('group filing counted more than once: %s', row_to_json(s));
  assert (select insider_name from public.company_signal_breakdown(v_quiet)) = 'Jane Partner',
    'the highest-weighted group member should represent the trade';

  -- Labels and size factor edges.
  assert public.signal_label(50, 0) = 'No signal' and public.signal_label(75, 1) = 'Strong buying'
     and public.signal_label(58, 1) = 'Buying' and public.signal_label(57.9, 1) = 'Neutral'
     and public.signal_label(42, 1) = 'Selling' and public.signal_label(25, 1) = 'Strong selling', 'labels';
  assert public.signal_size_factor(10000) = 0.5 and public.signal_size_factor(1000000) = 2.5
     and public.signal_size_factor(1e12) = 4 and public.signal_size_factor(100) = 0, 'size factor';
  raise notice 'OK  insider signal';
end;
$$;

-- 9. Market-wide ingestion helpers ---------------------------------------------
do $$
declare
  n      integer;
  v_ids  text[];
  sig    record;
begin
  insert into public.companies (ticker, cik, company_name) values ('ZZOLD', '9999999980', 'Existing Co.');

  select array_agg(e.ticker order by e.ticker) into v_ids
    from public.ensure_companies(jsonb_build_array(
      jsonb_build_object('cik', '9999999980', 'ticker', 'ZZRENAMED', 'company_name', 'Existing Co.'),  -- known CIK
      jsonb_build_object('cik', '9999999981', 'ticker', 'ZZNEW',     'company_name', 'New Co.'),
      jsonb_build_object('cik', '9999999981', 'ticker', 'ZZNEW',     'company_name', 'New Co. again'),
      jsonb_build_object('cik', '9999999982', 'ticker', 'ZZOLD',     'company_name', 'Ticker clash'),  -- ticker taken
      jsonb_build_object('cik', '9999999983', 'ticker', 'bad ticker','company_name', 'Invalid')
    )) as e;
  assert v_ids = array['ZZNEW', 'ZZOLD'], format('ensure_companies returned %s', v_ids);
  assert (select count(*) from public.sentiment_scores s join public.companies c on c.id = s.company_id
           where c.cik = '9999999981') = 1, 'new company has no score row';

  insert into public.processed_filings (accession_number, status, parser_version)
  values ('9999999981-26-000001', 'stored', 2), ('9999999981-26-000002', 'no_ticker', 1);
  select array_agg(u.accession_number order by u.accession_number) into v_ids
    from public.filter_unprocessed_filings(
      array['9999999981-26-000001', '9999999981-26-000002', '9999999981-26-000003', '9999999981-26-000003'], 2::smallint) u;
  assert v_ids = array['9999999981-26-000002', '9999999981-26-000003'], format('unprocessed: %s', v_ids);

  assert public.claim_ingestion_lease('test', 'run-a', 60), 'first claim';
  assert not public.claim_ingestion_lease('test', 'run-b', 60), 'second holder must wait';
  assert public.claim_ingestion_lease('test', 'run-a', 60), 'holder can extend';
  perform public.release_ingestion_lease('test', 'run-a');
  assert public.claim_ingestion_lease('test', 'run-b', 60), 'claim after release';
  update public.ingestion_lease set expires_at = now() - interval '1 second' where name = 'test';
  assert public.claim_ingestion_lease('test', 'run-c', 60), 'claim after expiry';

  -- Parser v3 re-checks v2 discretionary sales (Eve) for option exercises; other v2 rows are final.
  select count(*) into n from public.reparse_candidates(1000, 3::smallint) r where r.accession_number = '9999999990-26-000005';
  assert n = 1, 'v2 discretionary sale should be re-parsed by v3';
  select count(*) into n from public.reparse_candidates(1000, 3::smallint) r where r.accession_number = '9999999990-26-000001';
  assert n = 0, 'v2 buys do not need re-parsing';
  update public.insider_transactions set is_option_sale = true, parser_version = 3 where accession_number = '9999999990-26-000005';
  assert (select signal_direction from public.insider_transactions where accession_number = '9999999990-26-000005') = 0,
    'an exercise-and-sell sale is routine';
  select * into sig from public.company_signal((select id from public.companies where ticker = 'ZZSIG'));
  assert sig.sellers = 0 and sig.score = 93.6, format('option sale still counted: %s', row_to_json(sig));

  -- Hank's v1 row (ZZSIG) needs re-parsing until a v2 run has processed it.
  select count(*) into n from public.reparse_candidates(1000, 2::smallint) r where r.accession_number = '9999999990-26-000009';
  assert n = 1, 'v1 row should be a reparse candidate';
  insert into public.processed_filings (accession_number, status, parser_version) values ('9999999990-26-000009', 'missing', 2);
  select count(*) into n from public.reparse_candidates(1000, 2::smallint) r where r.accession_number = '9999999990-26-000009';
  assert n = 0, 'processed v1 row should not be retried';

  select count(*) into n from public.market_cap_refresh_candidates(100) c where c.ticker = 'ZZSIG';
  assert n = 1, 'ZZSIG should need a market cap';
  raise notice 'OK  ingestion helpers';
end;
$$;

-- 10. Data-quality guards ----------------------------------------------------------
do $$
declare
  v_co uuid;
  sig  record;
begin
  insert into public.companies (ticker, cik, company_name, market_cap, market_cap_updated_at)
  values ('ZZBAD', '9999999970', 'Bad Price Co.', 400000000, now())
  returning id into v_co;

  insert into public.insider_transactions
    (company_id, accession_number, filing_date, transaction_date, reporting_owner_name, insider_cik,
     owner_title, transaction_code, shares, price_per_share, parser_version)
  values
    (v_co, '9999999970-26-000001', now(), current_date - 3, 'Good CEO',      '0000000401', 'CEO',       'P', 10000,    20,       3),
    (v_co, '9999999970-26-000002', now(), current_date - 4, 'Good Director', '0000000402', 'Director',  'P', 5000,     21,       3),
    (v_co, '9999999970-26-000003', now(), current_date - 5, 'Good CFO',      '0000000403', 'CFO',       'S', 2000,     19.5,     3),
    -- total typed into the price field: 40M shares "at $40M" = $1.6 quadrillion
    (v_co, '9999999970-26-000004', now(), current_date - 2, 'Fund LLC',      '0000000404', '10% Owner', 'P', 40000000, 40000000, 3),
    -- $20M, well under half the company, but priced 1,000x above everyone else
    (v_co, '9999999970-26-000005', now(), current_date - 2, 'Typo Director', '0000000405', 'Director',  'P', 1000,     20000,    3),
    -- a normal price, but $210M is more than half of a $400M company
    (v_co, '9999999970-26-000006', now(), current_date - 2, 'Big Owner',     '0000000406', '10% Owner', 'P', 10000000, 21,       3);

  assert (select price_suspect from public.insider_transactions where accession_number = '9999999970-26-000004'), 'absurd total not flagged';
  assert (select price_suspect from public.insider_transactions where accession_number = '9999999970-26-000005'), '1000x price not flagged';
  assert (select price_suspect from public.insider_transactions where accession_number = '9999999970-26-000006'), 'trade worth > half the company not flagged';
  assert not (select price_suspect from public.insider_transactions where accession_number = '9999999970-26-000001'), 'normal trade flagged';
  assert (select signal_direction from public.insider_transactions where accession_number = '9999999970-26-000004') = 0, 'flagged trade still counts';

  select * into sig from public.sentiment_scores where company_id = v_co;
  assert sig.signal_buyers = 2 and sig.signal_sellers = 1 and sig.buy_count = 2 and sig.sell_count = 1
         and sig.signal_buy_value = 305000,
    format('suspect trades reached the scores: %s', row_to_json(sig));

  -- Correcting the typo re-scores the company and the trade counts again.
  update public.insider_transactions set price_per_share = 20 where accession_number = '9999999970-26-000005';
  assert not (select price_suspect from public.insider_transactions where accession_number = '9999999970-26-000005'), 'fixed price still flagged';
  select * into sig from public.sentiment_scores where company_id = v_co;
  assert sig.signal_buyers = 3, format('corrected trade not counted: %s', row_to_json(sig));

  -- Flag-only updates must not re-fire the scoring trigger (it sets them itself).
  assert (select pg_get_triggerdef(t.oid) from pg_trigger t
           where t.tgname = 'on_insider_transaction_change') like '%UPDATE OF company_id%',
    'scoring trigger fires on every column';

  -- No market cap yet: a $600M trade waits for one; a $5B cap clears it.
  insert into public.companies (ticker, cik, company_name) values ('ZZNOCAP', '9999999971', 'No Cap Co.')
  returning id into v_co;
  insert into public.insider_transactions
    (company_id, accession_number, filing_date, transaction_date, reporting_owner_name, insider_cik,
     owner_title, transaction_code, shares, price_per_share, parser_version)
  values (v_co, '9999999971-26-000001', now(), current_date - 1, 'Holder Inc', '0000000407', '10% Owner', 'P', 20000000, 30, 3);
  assert (select price_suspect from public.insider_transactions where accession_number = '9999999971-26-000001'),
    '$600M trade at a company without a market cap not held back';
  update public.companies set market_cap = 5000000000, market_cap_updated_at = now() where id = v_co;
  assert not (select price_suspect from public.insider_transactions where accession_number = '9999999971-26-000001'),
    'market cap did not clear a plausible trade';

  insert into public.edgar_days (day, status) values ('2001-01-02', 'pending');
  raise notice 'OK  data-quality guards';
end;
$$;

-- 11. Review fixes: new positions, late filings, push tokens -------------------------
do $$
declare
  v_co  uuid;
  alice uuid := gen_random_uuid();
  bob   uuid := gen_random_uuid();
  b     record;
begin
  -- A first purchase (nothing held before) is a new position: conviction x1.4,
  -- not the x1.0 of a small top-up.
  insert into public.companies (ticker, cik, company_name, market_cap, market_cap_updated_at)
  values ('ZZFIRST', '9999999960', 'New Position Co.', 50000000000, now())
  returning id into v_co;
  insert into public.insider_transactions
    (company_id, accession_number, filing_date, transaction_date, reporting_owner_name, insider_cik,
     owner_title, transaction_code, shares, price_per_share, post_transaction_shares, parser_version)
  values
    (v_co, '9999999960-26-000001', now(), current_date - 2, 'First Buyer', '0000000501', 'Director', 'P', 10000, 100, 10000,   3),
    (v_co, '9999999960-26-000002', now(), current_date - 2, 'Top Up',      '0000000502', 'Director', 'P', 10001, 100, 1010101, 3);
  assert (select stake_change_pct from public.insider_transactions where accession_number = '9999999960-26-000001') = 9999,
    'new position not recognised';
  select * into b from public.company_signal_breakdown(v_co) where insider_name = 'First Buyer';
  assert b.conviction = 1.4, format('new position conviction %s', b.conviction);
  select * into b from public.company_signal_breakdown(v_co) where insider_name = 'Top Up';
  assert b.conviction = 1.0, format('small top-up conviction %s', b.conviction);

  -- A late filing for a 500-day-old trade still gets the absolute price checks.
  insert into public.insider_transactions
    (company_id, accession_number, filing_date, transaction_date, reporting_owner_name, insider_cik,
     owner_title, transaction_code, shares, price_per_share, parser_version)
  values (v_co, '9999999960-26-000003', now(), current_date - 500, 'Late Filer', '0000000503', 'CEO', 'P', 40000000, 40000000, 3);
  assert (select price_suspect from public.insider_transactions where accession_number = '9999999960-26-000003'),
    'absurd trade from 500 days ago not flagged';
  assert (select signal_direction from public.insider_transactions where accession_number = '9999999960-26-000003') = 0,
    'absurd old trade counts as a buy (whale alert)';
  assert not exists (select 1 from public.get_insider_activity(v_co, 60) where buy_value > 1e12),
    'absurd old trade reached the chart';

  -- Push tokens: a device belongs to whoever stored its token last, never to two accounts.
  insert into auth.users (id, email) values (alice, 'alice.device@example.com'), (bob, 'bob.device@example.com');
  perform set_config('request.jwt.claims', json_build_object('sub', alice, 'role', 'authenticated')::text, true);
  set local role authenticated;
  update public.profiles set expo_push_token = 'ExponentPushToken[shared-device]', push_platform = 'ios' where id = alice;
  reset role;

  perform set_config('request.jwt.claims', json_build_object('sub', bob, 'role', 'authenticated')::text, true);
  set local role authenticated;
  -- The app upserts its own profile row; the trigger releases the token elsewhere.
  insert into public.profiles (id, expo_push_token, push_platform)
  values (bob, 'ExponentPushToken[shared-device]', 'android')
  on conflict (id) do update set expo_push_token = excluded.expo_push_token, push_platform = excluded.push_platform;
  begin
    update public.profiles set expo_push_token = 'not a token' where id = bob;
    raise exception 'invalid push token accepted';
  exception when check_violation then null;
  end;
  -- Signing out clears the token only while it is still this device's.
  update public.profiles set expo_push_token = null
   where id = bob and expo_push_token = 'ExponentPushToken[another-device]';
  reset role;

  assert (select expo_push_token from public.profiles where id = alice) is null, 'token left on the previous account';
  assert (select expo_push_token from public.profiles where id = bob) = 'ExponentPushToken[shared-device]',
    'token not moved to the new account';
  assert (select count(*) from public.profiles where expo_push_token = 'ExponentPushToken[shared-device]') = 1,
    'token stored on two profiles';
  -- The trigger function itself is not callable through the API.
  assert not has_function_privilege('authenticated', 'public.release_push_token_elsewhere()', 'execute'),
    'authenticated can execute the push token trigger function';

  raise notice 'OK  review fixes';
end;
$$;

-- 10-K / 10-Q reports: score, visibility, reads ---------------------------------
do $$
declare
  company   uuid;
  f_prior   uuid;
  f_now     uuid;
  f_review  uuid;
  r_prior   uuid;
  r_now     uuid;
  r_review  uuid;
  s         smallint;
  j         jsonb;
  n         integer;
  feed      record;
begin
  insert into public.companies (ticker, cik, company_name) values ('ZZRPT', '9999999801', 'Report Test Co.')
  returning id into company;
  insert into public.filings (company_id, accession_number, form, fiscal_year, fiscal_period, period_end, filed_at, primary_doc_url, status)
  values
    (company, '0009999999-25-000001', '10-K', 2025, 'FY', '2025-12-31', '2026-02-01T21:05:00Z',
     'https://www.sec.gov/Archives/edgar/data/9999999801/000999999925000001/a.htm', 'analyzed'),
    (company, '0009999999-26-000002', '10-K', 2026, 'FY', '2026-12-31', '2027-02-01T21:05:00Z',
     'https://www.sec.gov/Archives/edgar/data/9999999801/000999999926000002/b.htm', 'analyzed'),
    (company, '0009999999-26-000003', '10-Q', 2027, 'Q1', '2027-03-31', '2027-05-01T21:05:00Z',
     'https://www.sec.gov/Archives/edgar/data/9999999801/000999999926000003/c.htm', 'analyzed');
  select id into f_prior  from public.filings where accession_number = '0009999999-25-000001';
  select id into f_now    from public.filings where accession_number = '0009999999-26-000002';
  select id into f_review from public.filings where accession_number = '0009999999-26-000003';

  -- First report: no prior, no metrics -> every component at half points.
  insert into public.filing_reports (filing_id, company_id) values (f_prior, company) returning id into r_prior;
  s := public.compute_report_score(r_prior);
  assert s = 50, format('first report scored %s, expected 50 (12.5 + 10 + 10 + 12.5 + 5)', s);
  assert (select score_label from public.filing_reports where id = r_prior) = 'Weak', 'first report label';
  assert (select count(*) from jsonb_array_elements((select score_components from public.filing_reports where id = r_prior))
           where (value ->> 'available')::boolean = false) = 5, 'missing data should be marked unavailable';

  -- Second report: revenue +20%, cash flow +5%, profit growing, 1 new / 2 reworded / 1 removed risk, 25% rewritten.
  insert into public.filing_reports (filing_id, company_id, prior_report_id, new_risks, changed_risks, removed_risks,
                                     unchanged_risks, risk_changed_share, risk_similarity, summary, outlook)
  values (f_now, company, r_prior, 1, 2, 1, 10, 0.25, 0.991, 'Revenue grew; one new risk.', 'improving')
  returning id into r_now;
  insert into public.report_metrics (filing_id, metric, value, unit, period_start, period_end, prior_value, yoy_value, concept)
  values
    (f_now, 'revenue', 1200, 'USD', '2026-01-01', '2026-12-31', 1000, 1000, 'us-gaap:Revenues'),
    (f_now, 'operating_cash_flow', 210, 'USD', '2026-01-01', '2026-12-31', 200, 200, 'us-gaap:NetCashProvidedByUsedInOperatingActivities'),
    (f_now, 'net_income', 150, 'USD', '2026-01-01', '2026-12-31', 120, 120, 'us-gaap:NetIncomeLoss');
  s := public.compute_report_score(r_now);
  -- 25 + (10 + 10 * 0.05 / 0.15) + 20 + (25 - 5 - 4 + 2) + (10 - 5) = 81.3
  assert s = 81, format('second report scored %s, expected 81', s);
  assert (select score_label from public.filing_reports where id = r_now) = 'Strong', 'second report label';
  -- A cash outflow scores zero for cash flow whatever the trend.
  update public.report_metrics set value = -50 where filing_id = f_now and metric = 'operating_cash_flow';
  s := public.compute_report_score(r_now);
  assert s = 68, format('negative cash flow scored %s, expected 68', s);

  insert into public.report_items (report_id, kind, change, severity, category, title, why_it_matters, quote,
                                   section, quote_start, quote_end, page, verified, sort_order)
  values
    (r_now, 'risk', 'new', 'medium', 'regulation', 'Medium new risk', 'Why.', 'A quote that was found.', 'risk_factors', 10, 33, 12, true, 2),
    (r_now, 'risk', 'new', 'high', 'supply_chain', 'Tariffs raise costs', 'Why.', 'Another quote that was found.', 'risk_factors', 50, 79, 13, true, 3),
    (r_now, 'risk', 'new', 'high', 'legal', 'Unverified claim', 'Why.', 'A quote the checker did not find.', 'risk_factors', null, null, null, false, 1),
    (r_now, 'risk', 'removed', 'low', 'macro', 'Pandemic disruption', null, null, 'risk_factors', null, null, null, false, 4),
    (r_now, 'positive', 'new', null, 'demand', 'Data center demand', 'Why.', 'Demand grew in every region.', 'mdna', 5, 33, 30, true, 5);

  -- Constraints: a verified item needs a located quote; a removed risk has no quote.
  begin
    insert into public.report_items (report_id, kind, change, severity, title, section, verified)
    values (r_now, 'risk', 'new', 'low', 'x', 'risk_factors', true);
    raise exception 'verified item without a quote accepted';
  exception when check_violation then null;
  end;
  begin
    insert into public.report_items (report_id, kind, change, severity, title, quote, section)
    values (r_now, 'risk', 'removed', 'low', 'x', 'still here', 'risk_factors');
    raise exception 'removed item with a quote accepted';
  exception when check_violation then null;
  end;
  begin
    insert into public.report_items (report_id, kind, change, severity, title, section)
    values (r_now, 'positive', 'new', 'high', 'x', 'mdna');
    raise exception 'positive with a severity accepted';
  exception when check_violation then null;
  end;

  -- A report held for review.
  insert into public.filing_reports (filing_id, company_id, prior_report_id, status)
  values (f_review, company, r_now, 'needs_review') returning id into r_review;

  -- What the app sees.
  perform set_config('request.jwt.claims', '', true);
  set local role anon;
  select count(*) into n from public.filing_reports where company_id = company;
  assert n = 2, format('anon sees %s reports, expected 2 (the one under review is hidden)', n);
  j := public.get_company_report(company);
  assert (j ->> 'id')::uuid = r_now, 'latest visible report should be the 10-K, not the one under review';
  assert (j -> 'prior' ->> 'report_score')::int = 50, 'prior report score missing';
  assert jsonb_array_length(j -> 'items') = 4, format('expected 4 visible items, got %s', jsonb_array_length(j -> 'items'));
  assert not exists (select 1 from jsonb_array_elements(j -> 'items') e where e.value ->> 'title' = 'Unverified claim'),
    'an unverified item was shown';
  assert exists (select 1 from jsonb_array_elements(j -> 'items') e where e.value ->> 'change' = 'removed'),
    'the removed risk should be shown';
  assert (j -> 'counts' ->> 'positives')::int = 1, 'positives count';
  assert jsonb_array_length(j -> 'metrics') = 3, 'metrics missing';
  assert (j -> 'filing' ->> 'form') = '10-K', 'filing form';
  assert public.get_filing_report(r_review) is null, 'a report under review was readable';
  select count(*) into n from public.report_items i where i.report_id = r_review;
  assert n = 0, 'items of a report under review were readable';

  select * into feed from public.get_report_feed(5) where report_id = r_now;
  assert feed.biggest_change = 'Tariffs raise costs',
    format('feed headline should be the high-severity new risk, got %s', feed.biggest_change);
  assert feed.revenue_yoy = 0.2, format('feed revenue_yoy %s', feed.revenue_yoy);
  assert feed.prior_score = 50, 'feed prior score';
  select count(*) into n from public.get_report_feed(5, '2027-01-01T00:00:00Z') where company_id = company;
  assert n = 1, 'feed paging by filing time';

  begin
    perform 1 from public.analysis_calls limit 1;
    raise exception 'anon read analysis_calls';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.compute_report_score(r_now);
    raise exception 'anon ran compute_report_score';
  exception when insufficient_privilege then null;
  end;
  begin
    update public.filing_reports set report_score = 100 where id = r_now;
    raise exception 'anon updated a report';
  exception when insufficient_privilege then null;
  end;
  reset role;

  -- Daily usage for the cap.
  insert into public.analysis_calls (filing_id, section, model, input_tokens, output_tokens, cost_usd)
  values (f_now, 'risk_factors', 'claude-haiku-5-5', 30000, 4000, 0.005), (f_now, 'mdna', 'claude-haiku-5-5', 20000, 3000, 0.0035);
  assert (select calls from public.analysis_usage_today()) >= 2, 'usage today';
  assert (select cost_usd from public.analysis_usage_today()) >= 0.0085, 'cost today';
  assert not has_function_privilege('authenticated', 'public.analysis_usage_today()', 'execute'),
    'authenticated can read the usage ledger';

  -- Deleting a filing removes its report, items and metrics.
  delete from public.filings where id = f_now;
  assert not exists (select 1 from public.report_items where report_id = r_now), 'items left behind';
  assert not exists (select 1 from public.report_metrics where filing_id = f_now), 'metrics left behind';
  assert (select prior_report_id from public.filing_reports where id = r_review) is null, 'prior link not cleared';

  raise notice 'OK  filing reports';
end;
$$;

-- analyze-filings support: scope, atomic save, retries, report alerts ----------------
do $$
declare
  u_watch   uuid := gen_random_uuid();
  c_watch   uuid;
  c_buy     uuid;
  c_out     uuid;
  f_2024    uuid;
  f_2025    uuid;
  f_q1      uuid;
  saved     jsonb;
  r_2024    uuid;
  r_2025    uuid;
  n         integer;
  st        text;
  report    jsonb := jsonb_build_object(
    'status', 'published', 'summary', 'Revenue grew.', 'outlook', 'improving',
    'risk_factors_unchanged', false, 'risk_similarity', 0.99, 'risk_changed_share', 0.1, 'mdna_similarity', 0.95,
    'new_risks', 1, 'changed_risks', 2, 'removed_risks', 0, 'unchanged_risks', 9,
    'model', 'claude-haiku-5-5', 'prompt_version', 'test', 'input_tokens', 1000, 'output_tokens', 200, 'cost_usd', 0.0002);
  items     jsonb := jsonb_build_array(
    jsonb_build_object('kind', 'risk', 'change', 'new', 'severity', 'high', 'category', 'regulation',
      'title', 'Tariffs', 'why_it_matters', 'Costs.', 'quote', 'Tariffs may raise our costs.', 'section', 'risk_factors',
      'quote_start', 10, 'quote_end', 38, 'page', 12, 'verified', true, 'sort_order', 0),
    jsonb_build_object('kind', 'risk', 'change', 'removed', 'severity', 'low', 'category', 'other',
      'title', 'Pandemic', 'why_it_matters', 'Dropped.', 'quote', null, 'section', 'risk_factors',
      'quote_start', null, 'quote_end', null, 'page', null, 'verified', false, 'sort_order', 1));
  metrics   jsonb := jsonb_build_array(
    jsonb_build_object('metric', 'revenue', 'value', 1200, 'unit', 'USD', 'period_start', '2025-01-01',
      'period_end', '2025-12-31', 'prior_value', 1000, 'prior_period_end', '2024-12-31',
      'yoy_value', 1000, 'yoy_period_end', '2024-12-31', 'concept', 'us-gaap:Revenues'));
begin
  insert into auth.users (id, email) values (u_watch, 'watcher@example.com');
  insert into public.profiles (id, expo_push_token) values (u_watch, 'ExponentPushToken[report-test]')
  on conflict (id) do update set expo_push_token = excluded.expo_push_token;
  insert into public.companies (ticker, cik, company_name) values ('ZZANA', '9999999802', 'Watched Co.') returning id into c_watch;
  insert into public.companies (ticker, cik, company_name) values ('ZZBUY', '9999999803', 'Bought Co.') returning id into c_buy;
  insert into public.companies (ticker, cik, company_name) values ('ZZOUT', '9999999804', 'Ignored Co.') returning id into c_out;
  insert into public.watchlists (user_id, company_id) values (u_watch, c_watch);
  insert into public.insider_transactions
    (company_id, accession_number, filing_date, transaction_date, reporting_owner_name, insider_cik,
     owner_title, transaction_code, shares, price_per_share, post_transaction_shares,
     is_10b5_1, is_sell_to_cover, parser_version)
  values
    (c_buy, '9999999803-26-000001', now(), current_date - 5, 'Alice', '0000000201', 'Chief Executive Officer', 'P', 10000, 100, 30000, false, false, 2),
    (c_out, '9999999804-26-000001', now(), current_date - 5, 'Bob',   '0000000202', 'Chief Executive Officer', 'S', 10000, 100, 30000, false, false, 2);

  -- Scope: index members (watchlisted first); companies outside the indexes are out.
  perform public.set_index_members(jsonb_build_array(
    jsonb_build_object('cik', '9999999802', 'indexes', jsonb_build_array('SP600')),
    jsonb_build_object('cik', '9999999803', 'indexes', jsonb_build_array('SP400'))));
  select count(*) into n from public.analysis_scope_companies(500) s where s.ticker in ('ZZANA', 'ZZBUY', 'ZZOUT');
  assert n = 2, format('scope has %s of the test companies, expected 2', n);
  assert (select s.ticker from public.analysis_scope_companies(500) s where s.ticker like 'ZZ%' limit 1) = 'ZZANA',
    'watchlisted companies should come first';
  update public.companies set filings_checked_at = now() where id = c_watch;
  assert not exists (select 1 from public.analysis_scope_companies(500, 12) s where s.ticker = 'ZZANA'),
    'a company checked just now should wait';
  assert exists (select 1 from public.analysis_scope_companies(500, 0) s where s.ticker = 'ZZANA'), 'staleHours 0';

  insert into public.filings (company_id, accession_number, form, period_end, filed_at, primary_doc_url)
  values
    (c_watch, '0009999998-25-000001', '10-K', '2024-12-31', '2025-02-01T21:00:00Z', 'https://www.sec.gov/Archives/edgar/data/9999999802/1/a.htm'),
    (c_watch, '0009999998-26-000002', '10-K', '2025-12-31', '2026-02-01T21:00:00Z', 'https://www.sec.gov/Archives/edgar/data/9999999802/2/b.htm'),
    (c_watch, '0009999998-26-000003', '10-Q', '2026-03-31', '2026-05-01T21:00:00Z', 'https://www.sec.gov/Archives/edgar/data/9999999802/3/c.htm');
  select id into f_2024 from public.filings where accession_number = '0009999998-25-000001';
  select id into f_2025 from public.filings where accession_number = '0009999998-26-000002';
  select id into f_q1   from public.filings where accession_number = '0009999998-26-000003';

  -- Newest first (as the queue runs): no earlier report yet.
  saved := public.save_filing_report(f_2025, jsonb_build_object('fiscal_year', 2025, 'fiscal_period', 'FY'), report, items, metrics);
  r_2025 := (saved ->> 'report_id')::uuid;
  assert saved ->> 'prior_report_id' is null, 'no prior report exists yet';
  assert (saved ->> 'report_score') is not null, 'score not computed';
  assert (select report_score from public.filing_reports where id = r_2025) = (saved ->> 'report_score')::smallint, 'score stored';
  assert (select count(*) from public.report_items where report_id = r_2025) = 2, 'items not saved';
  assert (select count(*) from public.report_metrics where filing_id = f_2025) = 1, 'metrics not saved';
  assert (select status = 'analyzed' and fiscal_year = 2025 and fiscal_period = 'FY' from public.filings where id = f_2025),
    'filing not marked analyzed';
  -- Revenue +20% scores full points.
  assert (select (c ->> 'points')::numeric from public.filing_reports r, jsonb_array_elements(r.score_components) c
           where r.id = r_2025 and c ->> 'key' = 'revenue_growth') = 25, 'revenue component';

  -- The older 10-K arrives later and becomes the newer one's prior.
  saved := public.save_filing_report(f_2024, '{}'::jsonb, report, '[]'::jsonb, '[]'::jsonb);
  r_2024 := (saved ->> 'report_id')::uuid;
  assert (select prior_report_id from public.filing_reports where id = r_2025) = r_2024, 'newer report not re-linked';
  -- The 10-Q is not compared with a 10-K.
  saved := public.save_filing_report(f_q1, '{}'::jsonb, report, '[]'::jsonb, '[]'::jsonb);
  assert saved ->> 'prior_report_id' is null, '10-Q linked to a 10-K';

  -- Re-analysis replaces the report.
  saved := public.save_filing_report(f_2025, '{}'::jsonb, report || '{"status":"needs_review"}', items, metrics);
  select count(*) into n from public.filing_reports where filing_id = f_2025;
  assert n = 1, format('%s reports for one filing', n);
  assert (saved ->> 'prior_report_id')::uuid = r_2024, 'prior link on re-analysis';
  assert (select status from public.filing_reports where filing_id = f_2025) = 'needs_review', 'status not replaced';
  assert (select fiscal_year from public.filings where id = f_2025) = 2025, 'fiscal year lost on re-analysis';

  -- A bad item rolls back the whole save.
  begin
    perform public.save_filing_report(f_q1, '{}'::jsonb, report,
      jsonb_build_array(jsonb_build_object('kind', 'risk', 'change', 'new', 'severity', 'extreme', 'title', 'x', 'section', 'mdna')),
      '[]'::jsonb);
    raise exception 'an invalid item was saved';
  exception when check_violation then null;
  end;
  assert exists (select 1 from public.filing_reports where filing_id = f_q1), 'a failed save removed the old report';

  -- Retries: the third failure gives up.
  update public.filings set status = 'discovered' where id = f_q1;
  assert public.record_filing_failure(f_q1, 'timeout') = 'discovered', 'first failure';
  assert public.record_filing_failure(f_q1, 'timeout') = 'discovered', 'second failure';
  assert public.record_filing_failure(f_q1, repeat('x', 2000)) = 'failed', 'third failure';
  assert (select attempts = 3 and char_length(error) = 1000 from public.filings where id = f_q1), 'attempts / error';

  -- Report alerts go to the company's watchers who allow them.
  select count(*) into n from public.report_alert_recipients(c_watch);
  assert n = 1, format('%s recipients, expected 1', n);
  update public.profiles set report_alerts_enabled = false where id = u_watch;
  select count(*) into n from public.report_alert_recipients(c_watch);
  assert n = 0, 'alerts sent to a user who turned them off';

  -- Only the service role runs the pipeline's functions.
  assert not has_function_privilege('authenticated', 'public.save_filing_report(uuid, jsonb, jsonb, jsonb, jsonb)', 'execute'),
    'authenticated can save reports';
  assert not has_function_privilege('anon', 'public.analysis_scope_companies(integer, integer)', 'execute'), 'anon can list scope';
  assert not has_function_privilege('authenticated', 'public.report_alert_recipients(uuid)', 'execute'),
    'authenticated can read push tokens';

  raise notice 'OK  analyze-filings support';
end;
$$;

-- Earnings cache ------------------------------------------------------------------------
do $$
declare
  c_e  uuid;
  n    integer;
  row  record;
begin
  insert into public.companies (ticker, cik, company_name, market_cap, indexes)
  values ('ZZEPS', '9999999805', 'Earnings Co.', 5e9, array['SP400'])
  returning id into c_e;
  insert into public.insider_transactions
    (company_id, accession_number, filing_date, transaction_date, reporting_owner_name, insider_cik,
     owner_title, transaction_code, shares, price_per_share, post_transaction_shares,
     is_10b5_1, is_sell_to_cover, parser_version)
  values
    (c_e, '9999999805-26-000001', now(), current_date - 10, 'Alice', '0000000301', 'Chief Executive Officer', 'P', 10000, 100, 30000, false, false, 2),
    (c_e, '9999999805-26-000002', now(), current_date - 60, 'Alice', '0000000301', 'Chief Executive Officer', 'P', 10000, 100, 40000, false, false, 2);

  -- Calendar row (upcoming), then history rows for the same and an older quarter.
  n := public.upsert_earnings_events(jsonb_build_array(
    jsonb_build_object('company_id', c_e, 'fiscal_year', 2026, 'fiscal_quarter', 3, 'report_date', current_date + 2,
      'hour', 'amc', 'eps_estimate', 0.50, 'revenue_estimate', 1e9),
    jsonb_build_object('company_id', c_e, 'fiscal_year', 2026, 'fiscal_quarter', 9, 'report_date', current_date)));
  assert n = 1, format('%s rows stored, expected 1 (quarter 9 is invalid)', n);
  n := public.upsert_earnings_events(jsonb_build_array(
    jsonb_build_object('company_id', c_e, 'fiscal_year', 2026, 'fiscal_quarter', 3, 'eps_actual', 0.60,
      'period_end', '2026-09-30', 'hour', 'whenever'),
    jsonb_build_object('company_id', c_e, 'fiscal_year', 2026, 'fiscal_quarter', 2, 'eps_estimate', 0.40, 'eps_actual', 0.30)));
  assert n = 2, 'history rows';
  select * into row from public.earnings_events where company_id = c_e and fiscal_quarter = 3;
  -- A history row does not erase the calendar's date, hour or estimate.
  assert row.report_date = current_date + 2 and row.hour = 'amc' and row.eps_estimate = 0.50, 'calendar values lost';
  assert row.eps_actual = 0.60 and row.period_end = '2026-09-30', 'history values not stored';
  assert row.eps_surprise_pct = 0.2, format('surprise %s, expected 0.2', row.eps_surprise_pct);
  assert (select eps_surprise_pct from public.earnings_events where company_id = c_e and fiscal_quarter = 2) = -0.25,
    'negative surprise';

  -- What the app reads.
  set local role anon;
  select * into row from public.get_earnings_calendar(current_date, current_date + 7) where ticker = 'ZZEPS';
  assert row.fiscal_quarter = 3 and row.hour = 'amc', 'calendar row';
  assert row.insider_buys_30d = 1 and row.insider_sells_30d = 0,
    format('insider buys %s / sells %s before earnings, expected 1 / 0', row.insider_buys_30d, row.insider_sells_30d);
  select count(*) into n from public.get_company_earnings(c_e);
  assert n = 2, format('company earnings rows %s', n);
  begin
    perform public.upsert_earnings_events('[]'::jsonb);
    raise exception 'anon wrote earnings';
  exception when insufficient_privilege then null;
  end;
  reset role;

  -- Refresh order: companies never checked, biggest first.
  assert exists (select 1 from public.earnings_refresh_candidates('profile', 200) where ticker = 'ZZEPS'), 'profile candidate';
  update public.companies set profile_checked_at = now(), earnings_checked_at = now() where id = c_e;
  assert not exists (select 1 from public.earnings_refresh_candidates('profile', 200) where ticker = 'ZZEPS'), 'profile done';
  assert not exists (select 1 from public.earnings_refresh_candidates('history', 200) where ticker = 'ZZEPS'), 'history done';
  begin
    update public.companies set logo_url = 'http://insecure.example/logo.png' where id = c_e;
    raise exception 'an http logo was accepted';
  exception when check_violation then null;
  end;

  raise notice 'OK  earnings cache';
end;
$$;

-- Universe, prices, dollar leaderboard -----------------------------------------------
do $$
declare
  c_in   uuid;
  c_out  uuid;
  n      integer;
  row    record;
begin
  insert into public.companies (ticker, cik, company_name) values ('ZZIN', '9999999806', 'Index Co.') returning id into c_in;
  insert into public.companies (ticker, cik, company_name) values ('ZZOUT2', '9999999807', 'Outside Co.') returning id into c_out;
  n := public.set_index_members(jsonb_build_array(
    jsonb_build_object('cik', '9999999806', 'indexes', jsonb_build_array('SP600', 'SP500'))));
  assert (select indexes from public.companies where id = c_in) = array['SP500', 'SP600'], 'index flags';
  assert (select in_universe from public.companies where id = c_in), 'in_universe';
  assert not (select in_universe from public.companies where id = c_out), 'outsider in universe';
  begin
    update public.companies set indexes = array['FTSE'] where id = c_out;
    raise exception 'unknown index accepted';
  exception when check_violation then null;
  end;

  -- Prices: only universe companies are stored; "." tickers map to "-".
  update public.companies set ticker = 'ZZIN-B' where id = c_in;
  n := public.upsert_daily_prices('2026-10-28', '[{"ticker":"ZZIN.B","close":10.5,"volume":1000},{"ticker":"ZZOUT2","close":5}]');
  assert n = 1, format('%s price rows stored, expected 1', n);
  perform public.upsert_daily_prices('2026-10-29', '[{"ticker":"ZZIN-B","close":11}]');
  perform public.upsert_daily_prices('2026-10-29', '[{"ticker":"ZZIN-B","close":11.25}]');
  assert (select close from public.daily_prices where company_id = c_in and day = '2026-10-29') = 11.25, 'price update';
  assert (select count(*) from public.fetched_price_days('2026-10-01')) >= 2, 'fetched days';
  perform public.upsert_daily_prices('2026-11-26', '[]');
  assert '2026-11-26'::date in (select public.fetched_price_days('2026-11-01')), 'a holiday is remembered';

  insert into public.insider_transactions
    (company_id, accession_number, filing_date, transaction_date, reporting_owner_name, insider_cik,
     owner_title, transaction_code, shares, price_per_share, post_transaction_shares,
     is_10b5_1, is_sell_to_cover, parser_version)
  values
    (c_in,  '9999999806-26-000001', now(), current_date - 3, 'Alice', '0000000401', 'Chief Executive Officer', 'P', 100000, 100, 300000, false, false, 2),
    (c_out, '9999999807-26-000001', now(), current_date - 3, 'Bob',   '0000000402', 'Chief Executive Officer', 'P', 900000, 100, 3000000, false, false, 2);

  set local role anon;
  select count(*) into n from public.get_price_history(c_in, 3650);
  assert n = 2, format('history rows %s', n);
  select * into row from public.get_sparklines(array[c_in]);
  assert row.closes = array[10.5, 11.25]::numeric[], format('sparkline %s', row.closes);
  select * into row from public.get_insider_leaders(1, 90, 100) where ticker = 'ZZIN-B';
  assert row.buy_value = 10000000 and row.buyers = 1, format('leader %s / %s', row.buy_value, row.buyers);
  assert not exists (select 1 from public.get_insider_leaders(1, 90, 100) where ticker = 'ZZOUT2'), 'outsider on the leaderboard';
  begin
    perform public.upsert_daily_prices('2026-10-30', '[]');
    raise exception 'anon wrote prices';
  exception when insufficient_privilege then null;
  end;
  reset role;

  perform public.upsert_daily_prices('2026-10-30', '[{"ticker":"SPY","close":600},{"ticker":"QQQ","close":520}]');
  assert (select count(*) from public.market_prices where day = '2026-10-30') = 2, 'market prices';
  assert (select array_length(closes, 1) from public.get_market_history(3650) where symbol = 'SPY') >= 1, 'market history';

  raise notice 'OK  universe, prices, leaders';
end;
$$;

rollback;

-- Alerts: preferences, mute, recipients, claim gate, candidates --------------------------
do $$
declare
  carol    uuid := gen_random_uuid();
  dave     uuid := gen_random_uuid();
  co       uuid;
  co2      uuid;
  wl       uuid;
  prefs    jsonb;
  n        integer;
  recips   jsonb;
begin
  insert into auth.users (id, email) values (carol, 'carol@example.com'), (dave, 'dave@example.com');
  insert into public.companies (ticker, cik, company_name, indexes) values ('ZZAL', '9999999808', 'Alert Co.', array['SP500']) returning id into co;
  insert into public.companies (ticker, cik, company_name, indexes) values ('ZZAM', '9999999809', 'Mute Co.', array['SP500']) returning id into co2;
  update public.profiles set expo_push_token = 'ExponentPushToken[carol]' where id = carol;
  update public.profiles set expo_push_token = 'ExponentPushToken[dave]'  where id = dave;

  -- Carol reads her settings (row created on first read), flips cluster buys on, sets quiet hours off.
  perform set_config('request.jwt.claims', json_build_object('sub', carol, 'role', 'authenticated')::text, true);
  set local role authenticated;
  prefs := public.get_alert_preferences();
  assert (prefs ->> 'watched_buys')::boolean and not (prefs ->> 'cluster_buys')::boolean, 'default switches';
  assert (prefs ->> 'daily_cap')::int = 10, 'default cap';
  prefs := public.set_alert_preferences('{"cluster_buys": true, "quiet_hours": false, "timezone": "America/Los_Angeles"}');
  assert (prefs ->> 'cluster_buys')::boolean and not (prefs ->> 'quiet_hours')::boolean, 'switches updated';
  assert prefs ->> 'timezone' = 'America/Los_Angeles', 'timezone updated';
  begin
    perform public.set_alert_preferences('{"timezone": "Mars/Olympus"}');
    raise exception 'unknown time zone accepted';
  exception when invalid_parameter_value then null;
  end;
  insert into public.watchlists (company_id) values (co) returning id into wl;
  insert into public.watchlists (company_id) values (co2);
  perform public.set_watchlist_muted((select id from public.watchlists where company_id = co2 and user_id = carol), true);
  assert (select muted from public.watchlists where company_id = co2 and user_id = carol), 'mute flag';
  -- Carol cannot read anyone else's log or preferences.
  assert (select count(*) from public.alert_preferences) = 1, 'carol sees only her preferences';
  reset role;

  -- Dave never opened settings: defaults apply, and he does not watch anything.
  perform set_config('request.jwt.claims', '', true);

  -- Recipients per kind.
  assert (select count(*) from public.alert_recipients('watched_buy', co)) = 1, 'carol gets watched buys for ZZAL';
  assert (select count(*) from public.alert_recipients('watched_buy', co2)) = 0, 'muted company sends nothing';
  assert (select count(*) from public.alert_recipients('cluster_buy')) = 1, 'cluster buys: only carol opted in';
  assert (select count(*) from public.alert_recipients('whale')) >= 2, 'whale alerts default on';
  assert (select count(*) from public.alert_recipients('earnings_tomorrow', co)) = 1, 'earnings tomorrow for watchers';
  update public.profiles set report_alerts_enabled = false where id = carol;
  assert (select count(*) from public.alert_recipients('filing_report', co)) = 0, 'filing switch honoured';

  -- Claim gate: dedupe, cap, quiet hours.
  recips := jsonb_build_array(jsonb_build_object('user_id', carol, 'token', 'ExponentPushToken[carol]'));
  select count(*) into n from public.claim_alerts('watched_buy', 'accession:1', co, 'ZZAL', 'body', '{}', recips);
  assert n = 1, 'first claim returns the device';
  select count(*) into n from public.claim_alerts('whale', 'accession:1', co, 'ZZAL', 'body', '{}', recips);
  assert n = 0, 'same event, other kind: not sent twice';
  assert (select count(*) from public.alert_log where user_id = carol) = 1, 'one log row';
  for i in 2..10 loop
    perform public.claim_alerts('watched_buy', 'accession:' || i, co, 't', 'b', '{}', recips);
  end loop;
  select count(*) into n from public.claim_alerts('watched_buy', 'accession:11', co, 't', 'b', '{}', recips);
  assert n = 0, 'daily cap of 10 enforced';
  select count(*) into n from public.claim_alerts('test', 'test:1', null, 't', 'b', '{}', recips);
  assert n = 1, 'test alerts bypass the cap';
  -- Quiet hours: a window covering the whole day blocks everything but tests.
  update public.alert_preferences set quiet_hours = true, quiet_start = 0, quiet_end = 23 where user_id = carol;
  delete from public.alert_log where user_id = carol;
  select count(*) into n from public.claim_alerts('watched_buy', 'accession:q', co, 't', 'b', '{}', recips);
  assert n = 0 or extract(hour from now() at time zone 'America/Los_Angeles') = 23, 'quiet hours block sends';
  update public.alert_preferences set quiet_hours = false where user_id = carol;
  -- Unknown users in the recipient list are ignored, not an error.
  select count(*) into n from public.claim_alerts('watched_buy', 'accession:x', co, 't', 'b', '{}',
    jsonb_build_array(jsonb_build_object('user_id', dave, 'token', 'ExponentPushToken[dave]')));
  -- The defaults include quiet hours (22:00 to 07:00 New York): at night the default blocks the send.
  assert n = 1 or extract(hour from now() at time zone 'America/New_York') >= 22
               or extract(hour from now() at time zone 'America/New_York') < 7,
    'defaults apply to a user without a preferences row';

  -- Cluster candidates: three insiders in 10 days, two is not enough.
  insert into public.insider_transactions
    (company_id, accession_number, filing_date, transaction_date, reporting_owner_name, insider_cik,
     owner_title, transaction_code, shares, price_per_share, is_10b5_1, is_sell_to_cover, parser_version)
  values
    (co, '9999999808-26-000001', now() - interval '1 day', current_date - 1, 'Ann', '0000000501', 'Director', 'P', 1000, 10, false, false, 3),
    (co, '9999999808-26-000002', now() - interval '2 day', current_date - 2, 'Ben', '0000000502', 'Chief Financial Officer', 'P', 1000, 10, false, false, 3),
    (co, '9999999808-26-000003', now() - interval '3 day', current_date - 3, 'Cat', '0000000503', 'Director', 'P', 1000, 10, false, false, 3),
    (co, '9999999808-26-000004', now() - interval '4 day', current_date - 4, 'Ann', '0000000501', 'Director', 'P', 1000, 10, false, false, 3),
    (co2, '9999999809-26-000001', now() - interval '1 day', current_date - 1, 'Dee', '0000000504', 'Director', 'P', 1000, 10, false, false, 3),
    (co2, '9999999809-26-000002', now() - interval '2 day', current_date - 2, 'Eve', '0000000505', 'Director', 'P', 1000, 10, false, false, 3);
  select count(*) into n from public.cluster_buy_candidates(array[co, co2]);
  assert n = 1, format('%s cluster candidates, expected 1', n);
  assert (select insiders from public.cluster_buy_candidates(array[co])) = 3, 'insiders counted once each';
  assert (select latest_accession from public.cluster_buy_candidates(array[co])) = '9999999808-26-000001', 'latest accession';

  -- Earnings candidates: tomorrow's report with the insider count; results since a timestamp.
  insert into public.earnings_events (company_id, fiscal_year, fiscal_quarter, report_date, hour, eps_estimate)
  values (co, 2026, 3, current_date + 1, 'amc', 1.25);
  assert (select insider_buys_30d from public.earnings_tomorrow_candidates(current_date + 1)) = 4, 'insider buys before the report';
  assert (select count(*) from public.earnings_tomorrow_candidates(current_date + 1) where company_id = co2) = 0, 'no report, no candidate';
  update public.earnings_events set eps_actual = 1.50, report_date = current_date where company_id = co;
  assert (select eps_surprise_pct from public.earnings_results_to_alert(now() - interval '1 minute')) = 0.2, 'result candidate';
  assert (select count(*) from public.earnings_results_to_alert(now() + interval '1 minute')) = 0, 'nothing newer than since';

  -- Anonymous users cannot reach any of it.
  set local role anon;
  begin
    perform public.alert_recipients('whale');
    raise exception 'anon listed alert recipients';
  exception when insufficient_privilege then null;
  end;
  begin
    perform * from public.alert_log;
    raise exception 'anon read the alert log';
  exception when insufficient_privilege then null;
  end;
  reset role;
  raise notice 'OK  alerts: preferences, recipients, claim gate, candidates';
end;
$$;

-- Congress trades: ingest, company links, amendments, unparsed filings, RLS ------
do $$
declare
  co      uuid;
  brk     uuid;
  result  jsonb;
  payload jsonb;
  n       integer;
begin
  insert into public.companies (ticker, cik, company_name) values ('CGTS', '0009990001', 'Congress Test Co') returning id into co;
  insert into public.companies (ticker, cik, company_name) values ('CGT-B', '0009990002', 'Congress Class B Co') returning id into brk;

  payload := jsonb_build_object(
    'members', jsonb_build_array(
      jsonb_build_object('member_key', 'house:pa:example:pat', 'chamber', 'house', 'bioguide_id', 'E000001',
        'first_name', 'Pat', 'last_name', 'Example', 'full_name', 'Pat Example', 'party', 'R', 'state', 'pa', 'district', '11'),
      jsonb_build_object('member_key', 'house:ca:former:sam', 'chamber', 'house', 'bioguide_id', null,
        'first_name', 'Sam', 'last_name', 'Former', 'full_name', 'Sam Former', 'party', 'X', 'state', 'CA', 'district', '02')),
    'filings', jsonb_build_array(
      jsonb_build_object('chamber', 'house', 'doc_id', '20990001', 'member_key', 'house:pa:example:pat',
        'filing_year', 2026, 'filed_date', '2026-05-01', 'source_url', 'https://example.gov/20990001.pdf',
        'status', 'parsed', 'parser_version', 1,
        'transactions', jsonb_build_array(
          jsonb_build_object('row_no', 1, 'ticker', 'cgts', 'asset_name', 'Congress Test Co Common Stock', 'asset_type', 'ST',
            'asset_class', 'stock', 'owner', 'spouse', 'action', 'purchase', 'partial', false,
            'transaction_date', '2026-04-10', 'notification_date', '2026-04-12', 'amount_min', 15001, 'amount_max', 50000,
            'is_amendment', false, 'flags', jsonb_build_array(), 'trade_key', 'spouse|CGTS|purchase|2026-04-10'),
          jsonb_build_object('row_no', 2, 'ticker', 'CGT.B', 'asset_name', 'Congress Class B Co', 'asset_type', 'ST',
            'asset_class', 'stock', 'owner', 'self', 'action', 'sale', 'partial', true,
            'transaction_date', '2026-04-11', 'notification_date', '2026-04-11', 'amount_min', 50000001, 'amount_max', null,
            'is_amendment', false, 'flags', jsonb_build_array('traded-after-notified'), 'trade_key', 'self|CGT.B|sale|2026-04-11'),
          jsonb_build_object('row_no', 3, 'ticker', null, 'asset_name', 'US Treasury Note', 'asset_type', 'GS',
            'asset_class', 'bond', 'owner', 'joint', 'action', 'purchase',
            'transaction_date', '2026-04-11', 'notification_date', '2026-04-11', 'amount_min', 1001, 'amount_max', 15000,
            'trade_key', 'joint|us treasury note|purchase|2026-04-11'))),
      jsonb_build_object('chamber', 'house', 'doc_id', '8229901', 'member_key', 'house:ca:former:sam',
        'filing_year', 2026, 'filed_date', '2026-05-02', 'source_url', 'https://example.gov/8229901.pdf',
        'status', 'unparsed', 'unparsed_reason', 'scanned', 'unparsed_detail', 'No text layer.', 'parser_version', 1)));

  result := public.ingest_congress_filings(payload);
  assert (result ->> 'members')::int = 2, format('members %s', result);
  assert (result ->> 'filings')::int = 2, format('filings %s', result);
  assert (result ->> 'transactions')::int = 3, format('transactions %s', result);
  assert (result ->> 'linked')::int = 2, format('linked %s', result);

  -- The ticker is stored in capitals and linked to the company; a class share links across "." and "-".
  assert (select company_id from public.congress_transactions where ticker = 'CGTS') = co, 'stock linked by ticker';
  assert (select company_id from public.congress_transactions where ticker = 'CGT.B') = brk, 'class share linked across . and -';
  assert (select company_id from public.congress_transactions where asset_class = 'bond') is null, 'a bond is never linked';
  -- Amounts are ranges; an open-ended range has no maximum.
  assert (select amount_max from public.congress_transactions where ticker = 'CGT.B') is null, 'open-ended range';
  assert (select flags from public.congress_transactions where ticker = 'CGT.B') = array['traded-after-notified'], 'flags stored';
  -- An unknown party is stored as unknown, not guessed; the state is upper-cased.
  assert (select party from public.congress_members where member_key = 'house:ca:former:sam') is null, 'unknown party is null';
  assert (select state from public.congress_members where member_key = 'house:pa:example:pat') = 'PA', 'state upper-cased';
  -- A scanned filing is kept, unparsed, with its link and no rows.
  assert (select status || '/' || unparsed_reason from public.congress_filings where doc_id = '8229901') = 'unparsed/scanned', 'unparsed filing kept';
  assert (select count(*) from public.congress_transactions t join public.congress_filings f on f.id = t.filing_id where f.doc_id = '8229901') = 0, 'no rows for an unparsed filing';
  assert (select trade_count from public.congress_members where member_key = 'house:pa:example:pat') = 3, 'trade count';
  assert (select last_filed from public.congress_members where member_key = 'house:ca:former:sam') = date '2026-05-02', 'last filed';

  -- Sending the same payload again changes nothing.
  result := public.ingest_congress_filings(payload);
  assert (select count(*) from public.congress_transactions) = 3, 'ingest is idempotent';
  assert (select count(*) from public.congress_filings) = 2, 'filings are idempotent';
  assert (select count(*) from public.congress_known_filings('house', 2026)) = 2, 'known filings';

  -- A later report amends the first trade: the earlier row is superseded, the amended one is not.
  result := public.ingest_congress_filings(jsonb_build_object(
    'members', '[]'::jsonb,
    'filings', jsonb_build_array(jsonb_build_object('chamber', 'house', 'doc_id', '20990002', 'member_key', 'house:pa:example:pat',
      'filing_year', 2026, 'filed_date', '2026-05-20', 'source_url', 'https://example.gov/20990002.pdf',
      'status', 'parsed', 'parser_version', 1,
      'transactions', jsonb_build_array(jsonb_build_object('row_no', 1, 'ticker', 'CGTS', 'asset_name', 'Congress Test Co Common Stock',
        'asset_type', 'ST', 'asset_class', 'stock', 'owner', 'spouse', 'action', 'purchase',
        'transaction_date', '2026-04-10', 'notification_date', '2026-04-12', 'amount_min', 50001, 'amount_max', 100000,
        'is_amendment', true, 'trade_key', 'spouse|CGTS|purchase|2026-04-10'))))));
  assert (select count(*) from public.congress_transactions where ticker = 'CGTS' and superseded) = 1, 'earlier row superseded';
  assert (select amount_min from public.congress_transactions where ticker = 'CGTS' and not superseded) = 50001, 'amended row stands';
  assert (select trade_count from public.congress_members where member_key = 'house:pa:example:pat') = 3, 'superseded rows are not counted';

  -- A filing for a member nobody sent is an error, not a silent drop.
  begin
    perform public.ingest_congress_filings(jsonb_build_object('filings', jsonb_build_array(jsonb_build_object(
      'doc_id', '20990003', 'member_key', 'house:zz:nobody:x', 'filing_year', 2026, 'filed_date', '2026-05-20',
      'source_url', 'https://example.gov/x.pdf', 'status', 'parsed'))));
    raise exception 'a filing for an unknown member was accepted';
  exception when raise_exception then
    if sqlerrm not like '%unknown member%' then raise; end if;
  end;

  -- A range whose maximum is under its minimum is refused.
  begin
    update public.congress_transactions set amount_max = 1 where ticker = 'CGTS' and not superseded;
    raise exception 'an upside-down range was accepted';
  exception when check_violation then null;
  end;

  -- Anyone may read; nobody but the service role may write or call the ingest.
  set local role anon;
  select count(*) into n from public.congress_transactions;
  assert n = 4, format('anon reads %s congress rows', n);
  select count(*) into n from public.congress_members;
  assert n = 2, 'anon reads members';
  select count(*) into n from public.congress_filings;
  assert n = 3, 'anon reads filings';
  begin
    insert into public.congress_members (member_key, first_name, last_name, full_name, state) values ('house:xx:a:b', 'A', 'B', 'A B', 'XX');
    raise exception 'anon inserted a member';
  exception when insufficient_privilege then null;
  end;
  begin
    delete from public.congress_transactions;
    raise exception 'anon deleted congress rows';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.ingest_congress_filings('{}'::jsonb);
    raise exception 'anon called the ingest';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.congress_known_filings('house', 2026);
    raise exception 'anon listed known filings';
  exception when insufficient_privilege then null;
  end;
  reset role;
  raise notice 'OK  congress: ingest, company links, amendments, unparsed filings, RLS';
end;
$$;

-- Funds (13F): ingest, weights, company links, re-ingest, selection, RLS ---------
do $$
declare
  co      uuid;
  fund    uuid;
  result  jsonb;
  payload jsonb;
  n       integer;
  v       numeric;
  j       jsonb;
begin
  insert into public.companies (ticker, cik, company_name, logo_url) values ('FNDT-B', '0009980001', 'Fund Test Class B Co', 'https://example.com/fndt.png') returning id into co;

  payload := jsonb_build_object(
    'funds', jsonb_build_array(
      jsonb_build_object('cik', '0009970001', 'slug', 'example-capital', 'name', 'Example Capital', 'manager', 'Pat Example',
        'descriptor', 'A test firm.', 'website', null, 'logo_url', 'https://example.com/logo.png', 'kind', 'rule', 'note', null),
      jsonb_build_object('cik', '0009970002', 'slug', 'broad-associates', 'name', 'Broad Associates', 'manager', '',
        'descriptor', 'A test exception.', 'kind', 'exception', 'note', 'Followed by name.'),
      jsonb_build_object('cik', 'not-a-cik', 'slug', 'bad', 'name', 'Ignored')),
    'securities', jsonb_build_array(
      jsonb_build_object('cusip', '000000109', 'ticker', 'fndt.b', 'name', 'ALPHA INDS INC', 'figi', 'BBG000000001',
        'security_type', 'Common Stock', 'sector', 'Technology', 'sic', '3571', 'issuer_cik', '0009980001', 'mapped_by', 'openfigi', 'checked', true),
      jsonb_build_object('cusip', '000000208', 'ticker', null, 'name', 'BRAVO HLDGS CORP', 'checked', false)),
    'quarters', jsonb_build_array(
      jsonb_build_object('cik', '0009970001', 'period', '2026-03-31', 'filed_date', '2026-05-15', 'first_filed', '2026-05-15', 'amended', false,
        'total_value', 1000, 'positions', 2, 'options_value', 0, 'options_count', 0,
        'top1_pct', 0.7, 'top5_pct', 1, 'top10_pct', 1, 'retained_pct', null, 'headline', null,
        'filings', jsonb_build_array(jsonb_build_object('accession', '0009970001-26-000001', 'form', '13F-HR', 'amendment_type', null,
          'filed_date', '2026-05-15', 'source_url', 'https://www.sec.gov/Archives/edgar/data/9970001/000997000126000001/0009970001-26-000001-index.htm',
          'in_effect', true, 'row_count', 2, 'entry_total_filed', 2, 'value_total_filed', 1000, 'totals_match', true, 'thousands_assumed', false, 'parser_version', 1)),
        'holdings', jsonb_build_array(
          jsonb_build_object('cusip', '000000109', 'kind', 'long', 'share_type', 'SH', 'value', 700, 'shares', 70, 'weight', 0.7, 'issuer_name', 'ALPHA INDS INC', 'title_of_class', 'COM', 'source_rows', 2),
          jsonb_build_object('cusip', '000000208', 'kind', 'long', 'share_type', 'SH', 'value', 300, 'shares', 30, 'weight', 0.3, 'issuer_name', 'BRAVO HLDGS CORP', 'title_of_class', 'CL A', 'source_rows', 1))),
      jsonb_build_object('cik', '0009970001', 'period', '2026-06-30', 'filed_date', '2026-08-14', 'first_filed', '2026-08-14', 'amended', false,
        'total_value', 1500, 'positions', 2, 'options_value', 400, 'options_count', 1,
        'top1_pct', 0.6, 'top5_pct', 1, 'top10_pct', 1, 'retained_pct', 0.5,
        'headline', jsonb_build_object('opened', 1, 'exited', 1, 'added', 1, 'trimmed', 0, 'held', 0),
        'filings', jsonb_build_array(jsonb_build_object('accession', '0009970001-26-000002', 'form', '13F-HR', 'amendment_type', null,
          'filed_date', '2026-08-14', 'source_url', 'https://www.sec.gov/Archives/edgar/data/9970001/000997000126000002/0009970001-26-000002-index.htm',
          'in_effect', true, 'row_count', 3, 'totals_match', true)),
        'holdings', jsonb_build_array(
          jsonb_build_object('cusip', '000000109', 'kind', 'long', 'share_type', 'SH', 'value', 900, 'shares', 80, 'weight', 0.6, 'issuer_name', 'ALPHA INDS INC', 'title_of_class', 'COM', 'source_rows', 1),
          -- A CUSIP that was not sent with the securities: it gets a row from its filed name.
          jsonb_build_object('cusip', '000000307', 'kind', 'long', 'share_type', 'PRN', 'value', 600, 'shares', 550, 'weight', 0.4, 'issuer_name', 'CHARLIE TECHNOLOGIES INC', 'title_of_class', 'NOTE', 'source_rows', 1),
          jsonb_build_object('cusip', '000000109', 'kind', 'call', 'share_type', 'SH', 'value', 400, 'shares', 35, 'weight', null, 'issuer_name', 'ALPHA INDS INC', 'title_of_class', 'COM', 'source_rows', 1)))),
    'selection', jsonb_build_array(
      jsonb_build_object('cik', '0009970001', 'tracked', true, 'rank', 1, 'reason', null),
      jsonb_build_object('cik', '0009970002', 'tracked', false, 'rank', null, 'reason', 'no holdings report on record')),
    'checked', jsonb_build_array('0009970001'));

  result := public.ingest_fund_filings(payload);
  assert (result ->> 'funds')::int = 2, format('funds stored: %s', result);
  assert (result ->> 'quarters')::int = 2 and (result ->> 'holdings')::int = 5 and (result ->> 'filings')::int = 2, format('quarters stored: %s', result);
  assert (result ->> 'linked')::int >= 1, 'a security was linked to its company';

  select id into fund from public.funds where cik = '0009970001';
  -- The fund's row repeats its newest quarter, and names its largest positions with the company's logo.
  select to_jsonb(f) into j from public.funds f where f.id = fund;
  assert j ->> 'latest_period' = '2026-06-30' and j ->> 'latest_filed' = '2026-08-14', format('latest quarter: %s', j);
  assert (j ->> 'total_value')::numeric = 1500 and (j ->> 'positions')::int = 2, 'latest figures';
  assert (j ->> 'tracked')::boolean and (j ->> 'selection_rank')::int = 1 and j ->> 'checked_at' is not null, 'selection and check time';
  assert jsonb_array_length(j -> 'top_holdings') = 2, 'top holdings leave options out';
  assert j -> 'top_holdings' -> 0 ->> 'ticker' = 'FNDT.B' and (j -> 'top_holdings' -> 0 ->> 'company_id')::uuid = co
     and j -> 'top_holdings' -> 0 ->> 'logo_url' = 'https://example.com/fndt.png', format('top holding: %s', j -> 'top_holdings');
  assert j -> 'headline' ->> 'opened' = '1', 'headline kept';
  assert (select kind from public.funds where cik = '0009970002') = 'exception'
     and (select manager from public.funds where cik = '0009970002') is null, 'exception stored, empty manager is null';
  assert not exists (select 1 from public.funds where slug = 'bad'), 'a malformed fund is left out';

  -- Share classes link whatever the punctuation; an option has no weight and is in no total.
  assert (select company_id from public.securities where cusip = '000000109') = co, 'BRK.B-style ticker linked';
  assert (select name from public.securities where cusip = '000000307') = 'CHARLIE TECHNOLOGIES INC', 'unsent CUSIP got a row';
  assert (select checked_at from public.securities where cusip = '000000208') is null, 'an unchecked security waits for the next run';
  select sum(weight) into v from public.fund_holdings where fund_id = fund and period = '2026-06-30';
  assert v = 1, format('weights sum to %s', v);
  assert (select weight from public.fund_holdings where fund_id = fund and kind = 'call') is null, 'option has no weight';
  select sum(value) into v from public.fund_holdings where fund_id = fund and period = '2026-06-30' and kind = 'long';
  assert v = (select total_value from public.fund_quarters where fund_id = fund and period = '2026-06-30'), 'long values add up to the total';

  -- Sending a quarter again replaces it; a later run never erases a ticker with null.
  result := public.ingest_fund_filings(jsonb_build_object(
    'securities', jsonb_build_array(jsonb_build_object('cusip', '000000109', 'ticker', null, 'sector', null)),
    'quarters', jsonb_build_array(payload -> 'quarters' -> 1)));
  select count(*) into n from public.fund_holdings where fund_id = fund;
  assert n = 5, format('re-ingest left %s holdings', n);
  assert (select ticker from public.securities where cusip = '000000109') = 'FNDT.B'
     and (select sector from public.securities where cusip = '000000109') = 'Technology', 'known ticker and sector survive a null';
  select count(*) into n from public.fund_filings where fund_id = fund;
  assert n = 2, 'filings are not duplicated';

  -- What the sync reads back.
  select count(*) into n from public.fund_known_filings() where cik = '0009970001';
  assert n = 2, 'known filings';
  j := public.fund_sync_state(10);
  assert exists (select 1 from jsonb_array_elements(j -> 'funds') f where f ->> 'cik' = '0009970001' and (f ->> 'retained_pct')::numeric = 0.5), 'sync state carries the rule''s inputs';
  assert exists (select 1 from jsonb_array_elements(j -> 'unmapped') u where u ->> 'cusip' = '000000208'), 'unmapped securities are listed';
  assert not exists (select 1 from jsonb_array_elements(j -> 'unmapped') u where u ->> 'cusip' = '000000109'), 'mapped securities are not';

  -- A payload that breaks a rule is refused whole.
  begin
    perform public.ingest_fund_filings(jsonb_build_object('quarters', jsonb_build_array(jsonb_build_object('cik', '0000000000', 'period', '2026-06-30'))));
    raise exception 'a quarter for an unknown fund was stored';
  exception when raise_exception then
    if sqlerrm not like '%unknown fund%' then raise; end if;
  end;

  -- Anyone may read; nobody but the service role may write or call the ingest.
  set local role anon;
  select count(*) into n from public.fund_holdings;
  assert n >= 5, 'anon reads holdings';
  select count(*) into n from public.funds where tracked;
  assert n >= 1, 'anon reads funds';
  perform 1 from public.fund_quarters;
  perform 1 from public.fund_filings;
  perform 1 from public.securities;
  begin
    insert into public.funds (cik, slug, name) values ('0009970009', 'nope', 'Nope');
    raise exception 'anon inserted a fund';
  exception when insufficient_privilege then null;
  end;
  begin
    delete from public.fund_holdings;
    raise exception 'anon deleted holdings';
  exception when insufficient_privilege then null;
  end;
  begin
    update public.securities set ticker = 'X';
    raise exception 'anon changed a security';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.ingest_fund_filings('{}'::jsonb);
    raise exception 'anon called the ingest';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.fund_sync_state(1);
    raise exception 'anon read the sync state';
  exception when insufficient_privilege then null;
  end;
  reset role;
  raise notice 'OK  funds: ingest, weights, company links, re-ingest, selection, RLS';
end;
$$;

-- Stakes (Schedule 13D / 13G): ingest, company links, re-ingest, parser versions, state, RLS ---------
-- The payload is what the parser builds from four real filings in src/__tests__/fixtures/stakes
-- (Elliott in Southwest Airlines, 2024 and 2026; a 13D in FutureFuel; a 13G/A in ACP Holdings).
do $$
declare
  luv     uuid;
  ff      uuid;
  payload jsonb := '[{"accession_number": "0000902664-26-001872", "form": "SCHEDULE 13D/A", "schedule": "13D", "is_amendment": true, "filed_date": "2026-04-03", "accepted_at": "2026-04-04T00:00:33.000Z", "filing_url": "https://www.sec.gov/Archives/edgar/data/92380/000090266426001872/0000902664-26-001872-index.htm", "parser_version": 1, "amendment_no": 14, "filer_cik": "0001791786", "filer_name": "Elliott Investment Management L.P.", "filers": [{"name": "Elliott Investment Management L.P.", "cik": "0001791786", "percent": 4.9, "shares": 24308000}], "subject_cik": "0000092380", "subject_name": "SOUTHWEST AIRLINES CO", "cusip": "844741108", "class_title": "Common Stock, par value $1.00 per share", "percent_of_class": 4.9, "shares": 24308000, "event_date": "2026-04-02", "purpose": "The Reporting Person reduced the economic exposure of the Elliott Funds for portfolio management purposes. The Elliott Funds remain significant shareholders of the Issuer based on the Reporting Person''s confidence that the Issuer''s execution of ongoing strategic initiatives will translate to greater", "source_format": "xml", "parse_status": "parsed", "parse_note": null, "document_url": "https://www.sec.gov/Archives/edgar/data/92380/000090266426001872/primary_doc.xml"}, {"accession_number": "0000902664-24-005965", "form": "SC 13D/A", "schedule": "13D", "is_amendment": true, "filed_date": "2024-10-24", "accepted_at": "2024-10-24T12:30:19.000Z", "filing_url": "https://www.sec.gov/Archives/edgar/data/92380/000090266424005965/0000902664-24-005965-index.htm", "parser_version": 1, "amendment_no": null, "filer_cik": "0001791786", "filer_name": "Elliott Investment Management L.P.", "filers": [{"name": "Elliott Investment Management L.P.", "cik": "0001791786", "percent": null, "shares": null}], "subject_cik": "0000092380", "subject_name": "SOUTHWEST AIRLINES CO", "cusip": null, "class_title": null, "percent_of_class": 10.2, "shares": null, "event_date": "2024-10-23", "purpose": "Item 4 of the Schedule 13D is hereby amended and supplemented to add the following: On October 23, 2024, EIM and the Elliott Funds entered into a cooperation agreement with the Issuer (the “ Cooperation Agreement ”). Concurrent with the execution of the Cooperation Agreement, the Elliott Funds and E", "source_format": "html", "parse_status": "parsed", "parse_note": null, "document_url": "https://www.sec.gov/Archives/edgar/data/92380/000090266424005965/p24-3063sc13da.htm"}, {"accession_number": "0001493152-26-052855", "form": "SCHEDULE 13D", "schedule": "13D", "is_amendment": false, "filed_date": "2026-11-17", "accepted_at": "2026-11-17T21:30:06.000Z", "filing_url": "https://www.sec.gov/Archives/edgar/data/1337298/000149315226052855/0001493152-26-052855-index.htm", "parser_version": 1, "amendment_no": null, "filer_cik": "0002153965", "filer_name": "222 Capital, U/I dated March 25, 2003", "filers": [{"name": "222 Capital, U/I dated March 25, 2003", "cik": "0002153965", "percent": 9.7, "shares": 4271275}, {"name": "CNN 7.5, U/I dated March 25, 2003", "cik": "0002153953", "percent": 9.7, "shares": 4271275}, {"name": "Aloha 75, U/I dated March 25, 2003", "cik": "0002153972", "percent": 9.7, "shares": 4271275}, {"name": "Orange Tree, U/I dated March 25, 2003", "cik": "0002153954", "percent": 9.7, "shares": 4271275}], "subject_cik": "0001337298", "subject_name": "FutureFuel Corp.", "cusip": "36116M106", "class_title": "Common Stock", "percent_of_class": 9.7, "shares": 4271275, "event_date": "2026-11-13", "purpose": "The information included in Item 3 of this Schedule 13D is incorporated herein by reference. General The Reporting Persons intend to review their investments in the Issuer on a continuing basis. Any actions the Reporting Persons might undertake will be dependent upon the Reporting Persons'' review of", "source_format": "xml", "parse_status": "parsed", "parse_note": null, "document_url": "https://www.sec.gov/Archives/edgar/data/1337298/000149315226052855/primary_doc.xml"}, {"accession_number": "0001076809-26-000192", "form": "SCHEDULE 13G/A", "schedule": "13G", "is_amendment": true, "filed_date": "2026-11-17", "accepted_at": "2026-11-17T20:08:36.000Z", "filing_url": "https://www.sec.gov/Archives/edgar/data/2111542/000107680926000192/0001076809-26-000192-index.htm", "parser_version": 1, "amendment_no": 1, "filer_cik": "0001076809", "filer_name": "Glazer Capital, LLC", "filers": [{"name": "Glazer Capital, LLC", "cik": null, "percent": 5.3, "shares": 1174023}, {"name": "Paul J. Glazer", "cik": null, "percent": 5.3, "shares": 1174023}], "subject_cik": "0002111542", "subject_name": "ACP Holdings Acquisition Corp", "cusip": "G0113G101", "class_title": "Common Stock", "percent_of_class": 5.3, "shares": 1174023, "event_date": "2026-09-30", "purpose": null, "source_format": "xml", "parse_status": "parsed", "parse_note": null, "document_url": "https://www.sec.gov/Archives/edgar/data/2111542/000107680926000192/primary_doc.xml"}]'::jsonb;
  result  jsonb;
  n       integer;
  s       jsonb;
begin
  insert into public.companies (ticker, cik, company_name) values ('LUVT', '0000092380', 'Southwest Test Co') returning id into luv;

  result := public.ingest_stake_filings(jsonb_build_object('filings', payload,
    'state', jsonb_build_object('newest_day_done', '2026-11-18', 'backfill_next_day', '2026-11-17', 'backfill_until', '2024-11-19')));
  assert (result ->> 'filings')::int = 4, format('4 filings stored, got %s', result);
  assert (result ->> 'linked')::int = 2, format('two Southwest filings linked by CIK, got %s', result);
  assert (select company_id from public.stake_filings where accession_number = '0000902664-26-001872') = luv, 'linked to the company with that CIK';
  assert (select percent_of_class from public.stake_filings where accession_number = '0000902664-26-001872') = 4.9, 'percent stored';
  assert (select amendment_no from public.stake_filings where accession_number = '0000902664-26-001872') = 14, 'amendment number';
  assert (select jsonb_array_length(filers) from public.stake_filings where accession_number = '0001493152-26-052855') = 4, 'every reporting person kept';
  assert (select purpose from public.stake_filings where accession_number = '0000902664-26-001872') like 'The Reporting Person reduced%', 'Item 4 kept';
  assert (select company_id from public.stake_filings where accession_number = '0001493152-26-052855') is null, 'a company the app does not have stays unlinked';

  -- A company added later picks up the stakes already stored about it.
  insert into public.companies (ticker, cik, company_name) values ('FFT', '0001337298', 'FutureFuel Test') returning id into ff;
  assert (select company_id from public.stake_filings where accession_number = '0001493152-26-052855') = ff, 'linked when the company arrives';

  -- Re-ingest is idempotent; an older parser never overwrites a newer one; a newer one does.
  result := public.ingest_stake_filings(jsonb_build_object('filings', payload));
  assert (select count(*) from public.stake_filings where accession_number in (select x ->> 'accession_number' from jsonb_array_elements(payload) x)) = 4, 'no duplicates';
  update public.stake_filings set parser_version = 9 where accession_number = '0000902664-26-001872';
  perform public.ingest_stake_filings(jsonb_build_object('filings', jsonb_build_array(payload -> 0 || jsonb_build_object('percent_of_class', 1.0))));
  assert (select percent_of_class from public.stake_filings where accession_number = '0000902664-26-001872') = 4.9, 'older parser ignored';
  perform public.ingest_stake_filings(jsonb_build_object('filings', jsonb_build_array(payload -> 0 || jsonb_build_object('percent_of_class', 5.1, 'parser_version', 10))));
  assert (select percent_of_class from public.stake_filings where accession_number = '0000902664-26-001872') = 5.1, 'newer parser replaces';

  -- Bad rows are left out, not stored half-way.
  result := public.ingest_stake_filings(jsonb_build_object('filings', jsonb_build_array(
    payload -> 1 || jsonb_build_object('accession_number', 'nope'),
    payload -> 1 || jsonb_build_object('accession_number', '0000000000-26-000001', 'schedule', '13F'),
    payload -> 1 || jsonb_build_object('accession_number', '0000000000-26-000002', 'filing_url', 'https://example.com/x'),
    payload -> 1 || jsonb_build_object('accession_number', '0000000000-26-000003', 'percent_of_class', 140))));
  assert (result ->> 'filings')::int = 1, format('only the row with a bad percent is kept (percent dropped), got %s', result);
  assert (select percent_of_class from public.stake_filings where accession_number = '0000000000-26-000003') is null, 'impossible percent dropped';

  -- State: keys given are set, keys left out stay.
  perform public.ingest_stake_filings(jsonb_build_object('state', jsonb_build_object('backfill_next_day', '2026-11-10')));
  s := public.stake_sync_status(array['0000902664-26-001872', '0000000000-26-000099'], 1);
  assert s -> 'state' ->> 'newest_day_done' = '2026-11-18', 'state kept';
  assert s -> 'state' ->> 'backfill_next_day' = '2026-11-10', 'state moved';
  assert s -> 'known' = '["0000902664-26-001872"]'::jsonb, format('known accessions, got %s', s -> 'known');
  assert (s -> 'company_ciks') ? '0000092380', 'company CIKs padded';
  assert (public.stake_sync_status(array['0000902664-26-001872'], 11) -> 'known') = '[]'::jsonb, 'a newer parser reads it again';

  -- Anonymous users read filings, and nothing else.
  set local role anon;
  select count(*) into n from public.stake_filings;
  assert n >= 5, 'anon reads stake filings';
  begin
    perform 1 from public.stake_sync_state;
    raise exception 'anon read the sync state';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.ingest_stake_filings('{}'::jsonb);
    raise exception 'anon called the ingest';
  exception when insufficient_privilege then null;
  end;
  begin
    delete from public.stake_filings;
    raise exception 'anon deleted stake filings';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.stake_sync_status('{}', 1);
    raise exception 'anon read the sync status';
  exception when insufficient_privilege then null;
  end;
  reset role;
  raise notice 'OK  stakes: ingest, company links, late links, parser versions, state, RLS';
end;
$$;
