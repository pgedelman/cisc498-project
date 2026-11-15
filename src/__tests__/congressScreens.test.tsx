import { fireEvent, render, screen } from "@testing-library/react-native";
import { CompanyCongressSection } from "../components/CompanyCongress";
import { CongressRow, segments } from "../components/CongressRow";
import { ToggleChips } from "../components/ToggleChips";
import type { CongressFiling, CongressMember, CongressTrade } from "../lib/congress";
import { ApiError } from "../lib/errors";
import { CongressMemberScreen } from "../screens/CongressMemberScreen";
import { CongressScreen } from "../screens/CongressScreen";
import { InsidersScreen } from "../screens/InsidersScreen";

const mockNavigate = jest.fn();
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
// The other two views of the tab, the brand bar's actions and pull-to-refresh are not under test here.
jest.mock("../screens/FeedScreen", () => ({ FeedScreen: ({ segment }: { segment: unknown }) => segment }));
jest.mock("../screens/SignalsScreen", () => ({ SignalsScreen: ({ segment }: { segment: unknown }) => segment }));
jest.mock("../screens/FundsScreen", () => ({ FundsScreen: ({ segment }: { segment: unknown }) => segment }));
jest.mock("../components/HeaderActions", () => ({ HeaderActions: () => null }));
jest.mock("../components/BrandRefresh", () => ({
  useBrandRefresh: () => ({ scroll: {} }),
  BrandRefreshView: ({ children }: { children: unknown }) => children,
}));
jest.mock("../hooks/usePrices", () => ({
  useSparklines: () => ({ data: {} }),
  useLazySparklines: () => ({ lines: {}, want: jest.fn() }),
}));

const mockFeed = jest.fn();
const mockLead = jest.fn();
const mockCoverage = jest.fn();
const mockMember = jest.fn();
const mockCompany = jest.fn();
const mockOpenMember = jest.fn();
jest.mock("../hooks/useCongress", () => ({
  useCongressFeed: (filters: unknown) => mockFeed(filters),
  useCongressLead: () => mockLead(),
  useCongressCoverage: () => mockCoverage(),
  useCongressMember: () => mockMember(),
  useCompanyCongress: () => mockCompany(),
  useOpenMember: () => mockOpenMember,
}));

const pelosi: CongressMember = { id: "m1", chamber: "house", bioguide_id: null, first_name: "Nancy", last_name: "Pelosi", full_name: "Nancy Pelosi", party: "D", state: "CA", district: "11", trade_count: 3, last_filed: "2026-11-06" };
const sessions: CongressMember = { ...pelosi, id: "m2", first_name: "Pete", last_name: "Sessions", full_name: "Pete Sessions", party: "R", state: "TX", district: "17" };
const apple = { id: "c1", ticker: "AAPL", company_name: "Apple Inc.", cik: "0000320193", logo_url: null };

let n = 0;
const trade = (over: Partial<CongressTrade> = {}): CongressTrade => ({
  id: `t${++n}`,
  filing_id: "f1",
  member_id: "m1",
  company_id: "c1",
  ticker: "AAPL",
  asset_name: "Apple Inc. - Common Stock",
  asset_type: "ST",
  asset_class: "stock",
  owner: "self",
  action: "purchase",
  partial: false,
  transaction_date: "2026-10-02",
  notification_date: "2026-10-02",
  filed_date: "2026-10-14",
  amount_min: 15001,
  amount_max: 50000,
  is_amendment: false,
  description: null,
  flags: [],
  member: pelosi,
  company: apple,
  ...over,
});

const NOW = Date.parse("2026-11-14T15:00:00Z");
const query = (over: object = {}) => ({ data: undefined, isPending: false, isPaused: false, isError: false, isLoadingError: false, isRefetching: false, error: null, refetch: jest.fn(), ...over });
const feed = (items: CongressTrade[], over: object = {}) => ({
  ...query({ data: { pages: [items] } }),
  items,
  hasNextPage: false,
  isFetchingNextPage: false,
  fetchNextPage: jest.fn(),
  notSwitchedOn: false,
  ...over,
});
const missing = new ApiError("Could not find the table 'public.congress_transactions' in the schema cache", 404, "PGRST205");

