/**
 * analyze-filings - 10-K / 10-Q reports Edge Function.
 *
 * POST /functions/v1/analyze-filings
 *   {"mode": "auto"}                        scheduler: look for new filings of companies in
 *                                           scope (watchlists + recent insider buys), then
 *                                           analyse the newest queued filing
 *   {"tickers": ["INTC"]}                   the given companies' filings
 *   {"mode": "earnings"}                    scheduler: cache Finnhub's earnings calendar, past
 *                                           results and company logos (no model calls)
 *   {"mode": "profiles"}                    logos only, as many as fit in one run (backfill)
 *   {"mode": "prices", "days": 10}          end-of-day prices for missing session days (Massive)
 *   {"mode": "earnings-tomorrow"}           "reports tomorrow" alerts to watchers (evening job)
 *   {"mode": "test-alert"}                  a test push to the signed-in caller's own devices
 *   optional: "lookbackDays" (filings filed within, default 120), "maxFilings" (1-3),
 *             "maxCompanies", "staleHours", "reanalyze" (service only), "notify"
 *
 * One filing per run by default: parsing a filing and its predecessor takes
 * most of an Edge Function's CPU budget. The scheduler calls every 5 minutes.
 *
 * Authorisation: as fetch-sec-filings (x-ingest-secret or a service key; a
 * signed-in user may ask for up to 3 tickers' latest report).
 *
 * Environment:
 *   ANTHROPIC_API_KEY          required (function secret)
 *   FINNHUB_API_KEY            required for the earnings and profiles modes
 *   MASSIVE_API_KEY            required for the prices mode
 *   SEC_USER_AGENT             required, e.g. "InsiderPulse Senior Design you@example.com"
 *   SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY / SUPABASE_SECRET_KEYS   injected by Supabase
 *   INGEST_SECRET              shared secret for pg_cron
 *   EXPO_ACCESS_TOKEN          optional, Expo push security token
 *   ANALYSIS_DAILY_MAX_CALLS   optional, default 300 model calls a day (UTC)
 *   ANALYSIS_DAILY_MAX_USD     optional, default 3 (USD a day)
 */

import { createClient } from "@supabase/supabase-js";
import { ClaudeSectionModel } from "../_shared/analyze.ts";
import { authorizeCaller, env, loadServiceConfig } from "../_shared/auth.ts";
import { FinnhubClient, refreshProfiles, runEarnings } from "../_shared/earnings.ts";
import { SupabaseEarningsRepository } from "../_shared/earningsRepository.ts";
import { EdgarClient } from "../_shared/edgar.ts";
import { corsHeaders, HttpError, json } from "../_shared/http.ts";
import { SupabasePriceRepository } from "../_shared/priceRepository.ts";
import { MassiveClient, runPrices } from "../_shared/prices.ts";
import {
  type AlertRepository,
  deliver,
  earningsResultMessage,
  earningsTomorrowMessage,
  filingReportMessage,
  nextSessionDay,
  SupabaseAlertRepository,
  testMessage,
} from "../_shared/alerts.ts";
import { sendExpoPushNotifications } from "../_shared/push.ts";
import { type AnalysisReport, runAnalysis } from "../_shared/reportPipeline.ts";
import { SupabaseReportRepository } from "../_shared/reportRepository.ts";
import { parseAnalyzeRequest } from "./request.ts";

const SERVICE_TIME_BUDGET_MS = 110_000; // inside the 150 s wall-clock limit; one model call can take ~30 s
const USER_TIME_BUDGET_MS = 110_000;
/** Earnings results newer than this are considered by the hourly job (the dedupe key stops repeats). */
const RESULTS_LOOKBACK_MS = 3 * 60 * 60 * 1000;

function positiveNumber(name: string, fallback: number): number {
  const n = Number(env(name) ?? fallback);
  return Number.isFinite(n) && n > 0 ? n : fallback;
}

/** Filing report alerts to watchers, through the same gate as every other push. */
function sendReportAlerts(published: AnalysisReport["published"], alerts: AlertRepository, accessToken?: string) {
  return deliver(published.map(filingReportMessage), {
    repo: alerts,
    send: (messages) => sendExpoPushNotifications(messages, { accessToken }),
  });
}

