/**
 * Request checks for sync-congress, kept apart from the entry point so they
 * can be tested without a server.
 */

import { HttpError } from "../_shared/http.ts";

export const MAX_FILINGS_PER_CALL = 60;
export const MAX_TRANSACTIONS_PER_CALL = 3000;
export const MAX_MEMBERS_PER_CALL = 600;

export type SyncCongressRequest =
  | { mode: "known"; chamber: "house" | "senate"; year: number }
  | { mode: "ingest"; payload: { members: unknown[]; filings: unknown[] }; transactions: number };

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const DAY = /^\d{4}-\d{2}-\d{2}$/;

function checkFiling(f: unknown, i: number): number {
  if (!isRecord(f)) throw new HttpError(400, `filings[${i}] is not an object`);
  const need = (key: string, test: (v: unknown) => boolean) => {
    if (!test(f[key])) throw new HttpError(400, `filings[${i}].${key} is missing or invalid`);
  };
  need("doc_id", (v) => typeof v === "string" && /^\d{1,12}$/.test(v));
  need("member_key", (v) => typeof v === "string" && v.length > 0 && v.length <= 120);
  need("filing_year", (v) => Number.isInteger(v) && (v as number) >= 2012 && (v as number) <= 2100);
  need("filed_date", (v) => typeof v === "string" && DAY.test(v));
  need("source_url", (v) => typeof v === "string" && /^https:\/\/(disclosures-clerk\.house\.gov|efdsearch\.senate\.gov)\//.test(v));
  need("status", (v) => v === "parsed" || v === "unparsed");
  if (f.status === "unparsed") {
    need("unparsed_reason", (v) => v === "scanned" || v === "unrecognized" || v === "table");
    return 0;
  }
  const rows = f.transactions;
  if (!Array.isArray(rows) || rows.length === 0) throw new HttpError(400, `filings[${i}] is parsed but has no transactions`);
  rows.forEach((t, j) => {
    if (!isRecord(t)) throw new HttpError(400, `filings[${i}].transactions[${j}] is not an object`);
    const bad = (key: string) => new HttpError(400, `filings[${i}].transactions[${j}].${key} is missing or invalid`);
    if (!Number.isInteger(t.row_no) || (t.row_no as number) < 1) throw bad("row_no");
    if (typeof t.asset_name !== "string" || !t.asset_name) throw bad("asset_name");
    if (typeof t.transaction_date !== "string" || !DAY.test(t.transaction_date)) throw bad("transaction_date");
    if (typeof t.amount_min !== "number" || !(t.amount_min >= 0)) throw bad("amount_min");
    if (t.amount_max !== null && (typeof t.amount_max !== "number" || t.amount_max < t.amount_min)) throw bad("amount_max");
    if (typeof t.trade_key !== "string" || !t.trade_key) throw bad("trade_key");
  });
  return rows.length;
}

/** Validates the body. Throws HttpError(400) with the first problem found. */
export function parseSyncCongressRequest(body: unknown): SyncCongressRequest {
  if (!isRecord(body)) throw new HttpError(400, "Body must be a JSON object");
  if (body.mode === "known") {
    const chamber = body.chamber ?? "house";
    if (chamber !== "house" && chamber !== "senate") throw new HttpError(400, "chamber must be house or senate");
    const year = Number(body.year);
    if (!Number.isInteger(year) || year < 2012 || year > 2100) throw new HttpError(400, "year is missing or invalid");
    return { mode: "known", chamber, year };
  }
  if (body.mode === "ingest") {
    const members = body.members ?? [];
    const filings = body.filings ?? [];
    if (!Array.isArray(members) || !Array.isArray(filings)) throw new HttpError(400, "members and filings must be arrays");
    if (members.length > MAX_MEMBERS_PER_CALL) throw new HttpError(413, `At most ${MAX_MEMBERS_PER_CALL} members per call`);
    if (filings.length > MAX_FILINGS_PER_CALL) throw new HttpError(413, `At most ${MAX_FILINGS_PER_CALL} filings per call`);
    let transactions = 0;
    filings.forEach((f, i) => {
      transactions += checkFiling(f, i);
    });
    if (transactions > MAX_TRANSACTIONS_PER_CALL) throw new HttpError(413, `At most ${MAX_TRANSACTIONS_PER_CALL} transactions per call`);
    return { mode: "ingest", payload: { members, filings }, transactions };
  }
  throw new HttpError(400, 'mode must be "known" or "ingest"');
}
