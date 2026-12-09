# InsiderPulse

**Real-time SEC Form 4 insider-trading tracker for iOS, Android and web.**
InsiderPulse reads every insider filing on SEC EDGAR — the whole US market, not a
hand-picked list — and separates the trades that mean something (an executive buying
their own stock on the open market) from the noise (pre-planned 10b5-1 sales, tax sales,
option cash-outs, stock awards). It shows them as a plain-English live feed, scores every
stock with an **Insider Signal** that explains itself, charts buying vs. selling, streams
live prices and pushes an alert when a CEO or CFO buys $1M+ of their own stock.

It also reads each company's **10-K and 10-Q**: what changed in its risk factors and MD&A
since the previous filing, with every claim backed by a quote checked word for word
against the filing, and a **Report Score** computed only from the reported numbers and
counted risk changes. An **earnings calendar** shows who reports next (the week as a strip
of days, before the open and after the close), each company's record against estimates over
up to eight quarters, which companies' insiders bought on the open market in the 90 days
before, and how each result landed and how the stock moved on it.

**A known data gap:** the backend stores a report date only for the quarter it saw on the
calendar; past quarters fetched as results have none (on the live database every dated result
is from October 2026 on). "Usually moves ±x%" needs three dated reports with closes around
them, so it appears only as quarters accrue; until then the company page says how the stock
moved after its last report. Filling past report dates (from a paid calendar history, or from
the day of each 8-K item 2.02 on EDGAR) would light it up without any app change.

Every trade read in detail carries one plain line on **why it matters** (routine, one of
several insiders buying within days, a first buy in months, their largest), and every insider
has a **profile**: where they file, each open-market buy with the stock's move one, three and
six months later, and all their filings. Both are worked out on the phone from the public
tables; a window that has not passed, or has no prices, reads "not yet", never zero.

The app has five tabs: **Home · Insiders · Filings · Earnings · Watchlist**.

> Information provided is strictly for educational and analytical purposes and does not
> constitute investment advice.

| Layer | Technology |
| --- | --- |
| Mobile client | React Native 0.88 (Expo SDK 58) + TypeScript, React Navigation 7, Zustand, TanStack Query |
| Charts | Victory Native (Skia) + a Skia sentiment gauge |
| Offline cache | TanStack Query persisted to AsyncStorage (serve-from-cache-first) |
| Backend | Supabase — PostgreSQL, Auth, Realtime, Row Level Security |
| Serverless | Supabase Edge Functions `fetch-sec-filings` and `analyze-filings` (Deno), scheduled with pg_cron |
| Data | SEC EDGAR (`data.sec.gov`, no key), SEC XBRL company facts, Finnhub REST + WebSocket |
| Filing analysis | Claude Haiku 5.5 (structured output) on new / reworded paragraphs only |

---

## Architecture

```
 pg_cron (every 2 min) ──POST {"mode":"auto"}──▶ Edge Function: fetch-sec-filings (Deno)
                                                  │ one run at a time (database lease), ~100 s budget
                                                  │ 1. latest   EDGAR latest-filings feed (new Form 4s)
                                                  │ 2. reparse  rows written by an older parser
                                                  │ 3. backfill EDGAR daily indexes, 90 days, newest first
                                                  │ 4. marketcaps Finnhub, companies with recent signal trades
                                                  │ each filing = 1 SEC request (full submission: header + XML),
                                                  │ 150 ms apart; issuers are created on the fly
                                                  ▼
 PostgreSQL ── trigger on_insider_transaction_change ──▶ recalculate_wisi_score()
      │                                                    ├─ Insider Signal (company_signal)
      │                                                    └─ spec WISI            ──▶ sentiment_scores
      └─ Supabase Realtime (insider_transactions, sentiment_scores)
                     │
                     ▼
 pg_cron (every 5 min) ──POST {"mode":"auto"}──▶ Edge Function: analyze-filings (Deno)
                                                  │ 1. discover new 10-K / 10-Q of companies on a watchlist or with
                                                  │    an insider buy in 90 days (one SEC request per company)
                                                  │ 2. analyse the newest queued filing: section it, diff it against the
                                                  │    prior filing of the same form, read XBRL numbers, send only new /
                                                  │    reworded paragraphs to Claude, check every quote, save + score
                                                  │    (save_filing_report → compute_report_score), push watchers
 pg_cron (hourly) ──POST {"mode":"earnings"}──▶ same function: Finnhub earnings calendar, past results, logos
                     │
                     ▼
 Expo app ── Home (insider buys, new reports, who reports this week)
             Insiders (live trades, leaderboard) · Filings (reports) · Earnings (calendar, results) · Watchlist
             Company detail (Insider Signal, Report Score, earnings, "Why this score", chart, live price)
             Filing report (score breakdown, risks / positives with quotes, numbers) · Settings
```

### The Report Score (0–100)

Computed in the database (`compute_report_score`) from numbers code produced — never from
the model's wording:

| Part | Points | From |
| --- | --- | --- |
| Revenue growth (year over year) | 25 | XBRL: −10% or worse = 0, flat = 12.5, +15% or better = 25 |
| Operating cash flow (year over year) | 20 | XBRL, same scale; negative cash flow = 0 |
| Profitability | 20 | XBRL net income: profit and growing 20, profit 13, loss narrowing 7, loss widening 0 |
| New and changed risks | 25 | change detector: 25 − 5 per new − 2 per reworded + 2 per dropped risk |
| Risk language stability | 10 | share of Risk Factors rewritten (Lazy Prices, Cohen et al. 2020) |

A part without data scores half and is marked "no data". Labels: Strong ≥ 70, Mixed ≥ 55,
Weak ≥ 40, Concerning below. Scores compare reports of the same form (10-K with 10-K,
10-Q with 10-Q); the weights are a starting point to be fitted against later returns.
Quality check of the first ten live reports: `docs/eval/2026-10-29-filing-reports.md`.

### No account needed

