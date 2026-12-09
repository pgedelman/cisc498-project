/**
 * Live prices for a list of rows (Today's watched rows, the Watchlist's
 * panels). One provider around the list holds the provider's quotes and the
 * trades streamed over the shared socket, flushed in batches; each row's
 * figures read their own symbol from it, so a tick redraws two numbers, not
 * the row, its chart or the screen.
 */

import { createContext, type ReactNode, useContext, useMemo } from "react";
import type { Quote } from "../lib/finnhub";
import { freshPrices } from "../lib/tape";
import { livePrice } from "../lib/ticking";
import { QUOTES_MAX, useQuotes } from "./useQuotes";
import { useStreamedPrices } from "./useTape";

interface LivePrices {
  quotes: Record<string, Quote>;
  /** Fresh streamed trades by ticker. */
  streamed: Record<string, number>;
}

const none: LivePrices = { quotes: {}, streamed: {} };
const LivePricesContext = createContext<LivePrices>(none);

/**
 * Streams and quotes `tickers` (the first 25) while `active`: the screen is
 * in front and the app is open. Inactive, nothing is subscribed and the rows
 * keep the last numbers they had.
 */
export function LivePricesProvider({ tickers, active, children }: { tickers: string[]; active: boolean; children: ReactNode }) {
  const list = useMemo(() => tickers.slice(0, QUOTES_MAX), [tickers.join(",")]); // eslint-disable-line react-hooks/exhaustive-deps
  const quotes = useQuotes(list, { refresh: active });
  const trades = useStreamedPrices(list, active);
  const value = useMemo(() => ({ quotes, streamed: freshPrices(trades, Date.now()) }), [quotes, trades]);
  return <LivePricesContext.Provider value={value}>{children}</LivePricesContext.Provider>;
}

export interface LiveFigure {
  price: number;
  /** The day's move as a fraction, or null when the previous close is unknown. */
  change: number | null;
  /** True when a trade streamed moments ago is the price. */
  streaming: boolean;
}

/** One symbol's latest price and day's move, or null when the provider has nothing for it (the row then shows its stored closes). */
export function useLiveFigure(ticker: string): LiveFigure | null {
  const { quotes, streamed } = useContext(LivePricesContext);
  const quote = quotes[ticker.toUpperCase()];
  const trade = streamed[ticker];
  // A trade without a quote has nothing to measure the day's move against, so it waits for one.
  if (!quote) return null;
  const figure = livePrice(quote, trade);
  return figure ? { ...figure, streaming: trade !== undefined && trade > 0 } : null;
}
