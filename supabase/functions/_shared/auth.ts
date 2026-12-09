/**
 * Configuration and caller checks shared by the Edge Functions that the
 * scheduler calls (same rules as fetch-sec-filings):
 *   * scheduler / admin: `x-ingest-secret: $INGEST_SECRET`, or the service role /
 *     secret API key as `Authorization: Bearer ...` or `apikey: ...`
 *   * signed-in app users: their Supabase access token
 */

import type { SupabaseClient } from "@supabase/supabase-js";
import { HttpError, timingSafeEqual } from "./http.ts";

export const env = (name: string) => {
  const value = Deno.env.get(name)?.trim();
  return value ? value : undefined;
};

/**
 * New-style secret keys: hosted functions receive SUPABASE_SECRET_KEYS as JSON
 * ({"default":"sb_secret_..."}); local/self-hosted setups may set SUPABASE_SECRET_KEY.
 */
export function secretKeysFromEnv(): string[] {
  const keys: string[] = [];
  const raw = env("SUPABASE_SECRET_KEYS");
  if (raw) {
    try {
      const parsed = JSON.parse(raw) as Record<string, unknown>;
      const ordered = [parsed.default, ...Object.values(parsed)];
      keys.push(...ordered.filter((v): v is string => typeof v === "string" && v.length > 0));
    } catch {
      console.warn("[auth] SUPABASE_SECRET_KEYS is not valid JSON; ignoring it");
    }
  }
  const single = env("SUPABASE_SECRET_KEY");
  if (single) keys.push(single);
  return [...new Set(keys)];
}

export interface ServiceConfig {
  supabaseUrl: string;
  serviceRoleKey: string;
  serviceKeys: string[];
  ingestSecret?: string;
}

export function loadServiceConfig(): ServiceConfig {
  const secretKeys = secretKeysFromEnv();
  const legacyServiceKey = env("SUPABASE_SERVICE_ROLE_KEY");
  const serviceRoleKey = legacyServiceKey ?? secretKeys[0];
  const supabaseUrl = env("SUPABASE_URL");
  const missing = [!supabaseUrl && "SUPABASE_URL", !serviceRoleKey && "SUPABASE_SERVICE_ROLE_KEY"].filter(Boolean);
  if (missing.length > 0) {
    throw new HttpError(500, `Missing required environment variable(s): ${missing.join(", ")}`);
  }
  return {
    supabaseUrl: supabaseUrl!,
    serviceRoleKey: serviceRoleKey!,
    serviceKeys: [legacyServiceKey, ...secretKeys].filter((k): k is string => !!k),
    ingestSecret: env("INGEST_SECRET"),
  };
}

export async function authorizeCaller(
  req: Request,
  config: ServiceConfig,
  admin: SupabaseClient,
): Promise<{ role: "service" | "user"; userId?: string } | null> {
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
  // A signed-in user's access token (JWT), verified against Supabase Auth.
  if (bearer && bearer.split(".").length === 3) {
    const { data, error } = await admin.auth.getUser(bearer);
    if (!error && data.user) return { role: "user", userId: data.user.id };
  }
  return null;
}