The first time it is opened the app shows a welcome: the logo draws itself in, then **Sign
up**, **Log in** or **Continue without signing up**. Any answer is remembered on the phone
(`insiderpulse.welcome-seen` in AsyncStorage; `src/lib/welcome.ts`, `src/store/welcomeStore.ts`,
`src/screens/auth/WelcomeCover.tsx`), so every later open goes straight to Today; someone
already signed in never sees it. Settings › "Sign up or log in" opens it again. On the web,
`?welcome=skip` starts past it and `?welcome=show` forces it (for demos and screenshots).

Trades, prices, earnings and filings are readable with the
publishable key alone, and a watchlist built without an account is kept on the phone
(`src/lib/guestWatchlist.ts`). An account is asked for only where one is needed: Alerts, and
keeping the watchlist on every device. Signing in moves the phone's list into the account
(`moveGuestWatchlist` in `src/store/authStore.ts`). The welcome, sign-in and register screens
are pushed on top of the app from Settings, Alerts and the Watchlist.

### What counts as a signal

Every Form 4 is stored (one row per filing), but only **discretionary open-market trades**
move the score. The parser classifies each filing from its transaction codes, the Rule 10b5-1
checkbox and the footnotes:

| Trade | Example card | Counts? |
| --- | --- | --- |
| Open-market purchase (`P`) | *Bought $2.1M · +35% stake* | **Yes (buy)** |
| Open-market sale (`S`) the insider chose to make | *Sold $450K · Sold 12% of stake* | **Yes (sell)** |
| Sale under a pre-scheduled Rule 10b5-1 plan | *Sold $3.7M · 10b5-1 plan · routine* | No |
| Sale to cover taxes on vesting ("sell to cover") | *Sold $938K to cover taxes* | No |
| Options exercised and sold in the same filing | *Exercised options, sold $32.2M* | No |
| Awards, exercises, tax withholding, gifts (`A`, `M`, `F`, `G`, …) | *Received 12,000 shares* | No |
| A price that can't be right (see below) | *Bought 40,000,000 shares · Price looks wrong in filing* | No |

Group members (a fund, its general partner, a director who controls it) often each file a
Form 4 for the same trade; identical trades (same company, date, shares and price) count once
and are folded into one feed card.

**Price sanity checks.** Some filers type the total dollar amount into the price field
(40,000,000 shares "at $40,000,000" = $1.6 quadrillion). An open-market trade is flagged
(`price_suspect`) and never counts when it is worth more than $20B, more than half the
company's market cap (more than $500M while the market cap is unknown), or its price is 20×
off the company's other trades within 45 days. Flags are re-evaluated whenever the company is
re-scored (new filing, new market cap, nightly job); dates after the filing date are treated as
typos and replaced by the filing date.

### The Insider Signal (0–100)

Only discretionary open-market trades of **$10K+** in the **last 90 days** count. Every stock
starts at 50:

```
points(insider) = base × role × size × conviction
  base        +6 for buying, −3 for selling (insiders sell for many reasons, they buy for one)
  role        CEO / CFO 1.5 · director 1.0 · other officer / 10% owner 0.7 · other 0.5
  size        log10(recency-weighted $ / 10,000) + 0.5, clamped 0–4   ($100K → 1.5, $1M → 2.5, $10M → 3.5)
  recency     trades 0–30 days old ×1.0 · 31–60 days ×0.7 · 61–90 days ×0.4
  conviction  buys opening a position or growing it ≥50% ×1.4, ≥10% ×1.2 ·
              sales of ≥50% of it ×1.4, ≥20% ×1.2, <5% ×0.7
cluster       +4 per additional buyer (max +12) · −2 per additional seller (max −6)
score         clamp(50 + Σ points + cluster, 0, 100)
label         ≥75 Strong buying · ≥58 Buying · ≤25 Strong selling · ≤42 Selling · else Neutral
              · "No signal" when nothing qualifies
```

Example: Intel's CEO bought $10.0M on Aug 11 (50 days ago → counts 70%, $7.0M → size 3.35):
6 × 1.5 × 3.35 = **+30.2**, so INTC scores **80 — Strong buying**. The company screen shows
exactly this breakdown ("Why this score"), computed by the `company_signal_breakdown` RPC — the
same function the stored score is built from, so the rows always add up.

### The spec WISI (kept for comparison)

```
WISI_i = Σ_j ( V_j · W_role,j / MarketCap_i ) · δ_j        V_j = shares_j × price_j
```

* **Role weight** `W_role`: CEO / CFO **1.5** · Director / board **1.0** · 10% owner / officer **0.7** · other **0.5**
* **Direction** `δ`: `P` **+1** · `S` **−1** (planned or not) · everything else **0**; 90-day window.
* **Gauge**: `index = 50 + 50·tanh(500·WISI)` → ≥ 60 Bullish, ≤ 40 Bearish.

Dividing by market cap flattens almost every large company to "Neutral", and counting
10b5-1 / tax sales makes routine selling look bearish — which is why the app leads with the
Insider Signal and shows the WISI as a secondary "Classic WISI" stat.

Both scores live in PostgreSQL: every insert/update/delete on `insider_transactions` (and every
market-cap change) re-scores the company, and a daily cron job rolls the 90-day window forward.

---

## Repository layout

```
App.tsx, index.ts, app.config.ts      Expo entry points and app config
src/
  config/env.ts                       EXPO_PUBLIC_* config; refuses secret/service_role keys
  lib/                                supabase client, secure storage adapter, API, Finnhub, push, cache
  store/authStore.ts                  Zustand auth state (session restore on boot)
  navigation/                         AuthStack (Login, Register) / AppStack (5 tabs + Company, Insider, Report, Settings)
  screens/                            Home, Insiders (Feed + Signals + Congress + Funds), Filings, Earnings, Watchlist,
                                      CompanyDetail, InsiderProfile, CongressMember, Fund, FilingReport, Settings, auth screens
  components/                         TradeCard, SentimentGauge, BuySellChart, TickerSearchModal, …
  __tests__/                          Jest unit + component tests
supabase/
  migrations/                         Phase 1 schema/RLS · Phase 2 ingestion · Phase 3 WISI · Phase 5 realtime/charts ·
                                      Phase 6 profiles · seed · cron · v2 market-wide + Insider Signal · v2.1 option sales
  functions/fetch-sec-filings/        Form 4 Edge Function entry point + request validation
  functions/analyze-filings/          10-K / 10-Q reports and the earnings job
  functions/sync-congress/            stores Congress trades read by scripts/congress-sync.mjs (not deployed yet)
  functions/sync-funds/               reads Form 13F holdings of the listed funds from EDGAR, daily (not deployed yet)
  functions/sync-stakes/              reads 5% stakes (Schedule 13D / 13G) from EDGAR, daily, with a resumable two-year backfill (not deployed yet)
  functions/_shared/                  EDGAR client, Form 4 parser, pipelines, push, Finnhub; sectioner,
                                      change detector, XBRL reader, model step, quote checker, earnings
  functions/tests/                    Deno tests with real Form 4, 10-K / 10-Q, XBRL fixtures and recorded model replies
  verification/                       Trigger audit (SQL Editor) + automated SQL checks
scripts/                              verify-db.sh, check-client-secrets.mjs, congress-sync.mjs (House trade reports),
                                      funds-load.mjs (first load of 13F holdings)
.github/workflows/                    ci.yml, congress-sync.yml (the scheduled Congress sync)
docs/                                 screenshots, evaluations of the filing reports
```

