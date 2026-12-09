/**
 * Price history for the charts (end-of-day closes stored by the backend) and
 * the small helpers that turn it into chart data.
 */

import type { InsiderTransaction } from "./api";
import { toApiError } from "./errors";
import { formatCompactCurrency } from "./format";
import { shortRole } from "./signal";
import { supabase } from "./supabase";

export interface PricePoint {
  day: string;
  close: number;
}

export interface Sparkline {
  days: string[];
  closes: number[];
}

export type ChartRange = "1W" | "1M" | "3M" | "1Y" | "2Y";
export const RANGE_DAYS: Record<ChartRange, number> = { "1W": 8, "1M": 31, "3M": 92, "1Y": 366, "2Y": 740 };

export async function fetchPriceHistory(companyId: string, days: number): Promise<PricePoint[]> {
  const { data, error, status } = await supabase.rpc("get_price_history", { target_company_id: companyId, days });
  if (error) throw toApiError(error, status);
  return (data ?? []).map((r) => ({ day: r.day, close: Number(r.close) }));
}

export async function fetchSparklines(companyIds: string[], points = 30): Promise<Record<string, Sparkline>> {
  if (companyIds.length === 0) return {};
  const { data, error, status } = await supabase.rpc("get_sparklines", { company_ids: companyIds.slice(0, 200), points });
  if (error) throw toApiError(error, status);
  const out: Record<string, Sparkline> = {};
  for (const r of data ?? []) out[r.company_id] = { days: r.days ?? [], closes: (r.closes ?? []).map(Number) };
  return out;
}

/** An index fund's closes, oldest first, and the day of the last one. */
export interface MarketLine {
  closes: number[];
  lastDay: string | null;
}

export async function fetchMarketHistory(days = 30): Promise<Record<string, MarketLine>> {
  const { data, error, status } = await supabase.rpc("get_market_history", { days });
  if (error) throw toApiError(error, status);
  const out: Record<string, MarketLine> = {};
  for (const r of data ?? []) out[r.symbol] = { closes: (r.closes ?? []).map(Number), lastDay: r.last_day ?? null };
  return out;
}

/**
 * One index fund's dated closes (SPY for the S&P 500), oldest first, read
 * from the public market_prices table: the dates are what lets a result be
 * set against the market over exactly the same days.
 */
export async function fetchMarketLine(symbol: "SPY" | "QQQ" | "DIA" = "SPY", sinceDay?: string): Promise<Sparkline> {
  const days: string[] = [];
  const closes: number[] = [];
  for (let from = 0; ; from += 1000) {
    let q = supabase.from("market_prices").select("day, close").eq("symbol", symbol);
    if (sinceDay) q = q.gte("day", sinceDay);
    const { data, error, status } = await q.order("day").range(from, from + 999);
    if (error) throw toApiError(error, status);
    for (const r of data ?? []) {
      days.push(r.day);
      closes.push(Number(r.close));
    }
    if (!data || data.length < 1000 || from >= 9000) break;
  }
  return { days, closes };
}

/** Change from the first to the last close (0.12 = +12%), or null. */
export function rangeChange(closes: number[]): number | null {
  if (closes.length < 2 || !(closes[0] > 0)) return null;
  return closes[closes.length - 1] / closes[0] - 1;
}

/** Change of the last close against the one before (the day's move), or null. */
export function dayChange(closes: number[]): number | null {
  return closes.length < 2 ? null : rangeChange(closes.slice(-2));
}

/** Index of the first point on or after `day` (for placing a trade on a chart), or -1. */
export function indexOnOrAfter(days: string[], day: string): number {
  return days.findIndex((d) => d >= day);
}

/** Move since a date: last close against the close on (or right after) that day. */
export function changeSince(line: Sparkline | undefined, day: string): number | null {
  if (!line) return null;
  const i = indexOnOrAfter(line.days, day);
  if (i < 0 || i === line.closes.length - 1) return null;
  return rangeChange(line.closes.slice(i));
}

/** The stock's move on the session after an earnings report (after-close reports react the next day). */
export function earningsMove(line: Sparkline | undefined, reportDate: string, hour: string | null): number | null {
  if (!line) return null;
  // The last close before the news, then the first close after it.
  let before = -1;
  line.days.forEach((d, i) => {
    if (hour === "amc" ? d <= reportDate : d < reportDate) before = i;
  });
  if (before < 0 || before + 1 >= line.closes.length) return null;
  return line.closes[before + 1] / line.closes[before] - 1;
}

/** Open-market buys and sells within the chart's dates, as dots on the line. */
export function tradeMarkers(days: string[], trades: InsiderTransaction[]): { markers: { index: number; kind: "buy" | "sell" }[]; byIndex: Map<number, InsiderTransaction[]> } {
  const byIndex = new Map<number, InsiderTransaction[]>();
  if (days.length === 0) return { markers: [], byIndex };
  for (const t of trades) {
    if (t.signal_direction === 0 || t.transaction_date < days[0] || t.transaction_date > days[days.length - 1]) continue;
    const i = indexOnOrAfter(days, t.transaction_date);
    if (i < 0) continue;
    byIndex.set(i, [...(byIndex.get(i) ?? []), t]);
  }
  const markers = [...byIndex.entries()].map(([index, list]) => ({
    index,
    kind: list.reduce((sum, t) => sum + t.signal_direction * t.total_value, 0) >= 0 ? "buy" as const : "sell" as const,
  }));
  return { markers, byIndex };
}

export interface TradeCaption {
  /** Index of the chart point the caption points at. */
  index: number;
  kind: "buy" | "sell";
  /** "CEO bought $10.0M", "3 insiders sold $4.2M". */
  label: string;
  /** Size of the net trade, used to pick which dots get a caption. */
  weight: number;
}

/**
 * Captions for the biggest trades on a price line: the dots with the most
 * money behind them get "who did what for how much" written next to them, the
 * rest stay plain dots. Same-day trades by several insiders are one caption.
 */
export function tradeCaptions(byIndex: Map<number, InsiderTransaction[]>, max = 2): TradeCaption[] {
  const captions: TradeCaption[] = [];
  for (const [index, list] of byIndex) {
    const net = list.reduce((sum, t) => sum + t.signal_direction * t.total_value, 0);
    const kind = net >= 0 ? "buy" : "sell";
    const side = list.filter((t) => (kind === "buy" ? t.signal_direction > 0 : t.signal_direction < 0));
    if (side.length === 0) continue;
    const total = side.reduce((sum, t) => sum + t.total_value, 0);
    const verb = kind === "buy" ? "bought" : "sold";
    const people = new Set(side.map((t) => t.reporting_owner_name)).size;
    const who = people > 1 ? `${people} insiders` : shortRole(side[0].owner_title) ?? "Insider";
    captions.push({ index, kind, label: `${who} ${verb} ${formatCompactCurrency(total)}`, weight: Math.abs(net) });
  }
  return captions.sort((a, b) => b.weight - a.weight).slice(0, max);
}
