/**
 * Data for the ticker tape on Today: the three indexes, the watchlist, then
 * the largest companies, each with its last close and, while Today is in
 * front and the market trades, the price streamed over the shared socket.
 */

import { useQuery } from "@tanstack/react-query";
import { useEffect, useMemo, useRef, useState } from "react";
import { hasFinnhubKey } from "../config/env";
import { type CompanySummary, fetchLargestCompanies, queryKeys } from "../lib/api";
import { finnhubSocket } from "../lib/finnhub";
import { marketState, nyTime } from "../lib/marketClock";
import { buildTape, freshPrices, type StreamedPrice, TAPE_INDEXES, TAPE_MAX, type TapeItem, tapeCompanies, tapeTag } from "../lib/tape";
import { useNetworkStatus } from "./useNetworkStatus";
import { useQuotes } from "./useQuotes";
import { useMarketHistory, useSparklines } from "./usePrices";

/** How often streamed prices reach the screen. Trades arrive many times a second; the tape does not need them all. */
const FLUSH_MS = 2000;
const LARGEST = 20;
const DAY = 24 * 60 * 60_000;

/**
 * The latest streamed trade of each ticker while `active`. Nothing is
 * subscribed while inactive, offline or without a key, so the tape only uses
 * the feed while it is on screen. Updates are batched: one render every two
 * seconds at most, however busy the symbols are.
 */
export function useStreamedPrices(tickers: string[], active: boolean): Record<string, StreamedPrice> {
  const { isOnline } = useNetworkStatus();
  const [prices, setPrices] = useState<Record<string, StreamedPrice>>({});
  const latest = useRef<Record<string, StreamedPrice>>({});
  const dirty = useRef(false);
  const key = tickers.join(",");

  useEffect(() => {
    if (!active || !hasFinnhubKey || !isOnline || key === "") return;
    const unsubscribe = key.split(",").map((ticker) =>
      finnhubSocket.subscribe(ticker, (trade) => {
        latest.current[ticker] = { price: trade.price, at: trade.timestamp };
        dirty.current = true;
      }),
    );
    const timer = setInterval(() => {
      if (!dirty.current) return;
      dirty.current = false;
      setPrices({ ...latest.current });
    }, FLUSH_MS);
    return () => {
      clearInterval(timer);
      unsubscribe.forEach((off) => off());
    };
  }, [key, active, isOnline]);

  return prices;
}

const waiting = (q: { isPending: boolean; fetchStatus: string }) => q.isPending && q.fetchStatus !== "paused";

export interface Tape {
  items: TapeItem[];
  /** "At close", "Last close", "Close of Oct 28", or null while prices are live. */
  tag: string | null;
  /** Nothing to show yet, and something is still on its way. */
  loading: boolean;
}

export function useTape({
  watched,
  watchedPending,
  active,
  now,
}: {
  /** Watched companies in the owner's order. */
  watched: Pick<CompanySummary, "id" | "ticker" | "company_name" | "logo_url">[];
  watchedPending: boolean;
  /** Today is in front and the app is open: stream prices. */
  active: boolean;
  now: number;
}): Tape {
  const markets = useMarketHistory(30);
  const largest = useQuery({
    queryKey: queryKeys.largestCompanies(LARGEST),
    queryFn: () => fetchLargestCompanies(LARGEST),
    staleTime: DAY,
  });
  const companies = useMemo(
    () => tapeCompanies(
      watched.map((c) => ({ id: c.id, ticker: c.ticker, name: c.company_name, logoUrl: c.logo_url })),
      (largest.data ?? []).map((c) => ({ id: c.id, ticker: c.ticker, name: c.company_name, logoUrl: c.logo_url })),
    ),
    [watched, largest.data],
  );
  // The company list waits for both sources, so the tape is not laid out twice. (A query held back for lack of a connection is not waited for.)
  const settled = !watchedPending && !waiting(largest);
  const lines = useSparklines(settled ? companies.map((c) => c.id) : [], 5);

  const symbols = useMemo(
    () => (settled ? [...TAPE_INDEXES.map((i) => i.symbol), ...companies.map((c) => c.ticker)].slice(0, TAPE_MAX) : []),
    [settled, companies],
  );
  const streamed = useStreamedPrices(symbols, active);
  // The stored closes can be days old; the provider's quote is always the latest session.
  const quotes = useQuotes(symbols, { refresh: active });

  const today = nyTime(now).day;
  const items = useMemo(
    () => buildTape({ markets: markets.data, companies, lines: lines.data, live: freshPrices(streamed, now), quotes, today }),
    [markets.data, companies, lines.data, streamed, quotes, now, today],
  );
  const loading = waiting(markets) || !settled || (companies.length > 0 && waiting(lines));
  const market = marketState(now);
  const lastDay = markets.data?.[TAPE_INDEXES[0].symbol]?.lastDay ?? Object.values(lines.data ?? {})[0]?.days.slice(-1)[0] ?? null;
  return { items: loading ? [] : items, tag: loading ? null : tapeTag(items, market, lastDay), loading };
}
