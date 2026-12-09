/**
 * The Insiders tab's pictures of the fact: the Live trades lead draws the
 * stock's line with the trade marked on it, and the leaderboard is a bar
 * chart, each row against the list's largest.
 */
import { render, screen, within } from "@testing-library/react-native";
import { StyleSheet } from "react-native";
import { markDayOn, TradeLead, tradeLeadWords } from "../components/InsiderLeads";
import { rankDelay } from "../components/RankBar";
import { resetEntrances } from "../components/Rise";
import { fitTabs, TAB_GAP, TAB_GAP_MIN } from "../components/SegmentedControl";
import type { FeedItem, LeaderboardEntry } from "../lib/api";
import type { Sparkline } from "../lib/prices";
import { SignalsScreen } from "../screens/SignalsScreen";

const mockNavigate = jest.fn();
jest.mock("@react-navigation/native", () => ({ useNavigation: () => ({ navigate: mockNavigate }) }));
jest.mock("react-native-safe-area-context", () => {
  const React = require("react");
  const insets = { top: 0, bottom: 0, left: 0, right: 0 };
  return { useSafeAreaInsets: () => insets, SafeAreaInsetsContext: React.createContext(insets) };
});
jest.mock("../components/HeaderActions", () => ({ HeaderActions: () => null }));
jest.mock("../components/BrandRefresh", () => ({
  useBrandRefresh: () => ({ scroll: {} }),
  BrandRefreshView: ({ children }: { children: unknown }) => children,
}));
// The lead's chart is the app's sparkline, drawn on a canvas: what it is given is what is tested.
const mockSparkline = jest.fn();
jest.mock("../components/Charts", () => ({
  Sparkline: (props: unknown) => {
    mockSparkline(props);
    return null;
  },
}));

const mockHero = jest.fn();
jest.mock("../hooks/useBiggestBuys", () => ({ useTodayHero: () => mockHero() }));
const mockSparks = jest.fn();
jest.mock("../hooks/usePrices", () => ({ useSparklines: (ids: string[], points: number) => mockSparks(ids, points) }));
jest.mock("../hooks/useCompany", () => ({ useCompanyTransactions: () => ({ isPending: false, data: [] }) }));
jest.mock("../hooks/useInsider", () => ({ useOpenInsider: () => jest.fn() }));
jest.mock("../hooks/useInsiderFeed", () => ({ useInsiderFeed: () => ({ items: [] }) }));
const mockBoard = jest.fn();
jest.mock("@tanstack/react-query", () => ({ useQuery: () => mockBoard() }));

const upwork = { id: "c1", ticker: "UPWK", company_name: "Upwork Inc.", cik: "0000000001", logo_url: null };
const sale = (over: Partial<FeedItem> = {}): FeedItem =>
  ({
    id: "t1",
    company_id: "c1",
    accession_number: "0001-26-1",
    filing_date: "2026-11-20T21:00:00Z",
    transaction_date: "2026-11-18",
    reporting_owner_name: "BROWN HAYDEN",
    owner_title: "Chief Executive Officer",
    transaction_code: "S",
    shares: 433_840,
    price_per_share: 9.22,
    total_value: 4_000_000,
    is_direct: true,
    post_transaction_shares: 370_000,
    insider_cik: "0000000009",
    is_10b5_1: false,
    is_sell_to_cover: false,
    is_option_sale: false,
    price_suspect: false,
    parser_version: 3,
    signal_direction: -1,
    stake_change_pct: -54,
    company: upwork,
    ...over,
  }) as unknown as FeedItem;

/** A close every weekday from `from` to `to`. */
function closes(from: string, to: string): Sparkline {
  const days: string[] = [];
  for (let t = Date.parse(`${from}T12:00:00Z`); t <= Date.parse(`${to}T12:00:00Z`); t += 86_400_000) {
    const d = new Date(t);
    if (d.getUTCDay() !== 0 && d.getUTCDay() !== 6) days.push(d.toISOString().slice(0, 10));
  }
  return { days, closes: days.map((_, i) => 8 + i * 0.05) };
}
const line = closes("2026-08-24", "2026-11-19");
const NOW = Date.parse("2026-11-21T15:00:00Z");

beforeEach(() => {
  mockSparkline.mockClear();
  mockSparks.mockReset();
  mockHero.mockReturnValue({ hero: null, known: true });
});