---

## 1. Backend setup (Supabase)

Prerequisites: Node.js 20+, the Supabase CLI (`npx supabase …` works without a global install).

```bash
npx supabase login
npx supabase link --project-ref pnxzcywtjucanmwmmvsr     # asks for the database password
npx supabase db push                                    # applies supabase/migrations/*
```

Function secrets (`SUPABASE_URL` and the Supabase API keys are injected automatically):

```bash
cp supabase/functions/.env.example supabase/functions/.env   # then edit it
#   SEC_USER_AGENT="InsiderPulse Senior Design Project you@example.com"   (required by the SEC)
#   INGEST_SECRET=<openssl rand -hex 32>                                   (used by pg_cron)
#   FINNHUB_API_KEY=<your key>                                            (market caps, earnings)
#   ANTHROPIC_API_KEY=<your key>                                          (filing reports)
npx supabase secrets set --env-file supabase/functions/.env
npx supabase functions deploy fetch-sec-filings
npx supabase functions deploy analyze-filings
```

Enable the schedule by storing the two values the cron job reads (SQL Editor):

```sql
select vault.create_secret('https://pnxzcywtjucanmwmmvsr.supabase.co', 'insiderpulse_project_url');
select vault.create_secret('<same value as INGEST_SECRET>',            'insiderpulse_ingest_secret');
```

From then on pg_cron calls the function every 2 minutes in `auto` mode: new filings first,
then the 90-day backfill (≈ 350 filings per run; the full backfill of ~30,000 filings takes
2–3 hours and resumes where it left off). Once caught up, a run costs one SEC request and
about a second. Two daily jobs re-score every company (05:17 UTC, rolls the 90-day window)
and trim pg_cron's run history to a week (04:41 UTC). To run the ingestion by hand:

```bash
curl -X POST https://pnxzcywtjucanmwmmvsr.supabase.co/functions/v1/fetch-sec-filings \
  -H "x-ingest-secret: $INGEST_SECRET" -H "Content-Type: application/json" -d '{"mode":"auto"}'
```

| Payload | What it does |
| --- | --- |
| `{"mode":"auto"}` | latest filings → re-parse old rows → backfill → market caps (scheduler) |
| `{"mode":"latest","maxPages":4}` | only the EDGAR latest-filings feed |
| `{"mode":"backfill","days":90}` or `{"mode":"backfill","day":"2026-09-15"}` | EDGAR daily indexes |
| `{"mode":"reparse"}` | upgrade rows written by an older parser version |
| `{"tickers":["AAPL"]}`, `{"ciks":["320193"]}`, `{"symbols":["NVDA",1045810]}` | one company's last year (also used by the app's "Track" button, max 3 per call for users) |

Market-wide modes hold a database lease, so overlapping runs never double the SEC load;
a second caller gets `{"skipped": "Another ingestion run is in progress"}`.

`analyze-filings` uses the same Vault secrets. Its two jobs (`insiderpulse-analyze-filings`
every 5 minutes, `insiderpulse-fetch-earnings` hourly) are created paused; turn them on with
`select cron.alter_job((select jobid from cron.job where jobname = '<job name>'), active := true);`

| Payload (`analyze-filings`) | What it does |
| --- | --- |
| `{"mode":"auto"}` | check 10 companies in scope for new filings, analyse the newest queued one (scheduler) |
| `{"tickers":["INTC"],"lookbackDays":400}` | queue and analyse one company's filings (max 3 filings per call, `"maxFilings"`) |
| `{"tickers":["INTC"],"reanalyze":true}` | analyse again (e.g. after a prompt change) |
| `{"mode":"earnings"}` | earnings calendar (10 days back, 21 ahead), 20 past-results (companies that reported without a stored result first) and 20 logo look-ups; then "earnings result" alerts to watchers |
| `{"mode":"earnings-tomorrow"}` | "reports tomorrow" alerts to watchers (job `insiderpulse-earnings-tomorrow`, Sun–Thu 21:45 UTC, created paused) |
| `{"mode":"prices","days":740}` | end-of-day closes for missing session days (Massive; job `insiderpulse-fetch-prices`, created paused) |
| `{"mode":"test-alert"}` | as a signed-in user: one test push to the caller's own devices |

### Alerts

Six kinds of push: whale buys and cluster buys (market-wide), and insider buys, earnings
tomorrow, earnings results and filing reports for companies on the watchlist. The ingest
function sends the insider ones the moment a Form 4 lands; `analyze-filings` sends the
earnings and filing ones. Every send goes through `claim_alerts()` in the database, which
applies a per-event dedupe key, the user's quiet hours (default 10 PM–7 AM, their time zone)
and daily cap (default 10), and writes `alert_log` before the push leaves. Switches live in
`alert_preferences` (plus the two older flags on `profiles`); the app reads and writes them
through `get_alert_preferences()` / `set_alert_preferences()`. A watched company can be muted
with `watchlists.muted` (the bell next to the star on its page).

Model calls are capped at 300 calls or $3 a day (UTC; `ANALYSIS_DAILY_MAX_CALLS` /
`ANALYSIS_DAILY_MAX_USD`) and every call's cost is logged in `analysis_calls`. A filing costs
about $0.003.

