/**
 * The company page's Key stats card: Finnhub's company figures and analyst
 * ratings read into plain objects the offline cache can keep (numbers,
 * strings and null only), the past year against the market, and the words
 * of every stat. Pure, so every edge is tested (`keyStats.test.ts`).
 *
 * The rules (DESIGN.md, "Key stats"):
 *
 *  - **52-week high and low** are Finnhub's, with their dates, against the
 *    live price. Without them (no key, no figures, or figures that cannot be
 *    this stock's: the price far outside them) the past year's closes stand
 *    in, and the card says "from closing prices".
 *  - **P/E** is the price over the past twelve months' earnings (`peTTM`,
 *    then `peBasicExclExtraTTM`): "18×". Shown only when positive; a loss is
 *    said in words ("Lost money"), never as a negative multiple.
 *  - **Dividend** is the indicated annual yield (the latest payment, a year
 *    of it, over the price). The trailing yield can be far off after a cut
 *    (Starwood: 17% trailing against 9.6% indicated), so it is not used. None
 *    or zero, with the figures in: "None".
 *  - **Analysts**: the latest month's ratings, strong buy counted as buy and
 *    strong sell as sell. Neutral in colour: green and red mean insiders'
 *    money in this app. Ratings over a year old are not shown.
 *  - **1 year**: the past 12 months against the S&P 500 (SPY) over the same days,
 *    from closes. Twelve months, not the year to date: in January a year to
 *    date is a few days.
 *  - **Market cap** is the database's when it is real; otherwise Finnhub's
 *    (`marketCapFor` in marketCap.ts).
 */

import { addDays, daysBetween, monthYear, shortDay, dayPhrase } from "./dates";
import { formatChange, formatCompactCurrency, formatPrice } from "./format";
import { brokenBetween } from "./insiderResults";
import { type AverageReading, FAST_DAYS, SLOW_DAYS } from "./movingAverage";
import type { PricePoint, Sparkline } from "./prices";

// ---------------------------------------------------------------------------
// Finnhub's figures

/** Finnhub's figures for one company, as the app keeps them (`GET /stock/metric?metric=all`). */
export interface KeyMetrics {
  /** 52-week high and low, and the days they were reached. */
  high: number | null;
  highDay: string | null;
  low: number | null;
  lowDay: string | null;
  /** Price to earnings over the past twelve months; negative for a loss. */
  pe: number | null;
  /** Earnings per share over the past twelve months. */
  eps: number | null;
  /** Indicated annual dividend yield, in percent (9.6 is 9.6%). */
  dividendYield: number | null;
  /** Market value in dollars (Finnhub sends millions). */
  marketCap: number | null;
}

const num = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);
const positive = (v: unknown): number | null => {
  const n = num(v);
  return n !== null && n > 0 ? n : null;
};
const nonZero = (v: unknown): number | null => {
  const n = num(v);
  return n !== null && n !== 0 ? n : null;
};
const dayOrNull = (v: unknown): string | null => (typeof v === "string" && /^\d{4}-\d{2}-\d{2}/.test(v) ? v.slice(0, 10) : null);

/** No yield above this is a real one (a bad print, a price near zero). */
const MAX_YIELD = 100;

/** Finnhub's metric body as the app keeps it, or null when it holds nothing the card uses. */
export function parseKeyMetrics(body: unknown): KeyMetrics | null {
  const m = body !== null && typeof body === "object" ? (body as { metric?: unknown }).metric : null;
  if (m === null || typeof m !== "object" || Array.isArray(m)) return null;
  const r = m as Record<string, unknown>;
  let high = positive(r["52WeekHigh"]);
  let low = positive(r["52WeekLow"]);
  if (high === null || low === null || low > high) {
    high = null;
    low = null;
  }
  const yieldPct = positive(r.dividendYieldIndicatedAnnual);
  const capMillions = positive(r.marketCapitalization);
  const out: KeyMetrics = {
    high,
    highDay: high !== null ? dayOrNull(r["52WeekHighDate"]) : null,
    low,
    lowDay: low !== null ? dayOrNull(r["52WeekLowDate"]) : null,
    pe: nonZero(r.peTTM) ?? nonZero(r.peBasicExclExtraTTM),
    eps: num(r.epsTTM) ?? num(r.epsBasicExclExtraItemsTTM),
    dividendYield: yieldPct !== null && yieldPct < MAX_YIELD ? yieldPct : null,
    marketCap: capMillions !== null ? Math.round(capMillions * 1_000_000) : null,
  };
  return Object.values(out).some((v) => v !== null) ? out : null;
}

/** One month of analyst ratings (`GET /stock/recommendation`). */
export interface AnalystRatings {
  /** The first day of the month the ratings are for. */
  period: string;
  strongBuy: number;
  buy: number;
  hold: number;
  sell: number;
  strongSell: number;
}

