/**
 * Moving averages of a company's daily closes, and when the shorter one last
 * crossed the longer. Pure, so every number is tested without a screen.
 *
 *  - **The averages** are simple ones: the mean of the last 50 (or 200)
 *    closes, ending at each day. A day with fewer closes behind it has none:
 *    an average of 30 closes is not a 50-day average.
 *  - **A broken series** (a close under 0.55 or over 1.9 times the one
 *    before, the way a split or a bad print looks; the same band as
 *    `insiderResults.ts`) starts the averages again after it: a mean across a
 *    split mixes two prices.
 *  - **A cross** is a day the 50-day moved from one side of the 200-day to the
 *    other: above is a "golden cross", below a "death cross". Only the latest
 *    one within the last `CROSS_LOOKBACK` trading days is worth a line.
 *
 * Computed once per load of the closes (the page memoises it), never per
 * frame of a finger on the chart.
 */

import { BROKEN_DROP, BROKEN_JUMP } from "./insiderResults";

export const FAST_DAYS = 50;
export const SLOW_DAYS = 200;
/** A cross older than this many trading days is not news. */
export const CROSS_LOOKBACK = 20;

const valid = (v: number | null | undefined): v is number => typeof v === "number" && Number.isFinite(v) && v > 0;

/** True when the move from `a` to `b` is the size of a split or a broken series, not a real day. */
export function brokenStep(a: number, b: number): boolean {
  if (!valid(a) || !valid(b)) return false;
  const r = b / a;
  return r < BROKEN_DROP || r > BROKEN_JUMP;
}

/**
 * The simple moving average of `window` closes ending at each index, or null
 * where fewer than `window` usable closes stand behind it since the series
 * began (or last broke). Invalid closes (not a positive number) start the
 * count again too.
 */
export function simpleMovingAverage(closes: readonly number[], window: number): (number | null)[] {
  const out: (number | null)[] = new Array(closes.length).fill(null);
  if (!(window >= 1)) return out;
  let sum = 0;
  let start = 0; // first index of the current unbroken run
  for (let i = 0; i < closes.length; i++) {
    const c = closes[i];
    if (!valid(c) || (i > start && brokenStep(closes[i - 1], c))) {
      sum = 0;
      start = valid(c) ? i : i + 1;
      if (!valid(c)) continue;
    }
    sum += c;
    if (i - start >= window) sum -= closes[i - window];
    if (i - start + 1 >= window) out[i] = sum / window;
  }
  return out;
}

export interface AverageSeries {
  days: string[];
  fast: (number | null)[];
  slow: (number | null)[];
}

/** The 50-day and 200-day averages along a company's closes (oldest first). */
export function movingAverageSeries(points: readonly { day: string; close: number }[]): AverageSeries {
  const closes = points.map((p) => p.close);
  return { days: points.map((p) => p.day), fast: simpleMovingAverage(closes, FAST_DAYS), slow: simpleMovingAverage(closes, SLOW_DAYS) };
}

export type CrossKind = "golden" | "death";

export interface Cross {
  kind: CrossKind;
  /** The first day the 50-day was on its new side. */
  day: string;
  index: number;
}

/**
 * The latest day the fast average moved to the other side of the slow one,
 * when it is within the last `lookback` days of the series; otherwise null.
 * A day the two are exactly equal does not change sides.
 */
export function recentCross(series: AverageSeries, lookback = CROSS_LOOKBACK): Cross | null {
  const { days, fast, slow } = series;
  let side = 0;
  let latest: Cross | null = null;
  for (let i = 0; i < days.length; i++) {
    const f = fast[i];
    const s = slow[i];
    if (f === null || s === null) {
      side = 0; // a gap in either average: the next side seen is not a cross
      continue;
    }
    const now = Math.sign(f - s);
    if (now === 0) continue;
    if (side !== 0 && now !== side) latest = { kind: now > 0 ? "golden" : "death", day: days[i], index: i };
    side = now;
  }
  return latest && latest.index >= days.length - lookback ? latest : null;
}

/** What the card says about the averages: their latest values, and a cross if there was a recent one. */
export interface AverageReading {
  /** The latest 50-day average, or null with fewer than 50 closes. */
  fast: number | null;
  /** The latest 200-day average, or null with fewer than 200 closes. */
  slow: number | null;
  /** How many closes stand behind the latest day (since the series began or last broke). */
  closes: number;
  cross: Cross | null;
}

export function averageReading(series: AverageSeries): AverageReading | null {
  const n = series.days.length;
  if (n === 0) return null;
  const fast = series.fast[n - 1];
  if (fast === null) return null;
  const slow = series.slow[n - 1];
  // How many closes the latest run holds: the slow average needs SLOW_DAYS of them.
  let closes = 0;
  for (let i = n - 1; i >= 0 && series.fast[i] !== null; i--) closes++;
  closes += FAST_DAYS - 1;
  return { fast, slow, closes, cross: slow === null ? null : recentCross(series) };
}

/**
 * The averages on the chart's own days (the chart may show fewer days than
 * the averages were worked out over), matched day by day; a day the series
 * does not have has none.
 */
export function alignAverages(series: AverageSeries, days: readonly string[]): { fast: (number | null)[]; slow: (number | null)[] } {
  const fast: (number | null)[] = new Array(days.length).fill(null);
  const slow: (number | null)[] = new Array(days.length).fill(null);
  let j = 0;
  for (let i = 0; i < days.length; i++) {
    while (j < series.days.length && series.days[j] < days[i]) j++;
    if (j < series.days.length && series.days[j] === days[i]) {
      fast[i] = series.fast[j];
      slow[i] = series.slow[j];
    }
  }
  return { fast, slow };
}