Deno.serve(async (req) => {
  const startedAt = Date.now();
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ success: false, error: "Method not allowed; use POST" }, 405);

  try {
    const config = loadServiceConfig();
    const admin = createClient(config.supabaseUrl, config.serviceRoleKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const caller = await authorizeCaller(req, config, admin);
    if (!caller) return json({ success: false, error: "Unauthorized" }, 401);

    let body: unknown;
    try {
      body = await req.json();
    } catch {
      throw new HttpError(400, "Request body must be valid JSON");
    }
    const request = parseAnalyzeRequest(body, caller.role);
    const alerts = new SupabaseAlertRepository(admin);
    const expoAccessToken = env("EXPO_ACCESS_TOKEN");
    const send = (messages: Parameters<typeof sendExpoPushNotifications>[0]) =>
      sendExpoPushNotifications(messages, { accessToken: expoAccessToken });

    if (request.mode === "test-alert") {
      if (!caller.userId) throw new HttpError(403, "Test alerts go to the signed-in user's own devices");
      const devices = await alerts.devicesOf(caller.userId);
      if (devices.length === 0) return json({ success: false, error: "This account has no device registered for push notifications" }, 404);
      const message = testMessage(startedAt);
      const claimed = await alerts.claim(message, devices);
      const result = await send(claimed.map((d) => ({
        to: d.token, title: message.title, body: message.body, data: message.data, sound: "default", channelId: message.channelId,
      })));
      if (result.invalidTokens.length > 0) await alerts.clearPushTokens(result.invalidTokens);
      return json({ success: result.sent > 0, mode: request.mode, devices: devices.length, ...result });
    }

    if (request.mode === "earnings-tomorrow") {
      const day = nextSessionDay(new Date(startedAt));
      const candidates = await alerts.earningsTomorrow(day);
      const notifications = await deliver(candidates.map((c) => earningsTomorrowMessage(c, day)), { repo: alerts, send });
      console.log(`[analyze-filings] mode=earnings-tomorrow day=${day} candidates=${candidates.length} sent=${notifications.sent}`);
      return json({ success: true, mode: request.mode, day, candidates: candidates.length, notifications });
    }

    if (request.mode === "profiles") {
      const finnhubKey = env("FINNHUB_API_KEY");
      if (!finnhubKey) throw new HttpError(500, "Missing FINNHUB_API_KEY");
      const finnhub = new FinnhubClient(finnhubKey, fetch, 1_100);
      const saved = await refreshProfiles(
        { finnhub, repo: new SupabaseEarningsRepository(admin) },
        200,
        startedAt + SERVICE_TIME_BUDGET_MS,
      );
      console.log(`[analyze-filings] mode=profiles saved=${saved} finnhubCalls=${finnhub.calls}`);
      return json({ success: true, mode: request.mode, durationMs: Date.now() - startedAt, saved, finnhubCalls: finnhub.calls });
    }

    if (request.mode === "prices") {
      const massiveKey = env("MASSIVE_API_KEY");
      if (!massiveKey) throw new HttpError(500, "Missing MASSIVE_API_KEY");
      const report = await runPrices(
        { massive: new MassiveClient(massiveKey), repo: new SupabasePriceRepository(admin) },
        { days: request.priceDays, maxCalls: 9, deadline: startedAt + SERVICE_TIME_BUDGET_MS },
      );
      console.log(
        `[analyze-filings] mode=prices missing=${report.missing} fetched=${report.fetched.length} ` +
          `holidays=${report.holidays.length} failed=${report.failed.length} rows=${report.rows}`,
      );
      return json({
        success: report.failed.length === 0 || report.fetched.length > 0,
        mode: request.mode,
        durationMs: Date.now() - startedAt,
        ...report,
      });
    }

    if (request.mode === "earnings") {
      const finnhubKey = env("FINNHUB_API_KEY");
      if (!finnhubKey) throw new HttpError(500, "Missing FINNHUB_API_KEY");
      const report = await runEarnings({
        finnhub: new FinnhubClient(finnhubKey),
        repo: new SupabaseEarningsRepository(admin),
      }, {
        // The app lists the past 7 days; a few more catch results the calendar fills in late.
        daysBack: 10,
        daysAhead: 21,
        // About 40 Finnhub calls a run, 1.5 s apart: room is left for the app's quotes.
        profileLimit: 20,
        historyLimit: 20,
        deadline: startedAt + SERVICE_TIME_BUDGET_MS,
      });
      // Results that landed since the previous hourly run; the dedupe key keeps each quarter to one push.
      const since = new Date(startedAt - RESULTS_LOOKBACK_MS).toISOString();
      const results = request.notify ? await alerts.earningsResults(since) : [];
      const notifications = results.length > 0
        ? await deliver(results.map(earningsResultMessage), { repo: alerts, send })
        : null;
      const durationMs = Date.now() - startedAt;
      console.log(
        `[analyze-filings] mode=earnings calendar=${report.calendarMatched}/${report.calendarEntries} ` +
          `upserted=${report.upserted} histories=${report.histories} profiles=${report.profiles} ` +
          `finnhubCalls=${report.finnhubCalls} results=${results.length} durationMs=${durationMs}`,
      );
      return json({ success: true, mode: request.mode, durationMs, ...report, notifications });
    }

    const anthropicKey = env("ANTHROPIC_API_KEY");
    const secUserAgent = env("SEC_USER_AGENT");
    if (!anthropicKey || !secUserAgent) {
      throw new HttpError(500, "Missing ANTHROPIC_API_KEY or SEC_USER_AGENT");
    }
    const repo = new SupabaseReportRepository(admin);
    const companies = request.mode === "tickers" ? await repo.companiesByTicker(request.tickers) : undefined;
    if (companies && companies.length === 0) {
      return json({ success: false, error: "None of these tickers is in the database" }, 404);
    }

    // One run at a time, so two runs never analyse (and pay for) the same filing.
    const budget = caller.role === "service" ? SERVICE_TIME_BUDGET_MS : USER_TIME_BUDGET_MS;
    const holder = crypto.randomUUID();
    if (!(await repo.claimLease(holder, Math.ceil(budget / 1000) + 30))) {
      return json({ success: true, skipped: "Another analysis run is in progress" });
    }
    try {
      const report = await runAnalysis({
        edgar: new EdgarClient({ userAgent: secUserAgent }),
        repo,
        model: new ClaudeSectionModel(anthropicKey),
      }, {
        companies,
        maxCompanies: request.maxCompanies,
        staleHours: request.staleHours,
        lookbackDays: request.lookbackDays,
        maxFilings: request.maxFilings,
        reanalyze: request.reanalyze,
        deadline: startedAt + budget,
        dailyMaxCalls: positiveNumber("ANALYSIS_DAILY_MAX_CALLS", 300),
        dailyMaxCostUsd: positiveNumber("ANALYSIS_DAILY_MAX_USD", 3),
      });
      const notifications = request.notify && report.published.length > 0
        ? await sendReportAlerts(report.published, alerts, expoAccessToken)
        : null;
      const durationMs = Date.now() - startedAt;
      console.log(
        `[analyze-filings] mode=${request.mode} caller=${caller.role} checked=${report.companiesChecked} ` +
          `queued=${report.filingsQueued} analysed=${report.filings.filter((f) => f.status === "analyzed").length} ` +
          `calls=${report.usage.calls} cost=$${report.usage.costUsd} cap=${report.usage.capReached} ` +
          `secRequests=${report.secRequests} durationMs=${durationMs}`,
      );
      const failed = report.filings.length > 0 && report.filings.every((f) => f.status === "failed" || f.status === "deferred") &&
        report.filings.some((f) => f.error);
      return json({ success: !failed, mode: request.mode, caller: caller.role, durationMs, ...report, notifications });
    } finally {
      await repo.releaseLease(holder).catch((err) =>
        console.error(`[analyze-filings] releasing the lease failed: ${(err as Error).message}`)
      );
    }
  } catch (err) {
    if (err instanceof HttpError) return json({ success: false, error: err.message }, err.status);
    console.error("[analyze-filings] unexpected error", err);
    return json({ success: false, error: "Internal error", detail: (err as Error)?.message ?? String(err) }, 500);
  }
});
