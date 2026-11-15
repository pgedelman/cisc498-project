import { useQuery } from "@tanstack/react-query";
import { fetchWatchlistExtras, queryKeys } from "../lib/api";
import { fetchCompanyEarnings, localDay } from "../lib/earnings";
import { fetchLiveEarningsCalendar } from "../lib/earningsLive";

/** Earnings between `fromOffset` and `toOffset` days from today. */
export function useEarningsCalendar(fromOffset: number, toOffset: number) {
  const from = localDay(fromOffset);
  const to = localDay(toOffset);
  return useQuery({
    queryKey: queryKeys.earningsCalendar(from, to),
    queryFn: () => fetchLiveEarningsCalendar(from, to),
    staleTime: 15 * 60_000,
  });
}

export function useCompanyEarnings(companyId: string) {
  return useQuery({ queryKey: queryKeys.companyEarnings(companyId), queryFn: () => fetchCompanyEarnings(companyId) });
}

export function useWatchlistExtras(companyIds: string[]) {
  const key = [...companyIds].sort().join(",");
  return useQuery({
    queryKey: queryKeys.watchlistExtras(key),
    queryFn: () => fetchWatchlistExtras(companyIds, localDay(0)),
    enabled: companyIds.length > 0,
  });
}
