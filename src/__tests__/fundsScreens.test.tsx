import { fireEvent, render, screen } from "@testing-library/react-native";
import type { ComponentProps } from "react";
import { CompanyFundsSection } from "../components/CompanyFunds";
import { FundLogo, resetFundLogos } from "../components/FundLogo";
import { FundRow } from "../components/FundRow";
import { HoldingRow } from "../components/HoldingRow";
import { ApiError } from "../lib/errors";
import { type CompanyFundHolding, type Fund, type FundFiling, type FundHolding, type FundQuarter, type QuarterHeadline, quarterPositions } from "../lib/funds";
import { FundScreen } from "../screens/FundScreen";
import { FundsScreen } from "../screens/FundsScreen";
import { InsidersScreen } from "../screens/InsidersScreen";

const mockNavigate = jest.fn();
const mockSetOptions = jest.fn();
const mockRoute = { params: undefined as { view?: string } | undefined };
jest.mock("@react-navigation/native", () => ({
  useNavigation: () => ({ navigate: mockNavigate }),
  useRoute: () => mockRoute,
}));
jest.mock("react-native-safe-area-context", () => {
  const React = require("react");
  const insets = { top: 0, bottom: 0, left: 0, right: 0 };
  return { useSafeAreaInsets: () => insets, SafeAreaInsetsContext: React.createContext(insets) };
});
// The other views of the tab, the brand bar's actions and pull-to-refresh are not under test here.
jest.mock("../screens/FeedScreen", () => ({ FeedScreen: ({ segment }: { segment: unknown }) => segment }));
jest.mock("../screens/SignalsScreen", () => ({ SignalsScreen: ({ segment }: { segment: unknown }) => segment }));
jest.mock("../screens/CongressScreen", () => ({ CongressScreen: ({ segment }: { segment: unknown }) => segment }));
jest.mock("../components/HeaderActions", () => ({ HeaderActions: () => null }));
jest.mock("../components/BrandRefresh", () => ({
  useBrandRefresh: () => ({ scroll: {} }),
  BrandRefreshView: ({ children }: { children: unknown }) => children,
}));
// The value line is the app's own sparkline, drawn on a canvas: not under test here.
jest.mock("../components/Charts", () => ({ Sparkline: () => null }));

const mockFunds = jest.fn();
const mockFund = jest.fn();
const mockHoldings = jest.fn();
const mockInsiders = jest.fn();
const mockCompanyFunds = jest.fn();
const mockOpenFund = jest.fn();
jest.mock("../hooks/useFunds", () => ({
  INSIDER_BUY_DAYS: 90,
  useFunds: () => mockFunds(),
  useFund: () => mockFund(),
  useFundHoldings: (...args: unknown[]) => mockHoldings(...args),
  useInsiderBuyers: () => mockInsiders(),
  useCompanyFunds: () => mockCompanyFunds(),
  useOpenFund: () => mockOpenFund,
}));

const NOW = new Date(2026, 10, 15, 12).getTime();
const query = (over: object = {}) => ({ data: undefined, isPending: false, isPaused: false, isError: false, isLoadingError: false, isRefetching: false, isFetching: false, isPlaceholderData: false, error: null, refetch: jest.fn(), ...over });
const missing = new ApiError("Could not find the table 'public.funds' in the schema cache", 404, "PGRST205");

