import { fireEvent, render, screen } from "@testing-library/react-native";
import { Timeline } from "../components/Timeline";
import { TradeCard } from "../components/TradeCard";
import type { FeedItem } from "../lib/api";
import { ApiError } from "../lib/errors";
import type { Sparkline } from "../lib/prices";
import { insiderResults } from "../lib/insiderResults";
import { buildTimeline } from "../lib/timeline";
import { InsiderProfileScreen } from "../screens/InsiderProfileScreen";

const mockTrades = jest.fn();
const mockResults = jest.fn();
jest.mock("../hooks/useInsider", () => ({
  useInsiderTrades: () => mockTrades(),
  useInsiderResults: (rows: FeedItem[]) => mockResults(rows),
  useCompaniesKeyTrades: () => [],
}));
// Today, for "in 24 days".
jest.mock("../hooks/useNow", () => ({ useNow: () => Date.parse("2026-11-02T15:00:00Z") }));
// The ⓘ beside the year's heading draws a sheet, which reads the safe area.
jest.mock("react-native-safe-area-context", () => {
  const React = require("react");
  const insets = { top: 0, bottom: 0, left: 0, right: 0 };
  return { useSafeAreaInsets: () => insets, SafeAreaInsetsContext: React.createContext(insets) };
});

const acme = { id: "c1", ticker: "ACME", company_name: "Acme Corp", cik: "0000000001", logo_url: null };
let n = 0;
const trade = (day: string, over: Partial<FeedItem> = {}): FeedItem => ({
  id: `t${++n}`,
  company_id: "c1",
  accession_number: `0001-26-${n}`,
  filing_date: `${day}T21:00:00Z`,
  transaction_date: day,
  reporting_owner_name: "DOE JANE",
  owner_title: "Director",
  transaction_code: "P",
  shares: 1000,
  price_per_share: 100,
  total_value: 100_000,
  is_direct: true,
  post_transaction_shares: 50_000,
  insider_cik: "0000000009",
  is_10b5_1: false,
  is_sell_to_cover: false,
  is_option_sale: false,
  price_suspect: false,
  parser_version: 3,
  signal_direction: 1,
  stake_change_pct: 2,
  company: acme,
  ...over,
});

/** A close every weekday, rising a dollar a day. */
function rising(from: string, to: string): Sparkline {
  const days: string[] = [];
  for (let t = Date.parse(`${from}T12:00:00Z`); t <= Date.parse(`${to}T12:00:00Z`); t += 86_400_000) {
    const d = new Date(t);
    if (d.getUTCDay() !== 0 && d.getUTCDay() !== 6) days.push(d.toISOString().slice(0, 10));
  }
  return { days, closes: days.map((_, i) => 100 + i) };
}

const loaded = (data: FeedItem[]) => ({ data, isPending: false, isPaused: false, isLoadingError: false, isRefetching: false, error: null, refetch: jest.fn() });
const navigate = jest.fn();
const show = (params: { cik?: string; name?: string } = { cik: "0000000009", name: "DOE JANE" }) =>
  render(<InsiderProfileScreen route={{ key: "k", name: "InsiderProfile", params }} navigation={{ navigate } as never} />);

// The stock rises a dollar a session; the S&P 500 is flat, so every measured buy beat it.
const stockLine = rising("2026-01-01", "2026-10-30");
const flat: Sparkline = { days: stockLine.days, closes: stockLine.days.map(() => 500) };
const withPrices = (rows: FeedItem[]) => ({ results: insiderResults(rows, { c1: stockLine }, flat), pending: false, lines: {}, refetch: jest.fn() });

beforeEach(() => {
  navigate.mockClear();
  mockResults.mockImplementation(withPrices);
});