const count = (v: unknown): number => {
  const n = num(v);
  return n !== null && n > 0 ? Math.round(n) : 0;
};

/** The latest month of ratings, or null when there is none or nobody rates the stock that month. */
export function parseAnalystRatings(body: unknown): AnalystRatings | null {
  if (!Array.isArray(body)) return null;
  let latest: AnalystRatings | null = null;
  for (const row of body) {
    if (row === null || typeof row !== "object") continue;
    const r = row as Record<string, unknown>;
    const period = dayOrNull(r.period);
    if (!period || (latest && period <= latest.period)) continue;
    latest = { period, strongBuy: count(r.strongBuy), buy: count(r.buy), hold: count(r.hold), sell: count(r.sell), strongSell: count(r.strongSell) };
  }
  if (!latest) return null;
  return latest.strongBuy + latest.buy + latest.hold + latest.sell + latest.strongSell > 0 ? latest : null;
}

// ---------------------------------------------------------------------------
// Words

/** A run of words with its figures marked: figures are set in the mono face; a move may carry its direction's colour. */
export type Phrase = { text: string; mono?: boolean; tone?: "up" | "down" }[];

const fig = (text: string, tone?: "up" | "down") => ({ text, mono: true, ...(tone ? { tone } : {}) });

export type PeReading = { kind: "multiple"; value: number } | { kind: "loss" } | null;

/** A positive P/E, a loss, or nothing known. */
export function peReading(m: KeyMetrics | null): PeReading {
  if (!m) return null;
  if (m.pe !== null) return m.pe > 0 ? { kind: "multiple", value: m.pe } : { kind: "loss" };
  if (m.eps !== null && m.eps < 0) return { kind: "loss" };
  return null;
}

/** Past this a multiple is a sign of a tiny profit, not a price. */
const PE_CEILING = 1000;

/** "8.4", "38", "1,240": a multiple as it is read. */
function multipleText(v: number): string {
  return v < 10 ? v.toFixed(1) : Math.round(v).toLocaleString("en-US");
}

/**
 * "18×", "8.4×", "Over 1,000×", or "Lost money": the figure alone on the card (what a multiple
 * means is in its ⓘ), with the words for a screen reader.
 */
export function peWords(pe: PeReading): { value: Phrase; spoken: string } | null {
  if (!pe) return null;
  if (pe.kind === "loss") return { value: [{ text: "Lost money" }], spoken: "P/E: none, it lost money over the past year." };
  if (pe.value >= PE_CEILING) return { value: [{ text: "Over " }, fig("1,000×")], spoken: "P/E: over 1,000 times earnings." };
  const x = multipleText(pe.value);
  return { value: [fig(`${x}×`)], spoken: `P/E: ${x} times earnings.` };
}

/** "9.6%"; under a tenth of a percent says so rather than "0.0%". Null for no dividend (the card says "None"). */
export function dividendWords(yieldPct: number | null | undefined): Phrase | null {
  if (yieldPct === null || yieldPct === undefined || !Number.isFinite(yieldPct) || yieldPct <= 0) return null;
  if (yieldPct < 0.1) return [{ text: "Under " }, fig("0.1%")];
  return [fig(`${yieldPct.toFixed(1)}%`)];
}

/** The dividend of a company whose figures are in but that pays none. */
export const NO_DIVIDEND: Phrase = [{ text: "None" }];

/** "November", or "November 2025" when it is not this year. */
export function monthWord(day: string, today: string): string {
  const text = monthYear(day);
  return day.slice(0, 4) === today.slice(0, 4) ? text.replace(/ \d{4}$/, "") : text;
}

export interface AnalystView {
  buy: number;
  hold: number;
  sell: number;
  total: number;
  /** "November": the month the ratings are for, said in the label ("Analysts in November"). */
  month: string;
  value: Phrase;
  /** "2 hold · 1 sell", or null when every one says buy. */
  note: Phrase | null;
  /** For a screen reader: "12 of 15 analysts say buy, 2 hold, 1 sell, in November." */
  spoken: string;
}

/** Ratings older than this are not a view any more. */
const RATINGS_MAX_AGE_DAYS = 366;

