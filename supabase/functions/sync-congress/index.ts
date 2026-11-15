/**
 * sync-congress — stores Congress stock trades read by scripts/congress-sync.mjs.
 *
 * The PDFs are downloaded and read outside Supabase (a scheduled GitHub
 * Actions job): reading a PDF needs poppler and more CPU than an Edge
 * Function gets. This function only checks the caller and the shape of the
 * rows, then hands them to the database in one call.
 *
 * POST /functions/v1/sync-congress
 *   {"mode":"known","chamber":"house","year":2026}
 *       → {"success":true,"filings":[{"doc_id","status","parser_version"}]}
 *   {"mode":"ingest","members":[…],"filings":[…]}    (see ingest_congress_filings)
 *       → {"success":true,"members":n,"filings":n,"transactions":n,"linked":n}
 *
 * Authorisation (deployed with verify_jwt = false): the scheduler only, with
 * `x-ingest-secret: $INGEST_SECRET` or the service role / secret API key.
 * Signed-in app users are refused.
 *
 * Environment: SUPABASE_URL and the service key (injected), INGEST_SECRET.
 */

import { createClient } from "@supabase/supabase-js";
import { authorizeCaller, loadServiceConfig } from "../_shared/auth.ts";
import { corsHeaders, HttpError, json } from "../_shared/http.ts";
import { parseSyncCongressRequest } from "./request.ts";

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
    const request = parseSyncCongressRequest(body);

    if (request.mode === "known") {
      const { data, error } = await admin.rpc("congress_known_filings", { p_chamber: request.chamber, p_year: request.year });
      if (error) throw new HttpError(502, `congress_known_filings failed: ${error.message}`);
      return json({ success: true, mode: "known", filings: data ?? [] });
    }

    const { data, error } = await admin.rpc("ingest_congress_filings", { p_payload: request.payload });
    if (error) throw new HttpError(502, `ingest_congress_filings failed: ${error.message}`);
    const result = (data ?? {}) as Record<string, number>;
    console.log(`[sync-congress] stored ${result.filings ?? 0} filings, ${result.transactions ?? 0} transactions, linked ${result.linked ?? 0} in ${Date.now() - startedAt} ms`);
    return json({ success: true, mode: "ingest", durationMs: Date.now() - startedAt, ...result });
  } catch (err) {
    if (err instanceof HttpError) return json({ success: false, error: err.message }, err.status);
    console.error("[sync-congress] failed", err);
    return json({ success: false, error: "Internal error", detail: (err as Error)?.message ?? String(err) }, 500);
  }
});
