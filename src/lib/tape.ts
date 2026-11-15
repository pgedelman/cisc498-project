/**
 * The ticker tape on Today: which symbols it carries, in what order, and the
 * price and move shown for each. Pure, so the live path can be tested without
 * a socket.
 */

import { dayChange } from "./prices";

/** The three indexes, read from the funds that track them (the backend stores SPY, QQQ and DIA). */
export const TAPE_INDEXES = [
  { symbol: "SPY", name: "S&P" },
  { symbol: "QQQ", name: "Nasdaq" },
  { symbol: "DIA", name: "Dow" },
] as const;

/** Symbols on the tape, indexes included. Also the most it ever streams, well inside the feed's 50. */
export const TAPE_MAX = 22;
/** Watched companies carried before the large companies take the rest. */
export const TAPE_WATCH_MAX = 12;
/** A streamed trade older than this no longer counts as the current price. */
export const TAPE_LIVE_WINDOW_MS = 15 * 60_000;

export interface TapeCompany {
  id: string;
  ticker: string;
  name?: string | null;
  logoUrl?: string | null;
}

/** Daily closes, oldest first, with their days (or at least the last one) when known. */
export interface TapeLine {
  closes: number[];
  days?: string[];
  lastDay?: string | null;
}

export interface TapeItem {
  key: string;
  kind: "index" | "company";
  /** What is written: the index's name or the ticker. */
  label: string;
  /** The symbol whose trades move it. */
  symbol: string;
  companyId?: string;
  name?: string | null;
  logoUrl?: string | null;
  /** Null for an index: the fund's price is not the index level, so only its move is shown. */
  price: number | null;
  /** The day's move as a fraction (0.012 = +1.2%), or null when there is one close only. */
  change: number | null;
  /** True when the price is a trade streamed moments ago. */
  live: boolean;
  /** True when the price is the provider's latest quote instead of a stored close. */
  quoted?: boolean;
}

/** The provider's latest quote for a symbol: its price and the close of the session before. */
export interface TapeQuote {
  current: number;
  previousClose: number | null;
  percentChange?: number | null;
}

export interface StreamedPrice {
  price: number;
  /** When the trade happened (ms). */
  at: number;
}

/** Watched companies first (in the owner's order), then the largest, without repeats, up to `max`. */
export function tapeCompanies<T extends TapeCompany>(watched: T[], largest: T[], max = TAPE_MAX - TAPE_INDEXES.length): T[] {
  const seen = new Set<string>();
  const out: T[] = [];
  const take = (c: T) => {
    const ticker = c.ticker.toUpperCase();
    if (out.length >= max || seen.has(c.id) || seen.has(ticker)) return;
    seen.add(c.id);
    seen.add(ticker);
    out.push(c);
  };
  watched.slice(0, TAPE_WATCH_MAX).forEach(take);
  largest.forEach(take);
  return out;
}

/**
 * The price and the day's move for one symbol. Without a live trade it is
 * the last close against the one before. With one, it is the trade against
 * the last close of an earlier day, so a close already stored for today is
 * not mistaken for yesterday's.
 */
export function tapeQuote(
  line: TapeLine | undefined,
  live: number | undefined,
  today: string,
  quote?: TapeQuote | null,
): { price: number; change: number | null; live: boolean; quoted?: boolean } | null {
  // A quote carries its own previous close, so it is right even when the stored closes are days old.
  if (quote && quote.current > 0) {
    const base = quote.previousClose && quote.previousClose > 0 ? quote.previousClose : null;
    if (live !== undefined && live > 0) return { price: live, change: base ? live / base - 1 : null, live: true };
    const change = base ? quote.current / base - 1 : typeof quote.percentChange === "number" ? quote.percentChange / 100 : null;
    return { price: quote.current, change, live: false, quoted: true };
  }
  const closes = (line?.closes ?? []).filter((c) => Number.isFinite(c) && c > 0);
  if (closes.length === 0) return live !== undefined && live > 0 ? { price: live, change: null, live: true } : null;
  const last = closes[closes.length - 1];
  if (live === undefined || !(live > 0)) return { price: last, change: dayChange(closes), live: false };
  const lastDay = line?.days?.length === line?.closes.length ? line?.days?.[line.days.length - 1] : line?.lastDay;
  const base = lastDay && lastDay >= today ? closes[closes.length - 2] : last;
  return { price: live, change: base ? live / base - 1 : null, live: true };
}