const headline = (over: Partial<QuarterHeadline> = {}): QuarterHeadline => ({ opened: 0, exited: 0, added: 0, trimmed: 0, held: 0, biggestNew: null, biggestExit: null, biggestAdd: null, biggestTrim: null, changedShare: 0, ...over });
const fund = (over: Partial<Fund> = {}): Fund => ({
  id: "f1", cik: "0009990001", slug: "northgate", name: "Northgate Capital", manager: "Eleanor Voss", descriptor: "A firm that does not exist.", website: null, logo_url: null,
  kind: "rule", note: null, tracked: true, selection_rank: 1, latest_period: "2026-09-30", latest_filed: "2026-11-13", total_value: 12.5e9, positions: 3, top10_pct: 1,
  headline: headline({ opened: 1, exited: 1, biggestNew: { cusip: "000000307", issuer: "CHARLIE TECHNOLOGIES INC", kind: "new", value: 2.5e9, sharesChange: null, valueChange: 2.5e9 } }),
  top_holdings: [
    { cusip: "000000109", ticker: "ALFA", name: "Alpha Industries", weight: 0.6, value: 7.5e9, company_id: "c1", logo_url: null },
    { cusip: "000000208", ticker: null, name: "BRAVO HLDGS CORP", weight: 0.2, value: 2.5e9, company_id: null, logo_url: null },
  ],
  ...over,
});
const quarter = (period: string, filed: string, over: Partial<FundQuarter> = {}): FundQuarter => ({
  fund_id: "f1", period, filed_date: filed, first_filed: filed, amended: false, total_value: 12.5e9, positions: 3, options_value: 1e9, options_count: 1,
  top1_pct: 0.6, top5_pct: 1, top10_pct: 1, retained_pct: 0.5, headline: headline(), ...over,
});
let id = 0;
const holding = (cusip: string, ticker: string | null, name: string, value: number, shares: number, sector: string | null, over: Partial<FundHolding> = {}, linked = false): FundHolding => ({
  id: ++id, cusip, kind: "long", share_type: "SH", value, shares, weight: value / 12.5e9, issuer_name: name, title_of_class: "COM",
  security: { ticker, name, sector, security_type: "Common Stock", company: linked && ticker ? { id: `c-${ticker}`, ticker, company_name: "Alpha Industries Inc", logo_url: null } : null },
  ...over,
});
const current = [
  holding("000000109", "ALFA", "ALPHA INDS INC", 7.5e9, 30e6, "Technology", {}, true),
  holding("000000208", null, "BRAVO HLDGS CORP", 2.5e9, 5e6, null),
  holding("000000307", "CHRL", "CHARLIE TECHNOLOGIES INC", 2.5e9, 10e6, "Health Care"),
  holding("000000109", "ALFA", "ALPHA INDS INC", 1e9, 4e6, "Technology", { kind: "call", weight: null }, true),
];
const previous = [
  holding("000000109", "ALFA", "ALPHA INDS INC", 5e9, 24e6, "Technology", {}, true),
  holding("000000406", "DLTA", "DELTA & ECHO CO", 1e9, 2e6, "Energy"),
];
const filing: FundFiling = { id: "g1", accession: "0009990001-26-000009", form: "13F-HR", amendment_type: null, period: "2026-09-30", filed_date: "2026-11-13", source_url: "https://www.sec.gov/Archives/edgar/data/9990001/x-index.htm", in_effect: true };

const loaded = (over: { fund?: Partial<Fund>; quarters?: FundQuarter[] } = {}) => ({
  fund: query({ data: fund(over.fund) }),
  quarters: query({ data: over.quarters ?? [quarter("2026-09-30", "2026-11-13"), quarter("2026-06-30", "2026-08-14", { total_value: 6e9, positions: 2 })] }),
  filings: query({ data: [filing] }),
  notSwitchedOn: false,
});
const props = { route: { key: "k", name: "Fund" as const, params: { fundId: "northgate" } }, navigation: { navigate: mockNavigate, setOptions: mockSetOptions } } as unknown as ComponentProps<typeof FundScreen>;

beforeEach(() => {
  mockNavigate.mockClear();
  mockOpenFund.mockClear();
  mockRoute.params = undefined;
  resetFundLogos();
  mockInsiders.mockReturnValue(new Map());
  mockHoldings.mockReturnValue({ current: query({ data: current }), previous: query({ data: previous }) });
});

describe("a fund's logo", () => {
  it("shows the firm's picture when it has one, and its initials in the serif when it has none", async () => {
    // Logos are decoration to a screen reader, so the queries are told to look at hidden elements.
    await render(<FundLogo name="Northgate Capital" logoUrl="https://example.com/logo.png" size={42} />);
    expect(screen.getByTestId("fund-logo", { includeHiddenElements: true })).toBeTruthy();
    await render(<FundLogo name="Baupost Group" logoUrl={null} size={42} />);
    expect(screen.getByTestId("fund-monogram", { includeHiddenElements: true })).toBeTruthy();
    expect(screen.getByText("BG", { includeHiddenElements: true })).toBeTruthy();
  });
});