describe("where a trade is marked on a line of closes", () => {
  it("is its own day inside the line, the newest close when it is just past it, and nowhere otherwise", () => {
    expect(markDayOn(line, "2026-11-18")).toBe("2026-11-18");
    expect(markDayOn(line, "2026-08-24")).toBe("2026-08-24");
    // Closes are stored a session behind: a trade made the day after the newest close belongs at the line's end.
    expect(markDayOn(line, "2026-11-20")).toBe("2026-11-19");
    // A weekend and a holiday: still the end of the line.
    expect(markDayOn(line, "2026-11-23")).toBe("2026-11-19");
    // Prices that have fallen days behind say nothing about where the trade sits.
    expect(markDayOn(line, "2026-11-24")).toBeNull();
    // Older than the line: a dot at its start would claim a day the trade was not made on.
    expect(markDayOn(line, "2026-08-21")).toBeNull();
    expect(markDayOn(undefined, "2026-11-18")).toBeNull();
    expect(markDayOn({ days: ["2026-11-18"], closes: [9] }, "2026-11-18")).toBeNull();
  });
});

describe("the words around the Live trades lead's chart", () => {
  const input = { owner: "Hayden Brown", kind: "sell" as const, day: "Fri", price: 9.22, stake: "sold 54% of stake" };

  it("leave the day and the price to the dot's caption when the trade is marked", () => {
    expect(tradeLeadWords({ ...input, marked: true })).toEqual({
      byline: "Hayden Brown · sold 54% of stake",
      caption: "Sold Fri at $9.22",
      spoken: "Hayden Brown · sold Fri at $9.22 · sold 54% of stake",
    });
  });

  it("say everything in the byline when there is no mark to carry it", () => {
    expect(tradeLeadWords({ ...input, marked: false }).byline).toBe("Hayden Brown · sold Fri at $9.22 · sold 54% of stake");
    expect(tradeLeadWords({ ...input, kind: "buy", price: 0, stake: null, marked: true })).toEqual({ byline: "Hayden Brown", caption: "Bought Fri", spoken: "Hayden Brown · bought Fri" });
  });
});

describe("the Live trades lead", () => {
  const show = (item: FeedItem) => render(<TradeLead items={[item]} loading={false} now={NOW} onOpen={jest.fn()} />);

  it("draws the stock's three months with the trade a captioned dot, and trims the byline to what the chart cannot show", async () => {
    mockSparks.mockReturnValue({ data: { c1: line }, isLoading: false });
    await show(sale());
    // One read, for the lead's company, at the window Today's story uses.
    expect(mockSparks).toHaveBeenLastCalledWith(["c1"], 63);
    const at = line.days.indexOf("2026-11-18");
    expect(mockSparkline).toHaveBeenLastCalledWith(
      expect.objectContaining({ values: line.closes, markers: [{ index: at, kind: "sell" }], captions: [{ index: at, kind: "sell", label: "Sold Wed at $9.22" }] }),
    );
    expect(screen.getByText(/^Hayden Brown · sold \S+ of\sstake$/)).toBeTruthy();
    expect(screen.queryByText(/at \$9\.22/)).toBeNull();
    // A screen reader still hears the day and the price, and what the chart adds: the move since.
    expect(screen.getByTestId("trade-lead-UPWK").props.accessibilityLabel).toMatch(/^The CEO sold \$4\smillion of Upwork\. Hayden Brown · sold Wed at \$9\.22 · sold \S+ of stake\. The stock is up [\d.]+% since\.$/);
  });

  it("marks a trade made after the newest close at the line's end, in its own words", async () => {
    mockSparks.mockReturnValue({ data: { c1: line }, isLoading: false });
    await show(sale({ transaction_date: "2026-11-20" }));
    const last = line.days.length - 1;
    expect(mockSparkline).toHaveBeenLastCalledWith(expect.objectContaining({ markers: [{ index: last, kind: "sell" }], captions: [{ index: last, kind: "sell", label: "Sold yesterday at $9.22" }] }));
    // Nothing has closed since: no move is claimed.
    expect(screen.getByTestId("trade-lead-UPWK").props.accessibilityLabel).not.toMatch(/since/);
  });

  it("keeps the chart's room while the closes load, with the words already as they will be", async () => {
    mockSparks.mockReturnValue({ data: undefined, isLoading: true });
    await show(sale());
    expect(screen.getByTestId("lead-chart-loading")).toBeTruthy();
    expect(screen.getByText(/^Hayden Brown · sold \S+ of\sstake$/)).toBeTruthy();
    expect(mockSparkline).not.toHaveBeenCalled();
  });

  it("says everything in words when there are no prices", async () => {
    mockSparks.mockReturnValue({ data: {}, isLoading: false });
    await show(sale());
    expect(screen.getByText(/^Hayden Brown · sold Wed at \$9\.22 · sold \S+ of\sstake$/)).toBeTruthy();
    expect(screen.queryByTestId("lead-chart-loading")).toBeNull();
    expect(mockSparkline).not.toHaveBeenCalled();
  });

  it("asks for no prices until the lead is settled", async () => {
    mockHero.mockReturnValue({ hero: null, known: false });
    mockSparks.mockReturnValue({ data: undefined, isLoading: false });
    await show(sale());
    expect(mockSparks).toHaveBeenLastCalledWith([], 63);
    expect(screen.getByLabelText("Loading")).toBeTruthy();
  });
});