describe("insider profile", () => {
  it("shows who they are, a sentence on their buys, the record so far and every filing", async () => {
    mockTrades.mockReturnValue(loaded([
      trade("2026-10-20"),
      trade("2026-09-01", { transaction_code: "S", signal_direction: 0, is_sell_to_cover: true }),
      trade("2026-08-03"),
      trade("2026-03-02"),
    ]));
    await show();
    expect(screen.getByTestId("insider-name").props.children).toBe("Jane Doe");
    expect(screen.getByLabelText("Director at Acme")).toBeTruthy();
    expect(screen.getByText("Bought three times since March 2026.")).toBeTruthy();
    // The sentence has the count and the month: the headline figures are the money, and say neither again.
    expect(screen.getByLabelText("Bought on the open market: +$300K")).toBeTruthy();
    expect(screen.getByLabelText("Sold on the open market: None")).toBeTruthy();
    expect(screen.queryByLabelText(/^On record since/)).toBeNull();
    expect(screen.getAllByTestId("stat-figure-value")).toHaveLength(2);
    // How many filings are routine is said where the filings are listed, not as a figure.
    expect(screen.getByTestId("insider-routine").props.children).toBe("One of these is routine: an award, an exercise, a gift, or a sale for tax or under a plan.");
    expect(screen.queryByLabelText(/^Routine filings/)).toBeNull();
    // Two buys have a 30-day result: too few to judge, said plainly.
    expect(screen.getByText("Too few buys to judge yet.")).toBeTruthy();
    expect(screen.queryByTestId("record-summary")).toBeNull();
    // Each buy still has its result so far, in words, with the market beside it.
    expect(screen.getAllByText(/^Up [\d.]+% since the buy$/).length).toBe(3);
    expect(screen.getAllByText(" · S&P flat").length).toBe(3);
    // Windows not yet passed say when their result is due, never a zero.
    expect(screen.getByLabelText(/^Bought \$100K of ACME on Oct 20\. Up [\d.]+% since the buy; S&P flat, to Oct 30\. 30-day result in 17 days\. 90-day result in 77 days\./)).toBeTruthy();
    expect(screen.getByText("4 on record")).toBeTruthy();
    expect(screen.getByText("Routine: sold to pay tax on vested shares.")).toBeTruthy();
    // The past year week by week: three weeks of buys, the routine sale not drawn, the sentence for screen readers.
    expect(screen.getByTestId("calendar-summary").props.children).toBe("Bought in three weeks over the past year, and sold in none.");
    expect(screen.getByLabelText("Calendar of the past 52 weeks. Bought in three weeks over the past year, and sold in none.")).toBeTruthy();
    expect(screen.getByTestId("calendar-buy-2026-10-19", { includeHiddenElements: true })).toBeTruthy();
    expect(screen.queryByTestId("calendar-sell-2026-08-31", { includeHiddenElements: true })).toBeNull();
  });

  it("sums up the record from three measured buys, in the longest window that has them", async () => {
    mockTrades.mockReturnValue(loaded([trade("2026-08-03"), trade("2026-07-01"), trade("2026-05-01"), trade("2026-03-02")]));
    await show();
    expect(screen.getByText(/^Beat the market in 3 of 3 buys after 90 days, by \d+% on average\.$/)).toBeTruthy();
    expect(screen.getByLabelText(/^30 days: \+\d+\.\d% against the S&P 500 on average; beat it in 4 of 4\.$/)).toBeTruthy();
    expect(screen.getByLabelText("1 year: no results yet.")).toBeTruthy();
  });

  it("counts a buying spree once", async () => {
    mockTrades.mockReturnValue(loaded([trade("2026-08-05"), trade("2026-08-03")]));
    await show();
    expect(screen.getByText("Bought once, in August 2026.")).toBeTruthy();
    expect(screen.getByText("Aug 3 – Aug 5 · ACME")).toBeTruthy();
  });

  it("opens the company from where they file, a buy in the record, and a filing", async () => {
    mockTrades.mockReturnValue(loaded([trade("2026-08-03")]));
    await show();
    await fireEvent.press(screen.getByTestId("insider-company-ACME"));
    await fireEvent.press(screen.getByTestId("record-row-2026-08-03"));
    await fireEvent.press(screen.getByLabelText(/^ACME, Acme Corp\. /));
    expect(navigate).toHaveBeenCalledTimes(3);
    expect(navigate).toHaveBeenLastCalledWith("CompanyDetail", { companyId: "c1", ticker: "ACME" });
  });

  it("says plainly there is nothing to judge yet for one recent buy", async () => {
    mockTrades.mockReturnValue(loaded([trade("2026-10-20")]));
    await show();
    expect(screen.getByText("Bought once, in October 2026.")).toBeTruthy();
    expect(screen.getByText("Too few buys to judge yet.")).toBeTruthy();
    expect(screen.getByText("It takes three buys with a result to judge a record; none has a 30-day result so far.")).toBeTruthy();
  });

  it("has no track record for someone who never bought on the open market", async () => {
    mockTrades.mockReturnValue(loaded([trade("2026-09-01", { transaction_code: "S", signal_direction: -1 })]));
    mockResults.mockReturnValue({ results: null, pending: false, lines: {}, refetch: jest.fn() });
    await show();
    expect(screen.getByText("Sold once, in September 2026. No open-market buys in the app's records.")).toBeTruthy();
    expect(screen.queryByText("Track record")).toBeNull();
    // One figure: what the sale came to. The sentence has said there were no buys, and nothing is routine.
    expect(screen.getByLabelText("Sold on the open market: −$100K")).toBeTruthy();
    expect(screen.queryByLabelText(/^Bought on the open market/)).toBeNull();
    expect(screen.queryByTestId("insider-routine")).toBeNull();
  });

  it("gives the buys and the sales as two figures, and the start of the record when the sentence does not", async () => {
    mockTrades.mockReturnValue(loaded([
      trade("2026-10-20"),
      trade("2026-09-10", { transaction_code: "S", signal_direction: -1, total_value: 40_000 }),
      trade("2026-08-12", { transaction_code: "S", signal_direction: -1, total_value: 60_000 }),
      trade("2026-02-02", { transaction_code: "A", signal_direction: 0 }),
    ]));
    await show();
    expect(screen.getByText("Bought once, in October 2026.")).toBeTruthy();
    expect(screen.getByLabelText("Bought on the open market: +$100K")).toBeTruthy();
    expect(screen.getByLabelText("Sold in two open-market sales: −$100K")).toBeTruthy();
    // The record starts before the month the sentence names.
    expect(screen.getByLabelText("On record since: Feb 2026")).toBeTruthy();
  });

  it("holds the results back while prices load", async () => {
    const rows = [trade("2026-08-03")];
    mockTrades.mockReturnValue(loaded(rows));
    mockResults.mockReturnValue({ results: insiderResults(rows, {}, undefined), pending: true, lines: {}, refetch: jest.fn() });
    await show();
    expect(screen.getByText("Bought once, in August 2026.")).toBeTruthy();
    expect(screen.getByLabelText("Loading the results")).toBeTruthy();
    expect(screen.queryByText(/since the buy/)).toBeNull();
  });

  it("shows a skeleton while loading", async () => {
    mockTrades.mockReturnValue({ ...loaded([]), data: undefined, isPending: true });
    await show();
    expect(screen.getAllByLabelText("Loading").length).toBeGreaterThan(0);
  });

  it("says so when the records hold nothing for this person", async () => {
    mockTrades.mockReturnValue(loaded([]));
    await show();
    expect(screen.getByText("No trades on record for Jane Doe.")).toBeTruthy();
  });

  it("says it did not load, and retries", async () => {
    const refetch = jest.fn();
    mockTrades.mockReturnValue({ ...loaded([]), data: undefined, isLoadingError: true, error: new ApiError("Internal server error", 500), refetch });
    await show();
    expect(screen.getByText("This didn't load.")).toBeTruthy();
    await fireEvent.press(screen.getByLabelText("Try again"));
    expect(refetch).toHaveBeenCalledTimes(1);
  });

  it("says the phone is offline instead of a skeleton that never ends", async () => {
    mockTrades.mockReturnValue({ ...loaded([]), data: undefined, isPending: true, isPaused: true });
    await show({ cik: "0000000009" });
    expect(screen.getByText("You're offline.")).toBeTruthy();
  });
});

