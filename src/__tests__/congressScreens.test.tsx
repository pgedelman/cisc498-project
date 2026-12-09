import { fireEvent, render, screen, within } from "@testing-library/react-native";
import { StyleSheet } from "react-native";
import { CompanyCongressSection } from "../components/CompanyCongress";
import { CongressGroupRow, CongressRow, filedLate, groupCongressFeed, groupSummary, groupTickers, segments } from "../components/CongressRow";
import type { CongressFiling, CongressMember, CongressTrade } from "../lib/congress";
import { ApiError } from "../lib/errors";
import { colors } from "../theme";
import { CongressMemberScreen, otherTradesNote } from "../screens/CongressMemberScreen";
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

describe("a member's report of many trades", () => {
  const many = () => [
    ...Array.from({ length: 8 }, () => trade({ filing_id: "f9", member_id: "m2", member: sessions, action: "purchase" })),
    ...Array.from({ length: 11 }, (_, i) => trade({ filing_id: "f9", member_id: "m2", member: sessions, action: "sale", ticker: i % 2 ? "MSFT" : "NVDA", company: null, company_id: null, asset_name: "Stock" })),
  ];

  it("folds consecutive trades of one member in one filing into one row, keeping every trade", () => {
    const lone = trade({ filing_id: "f8" });
    const rows = groupCongressFeed([lone, ...many(), trade({ filing_id: "f9", member_id: "m1" })]);
    expect(rows.map((r) => r.type)).toEqual(["trade", "group", "trade"]);
    const group = rows[1];
    expect(group.type === "group" && group.trades).toHaveLength(19);
    // The same member in another filing, or another member in the same one, is not folded in.
    expect(groupCongressFeed([trade({ filing_id: "a" }), trade({ filing_id: "b" })]).map((r) => r.type)).toEqual(["trade", "trade"]);
  });

  it("says how many trades and how they split", () => {
    expect(groupSummary(many())).toEqual({ count: "19 trades", split: "8 buys, 11 sells" });
    expect(groupSummary([trade(), trade()])).toEqual({ count: "2 trades", split: "2 buys" });
    expect(groupTickers(many())).toBe("AAPL, NVDA, MSFT");
    expect(groupTickers([trade(), trade({ ticker: "A", company: null }), trade({ ticker: "B", company: null }), trade({ ticker: "C", company: null })])).toBe("AAPL, A, B +1");
  });

  it("is one row that opens in place to every trade", async () => {
    const [row] = groupCongressFeed(many());
    if (row.type !== "group") throw new Error("expected a group");
    const onToggle = jest.fn();
    const view = await render(<CongressGroupRow group={row} now={NOW} open={false} onToggle={onToggle} onOpenTrade={jest.fn()} onOpenMember={jest.fn()} />);
    // "Pete Sessions · 19 trades": the count is the row's point, so the name is the part that gives way on a narrow phone.
    const title = within(screen.getByTestId("group-title"));
    expect(title.getByText("Pete Sessions").props.numberOfLines).toBe(1);
    expect(StyleSheet.flatten(title.getByText(" · 19 trades").props.style)).toMatchObject({ flexShrink: 0 });
    // Two things under the name: the split and the party. The stocks and days are in the trades it opens to.
    expect(screen.getByText("8 buys, 11 sells · R-TX")).toBeTruthy();
    expect(screen.queryByText(/AAPL, NVDA/)).toBeNull();
    expect(screen.queryAllByTestId(/^congress-row-/)).toHaveLength(0);
    await fireEvent.press(screen.getByTestId(`congress-group-${row.id}`));
    expect(onToggle).toHaveBeenCalledWith(row.id);
    await view.rerender(<CongressGroupRow group={row} now={NOW} open onToggle={onToggle} onOpenTrade={jest.fn()} onOpenMember={jest.fn()} />);
    expect(screen.getAllByTestId(/^congress-row-/)).toHaveLength(19);
  });

  it("says how many of the report's trades were filed after the 45 days, in amber", async () => {
    const late = (n: number) => Array.from({ length: n }, () => trade({ filing_id: "f7", member_id: "m2", member: sessions, transaction_date: "2026-08-03", filed_date: "2026-10-14" }));
    const prompt = (n: number) => Array.from({ length: n }, () => trade({ filing_id: "f7", member_id: "m2", member: sessions, transaction_date: "2026-10-02", filed_date: "2026-10-14" }));
    const [some] = groupCongressFeed([...late(3), ...prompt(2)]);
    if (some.type !== "group") throw new Error("expected a group");
    const view = await render(<CongressGroupRow group={some} now={NOW} open={false} onToggle={jest.fn()} onOpenTrade={jest.fn()} />);
    expect(StyleSheet.flatten(screen.getByText("3 filed late").props.style)).toMatchObject({ color: colors.warning });
    expect(screen.getByTestId(`congress-group-${some.id}`).props.accessibilityLabel).toMatch(/filed 72 days later, 3 past the 45-day limit$/);
    await view.unmount();
    const [all] = groupCongressFeed(late(2));
    if (all.type !== "group") throw new Error("expected a group");
    await render(<CongressGroupRow group={all} now={NOW} open={false} onToggle={jest.fn()} onOpenTrade={jest.fn()} />);
    expect(screen.getByText("all filed late")).toBeTruthy();
    // A report filed in time says nothing about lateness.
    const [none] = groupCongressFeed(prompt(2));
    if (none.type !== "group") throw new Error("expected a group");
    await render(<CongressGroupRow group={none} now={NOW} open={false} onToggle={jest.fn()} onOpenTrade={jest.fn()} />);
    expect(screen.queryByText(/filed late/)).toBeNull();
    expect(screen.getByTestId(`congress-group-${none.id}`).props.accessibilityLabel).not.toMatch(/limit/);
  });
});