### When data looks stale

The app says so itself: a small line such as "Updated Oct 28, 16 days ago" appears on Today,
Insiders, Filings and Watchlist when the newest row is old, and Earnings › Just reported lists
companies whose date has passed as "Results pending" until their numbers arrive. Nothing in the
app can restart a sync; that is done in the Supabase dashboard:

1. **Find out what stopped.** Dashboard › SQL Editor: paste and run
   `supabase/verification/03_sync_health.sql`. It reads the age of each stream, whether each
   job is active, when each last succeeded, whether the two Vault secrets exist, and what the
   Edge Functions answered.
2. **Switch on the jobs that are created paused** (earnings, prices, filing reports, the
   "reports tomorrow" alert). Until this is done, results, prices and reports only move when
   someone calls the function by hand:
   ```sql
   select cron.alter_job((select jobid from cron.job where jobname = 'insiderpulse-fetch-earnings'),    active := true);
   select cron.alter_job((select jobid from cron.job where jobname = 'insiderpulse-fetch-prices'),      active := true);
   select cron.alter_job((select jobid from cron.job where jobname = 'insiderpulse-analyze-filings'),   active := true);
   select cron.alter_job((select jobid from cron.job where jobname = 'insiderpulse-earnings-tomorrow'), active := true);
   ```
3. **If insider trades stopped** (`insiderpulse-fetch-sec-filings` runs every 2 minutes and is
   not created paused), query 5 of the health script shows why:
   - no rows at all, or query 4 lists fewer than two secrets: store the Vault secrets again
     (the two `vault.create_secret` lines above);
   - `401`: the Vault value differs from the function's `INGEST_SECRET`. Set both to the same
     value (`npx supabase secrets set INGEST_SECRET=...`, then
     `select vault.update_secret((select id from vault.secrets where name = 'insiderpulse_ingest_secret'), '<same value>');`);
   - `404`, or `500` naming a missing variable: redeploy and set the function secrets
     (`npx supabase functions deploy fetch-sec-filings`, `npx supabase secrets set --env-file supabase/functions/.env`);
   - `502` mentioning HTTP 403 or 429: the SEC is refusing or throttling the requests. Check
     that `SEC_USER_AGENT` names the project and a real contact email, and wait ten minutes;
   - the job is not active: `select cron.alter_job((select jobid from cron.job where jobname = 'insiderpulse-fetch-sec-filings'), active := true);`
   Dashboard › Edge Functions › fetch-sec-filings › Logs shows each run's own summary line.
4. **Apply new migrations and redeploy after pulling**: `npx supabase db push`, then deploy both
   functions. The gap fills itself: the next runs read the latest-filings feed, then the daily
   indexes of the days that were missed (about 350 filings a run), and the earnings job fetches
   results for the companies that reported meanwhile before anything else.

### Congress trades (House) — written, not deployed yet

The Insiders tab has a third view, **Congress**: the stock trades members of the House report
in their Periodic Transaction Reports (PTRs), with a page per member and a section at the end of
each company page. Until the steps below are done the app says "Congress trades aren't switched
on yet" and shows nothing else: no sample data ships in the app.

**What it is made of**

| Piece | File | What it does |
| --- | --- | --- |
| Parser | `src/lib/congressParse.ts` | Reads the Clerk's yearly index and the text of a PTR into rows. Pure TypeScript, shared by the sync script and the Jest tests (real 2026 filings as fixtures in `src/__tests__/fixtures/congress/`). |
| Migration | `supabase/migrations/20261114000100_congress_trades.sql` | `congress_members`, `congress_filings`, `congress_transactions`; public read through RLS like the other public tables; `ingest_congress_filings()` (service role only) links tickers to `companies` and applies amendments. |
| Edge Function | `supabase/functions/sync-congress/` | Checks the caller (`x-ingest-secret`) and the shape of the rows, then calls `ingest_congress_filings()`. No parsing. |
| Sync script | `scripts/congress-sync.mjs` | Downloads the index and each new PDF from the Clerk (one at a time, 1.5 s apart), runs `pdftotext -layout`, parses, and posts batches to `sync-congress`. `--dry-run --out file.json` reads without sending anything. |
| Schedule | `.github/workflows/congress-sync.yml` | Runs the script every three hours. |
| Checks | `supabase/verification/02_automated_checks.sql` (last block), `04_congress_health.sql` | Automated checks (`npm run test:db`); a read-only health script for the SQL Editor. |

**Why the PDFs are read in GitHub Actions and not in an Edge Function.** A PTR is a PDF. Reading
it needs poppler (`pdftotext`), which an Edge Function does not have, and a pure-JavaScript PDF
reader costs more CPU per file than the free tier's two seconds allow (a member can report 200
trades in one 40-page file, and the first run reads about 470 files). The parser is also proven
on poppler's layout output, so the job uses the same tool. The Edge Function's only job is to
write, so the service role key never leaves Supabase: GitHub holds the same `INGEST_SECRET` the
cron jobs already use.

