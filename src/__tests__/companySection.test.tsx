/**
 * A company's section on a page of its own: what moved off the company page
 * behind its summary row keeps everything it had there.
 */
import { fireEvent, render, screen } from "@testing-library/react-native";


const query = (over: Record<string, unknown> = {}) => ({ data: undefined, isPending: false, isLoadingError: false, isRefetching: false, refetch: jest.fn(), ...over });
const mockTrades = jest.fn();
jest.mock("@tanstack/react-query", () => ({ useQueryClient: () => ({ refetchQueries: () => Promise.resolve() }) }));
jest.mock("../hooks/useCompany", () => ({
  useCompany: () => query({ data: { id: "c1", ticker: "ACME", cik: "0000001", company_name: "Acme Corp" } }),
  useCompanyTransactions: (_id: string, scope: string, limit: number) => mockTrades(scope, limit),
  useInsiderActivity: () => query({ data: [] }),
}));
jest.mock("../hooks/useInsider", () => ({ useOpenInsider: () => jest.fn() }));
jest.mock("../hooks/useNow", () => ({ useNow: () => Date.parse("2026-11-20T15:00:00Z") }));
jest.mock("../hooks/usePrices", () => ({ usePriceHistory: () => query({ data: [] }) }));
jest.mock("../hooks/useEarnings", () => ({ useCompanyEarnings: () => query({ data: [] }) }));
jest.mock("react-native-safe-area-context", () => {
  const React = require("react");
  const insets = { top: 0, bottom: 0, left: 0, right: 0 };
  return { useSafeAreaInsets: () => insets, SafeAreaInsetsContext: React.createContext(insets) };
});
// The chart is drawn on a canvas, the rows and the other sections are tested on their own.
jest.mock("../components/BuySellChart", () => ({ BuySellChart: ({ metric }: { metric: string }) => require("react").createElement(require("react-native").Text, { testID: "buy-sell-chart" }, metric) }));
jest.mock("../components/TradeCard", () => ({
  TradeCard: ({ trade, highlighted }: { trade: { id: string }; highlighted?: boolean }) =>
    require("react").createElement(require("react-native").Text, { testID: `trade-${trade.id}` }, highlighted ? "marked" : "row"),
}));
jest.mock("../components/ShareCardSheet", () => ({ ShareCardSheet: () => null }));
jest.mock("../components/CompanyFunds", () => ({ CompanyFundsSection: () => null }));
jest.mock("../components/CompanyStakes", () => ({ CompanyStakesSection: () => null }));
jest.mock("../components/CompanyCongress", () => ({ CompanyCongressSection: () => require("react").createElement(require("react-native").Text, null, "Congress section") }));

import { CompanySectionScreen } from "../screens/CompanySectionScreen";

const rows = (n: number) =>
  Array.from({ length: n }, (_, i) => ({ id: `t${i}`, accession_number: `acc-${i}`, transaction_date: "2026-10-01", reporting_owner_name: `OWNER ${i}`, insider_cik: null, transaction_code: "P", signal_direction: 1, total_value: 1000, is_10b5_1: false, is_sell_to_cover: false, is_option_sale: false }));
const setOptions = jest.fn();
const show = (params: Record<string, unknown>) =>
  render(<CompanySectionScreen route={{ key: "k", name: "CompanySection", params: { companyId: "c1", ticker: "ACME", ...params } } as never} navigation={{ setOptions, navigate: jest.fn() } as never} />);

describe("a company's insider trades, on a page of their own", () => {
  beforeEach(() => mockTrades.mockImplementation(() => query({ data: rows(20) })));

  it("keeps the buying-vs-selling chart with its toggle and the list with its own", async () => {
    await show({ section: "trades" });
    expect(setOptions).toHaveBeenCalledWith(expect.objectContaining({ title: "ACME · Insider trades" }));
    expect(screen.getByText("Buying vs. selling")).toBeTruthy();
    expect(screen.getByTestId("buy-sell-chart").props.children).toBe("value");
    await fireEvent.press(screen.getByText("Trades"));
    expect(screen.getByTestId("buy-sell-chart").props.children).toBe("count");
    await fireEvent.press(screen.getByText("All filings"));
    expect(mockTrades).toHaveBeenCalledWith("all", 50);
  });

  it("shows eight trades, then \"See all\" opens the rest in place", async () => {
    await show({ section: "trades" });
    expect(screen.getAllByTestId(/^trade-t\d+$/)).toHaveLength(8);
    await fireEvent.press(screen.getByText("See all (20)"));
    expect(screen.getAllByTestId(/^trade-t\d+$/)).toHaveLength(20);
  });

  it("never hides the trade an alert pointed at behind \"See all\"", async () => {
    await show({ section: "trades", highlightAccession: "acc-15" });
    expect(screen.getAllByTestId(/^trade-t\d+$/)).toHaveLength(20);
    expect(screen.getByTestId("trade-t15").props.children).toBe("marked");
  });

  it("opens the other sections too", async () => {
    await show({ section: "congress" });
    expect(screen.getByText("Congress section")).toBeTruthy();
  });
});


