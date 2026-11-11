-- Local development sample data: 20 made-up Form 4 transactions.
-- Loaded by `npx supabase db reset` (local only). Insider names are fictional.
-- Dates are relative to now() so the feed and "Biggest buys" (last 7 days)
-- always have something in them. The on_insider_transaction_change trigger
-- recomputes sentiment_scores, so the Signals leaderboard fills in too.

insert into public.insider_transactions (
  company_id, accession_number, filing_date, transaction_date,
  reporting_owner_name, owner_title, transaction_code,
  shares, price_per_share, post_transaction_shares,
  is_10b5_1, is_sell_to_cover, parser_version
)
select c.id, t.accession, now() - t.filed_ago, (now() - t.filed_ago - interval '2 days')::date,
       t.owner, t.title, t.code, t.shares, t.price, t.post_shares,
       t.is_10b5_1, t.sell_to_cover, 2
from (values
  -- Open-market buys
  ('NVDA', '0009900001-26-000001', interval '6 hours',  'Dana Whitfield',   'Chief Executive Officer', 'P',  12000, 182.40,  480000, false, false),
  ('NVDA', '0009900001-26-000002', interval '1 day',    'Marcus Ortega',    'Director',                'P',   4000, 180.15,   22000, false, false),
  ('JPM',  '0009900001-26-000003', interval '2 days',   'Helen Tran',       'Chief Financial Officer', 'P',   6500, 241.90,   91000, false, false),
  ('DIS',  '0009900001-26-000004', interval '3 days',   'Robert Klein',     'Director',                'P',  15000, 108.30,   15000, false, false),
  ('INTC', '0009900001-26-000005', interval '1 day',    'Priya Raman',      'Chief Executive Officer', 'P', 100000,  23.75,  610000, false, false),
  ('INTC', '0009900001-26-000006', interval '4 days',   'Samuel Ade',       'Director',                'P',  20000,  22.90,   58000, false, false),
  ('KO',   '0009900001-26-000007', interval '5 days',   'Linda Moreau',     'Director',                'P',   3000,  68.10,   41000, false, false),
  ('PLTR', '0009900001-26-000008', interval '12 days',  'Owen Fischer',     'Director',                'P',   9000, 155.20,   30000, false, false),
  ('WMT',  '0009900001-26-000009', interval '20 days',  'Grace Liu',        'EVP, Operations',         'P',   2500,  98.60,   12500, false, false),
  -- Discretionary open-market sales
  ('TSLA', '0009900001-26-000010', interval '8 hours',  'Victor Hale',      'Director',                'S',  25000, 412.00,  140000, false, false),
  ('TSLA', '0009900001-26-000011', interval '2 days',   'Nadia Brooks',     'Chief Financial Officer', 'S',  10000, 405.75,   60000, false, false),
  ('META', '0009900001-26-000012', interval '1 day',    'Elliot Park',      'Chief Operating Officer', 'S',   8000, 712.30,  210000, false, false),
  ('COIN', '0009900001-26-000013', interval '3 days',   'Farah Siddiqui',   'Chief Executive Officer', 'S',  30000, 318.40,  900000, false, false),
  ('ORCL', '0009900001-26-000014', interval '6 days',   'Thomas Reyes',     'EVP, Sales',              'S',  12000, 226.80,   48000, false, false),
  ('AMD',  '0009900001-26-000015', interval '9 days',   'Claire Dubois',    'Director',                'S',   5000, 241.10,   19000, false, false),
  -- Routine activity (shows under "All filings", ignored by the signal)
  ('AAPL', '0009900001-26-000016', interval '1 day',    'Jordan Bell',      'Chief Executive Officer', 'S',  50000, 268.50, 3200000, true,  false),
  ('MSFT', '0009900001-26-000017', interval '2 days',   'Alicia Gomez',     'Chief Financial Officer', 'S',   4200, 512.70,  150000, false, true),
  ('AMZN', '0009900001-26-000018', interval '4 days',   'Kevin Osei',       'SVP, Retail',             'A',  10000,   0.00,   95000, false, false),
  ('GOOGL','0009900001-26-000019', interval '5 days',   'Mei Tanaka',       'Director',                'M',   6000,  85.00,   36000, false, false),
  ('NFLX', '0009900001-26-000020', interval '7 days',   'Paul Novak',       'Chief Product Officer',   'S',   1500, 1180.00,  22000, true,  false)
) as t(ticker, accession, filed_ago, owner, title, code, shares, price, post_shares, is_10b5_1, sell_to_cover)
join public.companies c on c.ticker = t.ticker
on conflict do nothing;

-- The app only lists index members (companies.indexes → in_universe). In
-- production scripts/update-index-members.mjs sets these; locally, tag the
-- seeded companies so their trades show up. All are S&P 500 members.
update public.companies
set indexes = case
  when ticker in ('AAPL','AMD','AMZN','AVGO','COIN','GOOGL','INTC','META','MSFT','NFLX','NVDA','PLTR','TSLA')
    then array['SP500', 'NDX']
  else array['SP500']
end
where cardinality(indexes) = 0;
