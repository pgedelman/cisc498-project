/**
 * fetch-sec-filings — SEC EDGAR Form 4 ingestion Edge Function.
 *
 * POST /functions/v1/fetch-sec-filings
 *   {"tickers": ["AAPL", "TSLA"], "ciks": ["320193"]}   ingest specific issuers
 *   {"symbols": ["NVDA", 1045810]}                       mixed tickers / CIKs
 *   {"mode": "tracked"}                                  every company in the DB
 *   optional: "limit" (new filings per company), "lookbackDays", "maxCompanies", "notify"
 *
 *   Whole market (scheduler only; one run at a time via a database lease):
 *   {"mode": "auto"}       latest filings → re-parse old rows → 90-day backfill → market caps
 *   {"mode": "latest"}     the EDGAR latest-filings feed ("maxPages", default 4)
 *   {"mode": "backfill"}   EDGAR daily indexes ("days", default 90, or one "day": "2026-09-15")
 *   {"mode": "reparse"}    rows written by an older parser version
 *
 * Authorisation (the function is deployed with verify_jwt = false):
 *   * scheduler / admin: `x-ingest-secret: $INGEST_SECRET`, or the service role /
 *     secret API key as `Authorization: Bearer …` or `apikey: …`
 *   * signed-in app users: their Supabase access token (max 3 tickers, no alerts)
 *
 * Environment:
 *   SEC_USER_AGENT             required, e.g. "InsiderPulse Senior Design you@example.com"
 *   SUPABASE_URL               injected by Supabase
 *   SUPABASE_SERVICE_ROLE_KEY  service role key (falls back to the injected SUPABASE_SECRET_KEYS)
 *   INGEST_SECRET              optional shared secret for pg_cron
 *   FINNHUB_API_KEY            optional, refreshes market caps (WISI denominator)
 *   EXPO_ACCESS_TOKEN          optional, Expo push security token
 *   WHALE_ALERT_MIN_USD        optional, default 1000000
 */

import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { EdgarClient } from "../_shared/edgar.ts";
import { corsHeaders, HttpError, json, timingSafeEqual } from "../_shared/http.ts";
import { type AlertRepository, deliverInsiderAlerts, type InsiderBuy, SupabaseAlertRepository } from "../_shared/alerts.ts";
import { type IngestTarget, runIngestion } from "../_shared/ingest.ts";
import { type MarketStep, runMarketIngestion } from "../_shared/market.ts";
import { sendExpoPushNotifications } from "../_shared/push.ts";
import { SupabaseIngestRepository } from "../_shared/repository.ts";
import { type CallerRole, isMarketMode, type MarketMode, parseIngestRequest } from "./request.ts";

interface Config {
  supabaseUrl: string;
  serviceRoleKey: string;
  serviceKeys: string[];
  secUserAgent: string;
  ingestSecret?: string;
  finnhubApiKey?: string;
  expoAccessToken?: string;
  whaleMinValueUsd: number;
}

const SERVICE_TIME_BUDGET_MS = 100_000; // stay well inside the 150 s Edge Function limit
const USER_TIME_BUDGET_MS = 25_000;
const MARKET_CAP_RESERVE_MS = 8_000;
const MAX_WHALE_ALERTS_PER_RUN = 5;

const MARKET_STEPS: Record<MarketMode, MarketStep[]> = {
  auto: ["latest", "reparse", "backfill", "marketcaps"],
  latest: ["latest"],
  backfill: ["backfill"],
  reparse: ["reparse"],
};

const env = (name: string) => {
  const value = Deno.env.get(name)?.trim();
  return value ? value : undefined;
};

/**
 * New-style secret keys: hosted functions receive SUPABASE_SECRET_KEYS as JSON
 * ({"default":"sb_secret_…"}); local/self-hosted setups may set SUPABASE_SECRET_KEY.
 */
function secretKeysFromEnv(): string[] {
  const keys: string[] = [];
  const raw = env("SUPABASE_SECRET_KEYS");
  if (raw) {
    try {
      const parsed = JSON.parse(raw) as Record<string, unknown>;
      const ordered = [parsed.default, ...Object.values(parsed)];
      keys.push(...ordered.filter((v): v is string => typeof v === "string" && v.length > 0));
    } catch {
      console.warn("[fetch-sec-filings] SUPABASE_SECRET_KEYS is not valid JSON; ignoring it");
    }
  }
  const single = env("SUPABASE_SECRET_KEY");
  if (single) keys.push(single);
  return [...new Set(keys)];
}