describe("a fund in the list", () => {
  it("says who, how much, what changed, and the day the holdings are from", async () => {
    const onPress = jest.fn();
    await render(<FundRow fund={fund()} now={NOW} onPress={onPress} />);
    expect(screen.getByText("Northgate Capital")).toBeTruthy();
    expect(screen.getByText("$12.5B")).toBeTruthy();
    expect(screen.getByText("Eleanor Voss · 3 positions")).toBeTruthy();
    expect(screen.getByText("Opened 1, sold out of 1 · biggest new Charlie Technologies")).toBeTruthy();
    expect(screen.getByText("As of Sep 30 · filed Nov 13")).toBeTruthy();
    const row = screen.getByTestId("fund-row-northgate");
    expect(row.props.accessibilityLabel).toBe(
      "Northgate Capital, run by Eleanor Voss, reported $12.5B in 3 positions, largest: ALFA, Bravo Hldgs, Opened 1, sold out of 1 · biggest new Charlie Technologies, As of Sep 30 · filed Nov 13",
    );
    await fireEvent.press(row);
    expect(onPress).toHaveBeenCalledTimes(1);
  });

  it("says so when a fund has no report on record", async () => {
    await render(<FundRow fund={fund({ latest_period: null, latest_filed: null, total_value: null, positions: null, headline: null, top_holdings: [] })} now={NOW} />);
    expect(screen.getByText("No report on record")).toBeTruthy();
    expect(screen.getByText("—")).toBeTruthy();
  });
});

describe("the Funds view", () => {
  it("lists the funds with the lead, and says how many have filed the newest quarter", async () => {
    const late = fund({ id: "f2", slug: "late", name: "Latecomer Partners", manager: null, latest_period: "2026-06-30", latest_filed: "2026-08-14", total_value: 30e9, headline: headline() });
    mockFunds.mockReturnValue({ ...query({ data: [late, fund()] }), notSwitchedOn: false });
    await render(<FundsScreen />);
    expect(screen.getByTestId("funds-as-of").props.children).toBe("Form 13F · 1 of 2 have filed Q3 2026 · the rest show the quarter before");
    // The lead is the newest quarter's largest move; it is never taken from a fund still on the quarter before.
    expect(screen.getByTestId("funds-lead-northgate")).toBeTruthy();
    expect(screen.getByText("Biggest move · Q3 2026")).toBeTruthy();
    expect(screen.getAllByText("Northgate Capital").length).toBeGreaterThan(0);
    expect(screen.getByText("Latecomer Partners")).toBeTruthy();
    expect(screen.getByText("2 funds followed")).toBeTruthy();
    await fireEvent.press(screen.getByTestId("fund-row-late"));
    expect(mockOpenFund).toHaveBeenCalledWith("f2");
  });

  it("states the one day when every fund has filed", async () => {
    mockFunds.mockReturnValue({ ...query({ data: [fund()] }), notSwitchedOn: false });
    await render(<FundsScreen />);
    expect(screen.getByTestId("funds-as-of").props.children).toBe("Form 13F · holdings as of Sep 30, 2026");
  });

  it("re-orders by how much changed", async () => {
    const quiet = fund({ id: "f2", slug: "quiet", name: "Quiet Holdings", total_value: 90e9, headline: headline({ changedShare: 0 }) });
    const busy = fund({ id: "f3", slug: "busy", name: "Busy Partners", total_value: 1e9, headline: headline({ changedShare: 0.9 }) });
    mockFunds.mockReturnValue({ ...query({ data: [quiet, busy] }), notSwitchedOn: false });
    await render(<FundsScreen />);
    const order = () => screen.getAllByTestId(/^fund-row-/).map((r) => r.props.testID);
    expect(order()).toEqual(["fund-row-quiet", "fund-row-busy"]);
    await fireEvent.press(screen.getByText("Most changed"));
    expect(order()).toEqual(["fund-row-busy", "fund-row-quiet"]);
  });

  it("says plainly when the backend has no fund holdings yet", async () => {
    mockFunds.mockReturnValue({ ...query({ isError: true, error: missing }), notSwitchedOn: true });
    await render(<FundsScreen />);
    expect(screen.getByText("Fund holdings aren't switched on yet.")).toBeTruthy();
    expect(screen.queryByText("Largest")).toBeNull();
    expect(screen.queryByText("Try again")).toBeNull();
  });

  it("shows a skeleton while loading, an error with a retry, and an empty state", async () => {
    mockFunds.mockReturnValue({ ...query({ isPending: true }), notSwitchedOn: false });
    await render(<FundsScreen />);
    expect(screen.getAllByLabelText("Loading").length).toBeGreaterThan(0);
    mockFunds.mockReturnValue({ ...query({ isError: true, error: new ApiError("boom", 500) }), notSwitchedOn: false });
    await render(<FundsScreen />);
    expect(screen.getByText("Try again")).toBeTruthy();
    mockFunds.mockReturnValue({ ...query({ data: [] }), notSwitchedOn: false });
    await render(<FundsScreen />);
    expect(screen.getByText("No fund holdings yet.")).toBeTruthy();
  });

  it("is the fourth view of the Insiders tab, and a link can open it", async () => {
    mockFunds.mockReturnValue({ ...query({ data: [fund()] }), notSwitchedOn: false });
    await render(<InsidersScreen />);
    expect(screen.getAllByRole("tab").slice(0, 4).map((t) => t.props.accessibilityState.selected)).toEqual([true, false, false, false]);
    await fireEvent.press(screen.getByText("Funds"));
    expect(screen.getByTestId("fund-row-northgate")).toBeTruthy();
    mockRoute.params = { view: "funds" };
    await render(<InsidersScreen />);
    expect(screen.getAllByTestId("fund-row-northgate").length).toBeGreaterThan(0);
  });
});