describe("segments", () => {
  it("joins facts with dots and keeps each fact's words together", () => {
    expect(segments("AAPL", "Oct 2", "filed 12 days later")).toBe("AAPL · Oct\u00a02 · filed\u00a012\u00a0days\u00a0later");
    expect(segments("Oct 2", null, undefined, "")).toBe("Oct\u00a02");
  });
});

describe("a Congress trade row", () => {
  it("in the feed: the ticker, who and what, the range, then party, whose account, the trade day and how long the report took", async () => {
    const onPress = jest.fn();
    const onOpenMember = jest.fn();
    const t = trade({ owner: "spouse" });
    await render(<CongressRow trade={t} now={NOW} variant="feed" chart={null} onPress={onPress} onOpenMember={onOpenMember} />);
    // "AAPL · Nancy Pelosi bought": the name in the middle is its own link.
    expect(screen.getByText("AAPL · ")).toBeTruthy();
    expect(screen.getByText("Nancy Pelosi")).toBeTruthy();
    expect(screen.getByText(" bought")).toBeTruthy();
    expect(screen.getByText("$15K–$50K")).toBeTruthy();
    expect(screen.getByText(/^D-CA · spouse · traded Oct\s2 · filed 12 days later$/)).toBeTruthy();
    expect(screen.queryByTestId("row-chart", { includeHiddenElements: true })).toBeNull();
    expect(screen.getByLabelText("Nancy Pelosi, Democrat, California, bought $15,000 to $50,000 of Apple Inc., in the spouse's account, on Oct 2, filed 12 days later")).toBeTruthy();
    await fireEvent.press(screen.getByTestId(`congress-row-${t.id}`));
    expect(onPress).toHaveBeenCalledTimes(1);
    await fireEvent.press(screen.getByTestId("congress-member-link"));
    expect(onOpenMember).toHaveBeenCalledTimes(1);
  });

  it("says a report filed after the law's 45 days in amber, and in words to a screen reader", async () => {
    const late = trade({ transaction_date: "2026-08-03", filed_date: "2026-10-14" });
    const view = await render(<CongressRow trade={late} now={NOW} variant="feed" />);
    const words = screen.getByText("filed 72 days later");
    expect(StyleSheet.flatten(words.props.style)).toMatchObject({ color: colors.warning });
    expect(screen.getByLabelText(/, on Aug 3, filed 72 days later, past the 45-day limit$/)).toBeTruthy();
    await view.unmount();
    // On a member's page and a company's, the same fact is the last of the line, in the same colour.
    await render(<CongressRow trade={late} now={NOW} variant="member" />);
    expect(StyleSheet.flatten(screen.getByTestId("congress-late").props.style)).toMatchObject({ color: colors.warning });
    expect(screen.getByTestId("congress-late").props.children).toBe("filed 72 days later");
  });

  it("leaves a report filed within the 45 days, the last day included, in the row's own grey", async () => {
    // Aug 30 to Oct 14 is 45 days: the last day allowed is not late.
    await render(<CongressRow trade={trade({ transaction_date: "2026-08-30", filed_date: "2026-10-14" })} now={NOW} variant="feed" />);
    const color = (StyleSheet.flatten(screen.getByText("filed 45 days later").props.style) as { color?: string } | undefined)?.color;
    expect(color).not.toBe(colors.warning);
    expect(screen.queryByLabelText(/past the 45-day limit/)).toBeNull();
    expect(filedLate(45)).toBe(false);
    expect(filedLate(46)).toBe(true);
    expect(filedLate(null)).toBe(false);
  });

  it("never shows a delay for a trade dated after its own report", async () => {
    await render(<CongressRow trade={trade({ transaction_date: "2026-12-26", filed_date: "2026-01-21" })} now={NOW} variant="feed" />);
    expect(screen.getByText(/^D-CA · traded Dec\s26$/)).toBeTruthy();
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
    // The lead's picture is how long the report took: the track says both days and the count, so the kicker and the byline do not.
    expect(screen.getByText("Largest recent sale")).toBeTruthy();
    expect(screen.getByText(/^Republican · Texas’ 17th\sdistrict$/)).toBeTruthy();
    expect(screen.getByTestId("congress-lead-track", { includeHiddenElements: true })).toBeTruthy();
    expect(screen.getByTestId("lead-visual")).toBeTruthy();
    // The track is decoration to a screen reader: its sentence is in the lead's own label.
    expect(screen.getByLabelText("Pete Sessions’ spouse sold $250,000 to $500,000 of Apple. Republican · Texas’ 17th district. Traded Oct 2, filed Oct 27: 25 days later, inside the 45-day limit.")).toBeTruthy();
    expect(screen.getAllByText(/^Filed /).map((el) => el.props.children)).toEqual(["Filed Thu, Nov 12", "Filed Tue, Oct 27"]);
    // The two trades Pelosi reported together are one row; the other is its own.
    expect(screen.getAllByTestId(/^congress-row-/)).toHaveLength(1);
    expect(screen.getAllByTestId(/^congress-group-/)).toHaveLength(1);
    expect(within(screen.getByTestId("group-title")).getByText("Nancy Pelosi")).toBeTruthy();
    expect(within(screen.getByTestId("group-title")).getByText(" · 2 trades")).toBeTruthy();
    expect(screen.getByText(/58 reports were filed on paper and cannot be read by machine/)).toBeTruthy();
  });

  it("leads without a track, and says the two days in words, when a trade is dated after its own report", async () => {
    const slip = trade({ amount_min: 250001, amount_max: 500000, member: sessions, member_id: "m2", filed_date: "2026-10-27", transaction_date: "2026-11-02" });
    mockFeed.mockReturnValue(feed([slip]));
    mockLead.mockReturnValue(query({ data: [slip] }));
    await render(<CongressScreen />);
    expect(screen.getByText("Largest recent buy · filed Oct 27")).toBeTruthy();
    expect(screen.getByText(/^Republican · Texas’ 17th district · traded Nov\s2$/)).toBeTruthy();
    expect(screen.queryByTestId("lead-visual")).toBeNull();
  });

  it("opens the company from a row and the member from their name", async () => {
    const rows = [trade(), trade({ filing_id: "f2", company: null, company_id: null, ticker: "VSNT", asset_name: "Versant Media Group, Inc. - Class A Common Stock" })];
    mockFeed.mockReturnValue(feed(rows));
    await render(<CongressScreen />);
    await fireEvent.press(screen.getByText("AAPL · "));
    expect(mockNavigate).toHaveBeenCalledWith("CompanyDetail", { companyId: "c1", ticker: "AAPL" });
    // A stock the app does not cover has no company page: the row opens the member instead.
    await fireEvent.press(screen.getByText("VSNT · "));
    expect(mockOpenMember).toHaveBeenCalledWith("m1");
    await fireEvent.press(screen.getAllByTestId("congress-member-link")[0]);
    expect(mockOpenMember).toHaveBeenCalledTimes(2);
  });

  it("passes the chosen filters to the list, and offers a way back when nothing matches", async () => {
    mockFeed.mockReturnValue(feed([]));
    await render(<CongressScreen />);
    expect(screen.getByText("No trades reported yet.")).toBeTruthy();
    // One filter button: each choice is made in its menu, and the choices combine.
    expect(screen.getByLabelText("Filter: All")).toBeTruthy();
    for (const row of ["filter-side-buys", "filter-party-R", "filter-size-100001"]) {
      await fireEvent.press(screen.getByTestId("congress-filters"));
      await fireEvent.press(screen.getByTestId(row));
    }
    expect(mockFeed).toHaveBeenLastCalledWith({ side: "buys", party: "R", size: 100001 });
    expect(screen.getByLabelText("Filter: Buys · Republicans · $100K+")).toBeTruthy();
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
    // Five views now: Funds after Congress (see fundsScreens.test.tsx), then Stakes (stakes.test.tsx).
    expect(screen.getAllByRole("tab").map((t) => t.props.accessibilityState.selected)).toEqual([true, false, false, false, false]);
    // Short names, so all five fit a 390pt phone; a screen reader hears the full ones.
    expect(screen.getByText("Trades")).toBeTruthy();
    expect(screen.getByLabelText("Live trades")).toBeTruthy();
    expect(screen.getByText("Top")).toBeTruthy();
    expect(screen.getByText("Funds")).toBeTruthy();
    await fireEvent.press(screen.getByText("Congress"));
    expect(screen.getByText("No trades reported yet.")).toBeTruthy();
  });

  it("opens on Congress when a link asks for it", async () => {
    mockRoute.params = { view: "congress" };
    mockFeed.mockReturnValue(feed([trade()]));
    await render(<InsidersScreen />);
    expect(screen.getByText("AAPL · ")).toBeTruthy();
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
    // The sentence has the two counts; its bar pictures them, with what each side came to (a range, as filed) under its end.
    expect(screen.queryByText(/Typically files/)).toBeNull();
    expect(screen.getByLabelText("Stock buys: $15K–$50K in all. Stock sales: $1M–$5M in all.")).toBeTruthy();
    expect(screen.getAllByTestId("split-part")).toHaveLength(2);
    const bar = within(screen.getByTestId("congress-member-split"));
    expect(bar.getByText("$15K–$50K")).toBeTruthy();
    expect(bar.getByText("$1M–$5M")).toBeTruthy();
    // How quickly they report is its own section: every trade a dot along the days it took, then the figures.
    expect(screen.getByText("How late they file")).toBeTruthy();
    expect(screen.getByText("3 trades")).toBeTruthy();
    expect(screen.getByLabelText("3 trades by how long each took to report: typically 17 days, from 12 to 59. 1 past the 45-day limit.")).toBeTruthy();
    expect(screen.getByLabelText("Typical wait to file: 17 days")).toBeTruthy();
    expect(screen.getByLabelText("Filed after 45 days: 1 of 3")).toBeTruthy();
    expect(screen.getByLabelText("Latest report: Nov 6")).toBeTruthy();
    expect(screen.queryByLabelText(/^Typical filing delay/)).toBeNull();
    // What the old grid called "other assets" is said where those trades are listed.
    expect(screen.getByTestId("congress-member-other").props.children).toBe(
      "One of these is not a plain stock buy or sale (an option, a bond, a fund or an exchange), so it is not in the counts above.",
    );
    expect(screen.getByLabelText(/^Apple: 1 buy · 1 sale, \$1M–\$5(\.\d)?M in all$/)).toBeTruthy();
    expect(screen.getByText("3 on record")).toBeTruthy();
    expect(screen.getAllByTestId(/^congress-row-/)).toHaveLength(3);
    // The one late report says so in amber in the list too.
    expect(screen.getAllByTestId("congress-late")).toHaveLength(1);
  });

  it("counts a member's other trades in words", () => {
    expect(otherTradesNote(0)).toBeNull();
    expect(otherTradesNote(8)).toBe("Eight of these are not plain stock buys or sales (an option, a bond, a fund or an exchange), so they are not in the counts above.");
    expect(otherTradesNote(14)).toMatch(/^14 of these are not/);
  });

  it("says the same day when that is how they typically file, and counts no late report in amber", async () => {
    mockMember.mockReturnValue(loaded([
      trade({ transaction_date: "2026-10-14", filed_date: "2026-10-14", member: null }),
      trade({ transaction_date: "2026-10-30", filed_date: "2026-10-30", member: null }),
    ]));
    await show();
    expect(screen.getByLabelText("Typical wait to file: Same day")).toBeTruthy();
    expect(screen.getByLabelText("Filed after 45 days: 0 of 2")).toBeTruthy();
    expect(StyleSheet.flatten(screen.getAllByTestId("stat-figure-value")[1].props.style)).toMatchObject({ color: colors.text });
    // Two buys and no sales: the bar is one part, with its total.
    expect(screen.getAllByTestId("split-part")).toHaveLength(1);
    expect(screen.getByLabelText("Stock buys: $30K–$100K in all.")).toBeTruthy();
    expect(screen.queryByTestId("congress-late")).toBeNull();
  });

  it("links every original report, and says which could not be read", async () => {
    mockMember.mockReturnValue(loaded([trade({ member: null })]));
    await show();
    expect(screen.getByLabelText("Report filed Nov 6, 2 trades")).toBeTruthy();
    expect(screen.getByLabelText("Report filed Feb 9, Paper filing, scanned: open the original")).toBeTruthy();
    expect(screen.getByText(/1 of these was filed on paper\. A scanned page cannot be read by machine/)).toBeTruthy();
  });

  it("is honest about a member whose reports are all on paper", async () => {
    mockMember.mockReturnValue(loaded([], [filings[1]]));
    await show();
    expect(screen.getByText("No trades on record.")).toBeTruthy();
    expect(screen.getByText("Nothing readable yet: this member's reports were filed on paper.")).toBeTruthy();
    // "No trades on record" is the sentence's: no bar, no figures and no delay section under it (there is nothing to measure).
    expect(screen.queryByLabelText(/^Stock buys/)).toBeNull();
    expect(screen.queryByTestId("split-part")).toBeNull();
    expect(screen.queryByText("How late they file")).toBeNull();
    expect(screen.queryByTestId("stat-figures")).toBeNull();
    // The latest report is the first of the originals.
    expect(screen.getByLabelText("Report filed Feb 9, Paper filing, scanned: open the original")).toBeTruthy();
  });

  it("says the delay is not known when no trade's day fits the day of its report", async () => {
    mockMember.mockReturnValue(loaded([trade({ transaction_date: "2026-12-26", filed_date: "2026-01-21", member: null })]));
    await show();
    expect(screen.getByText("How late they file")).toBeTruthy();
    expect(screen.getByText("Not known: no trade here has a day that fits the day of its report.")).toBeTruthy();
    expect(screen.queryByTestId("stat-figures")).toBeNull();
  });

  it("lists eight trades, then \"See all\" opens the rest in place", async () => {
    mockMember.mockReturnValue(loaded(Array.from({ length: 20 }, () => trade({ member: null }))));
    await show();
    expect(screen.getAllByText("Bought Apple")).toHaveLength(8);
    await fireEvent.press(screen.getByTestId("congress-see-all-trades"));
    expect(screen.getAllByText("Bought Apple").length).toBeGreaterThan(8);
    expect(screen.queryByTestId("congress-see-all-trades")).toBeNull();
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

  it("lists who traded it, eight at first and \"See all\", each name opening the member", async () => {
    const rows = Array.from({ length: 12 }, (_, i) => trade({ company: null, member: i % 2 ? sessions : pelosi, member_id: i % 2 ? "m2" : "m1", action: i % 2 ? "sale" : "purchase" }));
    mockCompany.mockReturnValue(query({ data: rows, notSwitchedOn: false }));
    await render(<CompanyCongressSection companyId="c1" now={NOW} />);
    expect(screen.getByText("Two members of Congress traded it: one bought, one sold.")).toBeTruthy();
    expect(screen.getAllByTestId(/^congress-row-/)).toHaveLength(8);
    await fireEvent.press(screen.getByText("See all (12)"));
    expect(screen.getAllByTestId(/^congress-row-/)).toHaveLength(12);
    expect(screen.queryByText("See all (12)")).toBeNull();
    await fireEvent.press(screen.getAllByTestId("congress-member-link")[1]);
    expect(mockOpenMember).toHaveBeenCalledWith("m2");
  });
});
