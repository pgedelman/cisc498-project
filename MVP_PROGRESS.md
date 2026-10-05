# InsiderPulse — MVP Progress

A checklist tracking what is shipped against the **Mobile App Technical Architecture &
Pre-Development AI Master Specification** and the follow-up **MVP Outline**. Status key:

* `[x]` done and in the repo
* `[~]` partial — the capability exists but differs from the spec, or has a known gap
* `[ ]` not yet done

Jira board (all tickets): [KAN board on Jira](https://shauryakumar1709.atlassian.net/jira/software/projects/KAN/boards/2?filter=&groupBy=none&atlOrigin=eyJpIjoiNWQwMzgxYzY2Mzc3NDI4OTlhOWE2YTg3NmI5ZGZmMDEiLCJwIjoiaiJ9)

---

## Pre-dev setup

### Account registrations & keys

* [x] Supabase project `insider-pulse` created, URL and anon/publishable key wired into
  `src/config/env.ts` (anon only — the client refuses a service_role key)
* [x] Supabase `service_role` key stored as an Edge Function secret (`SUPABASE_SERVICE_ROLE_KEY`),
  never shipped to the client (`npm run check:secrets` enforces this)
* [x] Finnhub free-tier API key configured as `EXPO_PUBLIC_FINNHUB_API_KEY` (REST + WebSocket)
* [x] SEC EDGAR custom `User-Agent` set as `SEC_USER_AGENT` function secret, sent on every SEC
  request (`supabase/functions/_shared/edgar.ts`)

### Local developer environment

* [x] Node.js 20+ expected (CI pins the toolchain in `.github/workflows/ci.yml`)
* [x] Expo app initialised with TypeScript (`App.tsx`, `app.config.ts`, `tsconfig.json`)
* [x] Supabase CLI linked to project `pnxzcywtjucanmwmmvsr`; `npx supabase db push` applies
  everything under `supabase/migrations/`

---

## Phase 1 — Database schema, indexes & RLS

Migration: `supabase/migrations/20260928000100_phase1_core_schema.sql`

* [x] `pgcrypto` enabled for `gen_random_uuid()`
* [x] `companies` (uuid id, unique indexed `ticker` + `cik`, `company_name`, `market_cap`
  default 1e9, `created_at`)
* [x] `insider_transactions` (uuid id, FK `company_id` ON DELETE CASCADE, unique indexed
  `accession_number`, `filing_date` indexed, `transaction_date`, `reporting_owner_name`,
  `owner_title`, indexed `transaction_code`, `shares`, `price_per_share`, generated
  `total_value`, `is_direct` default true, `post_transaction_shares`, `created_at`)
* [x] `sentiment_scores` (uuid id, unique `company_id`, `wisi_score` default 0,
  `last_updated`)
* [x] `watchlists` (uuid id, FK `user_id` → `auth.users` and `company_id` → `companies`
  ON DELETE CASCADE, `UNIQUE(user_id, company_id)`, `created_at`)
* [x] RLS enabled on every table
* [x] Public `SELECT` policies for `companies`, `insider_transactions`, `sentiment_scores`
* [x] Owner-only `SELECT` / `INSERT` / `DELETE` policies for `watchlists`
  (`auth.uid() = user_id`)
* [x] Composite index `insider_transactions(company_id, filing_date DESC)`

---

## Phase 2 — SEC EDGAR ingestion pipeline

Edge Function: `supabase/functions/fetch-sec-filings/` and shared code under
`supabase/functions/_shared/`

* [x] `fetch-sec-filings` deployed on Deno
* [x] `SEC_USER_AGENT` and `SUPABASE_SERVICE_ROLE_KEY` read via `Deno.env.get()`
* [x] Submissions pulled from `https://data.sec.gov/submissions/CIK<10-digit padded>.json`
* [x] Custom `User-Agent` header on every SEC fetch
* [x] 150 ms spacing between SEC requests (stays well under 10 req/s)
* [x] POST accepts `{tickers:[…]}`, `{ciks:[…]}` or `{symbols:[…]}`
* [x] Form 4 submissions parsed: owner name, officer title, transaction code, shares,
  price per share, direct/indirect ownership
* [x] Upsert into `insider_transactions` keyed on `accession_number`
* [x] Structured JSON error responses with HTTP status codes and ingested counts
* [x] **Expanded beyond the spec:** market-wide ingestion via EDGAR latest-filings feed
  and daily indexes, `processed_filings` dedup table, `edgar_days` backfill cursor,
  parser-version aware re-parse step, auto-created issuers, Finnhub market-cap pass, and
  a database lease so overlapping scheduled runs can't double-request SEC

---

## Phase 3 — WISI math engine & triggers

Migration: `supabase/migrations/20260928000300_phase3_wisi_engine.sql` (plus v2 Insider
Signal in `20260930000100_v2_market_wide_signal.sql`)

* [x] `recalculate_wisi_score(target_company_id uuid)` PL/pgSQL function
* [x] 90-day rolling window on `filing_date`
* [x] Role multipliers CEO/CFO 1.5 · Director 1.0 · 10% Owner / Officer 0.7 · default 0.5
* [x] Directional factors P +1 · S −1 · everything else 0
* [x] `weighted_value = shares × price_per_share × role × direction`
* [x] `WISI = SUM(weighted_value) / COALESCE(market_cap, 1e9)` upserted into
  `sentiment_scores`
* [x] Trigger `on_insider_transaction_change` fires AFTER INSERT OR UPDATE on
  `insider_transactions`
* [x] **Expanded beyond the spec:** a second score, the **Insider Signal** (0–100 with a
  stated label and an RPC that returns the per-trade breakdown), ignores 10b5-1 /
  sell-to-cover / option exercise-and-sell and is what the UI leads with; the spec WISI
  is kept as a "Classic WISI" stat

---

## Phase 4 — Mobile foundation, auth & navigation

* [x] `SUPABASE_URL` / `SUPABASE_ANON_KEY` loaded securely via `src/config/env.ts`
* [x] Supabase client singleton (`src/lib/supabase.ts`) with chunked
  `expo-secure-store` adapter
* [x] Auth stack: `LoginScreen`, `RegisterScreen` (`src/navigation/AuthStack.tsx`)
* [x] App stack with bottom-tab navigator for `FeedScreen`, `WatchlistScreen`,
  `SettingsScreen` and the pushable `CompanyDetailScreen`
  (`src/navigation/{AppStack,MainTabs}.tsx`)
* [~] React Navigation version — spec asked for v6; we ship v7 (same API, current release)
* [x] Zustand auth store with session, user and initialisation flag
  (`src/store/authStore.ts`)
* [x] Email/password forms with validation call
  `supabase.auth.signInWithPassword()` and `supabase.auth.signUp()`
* [x] Persistent session restoration on boot

---

## Phase 5 — Feed, charts, live WebSockets

* [x] `FeedScreen` with infinite scrolling, green/red badges on `P`/`S`, owner name,
  title, formatted dollar value, relative filing time
* [x] Supabase Realtime subscription prepends new rows live
* [x] `CompanyDetailScreen` shows ticker, company name, Insider Signal gauge and
  classic WISI
* [x] Interactive buy-vs-sell chart via **Victory Native (Skia)** (`BuySellChart.tsx`)
* [x] Finnhub WebSocket (`wss://ws.finnhub.io?token=…`) streams live equity prices on
  the detail screen (`src/lib/finnhub.ts`, `LivePriceCard.tsx`)
* [x] `WatchlistScreen` lists saved tickers from `watchlists`
* [x] Swipe-to-delete on watchlist rows (`CompanyRow.tsx` + the screen's gesture handler)
* [x] Ticker search modal to add new stocks (`TickerSearchModal.tsx`), with the
  option to trigger a one-shot SEC backfill for that company via `fetch-sec-filings`
* [x] Loading indicators and empty / error states (`StateViews.tsx`)

---

## Phase 6 — Offline, push, production hardening

* [~] Offline caching framework — WatermelonDB was swapped for **TanStack Query
  persisted to AsyncStorage** (`src/lib/*cache*`); feed, scores and watchlist render
  from the cache first and refresh in the background
* [x] `expo-notifications` registered, permissions requested, Expo push tokens saved to
  the user's profile row (`src/lib/push.ts`, migration
  `20260928000500_phase6_profiles_push.sql`, trigger
  `20260930000600_push_token_trigger.sql` so a device's token only belongs to the last
  account signed in on it)
* [x] Tokens stored with `expo-secure-store` (iOS Keychain / Android Keystore)
* [x] `SUPABASE_SERVICE_ROLE_KEY` is not present in the client — enforced by
  `scripts/check-client-secrets.mjs` run in `npm run verify` and in CI
* [x] `@react-native-community/netinfo` + `OfflineBanner.tsx` show a non-intrusive
  banner on connection loss; queries pause offline and refetch on reconnect
* [x] Finnhub rate-limit / missing-quote handling (`src/lib/finnhub.ts`) and WebSocket
  reconnect with exponential backoff
* [x] Educational-use disclaimer on Settings and Company Detail screens
  (`Disclaimer.tsx`)

---

## Verification playbook

Mirrors section 5 of the spec; the full commands and expected output live in
`README.md § Verification playbook`.

* [x] **1. Database trigger audit** —
  `supabase/verification/01_wisi_trigger_audit.sql` inserts, updates and deletes mock
  rows and asserts `sentiment_scores` recalculates after each step
  (`npm run test:db` also runs this on a local Postgres)
* [x] **2. SEC rate-limit verification** — curl recipe in the README fires five tickers
  back-to-back; function logs show `[sec] GET …` ≥ 150 ms apart with no HTTP 403s
* [x] **3. WebSocket continuity test** — Expo Metro log prints
  `[finnhub] connected / subscribed / trade …`; backgrounding the app pauses the
  socket and foregrounding reconnects
* [x] **4. Offline-mode validation** — Airplane Mode reload shows cached feed,
  scores and watchlist with the offline banner

Automated coverage:

* [x] `npm run verify` — TypeScript, 105 Jest tests, client-secret scan
* [x] `npm run test:functions` — 61 Deno tests against real Form 4 fixtures
* [x] `npm run test:db` — migrations, WISI / Insider Signal / price checks, trigger and
  RLS on a local Postgres
* [x] GitHub Actions CI runs all three on every PR

---

## MVP feature matrix (vs. the outline)

### Core MVP (the outline's five)

| # | Feature | Status | Where it lives |
| --- | --- | :---: | --- |
| 1 | Insider transaction feed | `[x]` | `src/screens/FeedScreen.tsx`, `TradeCard.tsx` |
| 2 | Company detail page | `[x]` | `src/screens/CompanyDetailScreen.tsx` |
| 3 | Basic WISI score (plus plain-English label) | `[x]` | `SentimentGauge.tsx`, `SignalBreakdown.tsx`, migrations 3 + v2 |
| 4 | Watchlist (add / remove, personalised) | `[x]` | `src/screens/WatchlistScreen.tsx`, `watchlists` table |
| 5 | Push alerts for major purchases | `[~]` | `supabase/functions/_shared/push.ts` sends alerts for $1M+ CEO/CFO buys to **all users with alerts enabled** — the outline's per-watchlist / executive / large-purchase switches are not yet separate toggles |

### "Later" bucket from the outline

| Feature | Status | Note |
| --- | :---: | --- |
| Live stock prices | `[x]` | Shipped early — Finnhub WebSocket on Company Detail |
| Offline mode | `[x]` | Shipped early — TanStack Query + AsyncStorage |
| Advanced charts | `[~]` | Victory Native buy-vs-sell bar chart; no multi-series / price overlay |
| Hedge fund / 13F tracking | `[ ]` | Not started |
| Social / community feed | `[ ]` | Not started |
| AI summaries | `[ ]` | Not started |
| Gamification | `[ ]` | Not started |

---

## Navigation gap vs. the outline

The outline specifies four bottom tabs; the shipped app uses four tabs with one swap.

| Outline tab | Shipped tab | Status | Note |
| --- | --- | :---: | --- |
| Feed | **Feed** | `[x]` | 1:1 — key trades and biggest buys |
| Search | — | `[ ]` | No dedicated Search tab. Search is reachable only from the Watchlist's `TickerSearchModal` (`+` button) and by tapping cards in the Feed / Signals leaderboards |
| Watchlist | **Watchlist** | `[x]` | 1:1 — swipe to delete, modal to add |
| Profile | **Settings** | `[~]` | Different name, same job: notification toggles, disclaimer, sign-out. No profile data (avatar, display name) |
| — | **Signals** | extra | Buying / selling leaderboards; useful but not in the outline's four tabs |

**Action item:** promote the ticker search modal to a top-level `Search` tab (or add it
to the Feed header) and rename `Settings` → `Profile` to match the outline.

---

## Jira tickets

All work above is tracked on the KAN board. The board URL filters to active sprints and
backlog:

* **Board:** [KAN board on Jira](https://shauryakumar1709.atlassian.net/jira/software/projects/KAN/boards/2?filter=&groupBy=none&atlOrigin=eyJpIjoiNWQwMzgxYzY2Mzc3NDI4OTlhOWE2YTg3NmI5ZGZmMDEiLCJwIjoiaiJ9)

If a ticket is referenced in a commit message or PR, it will appear on the board under
its KAN-XX identifier; add direct per-ticket links here as the backlog is groomed.

---

## Known limitations (carried over from the README)

Reproduced verbatim from `README.md § Known limitations`; keep this list in sync with
the README.

* 10b5-1 and sell-to-cover detection reads the checkbox and footnote wording; unusual
  phrasing can slip through (the card and "Why this score" always show what was counted).
* Exercise-and-sell is detected within one filing (sale ≤ 110% of the exercised shares).
* Group filings are matched on identical date, shares and price.
* Price checks are heuristics: a real trade can be held back (e.g. a huge block at a
  company whose market cap Finnhub doesn't know) and a mistyped one at a company with
  no other trades can slip through. Trades over 400 days old only get the absolute
  checks (> $20B, > half the company).
* Form 4/A amendments are not applied; history starts 90 days back (plus a year for
  tickers imported with "Track").
* The Finnhub key ships inside the app because the WebSocket requires it in the URL
  (as in the spec). Keep it on the free tier; rotate it if abused.
* Whale alerts go to every user with alerts enabled; per-watchlist alerts are a natural
  next step.