describe("the way to a profile", () => {
  const NOW = Date.parse("2026-11-13T12:00:00Z");

  it("makes the name in a trade row its own link and a screen-reader action, and keeps the row's tap", async () => {
    const onPress = jest.fn();
    const onOpenInsider = jest.fn();
    const t = trade("2026-11-10");
    await render(<TradeCard trade={t} company={acme} now={NOW} chart={null} onPress={onPress} onOpenInsider={onOpenInsider} />);
    await fireEvent.press(screen.getByLabelText("Jane Doe, insider profile"));
    expect(onOpenInsider).toHaveBeenCalledTimes(1);
    expect(onPress).not.toHaveBeenCalled();
    const row = screen.getByLabelText(/^ACME, Acme Corp\. /);
    await fireEvent.press(row);
    expect(onPress).toHaveBeenCalledTimes(1);
    await fireEvent(row, "accessibilityAction", { nativeEvent: { actionName: "insider" } });
    expect(onOpenInsider).toHaveBeenCalledTimes(2);
  });

  it("does the same on a company's own trades", async () => {
    const onOpenInsider = jest.fn();
    await render(<TradeCard trade={trade("2026-11-10")} now={NOW} onPress={jest.fn()} onOpenInsider={onOpenInsider} />);
    await fireEvent.press(screen.getByTestId("trade-insider"));
    expect(onOpenInsider).toHaveBeenCalledTimes(1);
    expect(screen.getByText("Director")).toBeTruthy();
  });

  it("links the name under a single insider's timeline entry", async () => {
    const onOpen = jest.fn();
    const onOpenInsider = jest.fn();
    const entries = buildTimeline({ today: "2026-11-13", trades: [trade("2026-11-10")], earnings: [], report: null });
    await render(<Timeline entries={entries} now={NOW} onOpen={onOpen} onOpenInsider={onOpenInsider} />);
    await fireEvent.press(screen.getByTestId("timeline-person"));
    expect(onOpenInsider).toHaveBeenCalledWith({ cik: "0000000009", name: "DOE JANE" });
    expect(onOpen).not.toHaveBeenCalled();
    expect(screen.getByText("\u00b7 stake up 2%")).toBeTruthy();
  });
});