/** Streamed trades still recent enough to stand for the current price, by symbol. */
export function freshPrices(streamed: Record<string, StreamedPrice>, now: number, maxAgeMs = TAPE_LIVE_WINDOW_MS): Record<string, number> {
  const out: Record<string, number> = {};
  for (const [symbol, p] of Object.entries(streamed)) if (now - p.at <= maxAgeMs && p.price > 0) out[symbol] = p.price;
  return out;
}

/** Every item on the tape, in order. A symbol with no price at all is left out. */
export function buildTape(input: {
  markets: Record<string, TapeLine> | undefined;
  companies: TapeCompany[];
  lines: Record<string, TapeLine> | undefined;
  /** Fresh streamed prices by ticker. */
  live?: Record<string, number>;
  /** The provider's latest quotes by symbol; they win over stored closes. */
  quotes?: Record<string, TapeQuote>;
  /** Today in New York (YYYY-MM-DD). */
  today: string;
}): TapeItem[] {
  const { markets, companies, lines, live = {}, quotes = {}, today } = input;
  const items: TapeItem[] = [];
  for (const index of TAPE_INDEXES) {
    const quote = tapeQuote(markets?.[index.symbol], live[index.symbol], today, quotes[index.symbol]);
    if (!quote || quote.change === null) continue;
    items.push({ key: index.symbol, kind: "index", label: index.name, symbol: index.symbol, price: null, change: quote.change, live: quote.live, ...(quote.quoted ? { quoted: true } : {}) });
  }
  for (const c of companies) {
    const quote = tapeQuote(lines?.[c.id], live[c.ticker], today, quotes[c.ticker]);
    if (!quote) continue;
    items.push({ key: c.id, kind: "company", label: c.ticker, symbol: c.ticker, companyId: c.id, name: c.name, logoUrl: c.logoUrl, ...quote });
  }
  return items.slice(0, TAPE_MAX);
}

/**
 * What the prices on the tape are, when they are not streaming: "At close"
 * outside trading hours, "Last close" while the market trades but no live
 * price has arrived, and the day itself when the closes are older than the
 * last finished session ("Close of Oct 28"). Null while any quote is live.
 */
export function tapeTag(items: TapeItem[], market: { phase: "open" | "pre" | "after" | "closed"; lastSession: string }, lastDay?: string | null): string | null {
  if (items.length === 0 || items.some((i) => i.live)) return null;
  // Quotes are the latest session's prices: current while the market trades, the close otherwise.
  if (items.some((i) => i.quoted)) return market.phase === "open" ? null : "At close";
  if (lastDay && lastDay < market.lastSession) {
    const d = new Date(`${lastDay}T12:00:00Z`);
    return `Close of ${d.toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" })}`;
  }
  return market.phase === "open" ? "Last close" : "At close";
}

const moveWords = (change: number) => `${change >= 0 ? "up" : "down"} ${Math.abs(change * 100).toFixed(2)}%`;

/** One sentence for screen readers in place of every moving item. */
export function tapeSummary(items: TapeItem[], watchedIds: string[] = []): string {
  if (items.length === 0) return "";
  const said = (i: TapeItem) => `${i.label}${i.change !== null ? ` ${moveWords(i.change)}` : ""}`;
  const indexes = items.filter((i) => i.kind === "index").map(said);
  const watched = items.filter((i) => i.kind === "company" && watchedIds.includes(i.companyId ?? "")).map(said);
  const others = items.filter((i) => i.kind === "company" && !watchedIds.includes(i.companyId ?? ""));
  const parts: string[] = [];
  if (indexes.length) parts.push(`Markets: ${indexes.join(", ")}.`);
  if (watched.length) parts.push(`Your watchlist: ${watched.join(", ")}.`);
  if (others.length) parts.push(`Largest companies: ${others.slice(0, 5).map(said).join(", ")}${others.length > 5 ? `, and ${others.length - 5} more` : ""}.`);
  return parts.join(" ");
}
