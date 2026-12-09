/**
 * Render counts: what redraws while a finger moves over the company chart. Each scrub step
 * re-renders the company page (its header reads the chart); the sections below it take only
 * the company and the minute, so they must not redraw with it. A section's data hook runs once
 * per render of the section, so its calls count the section's renders.
 */
import { act, render } from "@testing-library/react-native";
import { useState } from "react";
import { Text } from "react-native";

const mockRenders = { funds: 0, stakes: 0, congress: 0, summaries: 0, keyStats: 0 };
jest.mock("@react-navigation/native", () => ({ useNavigation: () => ({ navigate: jest.fn() }) }));
jest.mock("../hooks/useStakes", () => ({ useCompanyStakes: () => (mockRenders.stakes++, { data: [], notSwitchedOn: false }), useOpenStake: () => jest.fn() }));
jest.mock("../hooks/useFunds", () => ({ useCompanyFunds: () => (mockRenders.funds++, { data: [], notSwitchedOn: false }), useOpenFund: () => jest.fn() }));
jest.mock("../hooks/useCongress", () => ({ useCompanyCongress: () => (mockRenders.congress++, { data: [], notSwitchedOn: false }), useOpenMember: () => jest.fn() }));
// The summary rows under the Timeline: their earnings read counts their renders.
const mockLoaded = { data: [], isPending: false, isLoadingError: false, fetchStatus: "idle", refetch: () => {} };
jest.mock("../hooks/useCompany", () => ({ useCompanyTransactions: () => mockLoaded }));
jest.mock("../hooks/useEarnings", () => ({ useCompanyEarnings: () => (mockRenders.summaries++, mockLoaded) }));
jest.mock("../hooks/useReports", () => ({ useCompanyReport: () => ({ ...mockLoaded, data: null }) }));
// The Key stats card under the chart: its first read counts its renders.
const mockIdle = { data: null, isPending: false, fetchStatus: "idle" };
jest.mock("../hooks/useKeyStats", () => ({
  ...jest.requireActual("../hooks/useKeyStats"),
  useKeyMetrics: () => (mockRenders.keyStats++, mockIdle),
  useAnalystRatings: () => mockIdle,
}));
jest.mock("../hooks/usePrices", () => ({ usePriceHistory: () => mockIdle, useMarketLine: () => mockIdle }));
jest.mock("react-native-safe-area-context", () => {
  const React = require("react");
  const insets = { top: 0, bottom: 0, left: 0, right: 0 };
  return { useSafeAreaInsets: () => insets, SafeAreaInsetsContext: React.createContext(insets) };
});

import { CompanyCongressSection } from "../components/CompanyCongress";
import { CompanyFundsSection } from "../components/CompanyFunds";
import { CompanyStakesSection } from "../components/CompanyStakes";
import { CompanySummaries } from "../components/CompanySummaries";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { KeyStats } from "../components/KeyStats";

it("the company page's sections do not redraw while the chart is scrubbed", async () => {
  let scrubTo: (i: number) => void = () => {};
  const NOW = Date.now();
  const client = new QueryClient();
  // The page hands the rows the same two functions for its life.
  const onOpen = () => {};
  function Page() {
    const [scrub, setScrub] = useState(0);
    scrubTo = setScrub;
    return (
      <>
        {/* The price under the finger: what does change. */}
        <Text>{scrub}</Text>
        <KeyStats companyId="c1" ticker="STWD" marketCap={4_100_000_000} price={11.61} today="2026-11-20" />
        <CompanySummaries companyId="c1" now={NOW} highlight={null} onOpen={onOpen} onOpenReport={onOpen} />
        <CompanyFundsSection companyId="c1" now={NOW} />
        <CompanyStakesSection companyId="c1" now={NOW} />
        <CompanyCongressSection companyId="c1" now={NOW} />
      </>
    );
  }
  await render(<QueryClientProvider client={client}><Page /></QueryClientProvider>);
  const mounted = { ...mockRenders };
  // A finger crossing a one-year chart passes some 250 closes; 60 steps is a short drag.
  for (let i = 1; i <= 60; i++) await act(async () => scrubTo(i));
  const redraws = Object.fromEntries(Object.entries(mockRenders).map(([k, v]) => [k, v - mounted[k as keyof typeof mounted]]));
  expect(redraws).toEqual({ funds: 0, stakes: 0, congress: 0, summaries: 0, keyStats: 0 });
  expect(mounted.keyStats).toBeGreaterThan(0);
  expect(mounted.summaries).toBeGreaterThan(0);
  client.clear();
});