beforeEach(() => {
  mockNavigate.mockClear();
  mockOpenMember.mockClear();
  mockRoute.params = undefined;
  mockLead.mockReturnValue(query({ data: [] }));
  mockCoverage.mockReturnValue(query({ data: { filings: 468, unparsed: 58 } }));
});

describe("segments", () => {
  it("joins facts with dots and keeps each fact's words together", () => {
    expect(segments("AAPL", "Oct 2", "filed 12 days later")).toBe("AAPL · Oct\u00a02 · filed\u00a012\u00a0days\u00a0later");
    expect(segments("Oct 2", null, undefined, "")).toBe("Oct\u00a02");
  });
});

describe("a Congress trade row", () => {
  it("in the feed: a headline, who, the range, the trade day and how long the report took", async () => {
    const onPress = jest.fn();
    const onOpenMember = jest.fn();
    await render(<CongressRow trade={trade({ owner: "spouse" })} now={NOW} variant="feed" chart={null} onPress={onPress} onOpenMember={onOpenMember} />);
    expect(screen.getByText("Pelosi buys Apple")).toBeTruthy();
    expect(screen.getByText("$15K–$50K")).toBeTruthy();
    expect(screen.getByText("Nancy Pelosi")).toBeTruthy();
    expect(screen.getByText("D-CA · spouse")).toBeTruthy();
    expect(screen.getByText("AAPL · Oct\u00a02 · filed\u00a012\u00a0days\u00a0later")).toBeTruthy();
    expect(screen.getByLabelText("Nancy Pelosi, Democrat, California, bought $15,000 to $50,000 of Apple Inc., in the spouse's account, on Oct 2, filed 12 days later")).toBeTruthy();
    await fireEvent.press(screen.getByText("Pelosi buys Apple"));
    expect(onPress).toHaveBeenCalledTimes(1);
    await fireEvent.press(screen.getByTestId("congress-member-link"));
    expect(onOpenMember).toHaveBeenCalledTimes(1);
  });

  it("never shows a delay for a trade dated after its own report", async () => {
    await render(<CongressRow trade={trade({ transaction_date: "2026-12-26", filed_date: "2026-01-21" })} now={NOW} variant="feed" />);
    expect(screen.getByText("AAPL · Dec\u00a026")).toBeTruthy();
    expect(screen.queryByText(/filed/)).toBeNull();
  });

  it("on a member's page: what was traded, tagged when it is not a plain stock", async () => {
    await render(<CongressRow trade={trade({ asset_class: "option", asset_type: "OP", action: "purchase", owner: "spouse", amount_min: 1000001, amount_max: 5000000 })} now={NOW} variant="member" />);
    expect(screen.getByText("Bought Apple")).toBeTruthy();
    expect(screen.getByText("$1M–$5M")).toBeTruthy();
    expect(screen.getByText("AAPL · Options")).toBeTruthy();
    expect(screen.getByText("Oct\u00a02 · spouse · filed\u00a012\u00a0days\u00a0later")).toBeTruthy();
    expect(screen.queryByText("Nancy Pelosi")).toBeNull();
  });

  it("on a company's page: the member leads, with a partial sale said as one", async () => {
    await render(<CongressRow trade={trade({ action: "sale", partial: true, member: sessions, company: null })} now={NOW} variant="company" onOpenMember={jest.fn()} />);
    expect(screen.getByText("Pete Sessions")).toBeTruthy();
    expect(screen.getByText("R-TX")).toBeTruthy();
    expect(screen.getByText("Sold\u00a0part\u00a0Oct\u00a02 · filed\u00a012\u00a0days\u00a0later")).toBeTruthy();
  });

  it("writes an open-ended range as open-ended", async () => {
    await render(<CongressRow trade={trade({ amount_min: 50000001, amount_max: null })} now={NOW} variant="member" />);
    expect(screen.getByText("Over $50M")).toBeTruthy();
  });
});

