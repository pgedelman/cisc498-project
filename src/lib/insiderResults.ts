/**
 * Insider results so far: what the stock did after each open-market purchase,
 * next to what the market (the S&P 500, followed through SPY) did over the
 * same days. Pure, so every number is tested without a screen.
 *
 * The rules (DESIGN.md, "Insider results"):
 *
 *  - **A buy** is an open-market purchase the database counts as one
 *    (`signal_direction` 1: Form 4 code P, not under a 10b5-1 plan, a
 *    plausible price, read by the current parser). Awards, exercises, gifts,
 *    plan trades and rows with a suspect price never count.
 *  - **One decision.** Buys by the same person in the same company that
 *    follow each other within `SPREE_DAYS` calendar days are one decision,
 *    measured from its first day, so a buying spree is one result, not many
 *    wins. A gap longer than that starts a new decision.
 *  - **The starting price** is the price in the filing (share-weighted across
 *    the first day's lots) when it is within 25% of that day's close, the
 *    same rule as reading the chart "since an insider bought"
 *    (`buyAnchor` in chartSpan.ts); otherwise the day's close.
 *  - **Windows** are 30, 90 and 365 calendar days after the decision's first
 *    day, read at the first close on or after that day; plus "so far", the
 *    latest close. The market is read as of the same two days.
 *  - **Never extrapolated.** A window whose day the prices have not reached is
 *    "not yet" with the day it is due; a window with no usable close (a gap in
 *    the prices, a delisted stock, a price series that jumps as a split does)
 *    is "not measured". Neither ever counts as zero or enters an average.
 */

import { buyAnchor, PAID_PRICE_TOLERANCE } from "./chartSpan";
import { daysBetween, shortDay } from "./dates";
import { countWord, spelledPercent } from "./headline";
import type { Sparkline } from "./prices";

export { PAID_PRICE_TOLERANCE };

/** The windows, in calendar days. */
export const RESULT_WINDOWS = [30, 90, 365] as const;
export type ResultWindow = (typeof RESULT_WINDOWS)[number];

export const RESULT_WINDOW_LABEL: Record<ResultWindow, { short: string; after: string; result: string }> = {
  30: { short: "30 days", after: "after 30 days", result: "30-day result" },
  90: { short: "90 days", after: "after 90 days", result: "90-day result" },
  365: { short: "1 year", after: "after a year", result: "One-year result" },
};

/** Buys in the same company within this many calendar days of the one before are one decision. */
export const SPREE_DAYS = 5;
/** A decision is measured only from a close within this many days of its first day (and a window end likewise). */
export const MAX_GAP_DAYS = 7;
/** From this many measured decisions in a window, a record is summed up. Fewer is too few to judge. */
export const MIN_DECISIONS = 3;
/**
 * A session-to-session move outside this band reads as a split or a broken
 * series rather than a real move (a 2-for-1 split is −50%), so a window that
 * spans one is not measured.
 */
export const BROKEN_DROP = 0.55;
export const BROKEN_JUMP = 1.9;

/** What the results need of a Form 4 row. */
export interface ResultTrade {
  id: string;
  company_id: string;
  transaction_date: string;
  total_value: number;
  shares: number;
  price_per_share: number;
  signal_direction: number;
  transaction_code?: string;
  price_suspect?: boolean | null;
  is_10b5_1?: boolean | null;
}

/** An open-market purchase as the app counts one (the database's `signal_direction`, checked again). */
export function isRealBuy(t: ResultTrade): boolean {
  if (!(t.signal_direction > 0) || !(t.total_value > 0)) return false;
  if (t.transaction_code !== undefined && t.transaction_code !== "P") return false;
  return !t.price_suspect && !t.is_10b5_1;
}

/** One decision: a buy, or a spree of buys in one company a few days apart. */
export interface Decision<T extends ResultTrade = ResultTrade> {
  /** company|first day */
  id: string;
  company_id: string;
  /** The first day bought. */
  day: string;
  /** The last day bought (the same as `day` for a single buy). */
  lastDay: string;
  /** Dollars bought across the decision. */
  value: number;
  trades: T[];
  /** Distinct days bought. */
  days: number;
}

