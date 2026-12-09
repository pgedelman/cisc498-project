/**
 * A prefetch must land under the screen's own key, or it is a wasted request and the screen still
 * waits. Each prefetch is run, then the screen's hook is mounted: it must find the data already
 * there and ask for nothing more.
 */
import { renderHook, waitFor } from "@testing-library/react-native";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";

const mockFeed = jest.fn(async () => [{ id: "t1" }]);
const mockLeaders = jest.fn(async () => [{ company_id: "c1" }]);
const mockReports = jest.fn(async () => [{ report_id: "r1" }]);
const mockCalendar = jest.fn(async () => [{ company_id: "c1", report_date: "2026-11-18" }]);
jest.mock("../lib/api", () => ({
  ...jest.requireActual("../lib/api"),
  fetchFeedPage: () => mockFeed(),
  fetchLeaderboard: () => mockLeaders(),
}));
jest.mock("../lib/reports", () => ({ ...jest.requireActual("../lib/reports"), fetchReportFeed: () => mockReports() }));
jest.mock("../lib/earningsLive", () => ({ ...jest.requireActual("../lib/earningsLive"), fetchLiveEarningsCalendar: () => mockCalendar() }));

import { useQuery } from "@tanstack/react-query";
import { fetchLeaderboard, queryKeys } from "../lib/api";
import { useEarningsCalendar } from "../hooks/useEarnings";
import { useInsiderFeed } from "../hooks/useInsiderFeed";
import { useReportFeed } from "../hooks/useReports";
import { earningsRange, prefetchEarnings, prefetchLeaderboard, prefetchTab } from "../lib/prefetch";

const setup = () => {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: 60_000, gcTime: Infinity } } });
  const wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>;
  return { client, wrapper };
};

beforeEach(() => jest.clearAllMocks());

it("fills the Insiders feed the tab reads, so opening it asks for nothing", async () => {
  const { client, wrapper } = setup();
  prefetchTab(client, "Insiders");
  await waitFor(() => expect(mockFeed).toHaveBeenCalledTimes(1));
  const { result } = await renderHook(() => useInsiderFeed("key"), { wrapper });
  await waitFor(() => expect(result.current.items).toHaveLength(1));
  expect(mockFeed).toHaveBeenCalledTimes(1);
});

it("fills the Filings feed and both Earnings weeks under the screens' keys", async () => {
  const { client, wrapper } = setup();
  prefetchTab(client, "Filings");
  prefetchTab(client, "Earnings");
  await prefetchEarnings(client, "reported");
  await waitFor(() => expect(mockReports).toHaveBeenCalledTimes(1));
  const reports = await renderHook(() => useReportFeed(), { wrapper });
  const upcoming = await renderHook(() => useEarningsCalendar(...earningsRange("upcoming")), { wrapper });
  const reported = await renderHook(() => useEarningsCalendar(...earningsRange("reported")), { wrapper });
  await waitFor(() => expect(reports.result.current.data).toHaveLength(1));
  await waitFor(() => expect(upcoming.result.current.data).toHaveLength(1));
  await waitFor(() => expect(reported.result.current.data).toHaveLength(1));
  expect(mockReports).toHaveBeenCalledTimes(1);
  expect(mockCalendar).toHaveBeenCalledTimes(2);
});

it("fills the Leaderboard the view reads", async () => {
  const { client, wrapper } = setup();
  await prefetchLeaderboard(client);
  const { result } = await renderHook(() => useQuery({ queryKey: queryKeys.leaderboard("buying"), queryFn: () => fetchLeaderboard("buying") }), { wrapper });
  await waitFor(() => expect(result.current.data).toHaveLength(1));
  expect(mockLeaders).toHaveBeenCalledTimes(1);
});

it("does nothing for a tab with nothing to start", () => {
  const { client } = setup();
  prefetchTab(client, "Home");
  prefetchTab(client, "Watchlist");
  expect(client.getQueryCache().getAll()).toHaveLength(0);
});