describe("a holding row", () => {
  const rows = quarterPositions(current, previous);

  it("shows weight over value, the change as a tag, and reads as one sentence", async () => {
    await render(<HoldingRow row={rows.longs[0]} insiders={2} onPress={jest.fn()} />);
    expect(screen.getByText("ALFA")).toBeTruthy();
    expect(screen.getByText("Alpha Industries")).toBeTruthy();
    expect(screen.getByText("60.0%")).toBeTruthy();
    expect(screen.getByText("$7.5B")).toBeTruthy();
    expect(screen.getByText("+25%")).toBeTruthy();
    expect(screen.getByText("2 insiders bought in 90 days")).toBeTruthy();
    expect(screen.getByTestId("holding-000000109-long").props.accessibilityLabel).toBe(
      "Alpha Industries, ALFA, 60.0% of reported value, $7.5\u00A0billion, 30.0M shares, Technology, shares up 25%, 2 of its own insiders bought in the last 90 days",
    );
  });

  it("shows a holding with no ticker under its filed name, unclassified", async () => {
    await render(<HoldingRow row={rows.longs[1]} />);
    expect(screen.getByText("Bravo Hldgs Corp")).toBeTruthy();
    expect(screen.getByText(/Unclassified/)).toBeTruthy();
    expect(screen.getByText("New")).toBeTruthy();
  });

  it("labels an option and gives it no weight", async () => {
    await render(<HoldingRow row={rows.options[0]} />);
    expect(screen.getByText("call")).toBeTruthy();
    expect(screen.getByText("of shares")).toBeTruthy();
    expect(screen.queryByText(/%$/)).toBeNull();
    expect(screen.getByTestId("holding-000000109-call").props.accessibilityLabel).toMatch(/^Alpha Industries, ALFA, Call options, on shares worth \$1\u00A0billion/);
  });

  it("shows what a sold position was worth a quarter earlier", async () => {
    await render(<HoldingRow row={rows.exits[0]} variant="change" />);
    expect(screen.getByText("Sold all")).toBeTruthy();
    expect(screen.getByText("was $1.0B")).toBeTruthy();
  });
});

