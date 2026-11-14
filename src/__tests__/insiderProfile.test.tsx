import { fireEvent, render, screen } from "@testing-library/react-native";
import { Timeline } from "../components/Timeline";
import { TradeCard } from "../components/TradeCard";
import type { FeedItem } from "../lib/api";
import { ApiError } from "../lib/errors";
import type { Sparkline } from "../lib/prices";
import { buildTimeline } from "../lib/timeline";
import { InsiderProfileScreen } from "../screens/InsiderProfileScreen";

const mockTrades = jest.fn();
const mockLines = jest.fn();
jest.mock("../hooks/useInsider", () => ({
  useInsiderTrades: () => mockTrades(),
  useCompanyLines: () => mockLines(),
  useCompaniesKeyTrades: () => [],
}));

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

beforeEach(() => {
  navigate.mockClear();
  mockLines.mockReturnValue({ lines: { c1: rising("2026-01-01", "2026-10-30") }, pending: false, refetch: jest.fn() });
});

describe("insider profile", () => {
  it("shows who they are, a sentence on their buys, the track record and every filing", async () => {
    mockTrades.mockReturnValue(loaded([
      trade("2026-10-20"),
      trade("2026-09-01", { transaction_code: "S", signal_direction: 0, is_sell_to_cover: true }),
      trade("2026-08-03"),
      trade("2026-03-02"),
    ]));
    await show();
    expect(screen.getByTestId("insider-name").props.children).toBe("Doe Jane");
    expect(screen.getByLabelText("Director at Acme")).toBeTruthy();
    expect(screen.getByText(/Bought three times since March 2026\. The stock was higher a month later after/)).toBeTruthy();
    expect(screen.getByLabelText("Open-market buys: 3 · $300K")).toBeTruthy();
    expect(screen.getByLabelText("Routine filings: 1")).toBeTruthy();
    // Averages only what is known; the newest buy is not yet known, never zero.
    expect(screen.getByLabelText(/^One month later: the stock moved \+\d+\.\d% on average, and was higher after 2 of 2 buys\.$/)).toBeTruthy();
    expect(screen.getByLabelText(/^Six months later: the stock moved \+\d+\.\d% on average, and was higher after 1 of 1 buy\.$/)).toBeTruthy();
    expect(screen.getByLabelText(/^Bought \$100K of ACME on Oct 20, 2026\. One month later: not yet known\. Three months later: not yet known\./)).toBeTruthy();
    expect(screen.getAllByText("not yet").length).toBe(3 + 2 + 0);
    expect(screen.getByText("4 on record")).toBeTruthy();
    expect(screen.getByText("Routine: sold to pay tax on vested shares.")).toBeTruthy();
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

  it("says it is too soon instead of showing a record of nothing", async () => {
    mockTrades.mockReturnValue(loaded([trade("2026-10-20")]));
    await show();
    expect(screen.getByText("Bought once, in October 2026. Too soon to say how it turned out.")).toBeTruthy();
    expect(screen.getByText("Nothing to measure yet.")).toBeTruthy();
    expect(screen.getByText("The first result needs prices up to Nov 20, 2026, a month after the buy.")).toBeTruthy();
    expect(screen.queryByTestId("record-summary")).toBeNull();
  });

  it("has no track record for someone who never bought on the open market", async () => {
    mockTrades.mockReturnValue(loaded([trade("2026-09-01", { transaction_code: "S", signal_direction: -1 })]));
    await show();
    expect(screen.getByText("Sold once, in September 2026. No open-market buys in the app's records.")).toBeTruthy();
    expect(screen.queryByText("Track record")).toBeNull();
  });

  it("holds the outcome back while prices load", async () => {
    mockTrades.mockReturnValue(loaded([trade("2026-08-03")]));
    mockLines.mockReturnValue({ lines: {}, pending: true, refetch: jest.fn() });
    await show();
    expect(screen.getByText("Bought once, in August 2026.")).toBeTruthy();
    expect(screen.getByLabelText("One month later: loading.")).toBeTruthy();
  });

  it("shows a skeleton while loading", async () => {
    mockTrades.mockReturnValue({ ...loaded([]), data: undefined, isPending: true });
    await show();
    expect(screen.getAllByLabelText("Loading").length).toBeGreaterThan(0);
  });

  it("says so when the records hold nothing for this person", async () => {
    mockTrades.mockReturnValue(loaded([]));
    await show();
    expect(screen.getByText("No trades on record for Doe Jane.")).toBeTruthy();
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
    await fireEvent.press(screen.getByLabelText("Doe Jane, insider profile"));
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