describe("the leaderboard", () => {
  const entry = (ticker: string, value: number, over: Partial<LeaderboardEntry> = {}): LeaderboardEntry =>
    ({ company_id: `c-${ticker}`, ticker, company_name: `${ticker} Corp`, logo_url: null, buy_value: value, sell_value: value / 2, buyers: 1, sellers: 2, last_trade_date: "2026-11-02", ...over }) as unknown as LeaderboardEntry;
  const board = [entry("RSG", 900e6), entry("LEN", 450e6), entry("GPI", 90e6), entry("TINY", 1000)];
  const widths = () =>
    screen.getAllByTestId("leader-bar", { includeHiddenElements: true }).map((bar) => {
      const fill = within(bar).getByTestId("magnitude-fill", { includeHiddenElements: true });
      return (StyleSheet.flatten(fill.props.style) as { width: string }).width;
    });

  beforeEach(() => {
    resetEntrances();
    mockBoard.mockReturnValue({ data: board, isPending: false, isPaused: false, isError: false, isRefetching: false, error: null, refetch: jest.fn() });
  });

  it("is a bar chart: every row's dollars against the first row's, along the row's foot", async () => {
    await render(<SignalsScreen />);
    expect(screen.getAllByTestId(/^leader-row-/)).toHaveLength(4);
    expect(widths().map((w) => Math.round(parseFloat(w) * 100) / 100)).toEqual([100, 50, 10, 0]);
    // Decoration: the amount beside each says the figure, and the row's label speaks it.
    expect(screen.queryAllByTestId("leader-bar")).toHaveLength(0);
    expect(screen.getByLabelText("1. RSG, RSG Corp, +$900.0M bought by 1 insider, last Nov 2")).toBeTruthy();
    // A 2pt rule, laid over the hairline under the row.
    const bar = screen.getAllByTestId("leader-bar", { includeHiddenElements: true })[0];
    expect(StyleSheet.flatten(bar.props.style)).toMatchObject({ position: "absolute", bottom: 0, height: 2 });
  });

  it("draws nothing for an empty board", async () => {
    mockBoard.mockReturnValue({ data: [], isPending: false, isPaused: false, isError: false, isRefetching: false, error: null, refetch: jest.fn() });
    await render(<SignalsScreen />);
    expect(screen.queryAllByTestId("leader-bar", { includeHiddenElements: true })).toHaveLength(0);
    expect(screen.getByText("No insider buying to rank.")).toBeTruthy();
  });

  it("starts each bar with its row's own rise, the first nine only", () => {
    expect(rankDelay(1)).toBeGreaterThan(rankDelay(0));
    expect(rankDelay(40)).toBe(rankDelay(9));
    expect(rankDelay(-3)).toBe(0);
  });
});

describe("text tabs on a small phone", () => {
  // The five Insiders tabs as a 390pt phone measures them.
  const five = [47, 25.1, 66.8, 43, 48.7];

  it("stand 24pt apart wherever they fit", () => {
    expect(fitTabs(five, 390 - 48)).toEqual({ gap: TAB_GAP, compact: false });
    expect(fitTabs([60, 70], 300)).toEqual({ gap: TAB_GAP, compact: false });
  });

  it("close up before anything else, so every tab stays in view", () => {
    // 360pt wide: 312pt between the gutters, 230.6pt of words.
    expect(fitTabs(five, 360 - 48)).toEqual({ gap: 20, compact: false });
  });

  it("are set a step smaller on the narrowest phone, rather than hide the last one past the edge", () => {
    const fit = fitTabs(five, 320 - 48);
    expect(fit).toEqual({ gap: 16, compact: true });
    // All five, at the smaller size, with the room between them, inside the gutters.
    const words = five.reduce((sum, w) => sum + w, 0) * (13 / 15);
    expect(words + 4 * (fit as { gap: number }).gap).toBeLessThanOrEqual(320 - 48);
    expect((fit as { gap: number }).gap).toBeGreaterThanOrEqual(TAB_GAP_MIN);
  });

  it("are left to scroll only when nothing else will do", () => {
    // Very large text on the narrowest phone.
    expect(fitTabs(five.map((w) => w * 1.4), 320 - 48)).toBeNull();
    expect(fitTabs([], 272)).toBeNull();
    expect(fitTabs([40], 272)).toBeNull();
    expect(fitTabs(five, 0)).toBeNull();
  });
});