describe("filter chips that combine", () => {
  it("turns a chip on, and off again when it is tapped twice", async () => {
    const onChange = jest.fn();
    const groups = [
      { key: "side" as const, label: "Direction", options: [{ value: "buys", label: "Buys" }, { value: "sells", label: "Sells" }] },
      { key: "party" as const, label: "Party", options: [{ value: "D", label: "Democrats" }] },
    ];
    await render(<ToggleChips groups={groups} value={{ side: "buys", party: null }} onChange={onChange} />);
    expect(screen.getByTestId("chip-side-buys").props.accessibilityState).toEqual({ checked: true });
    expect(screen.getByTestId("chip-side-sells").props.accessibilityState).toEqual({ checked: false });
    await fireEvent.press(screen.getByTestId("chip-side-sells"));
    expect(onChange).toHaveBeenLastCalledWith("side", "sells");
    await fireEvent.press(screen.getByTestId("chip-side-buys"));
    expect(onChange).toHaveBeenLastCalledWith("side", null);
    await fireEvent.press(screen.getByTestId("chip-party-D"));
    expect(onChange).toHaveBeenLastCalledWith("party", "D");
  });
});

describe("the Congress view", () => {
  it("says plainly when the backend has not been given Congress trades, with no filters and no fake rows", async () => {
    mockFeed.mockReturnValue(feed([], { data: undefined, isError: true, error: missing, notSwitchedOn: true }));
    await render(<CongressScreen />);
    expect(screen.getByText("Not switched on yet")).toBeTruthy();
    expect(screen.getByText("Congress trades aren't switched on yet.")).toBeTruthy();
    expect(screen.queryByTestId("congress-filters")).toBeNull();
    expect(screen.queryByText("Try again")).toBeNull();
    expect(screen.queryByTestId(/^congress-row-/)).toBeNull();
  });

  it("lists trades under the day their report was filed, and leads with the largest", async () => {
    const big = trade({ amount_min: 250001, amount_max: 500000, action: "sale", owner: "spouse", member: sessions, member_id: "m2", filed_date: "2026-10-27", transaction_date: "2026-10-02" });
    const rows = [trade({ filed_date: "2026-11-12", transaction_date: "2026-11-05" }), trade({ filed_date: "2026-11-12", transaction_date: "2026-11-03", action: "sale" }), big];
    mockFeed.mockReturnValue(feed(rows));
    mockLead.mockReturnValue(query({ data: [big, rows[0]] }));
    await render(<CongressScreen />);
    expect(screen.getByText("Largest recent sale · filed Oct 27")).toBeTruthy();
    expect(screen.getByLabelText(/^Pete Sessions’ spouse sold \$250,000 to \$500,000 of Apple\. Republican · Texas’ 17th district · traded Oct 2 · filed 25 days later$/)).toBeTruthy();
    expect(screen.getAllByText(/^Filed /).map((el) => el.props.children)).toEqual(["Filed Thu, Nov 12", "Filed Tue, Oct 27"]);
    expect(screen.getAllByTestId(/^congress-row-/)).toHaveLength(3);
    expect(screen.getByText(/58 reports were filed on paper and cannot be read by machine/)).toBeTruthy();
  });

  it("opens the company from a row and the member from their name", async () => {
    const rows = [trade(), trade({ company: null, company_id: null, ticker: "VSNT", asset_name: "Versant Media Group, Inc. - Class A Common Stock" })];
    mockFeed.mockReturnValue(feed(rows));
    await render(<CongressScreen />);
    await fireEvent.press(screen.getByText("Pelosi buys Apple"));
    expect(mockNavigate).toHaveBeenCalledWith("CompanyDetail", { companyId: "c1", ticker: "AAPL" });
    // A stock the app does not cover has no company page: the row opens the member instead.
    await fireEvent.press(screen.getByText("Pelosi buys Versant Media Group"));
    expect(mockOpenMember).toHaveBeenCalledWith("m1");
    await fireEvent.press(screen.getAllByTestId("congress-member-link")[0]);
    expect(mockOpenMember).toHaveBeenCalledTimes(2);
  });

  it("passes the chosen filters to the list, and offers a way back when nothing matches", async () => {
    mockFeed.mockReturnValue(feed([]));
    await render(<CongressScreen />);
    expect(screen.getByText("No trades reported yet.")).toBeTruthy();
    await fireEvent.press(screen.getByTestId("chip-side-buys"));
    await fireEvent.press(screen.getByTestId("chip-party-R"));
    await fireEvent.press(screen.getByTestId("chip-size-100001"));
    expect(mockFeed).toHaveBeenLastCalledWith({ side: "buys", party: "R", size: 100001 });
    expect(screen.getByText("No trades match these filters.")).toBeTruthy();
    await fireEvent.press(screen.getByText("Show every trade"));
    expect(mockFeed).toHaveBeenLastCalledWith({ side: null, party: null, size: null });
  });

  it("tells a failed load from an empty one", async () => {
    mockFeed.mockReturnValue(feed([], { data: undefined, isError: true, error: new ApiError("Internal server error", 500) }));
    await render(<CongressScreen />);
    expect(screen.getByText("This didn't load.")).toBeTruthy();
    expect(screen.getByText("Try again")).toBeTruthy();
  });
});

