/**
 * An insider's track record: for each of their past open-market buys, what
 * the stock did one, three and six months later, from the stored daily
 * closes. A window that has not ended yet, or has no prices, is "not yet
 * known" (null) and never counts as zero.
 */

import { countWord, type Phrase, spelledPercent } from "./headline";
import type { Sparkline } from "./prices";

export const WINDOWS = [1, 3, 6] as const;
export type Window = (typeof WINDOWS)[number];

export const WINDOW_LABEL: Record<Window, { short: string; later: string; spoken: string }> = {
  1: { short: "1 mo", later: "a month later", spoken: "One month later" },
  3: { short: "3 mo", later: "three months later", spoken: "Three months later" },
  6: { short: "6 mo", later: "six months later", spoken: "Six months later" },
};

export interface RecordTrade {
  id: string;
  company_id: string;
  transaction_date: string;
  total_value: number;
  signal_direction: number;
}

/** One buy: every lot the insider bought of one company on one day. */
export interface BuyEvent<T extends RecordTrade = RecordTrade> {
  id: string;
  company_id: string;
  day: string;
  value: number;
  trades: T[];
}

/** Open-market buys as events (one per company and day), newest first. */
export function buyEvents<T extends RecordTrade>(trades: T[]): BuyEvent<T>[] {
  const byKey = new Map<string, BuyEvent<T>>();
  for (const t of trades) {
    if (!(t.signal_direction > 0) || !(t.total_value > 0)) continue;
    const id = `${t.company_id}|${t.transaction_date}`;
    const event = byKey.get(id);
    if (event) {
      event.value += t.total_value;
      event.trades.push(t);
    } else {
      byKey.set(id, { id, company_id: t.company_id, day: t.transaction_date, value: t.total_value, trades: [t] });
    }
  }
  return [...byKey.values()].sort((a, b) => b.day.localeCompare(a.day) || a.company_id.localeCompare(b.company_id));
}

/** "2026-01-31" + 1 month → "2026-02-28": the same day of a later month, or that month's last day. */
export function addMonths(day: string, months: number): string {
  const [y, m, d] = day.slice(0, 10).split("-").map(Number);
  const first = new Date(Date.UTC(y, m - 1 + months, 1));
  const last = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0)).getUTCDate();
  first.setUTCDate(Math.min(d, last));
  return first.toISOString().slice(0, 10);
}

/** A buy is only measured from a close within this many days of it. */
const MAX_START_GAP_DAYS = 7;
const gapDays = (from: string, to: string) => (Date.parse(`${to}T12:00:00Z`) - Date.parse(`${from}T12:00:00Z`)) / 86_400_000;

/**
 * The stock's move from the close on the day of a buy (or the next trading
 * day) to the close `months` later (or the next trading day). Null when the
 * closes do not reach that far yet, or do not cover the day of the buy.
 */
export function forwardReturn(line: Sparkline | undefined, day: string, months: number): number | null {
  if (!line || line.days.length === 0) return null;
  const from = line.days.findIndex((d) => d >= day);
  if (from < 0 || gapDays(day, line.days[from]) > MAX_START_GAP_DAYS) return null;
  const target = addMonths(day, months);
  if (line.days[line.days.length - 1] < target) return null;
  const to = line.days.findIndex((d) => d >= target);
  const start = line.closes[from];
  const end = line.closes[to];
  if (to <= from || !(start > 0) || !(end > 0)) return null;
  return end / start - 1;
}

export interface WindowSummary {
  /** Buys old enough, with prices, to measure. */
  known: number;
  /** Of those, how many the stock was higher after. */
  up: number;
  /** Their average move, or null when none is known. */
  average: number | null;
  /** up / known, or null when none is known. */
  hitRate: number | null;
}

export interface RecordRow<T extends RecordTrade = RecordTrade> extends BuyEvent<T> {
  /** The move after each window; null = not yet known. */
  moves: Record<Window, number | null>;
}

export interface TrackRecord<T extends RecordTrade = RecordTrade> {
  rows: RecordRow<T>[];
  summary: Record<Window, WindowSummary>;
}

/** Every buy with its moves, and the average and hit rate per window. */
export function trackRecord<T extends RecordTrade>(trades: T[], lines: Record<string, Sparkline | undefined>): TrackRecord<T> {
  const rows = buyEvents(trades).map((event) => ({
    ...event,
    moves: Object.fromEntries(WINDOWS.map((w) => [w, forwardReturn(lines[event.company_id], event.day, w)])) as Record<Window, number | null>,
  }));
  const summary = Object.fromEntries(
    WINDOWS.map((w) => {
      const known = rows.map((r) => r.moves[w]).filter((m): m is number => m !== null);
      const up = known.filter((m) => m > 0).length;
      return [w, {
        known: known.length,
        up,
        average: known.length ? known.reduce((a, b) => a + b, 0) / known.length : null,
        hitRate: known.length ? up / known.length : null,
      }];
    }),
  ) as Record<Window, WindowSummary>;
  return { rows, summary };
}