/** "12 of 15 say buy", with hold and sell under it and the month for the label. Null with no ratings or only old ones. */
export function analystView(r: AnalystRatings | null, today: string): AnalystView | null {
  if (!r) return null;
  if (daysBetween(r.period, today) > RATINGS_MAX_AGE_DAYS) return null;
  const buy = r.strongBuy + r.buy;
  const sell = r.sell + r.strongSell;
  const hold = r.hold;
  const total = buy + hold + sell;
  if (total === 0) return null;
  const month = monthWord(r.period, today);
  const value: Phrase =
    buy === 0
      ? [{ text: "None of " }, fig(String(total)), { text: " say buy" }]
      : [fig(String(buy)), { text: " of " }, fig(String(total)), { text: total === 1 ? " says buy" : " say buy" }];
  const parts: Phrase = [];
  if (hold) parts.push(fig(String(hold)), { text: " hold" });
  if (sell) parts.push(...(parts.length ? [{ text: " · " }] : []), fig(String(sell)), { text: " sell" });
  const note = parts.length ? parts : null;
  const spoken = `${buy === 0 ? "None" : buy} of ${total} analyst${total === 1 ? "" : "s"} ${total === 1 && buy === 1 ? "says" : "say"} buy${hold ? `, ${hold} hold` : ""}${sell ? `, ${sell} sell` : ""}, in ${month}.`;
  return { buy, hold, sell, total, month, value, note, spoken };
}

// ---------------------------------------------------------------------------
// The past 12 months against the market

/** The window, in calendar days. */
export const RETURN_DAYS = 365;
/** A close counts for a day only within this many calendar days of it (a weekend, a holiday, a halt). */
const MAX_GAP_DAYS = 7;

/** The close as of `day`: the last on or before it, within `MAX_GAP_DAYS`. */
function asOf(line: Sparkline | null | undefined, day: string): number | null {
  if (!line) return null;
  let k = -1;
  for (let i = 0; i < line.days.length && line.days[i] <= day; i++) k = i;
  if (k < 0 || daysBetween(line.days[k], day) > MAX_GAP_DAYS) return null;
  const c = line.closes[k];
  return c > 0 ? c : null;
}

export interface YearReturn {
  /** The stock's move over the window (0.12 is +12%). */
  stock: number;
  /** The S&P 500's over the same days, or null when its closes are missing. */
  market: number | null;
  from: string;
  to: string;
}

/**
 * The stock's move from its close a year before its latest close to that
 * close, and SPY's between the same two days. Null when the closes do not
 * reach back a full year (a recent listing) or break the way a split does.
 */
export function yearReturn(line: Sparkline | null | undefined, market: Sparkline | null | undefined): YearReturn | null {
  if (!line || line.days.length < 2) return null;
  const to = line.days.length - 1;
  const target = addDays(line.days[to], -RETURN_DAYS);
  let from = -1;
  for (let i = 0; i < line.days.length && line.days[i] <= target; i++) from = i;
  if (from < 0 || daysBetween(line.days[from], target) > MAX_GAP_DAYS) return null;
  if (brokenBetween(line.closes, from, to)) return null;
  const stock = line.closes[to] / line.closes[from] - 1;
  if (!Number.isFinite(stock)) return null;
  const m0 = asOf(market, line.days[from]);
  const m1 = asOf(market, line.days[to]);
  return { stock, market: m0 !== null && m1 !== null ? m1 / m0 - 1 : null, from: line.days[from], to: line.days[to] };
}

/** A year's move in whole percent ("−37%"), with a decimal under 10% so a small move is never "+0%". */
function yearMove(fraction: number): string {
  return formatChange(fraction, Math.abs(fraction) < 0.095 ? 1 : 0);
}

/** "−37%" (in its direction's colour), with "S&P 500 +12%" under it: the card's "1 year". */
export function returnWords(r: YearReturn | null): { value: Phrase; note: Phrase | null; spoken: string } | null {
  if (!r) return null;
  const move = yearMove(r.stock);
  const value: Phrase = [fig(move, r.stock >= 0 ? "up" : "down")];
  const note: Phrase | null = r.market === null ? null : [{ text: "S&P 500 " }, fig(yearMove(r.market))];
  const spoken = `1 year: ${move}${r.market === null ? "" : `; the S&P 500 ${yearMove(r.market)} over the same days`}.`;
  return { value, note, spoken };
}

// ---------------------------------------------------------------------------
// The 52-week range

export interface YearRangeReading {
  low: number;
  high: number;
  lowDay: string | null;
  highDay: string | null;
  /** Finnhub's high and low, or the past year's closes when there are none. */
  source: "finnhub" | "closes";
  /** Where the price sits, 0 at the low and 1 at the high. */
  at: number;
  /** "38% below the high", "Near the high", "At its high", "At its low". */
  words: string;
  /** The whole range for a screen reader. */
  spoken: string;
}

/** The lowest and highest close of the past 365 days, with their days. */
export function closesRange(points: readonly PricePoint[] | null | undefined): { low: number; high: number; lowDay: string; highDay: string } | null {
  if (!points || points.length < 2) return null;
  const since = addDays(points[points.length - 1].day, -RETURN_DAYS);
  let lo: PricePoint | null = null;
  let hi: PricePoint | null = null;
  for (const p of points) {
    if (p.day < since || !(p.close > 0)) continue;
    if (!lo || p.close < lo.close) lo = p;
    if (!hi || p.close > hi.close) hi = p;
  }
  return lo && hi && hi.close >= lo.close ? { low: lo.close, high: hi.close, lowDay: lo.day, highDay: hi.day } : null;
}