describe("a shorter insider page", () => {
  it("draws the year's grid only once they traded in three different weeks, its key's note behind the \u24d8", async () => {
    mockTrades.mockReturnValue(loaded([trade("2026-08-05"), trade("2026-08-03")]));
    const view = await show();
    expect(screen.queryByTestId("activity-calendar")).toBeNull();
    await view.unmount();
    mockTrades.mockReturnValue(loaded([trade("2026-10-20"), trade("2026-08-03"), trade("2026-03-02")]));
    await show();
    expect(screen.getByTestId("activity-calendar")).toBeTruthy();
    expect(screen.getByLabelText("About: Past year")).toBeTruthy();
    expect(screen.queryByText(/One square a week/)).toBeNull();
  });

  it("lists eight filings, then \"See all\" opens the rest", async () => {
    const days = Array.from({ length: 12 }, (_, i) => `2026-0${1 + Math.floor(i / 2)}-${i % 2 ? "10" : "20"}`);
    mockTrades.mockReturnValue(loaded(days.map((d) => trade(d, { transaction_code: "S", signal_direction: 0, is_sell_to_cover: true }))));
    await show();
    expect(screen.getAllByText("Routine: sold to pay tax on vested shares.")).toHaveLength(8);
    await fireEvent.press(screen.getByText("See all (12)"));
    expect(screen.getAllByText("Routine: sold to pay tax on vested shares.").length).toBeGreaterThan(8);
    expect(screen.queryByTestId("insider-see-all")).toBeNull();
  });
});