describe("the Insiders tab", () => {
  it("keeps Live trades and Leaderboard and adds Congress beside them", async () => {
    mockFeed.mockReturnValue(feed([]));
    await render(<InsidersScreen />);
    // Four views now: Funds sits after Congress (see fundsScreens.test.tsx).
    expect(screen.getAllByRole("tab").map((t) => t.props.accessibilityState.selected)).toEqual([true, false, false, false]);
    expect(screen.getByText("Live trades")).toBeTruthy();
    expect(screen.getByText("Leaderboard")).toBeTruthy();
    expect(screen.getByText("Funds")).toBeTruthy();
    await fireEvent.press(screen.getByText("Congress"));
    expect(screen.getByText("No trades reported yet.")).toBeTruthy();
  });

  it("opens on Congress when a link asks for it", async () => {
    mockRoute.params = { view: "congress" };
    mockFeed.mockReturnValue(feed([trade()]));
    await render(<InsidersScreen />);
    expect(screen.getByText("Pelosi buys Apple")).toBeTruthy();
  });
});

describe("a member's page", () => {
  const filings: CongressFiling[] = [
    { id: "f1", doc_id: "20035780", filed_date: "2026-11-06", source_url: "https://disclosures-clerk.house.gov/public_disc/ptr-pdfs/2026/20035780.pdf", status: "parsed", unparsed_reason: null, transaction_count: 2 },
    { id: "f2", doc_id: "8221321", filed_date: "2026-02-09", source_url: "https://disclosures-clerk.house.gov/public_disc/ptr-pdfs/2026/8221321.pdf", status: "unparsed", unparsed_reason: "scanned", transaction_count: 0 },
  ];
  const show = () => render(<CongressMemberScreen route={{ key: "k", name: "CongressMember", params: { memberId: "m1" } }} navigation={{ navigate: mockNavigate } as never} />);
  const loaded = (rows: CongressTrade[], reports = filings) => ({
    member: query({ data: pelosi }),
    trades: query({ data: rows }),
    filings: query({ data: reports }),
    notSwitchedOn: false,
  });

  it("shows who they are, what they reported as ranges, the companies, the originals and every trade", async () => {
    mockMember.mockReturnValue(loaded([
      trade({ transaction_date: "2026-10-02", filed_date: "2026-10-14", member: null }),
      trade({ transaction_date: "2026-09-01", filed_date: "2026-10-30", action: "sale", amount_min: 1000001, amount_max: 5000000, member: null }),
      trade({ transaction_date: "2026-08-03", filed_date: "2026-08-20", asset_class: "option", asset_type: "OP", member: null }),
    ]));
    await show();
    expect(screen.getByTestId("congress-member-name").props.children).toBe("Nancy Pelosi");
    expect(screen.getByText("Democrat · California’s 11th district")).toBeTruthy();
    expect(screen.getByText("one stock buy")).toBeTruthy();
    expect(screen.getByText("one sale")).toBeTruthy();
    expect(screen.getByText(/Typically files 17/)).toBeTruthy();
    expect(screen.getByLabelText("Stock buys (1): $15K–$50K")).toBeTruthy();
    expect(screen.getByLabelText("Stock sales (1): $1M–$5M")).toBeTruthy();
    expect(screen.getByLabelText("Typical filing delay: 17 days")).toBeTruthy();
    expect(screen.getByLabelText("Reported after 45 days: 1 of 3")).toBeTruthy();
    expect(screen.getByLabelText("Other assets: 1")).toBeTruthy();
    expect(screen.getByLabelText(/^Apple: 1 buy · 1 sale, \$1M–\$5(\.\d)?M in all$/)).toBeTruthy();
    expect(screen.getByText("3 on record")).toBeTruthy();
    expect(screen.getAllByTestId(/^congress-row-/)).toHaveLength(3);
  });

  it("links every original report, and says which could not be read", async () => {
    mockMember.mockReturnValue(loaded([trade({ member: null })]));
    await show();
    expect(screen.getByLabelText("Report filed Nov 6, 2026, 2 trades")).toBeTruthy();
    expect(screen.getByLabelText("Report filed Feb 9, 2026, Paper filing, scanned: open the original")).toBeTruthy();
    expect(screen.getByText(/1 of these was filed on paper\. A scanned page cannot be read by machine/)).toBeTruthy();
  });

  it("is honest about a member whose reports are all on paper", async () => {
    mockMember.mockReturnValue(loaded([], [filings[1]]));
    await show();
    expect(screen.getByText("No trades on record.")).toBeTruthy();
    expect(screen.getByText("Nothing readable yet: this member's reports were filed on paper.")).toBeTruthy();
    expect(screen.getByLabelText("Stock buys (0): None")).toBeTruthy();
    expect(screen.getByLabelText("Typical filing delay: Not known")).toBeTruthy();
  });

  it("opens the company from a trade", async () => {
    mockMember.mockReturnValue(loaded([trade({ member: null })]));
    await show();
    await fireEvent.press(screen.getByText("Bought Apple"));
    expect(mockNavigate).toHaveBeenCalledWith("CompanyDetail", { companyId: "c1", ticker: "AAPL" });
  });

  it("says it is not switched on, and that a member is unknown, instead of failing", async () => {
    mockMember.mockReturnValue({ member: query({ isLoadingError: true, error: missing }), trades: query({ isLoadingError: true, error: missing }), filings: query(), notSwitchedOn: true });
    const view = await show();
    expect(screen.getByText("Congress trades aren't switched on yet.")).toBeTruthy();
    await view.unmount();
    mockMember.mockReturnValue({ member: query({ isLoadingError: true, error: new ApiError("Member not found", 404) }), trades: query({ data: [] }), filings: query({ data: [] }), notSwitchedOn: false });
    await show();
    expect(screen.getByText("This member isn't in the app's records.")).toBeTruthy();
  });
});

