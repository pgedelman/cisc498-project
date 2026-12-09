/**
 * The price provider's latest quote for a handful of tickers at once (the
 * tape, the watchlist). Each ticker is its own cached query, shared with the
 * company page's live price, so a symbol is only asked for once.
 */

import { useQueries } from "@tanstack/react-query";
import { useMemo } from "react";
import { hasFinnhubKey } from "../config/env";
import { queryKeys } from "../lib/api";
import { ApiError } from "../lib/errors";
import { fetchQuote, type Quote } from "../lib/finnhub";
import { marketState } from "../lib/marketClock";

/** The most tickers one screen asks for: the provider allows 60 requests a minute. */
export const QUOTES_MAX = 25;
const MINUTE = 60_000;

/**
 * Quotes by ticker. With `refresh`, they are asked for again every two
 * minutes while the market trades; otherwise once, then when stale.
 */
export function useQuotes(tickers: string[], { enabled = true, refresh = false }: { enabled?: boolean; refresh?: boolean } = {}): Record<string, Quote> {
  const list = useMemo(() => [...new Set(tickers.map((t) => t.toUpperCase()))].slice(0, QUOTES_MAX), [tickers.join(",")]); // eslint-disable-line react-hooks/exhaustive-deps
  const trading = marketState(Date.now()).phase !== "closed";
  const results = useQueries({
    queries: list.map((ticker) => ({
      queryKey: queryKeys.quote(ticker),
      queryFn: () => fetchQuote(ticker),
      enabled: enabled && hasFinnhubKey,
      staleTime: trading ? MINUTE : 30 * MINUTE,
      refetchInterval: refresh && trading ? 2 * MINUTE : (false as const),
      retry: (count: number, error: unknown) =>
        count < 2 && !(error instanceof ApiError && (error.status === 404 || error.status === 429 || error.status === 503)),
    })),
  });
  const stamp = results.map((r) => r.dataUpdatedAt).join(",");
  // eslint-disable-next-line react-hooks/exhaustive-deps
  return useMemo(() => {
    const out: Record<string, Quote> = {};
    results.forEach((r, i) => {
      if (r.data) out[list[i]] = r.data;
    });
    return out;
  }, [stamp, list]);
}
