import { useQuery } from "@tanstack/react-query";
import { fetchMarketHistory, fetchPriceHistory, fetchSparklines } from "../lib/prices";

const HOUR = 60 * 60_000;

/** A company's closes for a chart range (end-of-day data: fresh for an hour). */
export function usePriceHistory(companyId: string, days: number) {
  return useQuery({
    queryKey: ["prices", companyId, days],
    queryFn: () => fetchPriceHistory(companyId, days),
    staleTime: HOUR,
  });
}

/** The last `points` closes of each listed company (for list sparklines). */
export function useSparklines(companyIds: string[], points = 30) {
  const ids = [...new Set(companyIds)].sort();
  return useQuery({
    queryKey: ["sparklines", points, ids.join(",")],
    queryFn: () => fetchSparklines(ids, points),
    enabled: ids.length > 0,
    staleTime: HOUR,
  });
}

/** SPY / QQQ / DIA closes for the Home market cards. */
export function useMarketHistory(days = 30) {
  return useQuery({ queryKey: ["market-history", days], queryFn: () => fetchMarketHistory(days), staleTime: HOUR });
}
