/**
 * Request checks for sync-stakes, kept apart from the entry point so they can
 * be tested without a server.
 */

import { HttpError } from "../_shared/http.ts";

/** Filings read in one call by default, and at most. */
export const DEFAULT_MAX_FILINGS = 200;
export const MAX_FILINGS = 400;
/** How far back the backfill reaches by default (about two years), and the bounds allowed. */
export const DEFAULT_DAYS_BACK = 730;
export const MIN_DAYS_BACK = 7;
export const MAX_DAYS_BACK = 1100;

export type SyncStakesRequest =
  | { mode: "sync"; maxFilings: number; backfill: boolean; daysBack: number; resetHorizon: boolean }
  | { mode: "status" };

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

export function parseSyncStakesRequest(body: unknown): SyncStakesRequest {
  if (!isRecord(body)) throw new HttpError(400, "Body must be a JSON object");
  if (body.mode === "status") return { mode: "status" };
  if (body.mode !== "sync") throw new HttpError(400, 'mode must be "sync" or "status"');
  const maxFilings = body.max_filings === undefined ? DEFAULT_MAX_FILINGS : Number(body.max_filings);
  if (!Number.isInteger(maxFilings) || maxFilings < 1 || maxFilings > MAX_FILINGS) throw new HttpError(400, `max_filings must be 1 to ${MAX_FILINGS}`);
  if (body.backfill !== undefined && typeof body.backfill !== "boolean") throw new HttpError(400, "backfill must be true or false");
  const daysBack = body.days_back === undefined ? DEFAULT_DAYS_BACK : Number(body.days_back);
  if (!Number.isInteger(daysBack) || daysBack < MIN_DAYS_BACK || daysBack > MAX_DAYS_BACK) throw new HttpError(400, `days_back must be ${MIN_DAYS_BACK} to ${MAX_DAYS_BACK}`);
  return { mode: "sync", maxFilings, backfill: body.backfill !== false, daysBack, resetHorizon: body.days_back !== undefined };
}
