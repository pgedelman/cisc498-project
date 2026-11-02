/** Validation of analyze-filings request bodies. */

import { normalizeTicker } from "../_shared/edgar.ts";
import { HttpError } from "../_shared/http.ts";

export type CallerRole = "service" | "user";

export interface AnalyzeRequest {
  /**
   * "auto": the scope (scheduler); "tickers": the given companies; "earnings": the Finnhub
   * earnings job; "profiles": logo look-ups only; "prices": end-of-day prices (Massive);
   * "earnings-tomorrow": "reports tomorrow" alerts; "test-alert": a push to the caller's own devices.
   */
  mode: "auto" | "tickers" | "earnings" | "profiles" | "prices" | "earnings-tomorrow" | "test-alert";
  tickers: string[];
  maxCompanies: number;
  staleHours: number;
  lookbackDays: number;
  maxFilings: number;
  reanalyze: boolean;
  notify: boolean;
  /** prices mode: how far back to fill (calendar days). */
  priceDays: number;
}

const LIMITS: Record<CallerRole, {
  maxTickers: number;
  maxCompanies: [number, number];
  lookbackDays: [number, number];
  maxFilings: [number, number];
}> = {
  // [default, max]
  service: { maxTickers: 20, maxCompanies: [10, 100], lookbackDays: [120, 800], maxFilings: [1, 3] },
  // A signed-in user may ask for the latest report of a few companies.
  user: { maxTickers: 3, maxCompanies: [0, 0], lookbackDays: [200, 200], maxFilings: [1, 1] },
};

function intOption(value: unknown, name: string, [fallback, max]: [number, number], min = 1): number {
  if (value === undefined || value === null) return fallback;
  const n = Number(value);
  if (!Number.isInteger(n) || n < min || n > max) {
    throw new HttpError(400, `"${name}" must be an integer between ${min} and ${max}`);
  }
  return n;
}

export function parseAnalyzeRequest(body: unknown, role: CallerRole): AnalyzeRequest {
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    throw new HttpError(400, "Request body must be a JSON object");
  }
  const b = body as Record<string, unknown>;
  const limits = LIMITS[role];

  const MODES = ["auto", "tickers", "earnings", "profiles", "prices", "earnings-tomorrow", "test-alert"];
  if (b.mode !== undefined && (typeof b.mode !== "string" || !MODES.includes(b.mode))) {
    throw new HttpError(400, `"mode" must be one of: ${MODES.join(", ")}`);
  }
  const mode = (b.mode ?? (b.tickers !== undefined ? "tickers" : "auto")) as AnalyzeRequest["mode"];
  if (mode !== "tickers" && mode !== "test-alert" && role !== "service") throw new HttpError(403, `${mode} mode is reserved for the scheduler`);
  if (b.reanalyze !== undefined && typeof b.reanalyze !== "boolean") {
    throw new HttpError(400, '"reanalyze" must be true or false');
  }
  if (b.reanalyze === true && role !== "service") throw new HttpError(403, "reanalyze is reserved for the scheduler");

  const tickers = new Set<string>();
  if (mode === "tickers") {
    if (!Array.isArray(b.tickers) || b.tickers.length === 0) {
      throw new HttpError(400, 'Provide "tickers", e.g. {"tickers":["INTC"]}');
    }
    for (const raw of b.tickers) {
      if (typeof raw !== "string") throw new HttpError(400, '"tickers" may only contain strings');
      const ticker = normalizeTicker(raw);
      if (!/^[A-Z0-9-]{1,10}$/.test(ticker)) throw new HttpError(400, `Invalid ticker: ${raw}`);
      tickers.add(ticker);
    }
    if (tickers.size > limits.maxTickers) throw new HttpError(400, `At most ${limits.maxTickers} tickers per request`);
  }

  return {
    mode,
    tickers: [...tickers],
    maxCompanies: mode === "auto" ? intOption(b.maxCompanies, "maxCompanies", limits.maxCompanies) : 0,
    staleHours: intOption(b.staleHours, "staleHours", [12, 168], 0),
    lookbackDays: intOption(b.lookbackDays, "lookbackDays", limits.lookbackDays),
    maxFilings: intOption(b.maxFilings, "maxFilings", limits.maxFilings),
    reanalyze: b.reanalyze === true,
    notify: role === "service" && b.notify !== false,
    priceDays: intOption(b.days, "days", [10, 740]),
  };
}