/** A person's buys as decisions, newest first (the trades should be one person's). */
export function decisions<T extends ResultTrade>(trades: readonly T[]): Decision<T>[] {
  const buys = trades.filter(isRealBuy).sort((a, b) => a.company_id.localeCompare(b.company_id) || a.transaction_date.localeCompare(b.transaction_date));
  const out: Decision<T>[] = [];
  let current: Decision<T> | null = null;
  for (const t of buys) {
    const day = t.transaction_date.slice(0, 10);
    if (current && current.company_id === t.company_id && daysBetween(current.lastDay, day) <= SPREE_DAYS) {
      if (day !== current.lastDay) current.days++;
      current.lastDay = day;
      current.value += t.total_value;
      current.trades.push(t);
      continue;
    }
    current = { id: `${t.company_id}|${day}`, company_id: t.company_id, day, lastDay: day, value: t.total_value, trades: [t], days: 1 };
    out.push(current);
  }
  return out.sort((a, b) => b.day.localeCompare(a.day) || a.company_id.localeCompare(b.company_id));
}

/** Calendar day `n` days after `day`. */
export function addDays(day: string, n: number): string {
  const d = new Date(`${day.slice(0, 10)}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

/** Index of the first close on or after `day` within `MAX_GAP_DAYS`, or -1. */
function onOrAfter(line: Sparkline, day: string): number {
  const i = line.days.findIndex((d) => d >= day);
  return i >= 0 && daysBetween(day, line.days[i]) <= MAX_GAP_DAYS ? i : -1;
}

/** The close as of `day` (the last one on or before it, within `MAX_GAP_DAYS`), or null. */
function asOf(line: Sparkline | undefined, day: string): number | null {
  if (!line) return null;
  let k = -1;
  for (let i = 0; i < line.days.length && line.days[i] <= day; i++) k = i;
  if (k < 0 || daysBetween(line.days[k], day) > MAX_GAP_DAYS) return null;
  const c = line.closes[k];
  return c > 0 ? c : null;
}

/** True when the closes from `from` to `to` jump the way a split or a broken series does. */
export function brokenBetween(closes: readonly number[], from: number, to: number): boolean {
  for (let i = from + 1; i <= to; i++) {
    const a = closes[i - 1];
    const b = closes[i];
    if (!(a > 0) || !(b > 0)) return true;
    const r = b / a;
    if (r < BROKEN_DROP || r > BROKEN_JUMP) return true;
  }
  return false;
}

export type WindowResult =
  /** Measured: the stock's move, the market's over the same days (null when its closes are missing), and the difference. */
  | { status: "measured"; endDay: string; stock: number; market: number | null; excess: number | null }
  /** The window's day is after the latest close on record: due on `dueDay`. */
  | { status: "pending"; dueDay: string }
  /** The window has passed but cannot be measured (no close near the day, a delisted stock, a broken series). */
  | { status: "missing" };

export interface Entry {
  /** Index of the first close the decision is measured from. */
  index: number;
  day: string;
  price: number;
  /** "paid": the filed price; "close": the day's close (no usable filed price, or one far from the close). */
  basis: "paid" | "close";
}

/** Where a decision is measured from, or null when the prices do not cover its first day. */
export function entryOf(decision: Decision, line: Sparkline | undefined): Entry | null {
  if (!line || line.days.length === 0) return null;
  const index = onOrAfter(line, decision.day);
  if (index < 0) return null;
  const close = line.closes[index];
  if (!(close > 0)) return null;
  const firstDay = decision.trades.filter((t) => t.transaction_date.slice(0, 10) === decision.day);
  const anchor = buyAnchor(firstDay.map((t) => ({ ...t, reporting_owner_name: "", owner_title: null })), close);
  return { index, day: line.days[index], price: anchor?.price ?? close, basis: anchor?.basis ?? "close" };
}

function measure(line: Sparkline, entry: Entry, to: number, market: Sparkline | undefined): WindowResult {
  if (to <= entry.index && entry.basis === "close") return { status: "missing" };
  if (brokenBetween(line.closes, entry.index, to)) return { status: "missing" };
  const end = line.closes[to];
  if (!(end > 0)) return { status: "missing" };
  const stock = end / entry.price - 1;
  const m0 = asOf(market, entry.day);
  const m1 = asOf(market, line.days[to]);
  const marketMove = m0 !== null && m1 !== null ? m1 / m0 - 1 : null;
  return { status: "measured", endDay: line.days[to], stock, market: marketMove, excess: marketMove === null ? null : stock - marketMove };
}

/**
 * One window of one decision. `latestDay` is the newest close on record
 * anywhere (the market's), which says whether a window is still to come or
 * has passed without a price for this stock.
 */
export function windowResult(decision: Decision, line: Sparkline | undefined, market: Sparkline | undefined, window: ResultWindow, latestDay: string): WindowResult {
  const target = addDays(decision.day, window);
  if (target > latestDay) return { status: "pending", dueDay: target };
  // The stock's closes run a little behind the market's: still to come, not missing.
  const last = line?.days.at(-1);
  if (last && last < target && daysBetween(last, latestDay) <= MAX_GAP_DAYS) return { status: "pending", dueDay: target };
  const entry = entryOf(decision, line);
  if (!entry || !line) return { status: "missing" };
  const to = onOrAfter(line, target);
  if (to < 0 || to <= entry.index) return { status: "missing" };
  return measure(line, entry, to, market);
}

/** So far: from the decision to the latest close on record for the stock. Null when nothing can be said yet. */
export function soFarResult(decision: Decision, line: Sparkline | undefined, market: Sparkline | undefined): Extract<WindowResult, { status: "measured" }> | null {
  const entry = entryOf(decision, line);
  if (!entry || !line) return null;
  const to = line.days.length - 1;
  // The same day's close against a paid price is a result; against itself it is nothing.
  if (to < entry.index || (to === entry.index && entry.basis === "close")) return null;
  const r = measure(line, entry, to, market);
  return r.status === "measured" ? r : null;
}

export interface DecisionResult<T extends ResultTrade = ResultTrade> extends Decision<T> {
  entry: Entry | null;
  windows: Record<ResultWindow, WindowResult>;
  soFar: Extract<WindowResult, { status: "measured" }> | null;
}

export interface WindowTally {
  /** Decisions measured against the market in this window. */
  measured: number;
  /** Of those, how many beat it. */
  beat: number;
  /** Average excess over the market, or null when none is measured. */
  averageExcess: number | null;
  /** Average move of the stock itself, or null. */
  averageMove: number | null;
}

export interface InsiderResults<T extends ResultTrade = ResultTrade> {
  rows: DecisionResult<T>[];
  windows: Record<ResultWindow, WindowTally>;
  /** The newest close on record, which the windows were judged against. */
  latestDay: string | null;
}

/** The newest day any of the lines (the market first) reaches. */
export function latestDayOf(market: Sparkline | undefined, lines: Record<string, Sparkline | undefined>): string | null {
  let latest = market?.days.at(-1) ?? null;
  for (const l of Object.values(lines)) {
    const d = l?.days.at(-1);
    if (d && (!latest || d > latest)) latest = d;
  }
  return latest;
}

export function tally(rows: readonly { windows: Record<ResultWindow, WindowResult> }[], window: ResultWindow): WindowTally {
  const measured = rows.map((r) => r.windows[window]).filter((w): w is Extract<WindowResult, { status: "measured" }> & { excess: number; market: number } => w.status === "measured" && w.excess !== null);
  const n = measured.length;
  return {
    measured: n,
    beat: measured.filter((w) => w.excess > 0).length,
    averageExcess: n ? measured.reduce((s, w) => s + w.excess, 0) / n : null,
    averageMove: n ? measured.reduce((s, w) => s + w.stock, 0) / n : null,
  };
}

/** Every decision of one person with its results, and the tally per window. */
export function insiderResults<T extends ResultTrade>(trades: readonly T[], lines: Record<string, Sparkline | undefined>, market: Sparkline | undefined): InsiderResults<T> {
  const latestDay = latestDayOf(market, lines);
  const rows: DecisionResult<T>[] = decisions(trades).map((d) => {
    const line = lines[d.company_id];
    const windows = Object.fromEntries(
      RESULT_WINDOWS.map((w) => [w, latestDay ? windowResult(d, line, market, w, latestDay) : { status: "pending", dueDay: addDays(d.day, w) }]),
    ) as Record<ResultWindow, WindowResult>;
    return { ...d, entry: entryOf(d, line), windows, soFar: soFarResult(d, line, market) };
  });
  const windows = Object.fromEntries(RESULT_WINDOWS.map((w) => [w, tally(rows, w)])) as Record<ResultWindow, WindowTally>;
  return { rows, windows, latestDay };
}

/** The window a summary talks about: the longest with at least `MIN_DECISIONS` measured, or null (too few to judge). */
export function judgedWindow(windows: Record<ResultWindow, WindowTally>, min = MIN_DECISIONS): ResultWindow | null {
  return [...RESULT_WINDOWS].reverse().find((w) => windows[w].measured >= min) ?? null;
}

// ---------------------------------------------------------------------------
// Words. Past tense, "so far", never "will"; every claim carries its window.

/** "18%", "0.4%", "6%": whole percents from 10% up, one decimal below. */
export const pct = (fraction: number) => spelledPercent(fraction, Math.abs(fraction) >= 0.1 ? 0 : 1);

/** "Up 18%", "Down 4.2%", "Flat". */
export function moveWords(move: number): string {
  if (Math.abs(move) < 0.0005) return "Flat";
  return `${move > 0 ? "Up" : "Down"} ${pct(move)}`;
}

/** "Up 18% since the buy · S&P up 3%" (the market part only when known). */
export function soFarWords(r: { stock: number; market: number | null }): { stock: string; market: string | null } {
  return {
    stock: `${moveWords(r.stock)} since the buy`,
    market: r.market === null ? null : `S&P ${moveWords(r.market).toLowerCase()}`,
  };
}

/** "90-day result in 24 days", "90-day result due" (passed, prices not in yet). */
export function pendingWords(window: ResultWindow, dueDay: string, today: string): string {
  const left = daysBetween(today, dueDay);
  const label = RESULT_WINDOW_LABEL[window].result;
  if (left <= 0) return `${label} due`;
  return `${label} in ${left === 1 ? "1 day" : `${left} days`}`;
}

/** "in 24 days" for a table cell. */
export function pendingShort(dueDay: string, today: string): string {
  const left = daysBetween(today, dueDay);
  return left <= 0 ? "due" : left === 1 ? "in 1 day" : `in ${left} days`;
}

/**
 * The record in one sentence, or null when too few buys can be judged:
 * "Beat the market in 7 of 9 buys after 90 days, by 6% on average."
 */
export function recordSentence(windows: Record<ResultWindow, WindowTally>): string | null {
  const w = judgedWindow(windows);
  if (w === null) return null;
  const { measured, beat, averageExcess } = windows[w];
  const avg = averageExcess ?? 0;
  const head = `Beat the market in ${beat} of ${measured} buys ${RESULT_WINDOW_LABEL[w].after}`;
  if (Math.abs(avg) < 0.0005) return `${head}, matching it on average.`;
  if (avg > 0) return `${head}, by ${pct(avg)} on average.`;
  return `${head}${beat * 2 > measured ? ", but" : ";"} on average they trailed it by ${pct(avg)}.`;
}

/** Why there is no sentence: "Too few buys to judge yet" with what is measured so far. */
export function tooFewWords(windows: Record<ResultWindow, WindowTally>, decisionCount: number): string {
  const measured = Math.max(...RESULT_WINDOWS.map((w) => windows[w].measured));
  if (decisionCount === 0) return "No open-market buys to judge.";
  const need = `It takes ${countWord(MIN_DECISIONS, true)} buys with a result to judge a record`;
  if (measured === 0) return `Too few buys to judge yet. ${need}; none has a 30-day result so far.`;
  return `Too few buys to judge yet. ${need}; ${measured === 1 ? "one has" : `${countWord(measured, true)} have`} one so far.`;
}

/** The trade's context line: "This CFO's past buys beat the S&P 500 7 of 9 times after 90 days." Null below `MIN_DECISIONS`. */
export function pastBuysLine(windows: Record<ResultWindow, WindowTally>, role: string | null): string | null {
  const w = judgedWindow(windows);
  if (w === null) return null;
  const { measured, beat } = windows[w];
  // "CFO" stays as it is; "Director" reads "director" inside a sentence.
  const word = role ? (/^[A-Z0-9%&/ ]+$/.test(role) ? role : role.charAt(0).toLowerCase() + role.slice(1)) : null;
  const who = word ? `This ${word}'s` : "This insider's";
  return `${who} past buys beat the S&P 500 ${beat} of ${measured} times ${RESULT_WINDOW_LABEL[w].after}.`;
}

/** Screen-reader sentence for one decision. */
export function decisionSpoken(row: DecisionResult, today: string): string {
  const parts: string[] = [];
  if (row.soFar) {
    const s = soFarWords(row.soFar);
    parts.push(`${s.stock}${s.market ? `; ${s.market}` : ""}, to ${shortDay(row.soFar.endDay, today)}.`);
  }
  for (const w of RESULT_WINDOWS) {
    const r = row.windows[w];
    const label = RESULT_WINDOW_LABEL[w].short;
    if (r.status === "measured") parts.push(`${label}: ${moveWords(r.stock).toLowerCase()}${r.market === null ? "" : `, S&P ${moveWords(r.market).toLowerCase()}`}.`);
    else if (r.status === "pending") parts.push(`${pendingWords(w, r.dueDay, today)}.`);
    else parts.push(`${label}: not measured.`);
  }
  return parts.join(" ");
}

// ---------------------------------------------------------------------------
// Ranking. Built and tested, not shown: with today's history (buys mostly
// from July 2026 on) any ranking would mostly rank luck. It ships once the
// trade history is backfilled.

export interface RankInput<K = string> {
  key: K;
  windows: Record<ResultWindow, WindowTally>;
}

export interface Ranked<K = string> {
  key: K;
  window: ResultWindow;
  measured: number;
  beat: number;
  averageExcess: number;
  /** The average excess pulled toward the market's (zero) by `prior` phantom decisions: n / (n + prior) × average. */
  shrunkExcess: number;
  /** The hit rate pulled toward a coin flip: (beat + prior / 2) / (n + prior). */
  shrunkHitRate: number;
}

/** Phantom market-matching decisions every record is blended with. */
export const RANK_PRIOR = 6;

/**
 * Orders insiders by how their past buys did against the market, in one
 * window (default 90 days). Only records with at least `MIN_DECISIONS`
 * measured decisions take part. Small samples are shrunk toward the market:
 * three lucky buys never outrank nine good ones by much. Sorted by the
 * shrunk excess, then the shrunk hit rate, then the count.
 */
export function rankInsiders<K>(inputs: readonly RankInput<K>[], window: ResultWindow = 90, prior = RANK_PRIOR): Ranked<K>[] {
  const out: Ranked<K>[] = [];
  for (const { key, windows } of inputs) {
    const t = windows[window];
    if (t.measured < MIN_DECISIONS || t.averageExcess === null) continue;
    out.push({
      key,
      window,
      measured: t.measured,
      beat: t.beat,
      averageExcess: t.averageExcess,
      shrunkExcess: (t.measured / (t.measured + prior)) * t.averageExcess,
      shrunkHitRate: (t.beat + prior / 2) / (t.measured + prior),
    });
  }
  return out.sort((a, b) => b.shrunkExcess - a.shrunkExcess || b.shrunkHitRate - a.shrunkHitRate || b.measured - a.measured);
}

const timesWord = (n: number) => (n === 1 ? "once" : n === 2 ? "twice" : `${countWord(n, true)} times`);
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

/** The profile's opening: "Bought five times since July 2026." (a spree counts once). */
export function boughtSentence(rows: readonly { day: string }[]): string {
  const n = rows.length;
  if (n === 0) return "";
  const first = rows.map((r) => r.day).sort()[0];
  const month = `${MONTHS[Number(first.slice(5, 7)) - 1]} ${first.slice(0, 4)}`;
  return `Bought ${timesWord(n)}${n === 1 ? ", in" : " since"} ${month}.`;
}

/**
 * The trades behind someone's past buys as of one trade: everything on or
 * before its day, less the decision the trade itself belongs to (a spree it
 * is part of is not its own past).
 */
export function pastTrades<T extends ResultTrade>(trades: readonly T[], trade: Pick<ResultTrade, "id" | "company_id" | "transaction_date">): T[] {
  const upTo = trades.filter((t) => t.transaction_date.slice(0, 10) <= trade.transaction_date.slice(0, 10));
  const own = decisions(upTo.some((t) => t.id === trade.id) ? upTo : [...upTo, trade as T]).find((d) => d.trades.some((t) => t.id === trade.id));
  const drop = new Set((own?.trades ?? []).map((t) => t.id));
  return upTo.filter((t) => !drop.has(t.id));
}