describe("a fund's page", () => {
  it("leads with who, the as-of and filed days, and what was reported", async () => {
    mockFund.mockReturnValue(loaded());
    await render(<FundScreen {...props} />);
    expect(screen.getByTestId("fund-name").props.children).toBe("Northgate Capital");
    expect(screen.getByTestId("fund-as-of").props.children).toBe("Holdings as of Sep 30, 2026 · filed Nov 13");
    expect(screen.getByText(/^A snapshot, \d+ days? old$/)).toBeTruthy();
    expect(screen.getByText(/in three positions\./)).toBeTruthy();
    // The quarter before is one tap away.
    expect(screen.getByText("Q2 2026")).toBeTruthy();
  });

  it("asks for the selected quarter and the one before it", async () => {
    mockFund.mockReturnValue(loaded());
    await render(<FundScreen {...props} />);
    expect(mockHoldings).toHaveBeenLastCalledWith("f1", "2026-09-30", "2026-06-30");
    await fireEvent.press(screen.getByText("Q2 2026"));
    // The oldest quarter on record has nothing to be compared with.
    expect(mockHoldings).toHaveBeenLastCalledWith("f1", "2026-06-30", null);
    expect(screen.getByTestId("fund-as-of").props.children).toBe("Holdings as of Jun 30, 2026 · filed Aug 14");
  });

  it("shows sectors that add up, what changed, every holding, and options apart", async () => {
    mockFund.mockReturnValue(loaded());
    await render(<FundScreen {...props} />);
    // Sectors: 60 + 20 + 20, the unclassified share stated.
    expect(screen.getByText("80% classified")).toBeTruthy();
    expect(screen.getByTestId("fund-sector-Technology").props.accessibilityLabel).toBe("Technology, 60.0 percent of reported value, 1 position");
    expect(screen.getByTestId("fund-sector-Unclassified")).toBeTruthy();
    // This quarter, against the one before.
    expect(screen.getByText("vs Q2 2026")).toBeTruthy();
    expect(screen.getByTestId("fund-changes-new")).toBeTruthy();
    expect(screen.getByTestId("fund-changes-exited")).toBeTruthy();
    expect(screen.getByTestId("fund-changes-added")).toBeTruthy();
    expect(screen.queryByTestId("fund-changes-trimmed")).toBeNull();
    // Every long position is in the list, then the options under their own heading.
    for (const cusip of ["000000109", "000000208", "000000307"]) expect(screen.getAllByTestId(`holding-${cusip}-long`).length).toBeGreaterThan(0);
    expect(screen.getByTestId("fund-options")).toBeTruthy();
    expect(screen.getByText(/They are in no total or weight above\./)).toBeTruthy();
    expect(screen.getByTestId("holding-000000109-call")).toBeTruthy();
    // The original filing is linked.
    expect(screen.getByTestId("fund-filing-0009990001-26-000009")).toBeTruthy();
  });

  it("filters the list by a tapped sector, and clears it", async () => {
    mockFund.mockReturnValue(loaded());
    await render(<FundScreen {...props} />);
    await fireEvent.press(screen.getByTestId("fund-sector-Health Care"));
    expect(screen.getByTestId("fund-sector-filter")).toBeTruthy();
    expect(screen.getByText("1 of 3")).toBeTruthy();
    // A filtered list is about one sector: the options group is not shown under it.
    expect(screen.queryByTestId("fund-options")).toBeNull();
    await fireEvent.press(screen.getByTestId("fund-sector-filter"));
    expect(screen.queryByTestId("fund-sector-filter")).toBeNull();
    expect(screen.getByTestId("fund-options")).toBeTruthy();
  });

  it("searches the holdings by ticker or name", async () => {
    mockFund.mockReturnValue(loaded());
    await render(<FundScreen {...props} />);
    await fireEvent.changeText(screen.getByTestId("fund-search"), "bravo");
    expect(screen.getByText("1 of 3")).toBeTruthy();
    await fireEvent.changeText(screen.getByTestId("fund-search"), "zzz");
    expect(screen.getByText("Nothing matches “zzz”.")).toBeTruthy();
  });

  it("opens a holding's company, and only when the app has one", async () => {
    mockFund.mockReturnValue(loaded());
    await render(<FundScreen {...props} />);
    await fireEvent.press(screen.getAllByTestId("holding-000000109-long")[0]);
    expect(mockNavigate).toHaveBeenCalledWith("CompanyDetail", { companyId: "c-ALFA", ticker: "ALFA" });
    mockNavigate.mockClear();
    await fireEvent.press(screen.getAllByTestId("holding-000000208-long")[0]);
    expect(mockNavigate).not.toHaveBeenCalled();
  });

  it("claims no changes when there is no earlier quarter", async () => {
    mockFund.mockReturnValue(loaded({ quarters: [quarter("2026-09-30", "2026-11-13", { retained_pct: null })] }));
    mockHoldings.mockReturnValue({ current: query({ data: current }), previous: query() });
    await render(<FundScreen {...props} />);
    expect(screen.getByText("No earlier quarter on record to compare with, so no changes are claimed.")).toBeTruthy();
    expect(screen.queryByText("New")).toBeNull();
    expect(screen.getByText("Not known")).toBeTruthy();
  });

  it("carries an exception's note", async () => {
    mockFund.mockReturnValue(loaded({ fund: { kind: "exception", note: "Followed by name. Its list is broad and changes often." } }));
    await render(<FundScreen {...props} />);
    expect(screen.getByText("Followed by name")).toBeTruthy();
    expect(screen.getByText("Its list is broad and changes often.")).toBeTruthy();
  });

  it("marks holdings whose own insiders bought, on the newest quarter only", async () => {
    mockFund.mockReturnValue(loaded());
    mockInsiders.mockReturnValue(new Map([["c-ALFA", 3]]));
    await render(<FundScreen {...props} />);
    expect(screen.getByText("3 insiders bought in 90 days")).toBeTruthy();
  });

  it("says plainly when it is not switched on, not found, or failed", async () => {
    mockFund.mockReturnValue({ fund: query({ isError: true, error: missing }), quarters: query(), filings: query(), notSwitchedOn: true });
    await render(<FundScreen {...props} />);
    expect(screen.getByText("Fund holdings aren't switched on yet.")).toBeTruthy();
    // The quarters wait for the fund's id, so they are still "pending" when the fund is not found.
    mockFund.mockReturnValue({ fund: query({ isLoadingError: true, error: new ApiError("Fund not found", 404) }), quarters: query({ isPending: true }), filings: query(), notSwitchedOn: false });
    await render(<FundScreen {...props} />);
    expect(screen.getByText("This fund isn't in the app's records.")).toBeTruthy();
    mockFund.mockReturnValue({ fund: query({ isLoadingError: true, error: new ApiError("boom", 500) }), quarters: query(), filings: query(), notSwitchedOn: false });
    await render(<FundScreen {...props} />);
    expect(screen.getByText("Try again")).toBeTruthy();
    mockFund.mockReturnValue({ ...loaded({ quarters: [] }) });
    await render(<FundScreen {...props} />);
    expect(screen.getByText("No holdings report on record for Northgate Capital.")).toBeTruthy();
  });
});