**Numbers (every 2026 PTR in the Clerk's index on Nov 14, 2026):** 468 reports by 111 members.
410 were filed electronically and all 410 were read (3,765 transactions; 3,165 of them stocks,
of which 3,160 carry a ticker). 58 were filed on paper: they are scanned images, stored as
`unparsed` with the link to the PDF, and their trades are **not** in the app. Party and the
official spelling of each name come from the Clerk's member list (`MemberData.xml`); all 111
matched.

**Deploy checklist** (needs: the Supabase CLI logged in as the project owner, and admin rights
on the GitHub repository to add two secrets)

```bash
# 1. Database: creates the three tables (nothing else changes)
npx supabase db push

# 2. Edge Function (it reuses the INGEST_SECRET that is already set)
npx supabase functions deploy sync-congress

# 3. First load, from your own computer (about 15 minutes; needs Node 22.18+ and poppler:
#    macOS `brew install poppler`, Ubuntu `sudo apt-get install poppler-utils`)
export SUPABASE_URL=https://pnxzcywtjucanmwmmvsr.supabase.co
export INGEST_SECRET=<the same value as the functions' INGEST_SECRET>
node scripts/congress-sync.mjs --year 2026
#    Optional, earlier years: node scripts/congress-sync.mjs --year 2025
```

4. Check it: SQL Editor › paste `supabase/verification/04_congress_health.sql`. Query 1 should
   show about 470 filings and 3,700 transactions; then open the app › Insiders › Congress.
5. Keep it current: merge this branch into the default branch (GitHub only runs schedules
   there), then GitHub › Settings › Secrets and variables › Actions › add `SUPABASE_URL` and
   `INGEST_SECRET` (same values as in step 3). The job then runs every three hours; without the
   two secrets it exits quietly. To run it by hand: Actions › "Congress trades sync" › Run workflow.

Nothing in these steps touches existing tables or jobs. To undo: stop the workflow and
`drop table public.congress_transactions, public.congress_filings, public.congress_members cascade;`.

**Senate: not built.** The Senate's site (efdsearch.senate.gov) only shows reports after a
visitor accepts an agreement that the reports will not be used "for any commercial purpose,
other than by news and communications media for dissemination to the general public". A script
can tick that box (it was checked once, politely, and the search page then opened), but
accepting those terms for this app is the owner's decision, so nothing was downloaded and no
Senate code was written. The tables already carry a `chamber` column for it.

### Funds (Form 13F holdings) — written, not deployed yet

The Insiders tab has a fourth view, **Funds**: what a short list of large, concentrated
investment firms report each quarter on SEC Form 13F, a page per fund (positions, sectors,
concentration, what changed), a "Held by funds" section on each company page, and funds in
search. Until the steps below are done the app says "Fund holdings aren't switched on yet" and
shows nothing else.

**What a 13F is, and what the app does about it.** A manager lists its long US-listed positions
on a quarter's last day, up to 45 days later. So every screen says "Holdings as of Sep 30, 2026
· filed Nov 14" and nothing reads as live. Shorts, cash, bonds and most foreign shares are not
in a 13F. Put and call options are listed with the value of the shares under them: they are
shown in their own group and are in no total or weight.

| Part | Where | What it does |
| --- | --- | --- |
| Parser and rules | `supabase/functions/_shared/form13f.ts` | Reads a 13F (both XML namespace styles), adds each security's rows together, keeps options apart, handles thousands (before 2023) and dollars, merges amendments (a restatement replaces, "new holdings" adds), compares quarters by share count, maps SIC codes to sectors, and holds the selection rule. Pure TypeScript with no imports: the Edge Function, the loader and the Jest tests all use this one file. |
| The list of firms | `supabase/functions/_shared/fundSeed.ts` | 55 candidates with their SEC numbers (each checked against EDGAR), display names, who runs them where that is beyond doubt, and their logo. Being listed does not make a fund followed: the rule does. |
| Fetching | `supabase/functions/_shared/fundSync.ts` | A firm's filings from EDGAR; CUSIP to ticker through OpenFIGI (free, no key needed), then by exact name against the SEC's ticker list; sector from the issuer's SIC code. |
| Migration | `supabase/migrations/20261115000100_funds_13f.sql` | `funds`, `fund_quarters`, `fund_filings`, `securities`, `fund_holdings`; public read through RLS; `ingest_fund_filings()` (service role only); and the daily pg_cron job. |
| Edge Function | `supabase/functions/sync-funds/` | `{"mode":"sync"}` reads any 13F not stored yet, maps new CUSIPs and applies the rule; `{"mode":"ingest"}` stores batches from the loader; `{"mode":"status"}`. Same caller check as the other jobs (`x-ingest-secret`). |
| First load | `scripts/funds-load.mjs` | Reads eight quarters for every listed firm on your computer and writes ingest batches and a report (nothing is sent). |
| Checks | `supabase/verification/02_automated_checks.sql` (last block), `05_funds_health.sql` | Automated checks (`npm run test:db`); a read-only health script for the SQL Editor. |

**Which funds are followed** is a rule, applied to each firm's newest report every time the sync
runs (`selectFunds`, with tests): fewer than 150 positions, at least half the reported value in
the ten largest, and at least 60% of last quarter's positions still held; of those that pass,
the 25 largest by reported value. Index and passive managers, banks, market makers and
multi-manager firms are never followed. Two firms are followed by name and say so on their
page: ARK (several funds, traded daily) and Bridgewater (several hundred positions, high
turnover). ARK's daily holdings files are not used: its site refuses automated requests
(HTTP 403), so ARK is shown from its 13F like everyone else.

**Turning it on**

```bash
# 1. Database: creates the five tables, the ingest function and the daily job (nothing else changes)
npx supabase db push

# 2. Edge Function (it reuses SEC_USER_AGENT and INGEST_SECRET, which are already set).
#    Optional: `npx supabase secrets set OPENFIGI_API_KEY=<free key>` maps CUSIPs ten times faster.
npx supabase functions deploy sync-funds

# 3. First load, from your own computer (about 20 minutes; needs Node 22.18+).
#    The SEC refuses requests that do not say who is asking: use the same value as the function secret.
export SEC_USER_AGENT="InsiderPulse Senior Design Project you@example.com"
node scripts/funds-load.mjs --out ./funds-out
cat ./funds-out/report.txt        # the followed funds, the checks, and one fund in full to compare with its filing

# 4. Send the batches, in file-name order
export SUPABASE_URL=https://<project-ref>.supabase.co INGEST_SECRET=<the function secret>
for f in ./funds-out/batch-*.json; do
  jq -c '. + {mode:"ingest"}' "$f" | curl -sS -X POST "$SUPABASE_URL/functions/v1/sync-funds" \
    -H "x-ingest-secret: $INGEST_SECRET" -H "Content-Type: application/json" --data-binary @- | jq -c .
done
```

5. Check it: SQL Editor › paste `supabase/verification/05_funds_health.sql`. Query 2 lists the
   followed funds with their figures; query 4 must return no rows. Then open the app ›
   Insiders › Funds.
6. From then on the `insiderpulse-sync-funds` job asks EDGAR once a day for new reports (most
   arrive around Feb 14, May 15, Aug 14 and Nov 14). To run it by hand:
   `curl -X POST "$SUPABASE_URL/functions/v1/sync-funds" -H "x-ingest-secret: $INGEST_SECRET" -H "Content-Type: application/json" -d '{"mode":"sync"}'`.
   Step 3 can be skipped altogether: calling the function a few times with
   `{"mode":"sync","quarters":9}` loads the same history, about thirty reports a call.

Nothing in these steps touches existing tables or jobs. To undo: `select cron.unschedule('insiderpulse-sync-funds');`
and `drop table public.fund_holdings, public.fund_filings, public.fund_quarters, public.securities, public.funds cascade;`.

### Insider name search — one optional index

The header's search finds insiders by name ("Ryan Cohen", "Buffett", "Sternlicht") with one
`ilike` per word on `insider_transactions.reporting_owner_name`. It works as it is.
`supabase/migrations/20261119000100_insider_name_search.sql` adds a trigram index so each
`%word%` is answered from an index instead of a scan of the table; apply it with the next
`npx supabase db push` (it creates one index and nothing else). Undo:
`drop index public.insider_transactions_owner_name_trgm_idx;`.

### 5% stakes (Schedule 13D / 13G) — written, not deployed yet

The Insiders tab has a fifth view, **Stakes**: every 13D (an activist; says why in its Item 4,
"Purpose of Transaction") and 13G (a passive holder) filed about a company the app has, newest
first, a page per filing with the purpose and a link to it on EDGAR, a "5% holders" section on
each company page, stakes in search, and stakes in the Inbox for watched companies. Until the
steps below are done the view says "5% stakes aren't switched on yet".

| Part | Where | What it does |
| --- | --- | --- |
| Parser | `supabase/functions/_shared/schedule13.ts` | Reads EDGAR's daily form index (old "SC 13D" and new "SCHEDULE 13D" form types) and one filing's full submission: the structured XML cover pages used since December 2024, or the HTML/text document before, by its labelled rows. Filer, subject company (CIK), percent of class, shares, event and filing dates, 13D or 13G, amendment number, Item 4 as an excerpt (13D). What cannot be read is stored as `partial` or `unparsed` with its link; nothing is guessed. |
| The work of a call | `supabase/functions/_shared/stakeSync.ts` | New days since the last one done, then the backfill back towards two years ago, within a time budget and a number of filings per call; a filing already stored is not read again and a day is only marked done once all of it is stored, so every call is resumable. |
| Migration | `supabase/migrations/20261119000200_stakes_13dg.sql` | `stake_filings` and `stake_sync_state`; public read of `stake_filings` through RLS; `ingest_stake_filings()` and `stake_sync_status()` (service role only); a trigger that links stakes to a company added later; the `insiderpulse-sync-stakes` job (06:17 and 18:17 UTC, 400 filings a call) on the existing Vault secrets. |
| Edge Function | `supabase/functions/sync-stakes/` | `{"mode":"sync"}` (optional `max_filings` 1 to 400, default 200; `backfill` false for new days only; `days_back` 7 to 1100, default 730) and `{"mode":"status"}`. Same caller check as the other jobs (`x-ingest-secret`), deployed with `verify_jwt = false`. |
| Checks | `supabase/verification/02_automated_checks.sql` (last block), `06_stakes_health.sql` | Automated checks (`npm run test:db`); a read-only health script for the SQL Editor. |

Only filings about a company in `public.companies` are kept. Measured against EDGAR: 36 on
Nov 17 2026, 282 on Nov 10 and 249 over Nov 11 and 12 (13G amendments bunch in the weeks after a
quarter's end), 45 on Nov 15 2024. Reading runs at about 3.4 filings a second, so a call reads
about 350 in its 105 seconds. Two years is likely 40,000 to 60,000 filings: about 120 to 170
calls with `"max_filings":400`, four to six hours. The daily job alone would take months, so
drive the backfill by hand once.

**Turning it on**

```bash
# 1. Database: creates the two tables, the two functions, the trigger and the daily job
#    (and the insider-search index above, if not applied yet). Nothing else changes.
npx supabase db push

# 2. Edge Function (it reuses SEC_USER_AGENT and INGEST_SECRET, which are already set)
npx supabase functions deploy sync-stakes

# 3. Backfill two years: call it until "backfill_left_days" is 0 (about 120 to 170 calls, 4 to 6 hours).
#    Each call first reads any new days, then walks the backfill back; stop and restart at will.
export SUPABASE_URL=https://<project-ref>.supabase.co INGEST_SECRET=<the function secret>
for i in $(seq 1 250); do
  out=$(curl -sS -X POST "$SUPABASE_URL/functions/v1/sync-stakes" \
    -H "x-ingest-secret: $INGEST_SECRET" -H "Content-Type: application/json" \
    -d '{"mode":"sync","max_filings":400}')
  echo "$out" | jq -c '{read, stored, backfill_reached, backfill_left_days, pending}'
  [ "$(echo "$out" | jq -r .backfill_left_days)" = "0" ] && break
  sleep 5
done

# Where it has got to, at any time:
curl -sS -X POST "$SUPABASE_URL/functions/v1/sync-stakes" -H "x-ingest-secret: $INGEST_SECRET" \
  -H "Content-Type: application/json" -d '{"mode":"status"}' | jq .
```

4. Check it: SQL Editor › paste `supabase/verification/06_stakes_health.sql`. Query 1 shows the
   counts and how far the backfill has got; query 5 must return no rows. Then open the app ›
   Insiders › Stakes, and a company page with a 13D (Southwest Airlines has Elliott's).
5. From then on the `insiderpulse-sync-stakes` job reads the new days twice a day. A shorter or
   longer history: `{"mode":"sync","days_back":365}` sets a new horizon (kept for later calls).

Nothing in these steps touches existing tables or jobs. To undo: `select cron.unschedule('insiderpulse-sync-stakes');`,
`drop trigger companies_link_stake_filings on public.companies;` and
`drop table public.stake_filings, public.stake_sync_state cascade;`.

> **Auth tip:** hosted projects require email confirmation by default. For quick testing, turn it off
> under *Authentication → Sign In / Providers → Email*, or confirm via the emailed link.

## 2. Run the app on your phone (Expo Go)

You need [Node.js](https://nodejs.org) 22.13+ (or 24.3+) on your computer, the **Expo Go** app on
your phone (App Store / Play Store; the app is on Expo SDK 58, so update Expo Go if it is older), and
a free account at [expo.dev](https://expo.dev). Expo Go requires you to be signed in with the
**same** account in the CLI and in the app.

```bash
git clone -b insiderpulse-app https://github.com/pgedelman/cisc498-project.git
cd cisc498-project
npm install
npx expo login             # same account you use in the Expo Go app
```

Then create a file named `.env` in the project folder (next to `package.json`) with these three
lines. Get the values from a teammate in a DM, **not** from the repo or a group chat — `.env` is
git-ignored and must never be committed:

```
EXPO_PUBLIC_SUPABASE_URL=https://pnxzcywtjucanmwmmvsr.supabase.co
EXPO_PUBLIC_SUPABASE_ANON_KEY=<publishable key, starts with sb_publishable_>
EXPO_PUBLIC_FINNHUB_API_KEY=<Finnhub key>
```

Start the dev server and open the app:

```bash
npx expo start -c          # -c clears the cache; needed after any .env change
```

Scan the QR code with your iPhone's Camera app (Android: scan from inside Expo Go). The app
bundles and opens in Expo Go. Code changes reload live.

Troubleshooting:

* **Stuck on "Opening project…"** — your Wi-Fi is blocking the connection (campus networks often
  do). Stop the server (Ctrl+C) and run `npx expo start --tunnel`.
* **"Project is incompatible with this version of Expo Go"** — update Expo Go from the App Store;
  this project needs the SDK 58 version.
* **Config error screen** — `.env` is missing or a value is wrong. Fix it, then `npx expo start -c`.
* **Sign-up email never arrives** — new accounts need email confirmation, and Supabase's built-in
  mailer only delivers to members of the Supabase org (about 2 emails/hour). Ask the project owner
  to add you to the org or to confirm your user in the Supabase dashboard. The link in the email
  opens a broken localhost page; the account is still confirmed, so go back and sign in.
* **"Push notifications unsupported"** — expected in Expo Go without an EAS project id. Everything
  else works.
* A yellow warning about outdated Expo packages is harmless.

Notes:

* Only the **publishable (anon) key** goes in the app. The app refuses to start with a secret /
  `service_role` key, and `npm run check:secrets` fails the build if one appears in code, `.env`
  or an exported bundle.
* Push notifications need a physical device and an EAS project id (`npx eas init`, then set
  `EAS_PROJECT_ID`). Expo Go on Android can't receive remote pushes — use a development build
  (`npx expo run:android`).
* The web build (`npx expo start --web`) works too; `npm install` copies Skia's `canvaskit.wasm` to `public/`.

---

## Testing

```bash
npm run verify           # TypeScript + Jest (726 tests) + client secret scan
npm run test:functions   # Deno tests for the Edge Functions (real SEC fixtures, recorded model replies)
npm run test:db          # migrations + WISI / Insider Signal / reports / earnings / RLS checks on a local PostgreSQL
```

CI (`.github/workflows/ci.yml`) runs all three on every pull request.

### Verification playbook

1. **Database trigger audit** — paste `supabase/verification/01_wisi_trigger_audit.sql` into the
   SQL Editor. It inserts, updates and deletes mock transactions for a throw-away company and shows
   `sentiment_scores` recalculating after each step (every row should read `passed = true`), then
   removes the mock data.
2. **SEC rate limit** — call the function for five tickers back-to-back and check the function logs:
   every request logs `[sec] GET …` with ≥ 150 ms between requests and no HTTP 403s.
   ```bash
   curl -X POST …/functions/v1/fetch-sec-filings -H "x-ingest-secret: $INGEST_SECRET" \
     -H "Content-Type: application/json" -d '{"tickers":["AAPL","NVDA","TSLA","LEN","PLTR"],"limit":10}'
   ```
3. **WebSocket continuity** — open a company in Expo Go during market hours; the price card shows
   **LIVE** and the Metro log prints `[finnhub] connected / subscribed / trade …`. Backgrounding the app
   pauses the socket; returning reconnects and re-subscribes.
4. **Offline mode** — load the feed, enable Airplane Mode and reopen the app: cached trades, scores
   and watchlist still render and an "Offline — showing saved data" banner appears.

### Reading the app's finer points

* **Two fingers on a company's chart** measure the stretch between them: the header shows the
  dollar and percent change and both dates, and the stretch is shaded. If the earlier finger
  rests on a green dot, the reading is the gain since that insider bought, from the price in
  the filing (`src/lib/chartSpan.ts`). In a desktop browser, hold Shift and drag.
* **The glow behind the top of Today** is the market's day: green when the indexes on the tape
  rose, red-orange when they fell, brass when flat or when prices are old (`src/lib/mood.ts`).
* **A brass "LARGE BUY", "CLUSTER BUY" or "LARGE TRADE" marker** is on the few rows that are
  rare and large: an insider's open-market purchase of $10 million or more; three or more
  insiders buying $1 million between them within days (or any group reaching $10 million);
  a Congress stock trade reported above $500,000. About 1 row in 34 of the Key trades feed and
  1 in 200 Congress stock trades. Insider sales never qualify (`src/lib/notable.ts`).
* **Accessibility.** Every colour used for text holds 4.5:1 in both modes (computed in
  `src/__tests__/theme.test.ts`), every control is at least 44pt (by size or `hitSlop`), rows
  read as one element, and the price chart can be stepped through with a screen reader.

---

## Design notes

* **One row per Form 4.** The schema keys `insider_transactions` on `accession_number`, so a filing's
  lines are condensed (like OpenInsider): discretionary open-market `P`/`S` lines win over routine
  ones (10b5-1 plan, sell-to-cover), which win over awards/exercises; shares are summed, the price
  is share-weighted, the date is the latest trade date. Derivative-only filings (RSU/option grants)
  fall back to the derivative table.
* **Market-wide ingestion.** Each filing costs one SEC request: the full submission text holds the
  SEC header (form type, acceptance time in Eastern time, converted to UTC) and the Form 4 XML. The
  issuer comes from the XML and is created on the fly (ticker from the SEC ticker list, else the
  filing's trading symbol). Filings are recorded in `processed_filings` so nothing is downloaded
  twice; `edgar_days` tracks the backfill (days whose index is not published yet are retried every
  30 minutes, not every run). The latest-filings feed is requested with `owner=only` (otherwise its
  `type=4` prefix filter also returns 424B2 / 497K prospectuses) and paging stops at the first page
  with nothing new; amendments (4/A) are skipped.
* **Market caps** (spec WISI denominator and a price check) come from Finnhub, 20 companies per run,
  largest trades first; companies Finnhub doesn't know are retried weekly.
* **Scoring locks.** Re-scoring takes a row lock on the company (not an advisory lock). The nightly
  job commits after every company (a top-level `DO` block run by pg_cron) and ingestion writes rows in
  company order, so no writer holds many locks for long and two writers can't deadlock. The scoring
  trigger fires only when a column that feeds the scores changes.
* **Push tokens.** A device's token belongs to the account that signed in on it last (a trigger
  takes it off any other profile; a token is unique across profiles), signing out clears it only if
  it is still this device's, and alerts are sent once per device.
* **Parser versions.** Rows carry `parser_version`. When classification improves, the `reparse`
  step re-downloads only rows the new parser could classify differently (v3: discretionary sales,
  to detect option exercise-and-sell).
* **Security.** RLS on every table: market data is public read-only; watchlists and profiles are
  owner-only; bookkeeping tables and the SECURITY DEFINER / ingestion functions are not callable
  from the API (`anon`/`authenticated`). Sessions are stored in the iOS Keychain / Android Keystore
  (chunked `expo-secure-store` adapter).
* **Function auth.** `fetch-sec-filings` runs with `verify_jwt = false` and authenticates itself:
  `x-ingest-secret`, the secret/service key, or a signed-in user's token (users may import at most
  3 new tickers per call and never trigger alerts). This works with the new `sb_…` API keys.
* **Navigation.** The spec's "App Stack (Bottom Tab Navigator)" is a native stack wrapping the
  tabs so Company Detail (which needs a ticker) can be pushed from any tab. React Navigation 7 is
  used (the current release; same API as v6).
* **Visual design.** Described in `DESIGN.md`. An editorial look in two modes (warm near-black
  and warm paper; Settings › Appearance, or follow the phone). Serif headlines say what happened,
  Geist carries labels and controls, Geist Mono carries every figure. Brass is the one accent;
  green and red mean buying / up and selling / down only, and direction is never shown by colour
  alone: values carry a sign and rows say "buys" / "sells". All three typefaces are bundled (OFL).
* **Offline & resilience.** Queries run `offlineFirst`, retry network/408/429/5xx errors with
  exponential backoff, pause while offline and refetch on reconnect. Finnhub rate limits or missing
  quotes show a status instead of failing; the price socket reconnects with backoff. Realtime rows
  older than 3 days (backfill) are not pushed to the top of the feed.

## Known limitations

* 10b5-1 and sell-to-cover detection reads the checkbox and footnote wording; unusual phrasing can
  slip through (the card and "Why this score" always show what was counted).
* Exercise-and-sell is detected within one filing (sale ≤ 110% of the exercised shares).
* Group filings are matched on identical date, shares and price.
* Price checks are heuristics: a real trade can be held back (e.g. a huge block at a company whose
  market cap Finnhub doesn't know) and a mistyped one at a company with no other trades can slip through.
  Trades over 400 days old only get the absolute checks (> $20B, > half the company).
* Form 4/A amendments are not applied; history starts 90 days back (plus a year for tickers
  imported with "Track").
* The Finnhub key ships inside the app because the WebSocket requires it in the URL (as in the
  spec). Keep it on the free tier; rotate it if abused.
* Whale alerts go to every user with alerts enabled; per-watchlist alerts are a natural next step.
* Filing reports cover companies on a watchlist or with an insider buy in the last 90 days, from
  the day the schedule is on (older filings: run `analyze-filings` with `"lookbackDays"`).
* Report summaries and explanations are written by a model; only items whose quote is found in
  the filing are shown, but the wording of the explanation itself is not verified.
* The section finder handles the common 10-K / 10-Q layouts (tested on Apple, Intel, Microsoft,
  NVIDIA, J&J, JPMorgan); an unusual layout ends as "no sections" and is skipped.
* Insider results (`src/lib/insiderResults.ts`): each open-market buy against the S&P 500 (SPY)
  after 30, 90 and 365 days and so far, shown on an insider's page and, from three measured
  buys, as one line in the buy story. The trade history mostly starts in July 2026, so in
  November 2026 only seven insiders had three measured 30-day results and none had three at 90
  days. The tested `rankInsiders` (a "best insiders" list) has no screen yet: it ships once the
  history is backfilled, when a ranking would measure skill rather than luck.
* Earnings data comes from Finnhub's free tier; dates can move and some small companies are missing.
* Funds: a 13F is a quarter-end snapshot filed up to 45 days later, of long US-listed positions
  only; it is never the whole portfolio and never current. A change is read from share counts,
  so a stock split between two quarters looks like buying or selling. Sectors come from the
  SEC's SIC codes (with a short list of corrections for large companies the code misdescribes);
  a holding with no ticker or no code is shown under its filed name as "Unclassified". The 13F
  test fixtures are written to the SEC's schema, not copied from filings (see
  `src/__tests__/fixtures/funds/README.md`). ARK's daily files are not read.
* Member portraits are the official ones, loaded by Bioguide ID from the public-domain unitedstates/images set (`src/lib/congressPhoto.ts`); a member without one shows initials.
* Congress trades: House only. Amounts are the legal ranges, never a figure. Reports filed on
  paper (58 of 468 in 2026) are scanned and cannot be read; they are linked, not transcribed.
  An amended row replaces the earlier one only when the account, asset, direction and day are
  the same, so an amendment that corrects the *date* leaves both rows. A trade whose filed date
  is impossible (dated after its own report) is shown as filed, without a delay. Party is known
  only for sitting members. The parser depends on the layout `pdftotext -layout` produces
  (proven with poppler 24.02): a report it cannot read whole is stored as unparsed.
