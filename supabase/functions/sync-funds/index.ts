/**
 * sync-funds — Form 13F holdings of the firms on the candidate list
 * (../_shared/fundSeed.ts), read from EDGAR and stored.
 *
 * POST /functions/v1/sync-funds
 *   {"mode":"sync"}                         (the daily pg_cron job)
 *       For every listed firm: ask EDGAR which 13F reports it has filed for
 *       the last few quarters, read the ones not stored yet (and the quarter
 *       after an amended one, whose comparison changes), look up a ticker
 *       and sector for new CUSIPs, store everything, then apply the selection
 *       rule. Optional: "quarters" (default 5, up to 12: a first run with 9
 *       loads two years with something to compare the oldest with), "ciks"
 *       (only these firms), "max_filings" (reports read in one call; 30).
 *       A run that cannot finish in its time stops cleanly and the next one
 *       carries on: firms not looked at longest go first.
 *       → {"success":true,"checked":n,"quarters":n,"holdings":n,"mapped":n,"tracked":n,"pending":n}
 *   {"mode":"ingest","funds":[…],"securities":[…],"quarters":[…],"selection":[…]}
 *       Stores batches written by scripts/funds-load.mjs (see ingest_fund_filings).
 *   {"mode":"status"}
 *       → what is stored: funds followed, newest quarter, CUSIPs without a ticker.
 *
 * Authorisation (deployed with verify_jwt = false): the scheduler only, with
 * `x-ingest-secret: $INGEST_SECRET` or the service role / secret API key.
 * Signed-in app users are refused.
 *
 * Environment
 *   SUPABASE_URL and the service key   injected
 *   INGEST_SECRET                      shared with the cron job
 *   SEC_USER_AGENT                     required by the SEC, as for fetch-sec-filings
 *   OPENFIGI_API_KEY                   optional: a free key lifts OpenFIGI's limit
 *                                      from 10 to 100 CUSIPs a request
 */

import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { authorizeCaller, env, loadServiceConfig } from "../_shared/auth.ts";
import { EdgarClient, padCik } from "../_shared/edgar.ts";
import { FUND_SEED } from "../_shared/fundSeed.ts";
import { buildPayloads, listFundFilings, mapSecurities, type MapInput, readQuarters, storedHoldings } from "../_shared/fundSync.ts";
import { FORM13F_PARSER_VERSION, type FundSeed, type Holding, previousPeriod, type QuarterPayload, recentPeriods, selectFunds } from "../_shared/form13f.ts";
import { corsHeaders, HttpError, json } from "../_shared/http.ts";
import { parseSyncFundsRequest } from "./request.ts";

/** Leave this long before the platform's 150 s limit to write what was read. */
const RUN_BUDGET_MS = 105_000;
const OPENFIGI_URL = "https://api.openfigi.com/v3/mapping";

interface SyncState {
  funds: { cik: string; name: string; kind: string; tracked: boolean; checked_at: string | null; latest_period: string | null; total_value: number | null; positions: number | null; top10_pct: number | null; retained_pct: number | null }[];
  unmapped: { cusip: string; name: string | null; ticker: string | null; security_type: string | null; sic: string | null; issuer_cik: string | null }[];
}

const seedRow = (s: FundSeed) => ({
  cik: s.cik, slug: s.slug, name: s.name, manager: s.manager, descriptor: s.descriptor, website: s.website,
  logo_url: s.logoUrl, kind: s.exception ? "exception" : "rule", note: s.exception?.note ?? null,
});

async function rpc<T>(admin: SupabaseClient, name: string, args: Record<string, unknown> = {}): Promise<T> {
  const { data, error } = await admin.rpc(name, args);
  if (error) throw new HttpError(502, `${name} failed: ${error.message}`);
  return data as T;
}

async function loadStored(admin: SupabaseClient, cik: string, period: string): Promise<Holding[] | null> {
  const { data: fund } = await admin.from("funds").select("id").eq("cik", cik).maybeSingle();
  if (!fund) return null;
  const rows: Parameters<typeof storedHoldings>[0] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await admin
      .from("fund_holdings")
      .select("cusip, kind, share_type, value, shares, issuer_name, title_of_class, source_rows")
      .eq("fund_id", fund.id)
      .eq("period", period)
      .order("id")
      .range(from, from + 999);
    if (error) throw new HttpError(502, `fund_holdings read failed: ${error.message}`);
    rows.push(...(data ?? []));
    if (!data || data.length < 1000) break;
  }
  return rows.length ? storedHoldings(rows) : null;
}