describe("a company's funds", () => {
  const f = (slug: string, name: string, hasPrevious = true): CompanyFundHolding["fund"] => ({ id: slug, slug, name, manager: null, logo_url: null, latest_period: "2026-09-30", latest_filed: "2026-11-13", total_value: 1e9, has_previous: hasPrevious });
  const row = (fundRow: CompanyFundHolding["fund"], period: string, value: number, shares: number, weight: number): CompanyFundHolding => ({
    id: ++id, cusip: "000000109", kind: "long", share_type: "SH", value, shares, weight, issuer_name: "ALPHA", title_of_class: "COM", period, fund: fundRow,
  });
  const adder = f("adder", "Adder Capital");
  const seller = f("seller", "Seller Partners");

  it("lists who holds it, how large it is for them and what they did, and opens the fund", async () => {
    mockCompanyFunds.mockReturnValue({ ...query({ data: [row(adder, "2026-09-30", 900e6, 15e6, 0.09), row(adder, "2026-06-30", 500e6, 10e6, 0.05), row(seller, "2026-06-30", 700e6, 7e6, 0.07)] }), notSwitchedOn: false });
    await render(<CompanyFundsSection companyId="c1" now={NOW} />);
    expect(screen.getByText("Held by funds")).toBeTruthy();
    expect(screen.getByText("13F · Q3 2026")).toBeTruthy();
    expect(screen.getByText("One of the funds the app follows holds it: one bought more or opened a position, one sold in the latest quarter.")).toBeTruthy();
    expect(screen.getByText("9.0% of its portfolio")).toBeTruthy();
    expect(screen.getByText("+50%")).toBeTruthy();
    expect(screen.getByText("Sold all")).toBeTruthy();
    expect(screen.getByText(/Not what they hold today\./)).toBeTruthy();
    expect(screen.getByTestId("company-fund-adder").props.accessibilityLabel).toBe(
      "Adder Capital, 9.0% of its reported portfolio, $900\u00A0million, 15.0M shares, shares up 50%, As of Sep 30 · filed Nov 13",
    );
    await fireEvent.press(screen.getByTestId("company-fund-adder"));
    expect(mockOpenFund).toHaveBeenCalledWith("adder");
  });

  it("draws nothing while loading, when no fund holds it, and before the backend has fund holdings", async () => {
    mockCompanyFunds.mockReturnValue({ ...query({ isPending: true }), notSwitchedOn: false });
    await render(<CompanyFundsSection companyId="c1" now={NOW} />);
    expect(screen.queryByTestId("company-funds")).toBeNull();
    mockCompanyFunds.mockReturnValue({ ...query({ data: [] }), notSwitchedOn: false });
    await render(<CompanyFundsSection companyId="c1" now={NOW} />);
    expect(screen.queryByTestId("company-funds")).toBeNull();
    mockCompanyFunds.mockReturnValue({ ...query({ isError: true, error: missing }), notSwitchedOn: true });
    await render(<CompanyFundsSection companyId="c1" now={NOW} />);
    expect(screen.queryByTestId("company-funds")).toBeNull();
  });
});