/** Figures this far from the price cannot be this stock's past year (a split one source has and the other has not). */
const RANGE_SANITY = 1.25;

/** Within this fraction of the high, the price is "near" it. */
const NEAR_HIGH = 0.03;

/** The 52-week range against the price: Finnhub's when it fits the price, else the closes'. */
export function yearRange(
  metrics: KeyMetrics | null,
  closes: readonly PricePoint[] | null | undefined,
  price: number | null,
  today: string,
): YearRangeReading | null {
  const fromCloses = closesRange(closes);
  const now = price !== null && price > 0 ? price : closes?.length ? closes[closes.length - 1].close : null;
  if (now === null || !(now > 0)) return null;
  const fits = (low: number, high: number) => now <= high * RANGE_SANITY && now >= low / RANGE_SANITY;
  let base: Pick<YearRangeReading, "low" | "high" | "lowDay" | "highDay" | "source"> | null = null;
  if (metrics && metrics.high !== null && metrics.low !== null && fits(metrics.low, metrics.high)) {
    base = { low: metrics.low, high: metrics.high, lowDay: metrics.lowDay, highDay: metrics.highDay, source: "finnhub" };
  } else if (fromCloses) {
    base = { ...fromCloses, source: "closes" };
  }
  if (!base) return null;
  const span = base.high - base.low;
  const at = span > 0 ? Math.max(0, Math.min(1, (now - base.low) / span)) : 0.5;
  const below = 1 - now / base.high;
  const words = now >= base.high ? "At its high" : now <= base.low ? "At its low" : below < NEAR_HIGH ? "Near the high" : `${Math.round(below * 100)}% below the high`;
  const when = (day: string | null) => (day ? ` on ${shortDay(day, today)}` : "");
  const spoken =
    `52-week range${base.source === "closes" ? ", from closing prices" : ""}: low ${formatPrice(base.low)}${when(base.lowDay)}, ` +
    `high ${formatPrice(base.high)}${when(base.highDay)}; now ${formatPrice(now)}, ${words.toLowerCase()}.`;
  return { ...base, at, words, spoken };
}

// ---------------------------------------------------------------------------
// Moving averages

/**
 * "50-day $12.40 · 200-day $15.10", each figure green when the price is above that average and red when below,
 * with a short line under it: a recent cross ("Death cross Nov 11") or the missing 200-day. What a cross
 * is, and the whole sentence of this one, go in the card's ⓘ (`cross`).
 */
export function averageWords(
  reading: AverageReading | null,
  price: number | null,
  today: string,
): { value: Phrase; note: Phrase | null; cross: string | null; spoken: string } | null {
  if (!reading || reading.fast === null || price === null || !(price > 0)) return null;
  const tone = (avg: number): "up" | "down" => (price >= avg ? "up" : "down");
  const said = (days: number, avg: number) => `${days}-day ${formatPrice(avg)}, price ${price >= avg ? "above" : "below"}`;
  const value: Phrase = [{ text: `${FAST_DAYS}-day ` }, fig(formatPrice(reading.fast), tone(reading.fast))];
  let note: Phrase | null = null;
  let cross: string | null = null;
  const spokenParts = [said(FAST_DAYS, reading.fast)];
  if (reading.slow === null) {
    note = [{ text: `No ${SLOW_DAYS}-day average yet: ` }, fig(String(reading.closes)), { text: " days of prices" }];
  } else {
    value.push({ text: `  ·  ${SLOW_DAYS}-day ` }, fig(formatPrice(reading.slow), tone(reading.slow)));
    spokenParts.push(said(SLOW_DAYS, reading.slow));
    if (reading.cross) {
      const golden = reading.cross.kind === "golden";
      note = [{ text: `${golden ? "Golden" : "Death"} cross ` }, fig(shortDay(reading.cross.day, today))];
      cross = `The ${FAST_DAYS}-day crossed ${golden ? "above" : "below"} the ${SLOW_DAYS}-day ${dayPhrase(reading.cross.day, today)}: a “${golden ? "golden" : "death"} cross”.`;
    }
  }
  const spoken = `Moving averages: ${spokenParts.join("; ")}.${cross ? ` ${cross}` : note ? ` ${note.map((p) => p.text).join("")}` : ""}`;
  return { value, note, cross, spoken };
}

// ---------------------------------------------------------------------------
// Market cap

/** "$4.1B" */
export function marketCapWords(cap: number | null): Phrase | null {
  return cap !== null && cap > 0 ? [fig(formatCompactCurrency(cap))] : null;
}