async function sync(admin: SupabaseClient, request: { quarters: number; ciks: string[] | null; maxFilings: number }, startedAt: number) {
  const secUserAgent = env("SEC_USER_AGENT");
  if (!secUserAgent) throw new HttpError(500, "Missing required environment variable: SEC_USER_AGENT");
  const edgar = new EdgarClient({ userAgent: secUserAgent, log: () => {} });
  const deadline = startedAt + RUN_BUDGET_MS;
  const today = new Date().toISOString().slice(0, 10);
  const periods = recentPeriods(today, request.quarters);

  // The list itself: names, logos and notes follow the seed file.
  await rpc(admin, "ingest_fund_filings", { p_payload: { funds: FUND_SEED.map(seedRow) } });
  const known = await rpc<{ cik: string; accession: string; period: string; parser_version: number }[]>(admin, "fund_known_filings");
  const state = await rpc<SyncState>(admin, "fund_sync_state", { p_unmapped_limit: 150 });
  const current = new Set(known.filter((k) => k.parser_version >= FORM13F_PARSER_VERSION).map((k) => k.accession));
  const storedPeriods = new Set(known.map((k) => `${k.cik}|${k.period}`));
  const lastChecked = new Map(state.funds.map((f) => [f.cik, f.checked_at ?? ""]));

  const seeds = FUND_SEED
    .filter((s) => !request.ciks || request.ciks.includes(s.cik))
    .sort((a, b) => (lastChecked.get(a.cik) ?? "").localeCompare(lastChecked.get(b.cik) ?? ""));

  const totals = { checked: 0, quarters: 0, holdings: 0, filings: 0, mapped: 0, unread: 0 };
  const newCusips = new Map<string, MapInput>();
  let filingsRead = 0;
  let pending = 0;

  for (const seed of seeds) {
    if (Date.now() > deadline || filingsRead >= request.maxFilings) {
      pending++;
      continue;
    }
    try {
      const refs = await listFundFilings(edgar, seed, periods);
      // A quarter is read again when any of its reports is new; so is the quarter after it, whose comparison changes.
      const fresh = new Set(refs.filter((r) => !current.has(r.accession)).map((r) => r.period));
      for (const period of [...fresh]) {
        const next = periods.find((p) => previousPeriod(p) === period);
        if (next && storedPeriods.has(`${seed.cik}|${next}`)) fresh.add(next);
      }
      const todo = refs.filter((r) => fresh.has(r.period));
      if (todo.length === 0) {
        await rpc(admin, "ingest_fund_filings", { p_payload: { checked: [seed.cik] } });
        totals.checked++;
        continue;
      }
      if (filingsRead + todo.length > request.maxFilings && filingsRead > 0) {
        pending++;
        continue;
      }
      filingsRead += todo.length;
      const { quarters, unread } = await readQuarters(edgar, todo, (m) => console.warn(m));
      totals.unread += unread.length;
      const before = new Map<string, Holding[] | null>();
      for (const period of quarters.keys()) {
        const prior = previousPeriod(period);
        if (!quarters.has(prior)) before.set(prior, await loadStored(admin, seed.cik, prior));
      }
      const payloads: QuarterPayload[] = buildPayloads(seed, quarters, (p) => before.get(p) ?? null);
      for (const q of payloads) for (const h of q.holdings) if (!newCusips.has(h.cusip)) newCusips.set(h.cusip, { cusip: h.cusip, name: h.issuer_name });
      // One firm per call keeps each request small (a broad list is a thousand rows a quarter).
      for (const q of payloads) {
        const result = await rpc<Record<string, number>>(admin, "ingest_fund_filings", { p_payload: { quarters: [q] } });
        totals.quarters += result.quarters ?? 0;
        totals.holdings += result.holdings ?? 0;
        totals.filings += result.filings ?? 0;
      }
      // A firm with a report that could not be read stays first in line for the next run.
      if (unread.length === 0) {
        await rpc(admin, "ingest_fund_filings", { p_payload: { checked: [seed.cik] } });
        totals.checked++;
      } else {
        pending++;
      }
    } catch (err) {
      // One firm failing (EDGAR throttling, a malformed report) must not stop the others.
      console.error(`[sync-funds] ${seed.name} (${seed.cik}) failed: ${(err as Error).message}`);
      pending++;
    }
  }

  // Tickers and sectors: CUSIPs first seen in this run that the database has no ticker for, then the backlog.
  const backlog = new Map(state.unmapped.map((u) => [u.cusip, u]));
  const inputs: MapInput[] = [];
  if (newCusips.size > 0) {
    const { data: have } = await admin.from("securities").select("cusip, ticker, sector").in("cusip", [...newCusips.keys()].slice(0, 900));
    const done = new Set((have ?? []).filter((s) => s.ticker && s.sector).map((s) => s.cusip));
    for (const input of newCusips.values()) if (!done.has(input.cusip) && !backlog.has(input.cusip)) inputs.push(input);
  }
  for (const u of backlog.values()) {
    inputs.push({ cusip: u.cusip, name: u.name ?? "", ticker: u.ticker, securityType: u.security_type, sic: u.sic, issuerCik: u.issuer_cik });
  }
  const figiKey = env("OPENFIGI_API_KEY");
  if (inputs.length > 0 && Date.now() < deadline) {
    const mapped = await mapSecurities(inputs.slice(0, figiKey ? 1500 : 220), {
      figi: async (jobs) => {
        const res = await fetch(OPENFIGI_URL, {
          method: "POST",
          headers: { "Content-Type": "application/json", ...(figiKey ? { "X-OPENFIGI-APIKEY": figiKey } : {}) },
          body: JSON.stringify(jobs.map((j) => ({ ...j, exchCode: "US" }))),
        });
        if (!res.ok) throw new Error(`OpenFIGI answered ${res.status}`);
        return res.json();
      },
      tickers: () => edgar.getTickerMap(),
      sic: async (cik) => ((await edgar.getSubmissions(padCik(cik))) as unknown as { sic?: string }).sic || null,
      figiBatch: figiKey ? 100 : 10,
      // 25 requests a minute without a key, 25 every six seconds with one.
      figiPauseMs: figiKey ? 300 : 2500,
      deadline,
      maxSicLookups: 120,
      log: (m) => console.warn(m),
    });
    for (let i = 0; i < mapped.length; i += 2000) {
      await rpc(admin, "ingest_fund_filings", { p_payload: { securities: mapped.slice(i, i + 2000) } });
    }
    totals.mapped = mapped.filter((m) => m.ticker).length;
  }

  // The rule, on what is now stored.
  const after = await rpc<SyncState>(admin, "fund_sync_state", { p_unmapped_limit: 0 });
  const exceptions = new Set(FUND_SEED.filter((s) => s.exception).map((s) => s.cik));
  const listed = new Set(FUND_SEED.map((s) => s.cik));
  const selection = selectFunds(
    after.funds.filter((f) => listed.has(f.cik)).map((f) => ({
      cik: f.cik, name: f.name, exception: exceptions.has(f.cik),
      totalValue: f.total_value === null ? null : Number(f.total_value),
      positions: f.positions, top10: f.top10_pct === null ? null : Number(f.top10_pct),
      retained: f.retained_pct === null ? null : Number(f.retained_pct),
    })),
  );
  // A firm dropped from the list is no longer followed.
  for (const f of after.funds) if (!listed.has(f.cik)) selection.push({ cik: f.cik, tracked: false, rank: null, passes: false, reason: "no longer on the list" });
  await rpc(admin, "ingest_fund_filings", { p_payload: { selection } });

  return { ...totals, pending, tracked: selection.filter((s) => s.tracked).length, periods };
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ success: false, error: "Method not allowed; use POST" }, 405);
  const startedAt = Date.now();
  try {
    const config = loadServiceConfig();
    const admin = createClient(config.supabaseUrl, config.serviceRoleKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const caller = await authorizeCaller(req, config, admin);
    if (!caller) return json({ success: false, error: "Unauthorized" }, 401);
    if (caller.role !== "service") return json({ success: false, error: "Only the scheduler may call this function" }, 403);

    let body: unknown;
    try {
      body = await req.json();
    } catch {
      throw new HttpError(400, "Body must be JSON");
    }
    const request = parseSyncFundsRequest(body);

    if (request.mode === "status") {
      const state = await rpc<SyncState>(admin, "fund_sync_state", { p_unmapped_limit: 2000 });
      const periods = state.funds.map((f) => f.latest_period).filter((p): p is string => !!p).sort();
      return json({
        success: true, mode: "status", funds: state.funds.length, tracked: state.funds.filter((f) => f.tracked).length,
        newest_period: periods[periods.length - 1] ?? null, waiting_for_a_ticker_or_sector: state.unmapped.length,
      });
    }

    if (request.mode === "ingest") {
      const result = await rpc<Record<string, number>>(admin, "ingest_fund_filings", { p_payload: request.payload });
      console.log(`[sync-funds] stored ${result.quarters ?? 0} quarters, ${result.holdings ?? 0} holdings, ${result.securities ?? 0} securities in ${Date.now() - startedAt} ms`);
      return json({ success: true, mode: "ingest", durationMs: Date.now() - startedAt, ...result });
    }

    const result = await sync(admin, request, startedAt);
    console.log(`[sync-funds] checked ${result.checked} firms, stored ${result.quarters} quarters (${result.holdings} holdings), mapped ${result.mapped} securities, ${result.tracked} followed, ${result.pending} left for the next run, in ${Date.now() - startedAt} ms`);
    return json({ success: true, mode: "sync", durationMs: Date.now() - startedAt, ...result });
  } catch (err) {
    if (err instanceof HttpError) return json({ success: false, error: err.message }, err.status);
    console.error("[sync-funds] failed", err);
    return json({ success: false, error: "Internal error", detail: (err as Error)?.message ?? String(err) }, 500);
  }
});