function loadConfig(): Config {
  const secretKeys = secretKeysFromEnv();
  const legacyServiceKey = env("SUPABASE_SERVICE_ROLE_KEY");
  const serviceRoleKey = legacyServiceKey ?? secretKeys[0];
  const supabaseUrl = env("SUPABASE_URL");
  const secUserAgent = env("SEC_USER_AGENT");

  const missing = [
    !supabaseUrl && "SUPABASE_URL",
    !serviceRoleKey && "SUPABASE_SERVICE_ROLE_KEY",
    !secUserAgent && "SEC_USER_AGENT",
  ].filter(Boolean);
  if (missing.length > 0) {
    throw new HttpError(500, `Missing required environment variable(s): ${missing.join(", ")}`);
  }

  const whaleMin = Number(env("WHALE_ALERT_MIN_USD") ?? 1_000_000);
  return {
    supabaseUrl: supabaseUrl!,
    serviceRoleKey: serviceRoleKey!,
    serviceKeys: [legacyServiceKey, ...secretKeys].filter((k): k is string => !!k),
    secUserAgent: secUserAgent!,
    ingestSecret: env("INGEST_SECRET"),
    finnhubApiKey: env("FINNHUB_API_KEY"),
    expoAccessToken: env("EXPO_ACCESS_TOKEN"),
    whaleMinValueUsd: Number.isFinite(whaleMin) && whaleMin > 0 ? whaleMin : 1_000_000,
  };
}

async function authorize(
  req: Request,
  config: Config,
  admin: SupabaseClient,
): Promise<{ role: CallerRole; userId?: string } | null> {
  const ingestSecret = req.headers.get("x-ingest-secret");
  if (config.ingestSecret && ingestSecret && timingSafeEqual(ingestSecret, config.ingestSecret)) {
    return { role: "service" };
  }

  const bearer = req.headers.get("authorization")?.replace(/^Bearer\s+/i, "").trim();
  const apiKey = req.headers.get("apikey")?.trim();
  for (const candidate of [bearer, apiKey]) {
    if (candidate && config.serviceKeys.some((key) => timingSafeEqual(candidate, key))) {
      return { role: "service" };
    }
  }

  // A signed-in user's access token (JWT). Verified against Supabase Auth.
  if (bearer && bearer.split(".").length === 3) {
    const { data, error } = await admin.auth.getUser(bearer);
    if (!error && data.user) return { role: "user", userId: data.user.id };
  }
  return null;
}

/**
 * Insider alerts for this run: cluster buys, buys at watched companies, and
 * market-wide whale buys. The database has the final say on which filings count
 * as discretionary buys (e.g. a price that looks mistyped is dropped).
 */
async function sendInsiderAlerts(buys: InsiderBuy[], repo: SupabaseIngestRepository, alerts: AlertRepository, config: Config) {
  const counted = await repo.countedBuys(buys.map((b) => b.accessionNumber));
  const confirmed = buys.filter((b) => counted.has(b.accessionNumber));
  if (confirmed.length === 0) return { buys: 0 };
  const result = await deliverInsiderAlerts(confirmed, {
    repo: alerts,
    send: (messages) => sendExpoPushNotifications(messages, { accessToken: config.expoAccessToken }),
  }, { whaleMinValueUsd: config.whaleMinValueUsd, maxWhales: MAX_WHALE_ALERTS_PER_RUN });
  return { buys: confirmed.length, ...result };
}

