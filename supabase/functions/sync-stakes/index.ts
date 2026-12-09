/**
 * sync-stakes — 5% stakes (Schedule 13D and 13G) about the companies the app
 * has, read from EDGAR and stored in public.stake_filings.
 *
 * POST /functions/v1/sync-stakes
 *   {"mode":"sync"}                          (the daily pg_cron job)
 *       Reads EDGAR's daily form index for every day since the newest one
 *       done, keeps the 13D / 13G filings about a company in public.companies,
 *       reads and stores each one, then spends the time left walking the
 *       backfill back towards two years ago (see _shared/stakeSync.ts).
 *       Optional: "max_filings" (filings read in one call; 200, at most 400),
 *       "backfill" (false: only the new days), "days_back" (how far the
 *       backfill reaches, 7 to 1100 days; default 730, kept between calls).
 *       A call that runs out of time stops cleanly; the next one carries on.
 *       → {"success":true,"days":[…],"backfill_days":n,"read":n,"stored":n,"linked":n,"pending":bool,"backfill_left_days":n}
 *   {"mode":"status"}
 *       → what is stored and how far the backfill has got.
 *
 * Authorisation (deployed with verify_jwt = false): the scheduler only, with
 * `x-ingest-secret: $INGEST_SECRET` or the service role / secret API key.
 * Signed-in app users are refused.
 *
 * Environment
 *   SUPABASE_URL and the service key   injected
 *   INGEST_SECRET                      shared with the cron job
 *   SEC_USER_AGENT                     required by the SEC, as for the other functions
 */

import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { authorizeCaller, env, loadServiceConfig } from "../_shared/auth.ts";
import { EdgarClient, easternDate, fullSubmissionUrl } from "../_shared/edgar.ts";
import { corsHeaders, HttpError, json } from "../_shared/http.ts";
import { STAKE_PARSER_VERSION } from "../_shared/schedule13.ts";
import { backfillRemaining, runStakeSync, type StakeSyncState } from "../_shared/stakeSync.ts";
import { parseSyncStakesRequest } from "./request.ts";

/** Leave this long before the platform's 150 s limit to write what was read. */
const RUN_BUDGET_MS = 105_000;

interface Status {
  state: StakeSyncState | null;
  known: string[];
  company_ciks: string[];
  stored: number;
  linked: number;
  newest_filed: string | null;
  oldest_filed: string | null;
}

async function rpc<T>(admin: SupabaseClient, name: string, args: Record<string, unknown> = {}): Promise<T> {
  const { data, error } = await admin.rpc(name, args);
  if (error) throw new HttpError(502, `${name} failed: ${error.message}`);
  return data as T;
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
    const request = parseSyncStakesRequest(body);
    const status = (accessions: string[]) => rpc<Status>(admin, "stake_sync_status", { p_accessions: accessions, p_parser_version: STAKE_PARSER_VERSION });

    if (request.mode === "status") {
      const s = await status([]);
      return json({
        success: true, mode: "status", stored: s.stored, linked: s.linked, newest_filed: s.newest_filed, oldest_filed: s.oldest_filed,
        state: s.state, backfill_left_days: backfillRemaining(s.state), companies: s.company_ciks.length,
      });
    }

    const secUserAgent = env("SEC_USER_AGENT");
    if (!secUserAgent) throw new HttpError(500, "Missing required environment variable: SEC_USER_AGENT");
    const edgar = new EdgarClient({ userAgent: secUserAgent, log: () => {} });
    const result = await runStakeSync(
      {
        index: (day) => edgar.getDailyFormIndex(day),
        submission: (entry) => edgar.getTextOrNull(fullSubmissionUrl(entry.folderCik, entry.accession)),
        status,
        ingest: (payload) => rpc<{ filings: number; linked: number }>(admin, "ingest_stake_filings", { p_payload: payload }),
        now: () => Date.now(),
        log: (m) => console.warn(m),
      },
      {
        today: easternDate(new Date()),
        deadline: startedAt + RUN_BUDGET_MS,
        maxFilings: request.maxFilings,
        backfill: request.backfill,
        daysBack: request.daysBack,
        resetHorizon: request.resetHorizon,
      },
    );
    console.log(`[sync-stakes] ${result.days.length} new days, ${result.backfillDays.length} backfill days, read ${result.read}, stored ${result.stored} (${result.linked} linked), ${result.unreadable} unreadable, pending ${result.pending}, in ${Date.now() - startedAt} ms`);
    return json({
      success: true, mode: "sync", durationMs: Date.now() - startedAt,
      days: result.days, backfill_days: result.backfillDays.length, backfill_reached: result.backfillDays.at(-1) ?? null,
      read: result.read, stored: result.stored, linked: result.linked, unreadable: result.unreadable,
      pending: result.pending, backfill_left_days: backfillRemaining(result.state), sec_requests: edgar.requestCount,
    });
  } catch (err) {
    if (err instanceof HttpError) return json({ success: false, error: err.message }, err.status);
    console.error("[sync-stakes] failed", err);
    return json({ success: false, error: "Internal error", detail: (err as Error)?.message ?? String(err) }, 500);
  }
});
