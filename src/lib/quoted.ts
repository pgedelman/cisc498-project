/**
 * Brings stored end-of-day closes up to date with the price provider's latest
 * quote. The backend stores closes once a day and can fall behind; the quote
 * always carries the latest session's price and the close before it, so the
 * number and the day's move on a row are right even when the stored line is
 * days old.
 */

import { nyTime, previousTradingDay } from "./marketClock";
import type { Sparkline } from "./prices";

/** The part of a quote these helpers read. */
export interface QuoteLike {
  current: number;
  previousClose: number | null;
  /** When the quoted price traded (seconds). */
  timestamp: number | null;
}

/**
 * The line with the quote as its last point. A quote for the line's last day
 * replaces that close; a later one is added after it, with the previous close
 * in between when the line stops short of the session before the quote.
 */
export function withQuote(line: Sparkline | undefined, quote: QuoteLike | undefined | null, now: number): Sparkline | undefined {
  if (!quote || !(quote.current > 0)) return line;
  const day = nyTime(quote.timestamp ? quote.timestamp * 1000 : now).day;
  const days = [...(line?.days ?? [])];
  const closes = [...(line?.closes ?? [])];
  const last = days.length ? days[days.length - 1] : null;
  if (last !== null && last > day) return line;
  if (last === day) {
    closes[closes.length - 1] = quote.current;
    return { days, closes };
  }
  const before = previousTradingDay(day);
  if (quote.previousClose && quote.previousClose > 0 && (last === null || last < before)) {
    days.push(before);
    closes.push(quote.previousClose);
  }
  days.push(day);
  closes.push(quote.current);
  return { days, closes };
}

/** Every company's line brought up to date, by company id. Companies with a quote but no stored line get one. */
export function withQuotes(
  lines: Record<string, Sparkline> | undefined,
  companies: { id: string; ticker: string }[],
  quotes: Record<string, QuoteLike>,
  now: number,
): Record<string, Sparkline> | undefined {
  if (!lines && Object.keys(quotes).length === 0) return lines;
  const out: Record<string, Sparkline> = { ...(lines ?? {}) };
  for (const c of companies) {
    const merged = withQuote(out[c.id], quotes[c.ticker], now);
    if (merged) out[c.id] = merged;
  }
  return out;
}