describe("Congress trades on a company page", () => {
  it("draws nothing while loading, when it failed, and when the backend has no Congress trades", async () => {
    for (const state of [query({ isPending: true }), query({ isError: true, error: new ApiError("boom", 500) }), query({ isError: true, error: missing, notSwitchedOn: true })]) {
      mockCompany.mockReturnValue({ notSwitchedOn: false, ...state });
      const view = await render(<CompanyCongressSection companyId="c1" now={NOW} />);
      expect(screen.queryByTestId("company-congress")).toBeNull();
      await view.unmount();
    }
  });

  it("says so when no member has traded the stock", async () => {
    mockCompany.mockReturnValue(query({ data: [], notSwitchedOn: false }));
    await render(<CompanyCongressSection companyId="c1" now={NOW} />);
    expect(screen.getByText("Congress trades")).toBeTruthy();
    expect(screen.getByText("No member of the House has reported trading this stock in the app's records.")).toBeTruthy();
  });

  it("lists who traded it, five at first, each name opening the member", async () => {
    const rows = Array.from({ length: 7 }, (_, i) => trade({ company: null, member: i % 2 ? sessions : pelosi, member_id: i % 2 ? "m2" : "m1", action: i % 2 ? "sale" : "purchase" }));
    mockCompany.mockReturnValue(query({ data: rows, notSwitchedOn: false }));
    await render(<CompanyCongressSection companyId="c1" now={NOW} />);
    expect(screen.getByText("Two members of Congress traded it: one bought, one sold.")).toBeTruthy();
    expect(screen.getAllByTestId(/^congress-row-/)).toHaveLength(5);
    await fireEvent.press(screen.getByText("Show all 7 trades"));
    expect(screen.getAllByTestId(/^congress-row-/)).toHaveLength(7);
    await fireEvent.press(screen.getAllByTestId("congress-member-link")[1]);
    expect(mockOpenMember).toHaveBeenCalledWith("m2");
  });
});
