/**
 * Felt speed: start the first read of the screen someone is about to open, so it is in the cache
 * (or on its way) by the time the screen draws. Each entry uses the very key and fetcher the screen
 * itself uses, so a prefetch is never a second request: if the data is fresh nothing is asked, and
 * if a screen mounts while a prefetch is running it joins it.
 */
import type { QueryClient } from "@tanstack/react-query";
import { fetchFeedPage, fetchLeaderboard, queryKeys } from "./api";
import { localDay } from "./earnings";
import { fetchLiveEarningsCalendar } from "./earningsLive";
import { fetchReportFeed } from "./reports";

/** Keys and fetchers kept in step with the screens' hooks (useInsiderFeed, useReportFeed, useEarningsCalendar). */
export function earningsRange(view: "upcoming" | "reported"): [number, number] {
  return view === "upcoming" ? [0, 7] : [-7, 0];
}

export function prefetchEarnings(client: QueryClient, view: "upcoming" | "reported") {
  const [a, b] = earningsRange(view);
  const from = localDay(a);
  const to = localDay(b);
  return client.prefetchQuery({ queryKey: queryKeys.earningsCalendar(from, to), queryFn: () => fetchLiveEarningsCalendar(from, to), staleTime: 15 * 60_000 });
}

export function prefetchLeaderboard(client: QueryClient) {
  return client.prefetchQuery({ queryKey: queryKeys.leaderboard("buying"), queryFn: () => fetchLeaderboard("buying") });
}

/** The first read of a tab, started when a finger lands on it in the tab bar. */
export function prefetchTab(client: QueryClient, tab: string): void {
  switch (tab) {
    case "Insiders":
      void client.prefetchInfiniteQuery({ queryKey: queryKeys.feed("key"), queryFn: ({ pageParam }) => fetchFeedPage("key", pageParam as number), initialPageParam: 0 });
      return;
    case "Filings":
      void client.prefetchQuery({ queryKey: queryKeys.reportFeed, queryFn: () => fetchReportFeed(60) });
      return;
    case "Earnings":
      void prefetchEarnings(client, "upcoming");
      return;
    default:
  }
}