Deno.serve(async (req) => {
  const startedAt = Date.now();
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ success: false, error: "Method not allowed; use POST" }, 405);

  try {
    const config = loadConfig();
    const admin = createClient(config.supabaseUrl, config.serviceRoleKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });

    const caller = await authorize(req, config, admin);
    if (!caller) return json({ success: false, error: "Unauthorized" }, 401);

    let body: unknown;
    try {
      body = await req.json();
    } catch {
      throw new HttpError(400, "Request body must be valid JSON");
    }
    const request = parseIngestRequest(body, caller.role);

    const repo = new SupabaseIngestRepository(admin);
    const alerts = new SupabaseAlertRepository(admin);
    const edgar = new EdgarClient({ userAgent: config.secUserAgent });

    if (isMarketMode(request.mode) && request.market) {
      const holder = crypto.randomUUID();
      const leaseSeconds = Math.ceil(SERVICE_TIME_BUDGET_MS / 1000) + 30;
      if (!(await repo.claimLease(holder, leaseSeconds))) {
        return json({ success: true, mode: request.mode, skipped: "Another ingestion run is in progress" });
      }
      try {
        const report = await runMarketIngestion({ edgar, repo }, {
          steps: MARKET_STEPS[request.mode],
          deadline: startedAt + SERVICE_TIME_BUDGET_MS - MARKET_CAP_RESERVE_MS,
          hardDeadline: startedAt + SERVICE_TIME_BUDGET_MS,
          latestMaxPages: request.market.maxPages,
          backfillDays: request.market.days,
          backfillDay: request.market.day ?? undefined,
          finnhubApiKey: config.finnhubApiKey,
          // Finnhub's free tier allows 60 calls a minute, shared with the app's quotes.
          marketCapLimit: 20,
          whaleMinValueUsd: config.whaleMinValueUsd,
        });
        const notifications = request.notify && report.buys.length > 0
          ? await sendInsiderAlerts(report.buys, repo, alerts, config)
          : null;
        const durationMs = Date.now() - startedAt;
        console.log(
          `[fetch-sec-filings] mode=${request.mode} latest=${report.latest.processed}/${report.latest.pending} ` +
            `reparse=${report.reparse.processed} backfillDays=${report.backfill.days.length} ` +
            `stored=${report.outcomes.stored} upserted=${report.transactionsUpserted} failed=${report.outcomes.failed} ` +
            `secRequests=${report.secRequests} whales=${report.whales.length} durationMs=${durationMs}` +
            (report.error ? ` error=${report.error}` : ""),
        );
        return json({
          success: !report.error,
          mode: request.mode,
          caller: caller.role,
          durationMs,
          ...report,
          whales: undefined,
          buys: undefined,
          whaleTrades: report.whales,
          insiderBuys: report.buys.length,
          notifications,
        }, report.error ? 502 : 200);
      } finally {
        await repo.releaseLease(holder).catch((err) =>
          console.error(`[fetch-sec-filings] releasing the lease failed: ${(err as Error).message}`)
        );
      }
    }

    const targets: IngestTarget[] = request.mode === "tracked"
      ? (await repo.listCompaniesForSync(request.maxCompanies)).map((company) => ({ kind: "company", company }))
      : [
        ...request.tickers.map((ticker) => ({ kind: "ticker" as const, ticker })),
        ...request.ciks.map((cik) => ({ kind: "cik" as const, cik })),
      ];

    const budget = caller.role === "service" ? SERVICE_TIME_BUDGET_MS : USER_TIME_BUDGET_MS;
    const report = await runIngestion(targets, { edgar, repo }, {
      maxFilingsPerCompany: request.limit,
      lookbackDays: request.lookbackDays,
      deadline: startedAt + budget,
      finnhubApiKey: config.finnhubApiKey,
      whaleMinValueUsd: config.whaleMinValueUsd,
    });

    const notifications = request.notify && report.buys.length > 0
      ? await sendInsiderAlerts(report.buys, repo, alerts, config)
      : null;

    const allFailed = report.totals.companies > 0 && report.totals.failed === report.totals.companies;
    const durationMs = Date.now() - startedAt;
    console.log(
      `[fetch-sec-filings] mode=${request.mode} caller=${caller.role} companies=${report.totals.companies} ` +
        `fetched=${report.totals.filingsFetched} upserted=${report.totals.transactionsUpserted} ` +
        `secRequests=${report.secRequests} whales=${report.whales.length} durationMs=${durationMs}`,
    );

    return json({
      success: !allFailed,
      mode: request.mode,
      caller: caller.role,
      durationMs,
      secRequests: report.secRequests,
      deadlineReached: report.deadlineReached,
      totals: report.totals,
      companies: report.companies,
      whaleTrades: report.whales,
      insiderBuys: report.buys.length,
      notifications,
      ...(allFailed ? { error: "No company could be ingested; see companies[].error" } : {}),
    }, allFailed ? 502 : 200);
  } catch (err) {
    if (err instanceof HttpError) return json({ success: false, error: err.message }, err.status);
    console.error("[fetch-sec-filings] unexpected error", err);
    return json({ success: false, error: "Internal error", detail: (err as Error)?.message ?? String(err) }, 500);
  }
});
