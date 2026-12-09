/**
 * Finnhub's company figures and analyst ratings for the Key stats card.
 *
 * They change once a day at most, so a read is kept for 12 hours and saved
 * with the offline cache (plain objects of numbers and strings, or null). A
 * company opened again costs nothing; one opened for the first time costs two
 * requests of the free plan's 60 a minute, which the live quotes share.
 *
 * Quiet by design: no key, a rate limit, a refused symbol or no connection
 * leave the stats that need them out of the card, never an error on the page.
 * A rate-limited or refused read is not retried (it would only spend more of
 * the minute); the next visit asks again.
 */

import { useQuery } from "@tanstack/react-query";
import { hasFinnhubKey } from "../config/env";
import { queryKeys } from "../lib/api";
import { ApiError } from "../lib/errors";
import { fetchAnalystRatings, fetchKeyMetrics } from "../lib/finnhub";
import { isRetryableError } from "../lib/queryClient";

const HOUR = 60 * 60_000;
export const KEY_STATS_STALE_MS = 12 * HOUR;

/** One more try for a dropped connection or a server hiccup; none for a limit, a missing key or a refusal. */
export function retryKeyStats(failureCount: number, error: unknown): boolean {
  if (failureCount >= 1) return false;
  if (error instanceof ApiError && [401, 403, 404, 429, 503].includes(error.status)) return false;
  return isRetryableError(error);
}

export function useKeyMetrics(ticker: string | undefined) {
  const symbol = (ticker ?? "").toUpperCase();
  return useQuery({
    queryKey: queryKeys.keyMetrics(symbol),
    queryFn: () => fetchKeyMetrics(symbol),
    enabled: !!symbol && hasFinnhubKey,
    staleTime: KEY_STATS_STALE_MS,
    retry: retryKeyStats,
  });
}

export function useAnalystRatings(ticker: string | undefined) {
  const symbol = (ticker ?? "").toUpperCase();
  return useQuery({
    queryKey: queryKeys.analystRatings(symbol),
    queryFn: () => fetchAnalystRatings(symbol),
    enabled: !!symbol && hasFinnhubKey,
    staleTime: KEY_STATS_STALE_MS,
    retry: retryKeyStats,
  });
}

/** A read the card should still wait for: loading with nothing to show, and not paused for a connection or switched off. */
export function stillLoading(q: { isPending: boolean; fetchStatus: "fetching" | "paused" | "idle" }): boolean {
  return q.isPending && q.fetchStatus === "fetching";
}
