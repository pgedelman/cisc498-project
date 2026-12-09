/**
 * The full-screen story behind Today's story of the day is closed nearly all the time. Closed, it
 * must cost nothing when Today redraws (each minute, each quote): it is built on first open.
 */
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render } from "@testing-library/react-native";
import type { ReactNode } from "react";

jest.mock("react-native-safe-area-context", () => {
  const React = require("react");
  const insets = { top: 0, bottom: 0, left: 0, right: 0 };
  return { useSafeAreaInsets: () => insets, SafeAreaInsetsContext: React.createContext(insets) };
});
jest.mock("../components/ShareCardSheet", () => ({ ShareCardSheet: () => null }));

import { BuyStory } from "../components/BuyStory";
import * as signal from "../lib/signal";

const NOW = Date.parse("2026-11-16T16:00:00Z");
const buy = (i: number) => ({
  id: `t${i}`, company_id: `c${i}`, accession_number: `a${i}`, filing_date: "2026-11-13T21:00:00Z", transaction_date: "2026-11-12",
  reporting_owner_name: "Sternlicht Barry S", owner_title: "Chief Executive Officer", transaction_code: "P", shares: 1_000_000, price_per_share: 11.81,
  total_value: 11_810_000, is_direct: true, post_transaction_shares: 2_000_000, insider_cik: "1", is_10b5_1: false, is_sell_to_cover: false, is_option_sale: false,
  price_suspect: false, parser_version: 2, signal_direction: 1, stake_change_pct: 1,
  company: { id: `c${i}`, ticker: `T${i}`, company_name: `Company ${i}`, cik: "1", logo_url: null, in_universe: true },
});
const items = Array.from({ length: 10 }, (_, i) => buy(i)) as never[];

it("lays out no story while closed, and every story once opened", async () => {
  const spy = jest.spyOn(signal, "describeTrade");
  const props = { items, startIndex: 0, now: NOW, onClose: () => {}, onOpenCompany: () => {} };
  const client = new QueryClient({ defaultOptions: { queries: { enabled: false } } });
  const wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>;
  const view = await render(<BuyStory {...props} visible={false} />, { wrapper });
  for (let i = 0; i < 5; i++) await view.rerender(<BuyStory {...props} now={NOW + i * 60_000} visible={false} />);
  // Before: every story laid out on each of the six renders (65 calls).
  expect(spy).toHaveBeenCalledTimes(0);
  await view.rerender(<BuyStory {...props} visible />);
  expect(spy.mock.calls.length).toBeGreaterThanOrEqual(10);
  spy.mockRestore();
});