/**
 * The window a sentence should talk about: the longest one that at least
 * half of the buys are old enough for, else the longest with any result.
 */
export function tellingWindow(record: TrackRecord): Window | null {
  const n = record.rows.length;
  const longestWith = (min: number) => [...WINDOWS].reverse().find((w) => record.summary[w].known >= min) ?? null;
  return n === 0 ? null : longestWith(Math.max(1, Math.ceil(n / 2))) ?? longestWith(1);
}

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
/** "2026-08-12" → "August 2026". */
export const monthYear = (day: string) => `${MONTHS[Number(day.slice(5, 7)) - 1]} ${day.slice(0, 4)}`;

const times = (n: number) => (n === 1 ? "once" : n === 2 ? "twice" : `${countWord(n, true)} times`);

/**
 * The profile's lead: "Bought five times since July 2026. The stock was
 * higher a month later after four of them." Says "too soon" rather than
 * guessing, and says so when the records hold no open-market buy.
 */
export function recordLead(input: {
  record: TrackRecord;
  /** Open-market sales on record (events, not lots) and the first day of one. */
  sales: number;
  firstSaleDay?: string | null;
  /** Every filing on record, routine ones included. */
  filings: number;
  /** True while the closes are still loading: the outcome is left unsaid. */
  pricesPending?: boolean;
}): Phrase {
  const { record } = input;
  const n = record.rows.length;
  if (n === 0) {
    if (input.sales > 0) {
      return [{
        text: `Sold ${times(input.sales)}${input.firstSaleDay ? `${input.sales === 1 ? ", in" : " since"} ${monthYear(input.firstSaleDay)}` : ""}. No open-market buys in the app's records.`,
      }];
    }
    return [{
      text: input.filings > 0
        ? "No open-market buys or sales in the app's records, only routine filings."
        : "No trades in the app's records.",
    }];
  }
  const first = record.rows[n - 1].day;
  const opening = `Bought ${times(n)}${n === 1 ? ", in" : " since"} ${monthYear(first)}.`;
  if (input.pricesPending) return [{ text: opening }];
  const w = tellingWindow(record);
  if (w === null) {
    return [{ text: `${opening} Too soon to say how ${n === 1 ? "it" : "those buys"} turned out.` }];
  }
  const { known, up, average } = record.summary[w];
  const later = WINDOW_LABEL[w].later;
  if (known === 1) {
    const move = average ?? 0;
    const which = n === 1 ? "" : " after the one buy old enough to measure";
    if (move === 0) return [{ text: `${opening} The stock was flat ${later}${which}.` }];
    return [
      { text: `${opening} The stock was ` },
      { text: `${spelledPercent(move)} ${move > 0 ? "higher" : "lower"}`, mark: move > 0 ? "buy" : "sell" },
      { text: ` ${later}${which}.` },
    ];
  }
  const down = known - up;
  const lead = up >= down;
  const count = lead ? up : down;
  const mark = up === down ? undefined : lead ? "buy" as const : "sell" as const;
  const word = lead ? "higher" : "lower";
  const all = count === known;
  // Only the count is marked: "after [four] of them", "after [all five]".
  const marked = all ? (known === 2 ? "both" : `all ${countWord(known, true)}`) : countWord(count, true);
  const tail = known === n
    ? all ? (known === 2 ? " of them" : "") : " of them"
    : `${all ? "" : ` of the ${countWord(known, true)}`} that are old enough to measure`;
  return [{ text: `${opening} The stock was ${word} ${later} after ` }, { text: marked, mark }, { text: `${tail}.` }];
}

/**
 * When nothing can be measured yet: the day the first one-month result
 * needs prices for, or null when the closes already reach past it (the app
 * simply holds no prices for those buys).
 */
export function firstResultDay(record: TrackRecord, lines: Record<string, Sparkline | undefined>): string | null {
  const days = record.rows
    .filter((r) => r.moves[1] === null)
    .map((r) => ({ target: addMonths(r.day, 1), last: lines[r.company_id]?.days.at(-1) }))
    .filter((d) => d.last !== undefined && d.last < d.target)
    .map((d) => d.target)
    .sort();
  return days[0] ?? null;
}

/** A row for screen readers: "One month later the stock was up 4.2%. Three months later: not yet known." */
export function movesSpoken(moves: Record<Window, number | null>): string {
  return WINDOWS.map((w) => {
    const m = moves[w];
    return m === null
      ? `${WINDOW_LABEL[w].spoken}: not yet known.`
      : `${WINDOW_LABEL[w].spoken} the stock was ${m === 0 ? "flat" : `${m > 0 ? "up" : "down"} ${spelledPercent(m)}`}.`;
  }).join(" ");
}
