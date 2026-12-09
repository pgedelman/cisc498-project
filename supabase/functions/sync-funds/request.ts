/**
 * Request checks for sync-funds, kept apart from the entry point so they can
 * be tested without a server.
 */

import { HttpError } from "../_shared/http.ts";

export const MAX_QUARTERS_PER_CALL = 40;
export const MAX_HOLDINGS_PER_CALL = 12000;
export const MAX_SECURITIES_PER_CALL = 6000;
export const MAX_FUNDS_PER_CALL = 200;
/** How many quarters back a scheduled run looks for reports it has not stored. */
export const DEFAULT_SYNC_QUARTERS = 5;
export const MAX_SYNC_QUARTERS = 12;

export type SyncFundsRequest =
  | { mode: "sync"; quarters: number; ciks: string[] | null; maxFilings: number }
  | { mode: "status" }
  | {
      mode: "ingest";
      payload: { funds: unknown[]; securities: unknown[]; quarters: unknown[]; selection: unknown[]; checked: unknown[] };
      holdings: number;
    };

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const CIK = /^\d{10}$/;
const CUSIP = /^[0-9A-Z*@#]{9}$/;
const ACCESSION = /^\d{10}-\d{2}-\d{6}$/;
const share = (v: unknown) => typeof v === "number" && v >= 0 && v <= 1.0000001;

function checkQuarter(q: unknown, i: number): number {
  if (!isRecord(q)) throw new HttpError(400, `quarters[${i}] is not an object`);
  const need = (key: string, test: (v: unknown) => boolean) => {
    if (!test(q[key])) throw new HttpError(400, `quarters[${i}].${key} is missing or invalid`);
  };
  need("cik", (v) => typeof v === "string" && CIK.test(v));
  need("period", (v) => typeof v === "string" && DAY.test(v));
  need("filed_date", (v) => typeof v === "string" && DAY.test(v));
  need("total_value", (v) => typeof v === "number" && v >= 0);
  need("positions", (v) => Number.isInteger(v) && (v as number) >= 0);
  need("top1_pct", share);
  need("top5_pct", share);
  need("top10_pct", share);
  if ((q.filed_date as string) <= (q.period as string)) throw new HttpError(400, `quarters[${i}].filed_date is not after the quarter's end`);

  const filings = q.filings;
  if (!Array.isArray(filings) || filings.length === 0) throw new HttpError(400, `quarters[${i}] has no filings`);
  filings.forEach((f, j) => {
    if (!isRecord(f)) throw new HttpError(400, `quarters[${i}].filings[${j}] is not an object`);
    const bad = (key: string) => new HttpError(400, `quarters[${i}].filings[${j}].${key} is missing or invalid`);
    if (typeof f.accession !== "string" || !ACCESSION.test(f.accession)) throw bad("accession");
    if (f.form !== "13F-HR" && f.form !== "13F-HR/A") throw bad("form");
    if (typeof f.filed_date !== "string" || !DAY.test(f.filed_date)) throw bad("filed_date");
    if (typeof f.source_url !== "string" || !f.source_url.startsWith("https://www.sec.gov/Archives/edgar/data/")) throw bad("source_url");
    if (f.amendment_type != null && f.amendment_type !== "restatement" && f.amendment_type !== "new-holdings") throw bad("amendment_type");
  });

  const holdings = q.holdings;
  if (!Array.isArray(holdings) || holdings.length === 0) throw new HttpError(400, `quarters[${i}] has no holdings`);
  const seen = new Set<string>();
  let longValue = 0;
  holdings.forEach((h, j) => {
    if (!isRecord(h)) throw new HttpError(400, `quarters[${i}].holdings[${j}] is not an object`);
    const bad = (key: string) => new HttpError(400, `quarters[${i}].holdings[${j}].${key} is missing or invalid`);
    if (typeof h.cusip !== "string" || !CUSIP.test(h.cusip)) throw bad("cusip");
    if (h.kind !== "long" && h.kind !== "put" && h.kind !== "call") throw bad("kind");
    if (h.share_type !== "SH" && h.share_type !== "PRN") throw bad("share_type");
    if (typeof h.value !== "number" || !(h.value >= 0)) throw bad("value");
    if (typeof h.shares !== "number" || !(h.shares >= 0)) throw bad("shares");
    if (typeof h.issuer_name !== "string" || !h.issuer_name) throw bad("issuer_name");
    // An option carries no weight: it is not part of the portfolio's value.
    if (h.kind === "long" ? !share(h.weight) : h.weight != null) throw bad("weight");
    const key = `${h.cusip}|${h.kind}|${h.share_type}`;
    if (seen.has(key)) throw new HttpError(400, `quarters[${i}].holdings[${j}] repeats ${key}`);
    seen.add(key);
    if (h.kind === "long") longValue += h.value;
  });
  // The stated total must be the sum of the long positions: a payload that disagrees with itself is refused.
  if (Math.abs(longValue - (q.total_value as number)) > Math.max(1, (q.total_value as number) * 1e-9)) {
    throw new HttpError(400, `quarters[${i}].total_value does not equal the sum of its long holdings`);
  }
  return holdings.length;
}

/** Validates the body. Throws HttpError(400 or 413) with the first problem found. */
export function parseSyncFundsRequest(body: unknown): SyncFundsRequest {
  if (!isRecord(body)) throw new HttpError(400, "Body must be a JSON object");
  if (body.mode === "status") return { mode: "status" };
  if (body.mode === "sync") {
    const quarters = body.quarters === undefined ? DEFAULT_SYNC_QUARTERS : Number(body.quarters);
    if (!Number.isInteger(quarters) || quarters < 1 || quarters > MAX_SYNC_QUARTERS) throw new HttpError(400, `quarters must be 1 to ${MAX_SYNC_QUARTERS}`);
    let ciks: string[] | null = null;
    if (body.ciks !== undefined) {
      if (!Array.isArray(body.ciks) || !body.ciks.every((c) => typeof c === "string" && CIK.test(c))) throw new HttpError(400, "ciks must be ten-digit strings");
      ciks = body.ciks as string[];
    }
    const maxFilings = body.max_filings === undefined ? 30 : Number(body.max_filings);
    if (!Number.isInteger(maxFilings) || maxFilings < 1 || maxFilings > 200) throw new HttpError(400, "max_filings must be 1 to 200");
    return { mode: "sync", quarters, ciks, maxFilings };
  }
  if (body.mode === "ingest") {
    const part = (key: string) => {
      const v = body[key] ?? [];
      if (!Array.isArray(v)) throw new HttpError(400, `${key} must be an array`);
      return v as unknown[];
    };
    const payload = { funds: part("funds"), securities: part("securities"), quarters: part("quarters"), selection: part("selection"), checked: part("checked") };
    if (payload.funds.length > MAX_FUNDS_PER_CALL) throw new HttpError(413, `At most ${MAX_FUNDS_PER_CALL} funds per call`);
    if (payload.securities.length > MAX_SECURITIES_PER_CALL) throw new HttpError(413, `At most ${MAX_SECURITIES_PER_CALL} securities per call`);
    if (payload.quarters.length > MAX_QUARTERS_PER_CALL) throw new HttpError(413, `At most ${MAX_QUARTERS_PER_CALL} quarters per call`);
    payload.funds.forEach((f, i) => {
      if (!isRecord(f) || typeof f.cik !== "string" || !CIK.test(f.cik) || typeof f.slug !== "string" || !/^[a-z0-9]+(-[a-z0-9]+)*$/.test(f.slug) || typeof f.name !== "string" || !f.name) {
        throw new HttpError(400, `funds[${i}] needs a ten-digit cik, a slug and a name`);
      }
      if (f.logo_url != null && (typeof f.logo_url !== "string" || !f.logo_url.startsWith("https://"))) throw new HttpError(400, `funds[${i}].logo_url must be https`);
    });
    payload.securities.forEach((s, i) => {
      if (!isRecord(s) || typeof s.cusip !== "string" || !CUSIP.test(s.cusip)) throw new HttpError(400, `securities[${i}].cusip is missing or invalid`);
    });
    payload.selection.forEach((s, i) => {
      if (!isRecord(s) || typeof s.cik !== "string" || !CIK.test(s.cik) || typeof s.tracked !== "boolean") throw new HttpError(400, `selection[${i}] needs a cik and tracked`);
    });
    if (!payload.checked.every((c) => typeof c === "string" && CIK.test(c))) throw new HttpError(400, "checked must be ten-digit strings");
    let holdings = 0;
    payload.quarters.forEach((q, i) => {
      holdings += checkQuarter(q, i);
    });
    if (holdings > MAX_HOLDINGS_PER_CALL) throw new HttpError(413, `At most ${MAX_HOLDINGS_PER_CALL} holdings per call`);
    return { mode: "ingest", payload, holdings };
  }
  throw new HttpError(400, 'mode must be "sync", "ingest" or "status"');
}
