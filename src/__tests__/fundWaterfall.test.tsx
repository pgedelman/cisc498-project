/**
 * A fund's page, opened from a list (the fund named by its id): its quarters are asked for with the
 * fund, not after it, so the positions (which need the newest quarter) start one round trip sooner.
 */
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, waitFor } from "@testing-library/react-native";
import type { ReactNode } from "react";

const ID = "9579d389-5f54-42cd-b635-300a579f90e6";
const LATENCY = 80;
const mockStarted: Record<string, number> = {};
const answer = <T,>(name: string, value: T) => {
  mockStarted[name] ??= Date.now();
  return new Promise<T>((resolve) => setTimeout(() => resolve(value), LATENCY));
};
jest.mock("@react-navigation/native", () => ({ useNavigation: () => ({ navigate: jest.fn() }) }));
jest.mock("../lib/fundsApi", () => ({
  ...jest.requireActual("../lib/fundsApi"),
  fetchFund: () => answer("fund", { id: ID, name: "Fund" }),
  fetchFundQuarters: () => answer("quarters", [{ period: "2026-09-30" }, { period: "2026-06-30" }]),
  fetchFundFilings: () => answer("filings", []),
  fetchFundHoldings: (_id: string, period: string) => answer(`holdings ${period}`, []),
}));

import { useFund, useFundHoldings } from "../hooks/useFunds";

function FundPage({ fundId }: { fundId: string }) {
  const { id, quarters } = useFund(fundId);
  const list = quarters.data ?? [];
  useFundHoldings(id, list[0]?.period ?? null, list[1]?.period ?? null);
  return null;
}

it("asks for the quarters with the fund, so the positions start a round trip sooner", async () => {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>;
  const t0 = Date.now();
  await render(<FundPage fundId={ID} />, { wrapper });
  await waitFor(() => expect(mockStarted["holdings 2026-09-30"]).toBeDefined(), { timeout: 2000 });
  const at = (name: string) => mockStarted[name] - t0;
  // Before: quarters started when the fund arrived (one round trip in), the positions after two.
  expect(at("quarters")).toBeLessThan(LATENCY / 2);
  expect(at("filings")).toBeLessThan(LATENCY / 2);
  expect(at("holdings 2026-09-30")).toBeLessThan(LATENCY * 1.75);
  client.clear();
});
