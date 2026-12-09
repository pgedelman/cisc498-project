/** The Key stats card: everything at once when its reads are in, nothing that is missing, four stats two by two, the analysts one row. */
import { fireEvent, render, screen } from "@testing-library/react-native";
import { addDays } from "../lib/dates";
import type { AnalystRatings, KeyMetrics } from "../lib/keyStats";

type Q<T> = { data: T | undefined; isPending: boolean; fetchStatus: "fetching" | "paused" | "idle" };
const ready = <T,>(data: T): Q<T> => ({ data, isPending: false, fetchStatus: "idle" });
const loading = <T,>(): Q<T> => ({ data: undefined, isPending: true, fetchStatus: "fetching" });

const mockState: {
  metrics: Q<KeyMetrics | null>;
  ratings: Q<AnalystRatings | null>;
  closes: Q<{ day: string; close: number }[]>;
  market: Q<{ days: string[]; closes: number[] }>;
  width: number;
} = { metrics: loading(), ratings: loading(), closes: loading(), market: loading(), width: 390 };

jest.mock("react-native-safe-area-context", () => {
  const React = require("react");
  const insets = { top: 0, bottom: 0, left: 0, right: 0 };
  return { useSafeAreaInsets: () => insets, SafeAreaInsetsContext: React.createContext(insets) };
});
jest.mock("../hooks/useKeyStats", () => ({
  ...jest.requireActual("../hooks/useKeyStats"),
  useKeyMetrics: () => mockState.metrics,
  useAnalystRatings: () => mockState.ratings,
}));
jest.mock("../hooks/usePrices", () => ({
  usePriceHistory: () => mockState.closes,
  useMarketLine: () => mockState.market,
}));
jest.mock("react-native/Libraries/Utilities/useWindowDimensions", () => ({
  __esModule: true,
  default: () => ({ width: mockState.width, height: 800, scale: 2, fontScale: 1 }),
}));

import { KeyStats } from "../components/KeyStats";

/** Weekday closes ending on Nov 13, 2026. */
function closes(n: number, f: (i: number) => number) {
  const out: { day: string; close: number }[] = [];
  let day = "2026-11-13";
  for (let i = n - 1; i >= 0; i--) {
    while ([0, 6].includes(new Date(`${day}T12:00:00Z`).getUTCDay())) day = addDays(day, -1);
    out.unshift({ day, close: f(i) });
    day = addDays(day, -1);
  }
  return out;
}

const STWD: KeyMetrics = { high: 18.66, highDay: "2025-12-11", low: 11.09, lowDay: "2026-11-18", pe: 18.0158, eps: 0.62, dividendYield: 9.64824, marketCap: 4_105_976_000 };
const RATINGS: AnalystRatings = { period: "2026-11-01", strongBuy: 3, buy: 9, hold: 3, sell: 0, strongSell: 0 };
const props = { companyId: "c1", ticker: "STWD", marketCap: null, price: 11.61, today: "2026-11-20" };

function allReady(over: Partial<typeof mockState> = {}) {
  const two = closes(510, (i) => 19 - i * 0.014);
  const spy = closes(510, (i) => 560 + i * 0.25);
  Object.assign(mockState, {
    metrics: ready(STWD),
    ratings: ready(RATINGS),
    closes: ready(two),
    market: ready({ days: spy.map((p) => p.day), closes: spy.map((p) => p.close) }),
    width: 390,
    ...over,
  });
}

const textOf = (id: string) => {
  const flat = (n: unknown): string => (typeof n === "string" ? n : Array.isArray(n) ? n.map(flat).join("") : n && typeof n === "object" && "props" in n ? flat((n as { props: { children?: unknown } }).props.children) : "");
  return flat(screen.getByTestId(id).props.children);
};

it("holds a skeleton of its own size while a read is still on its way", async () => {
  Object.assign(mockState, { metrics: loading(), ratings: ready(RATINGS), closes: ready(closes(300, () => 10)), market: ready({ days: [], closes: [] }) });
  await render(<KeyStats {...props} />);
  expect(screen.getByTestId("key-stats-loading")).toBeTruthy();
  expect(screen.queryByTestId("key-stats")).toBeNull();
});

it("does not wait for a read that is paused for a connection or switched off (no key)", async () => {
  allReady({ metrics: { data: undefined, isPending: true, fetchStatus: "paused" }, ratings: { data: undefined, isPending: true, fetchStatus: "idle" } });
  await render(<KeyStats {...props} />);
  expect(screen.getByTestId("key-stats")).toBeTruthy();
  // Without Finnhub: the range from the closes, and it says so; no P/E, dividend or analysts.
  expect(screen.getByText("52-week range, from closing prices")).toBeTruthy();
  expect(screen.queryByTestId("key-stat-pe")).toBeNull();
  expect(screen.queryByTestId("key-stat-dividend")).toBeNull();
  expect(screen.queryByTestId("key-stat-analysts")).toBeNull();
});

it("shows Starwood's stats: the range, the averages, four figures two by two, the analysts' row", async () => {
  allReady();
  await render(<KeyStats {...props} />);
  expect(screen.getByText("52-week range")).toBeTruthy();
  expect(screen.getByTestId("year-range").props.accessibilityLabel).toBe("52-week range: low $11.09 on Nov 18, high $18.66 on Dec 11, 2025; now $11.61, 38% below the high.");
  expect(textOf("year-range-words")).toBe("38% below the high");
  expect(screen.getByTestId("key-stat-averages").props.accessibilityLabel).toMatch(/^Moving averages: 50-day \$[\d.]+, price below; 200-day \$[\d.]+, price below\./);
  // The averages' line has no label of its own: its words say what it is.
  expect(screen.queryByText("Moving averages")).toBeNull();
  // Four stats, in this order, each the figure alone.
  const grid = screen.getByTestId("key-stats-grid");
  const ids = (grid.props.children as { props: { stat: { id: string } } }[]).map((c) => c.props.stat.id);
  expect(ids).toEqual(["cap", "pe", "dividend", "year"]);
  // The placeholder market cap is gone from the database: Finnhub's stands in.
  expect(screen.getByTestId("key-stat-cap").props.accessibilityLabel).toBe("Market cap: $4.1B");
  expect(screen.getByTestId("key-stat-pe").props.accessibilityLabel).toBe("P/E: 18 times earnings.");
  expect(screen.getByText("18×")).toBeTruthy();
  expect(screen.getByTestId("key-stat-dividend").props.accessibilityLabel).toBe("Dividend: 9.6% a year.");
  expect(screen.getByText("9.6%")).toBeTruthy();
  expect(screen.getByText("1 year")).toBeTruthy();
  expect(screen.getByTestId("key-stat-year").props.accessibilityLabel).toMatch(/^1 year: −\d+%; the S&P 500 \+\d+% over the same days\.$/);
  // No sub-captions under the figures.
  expect(screen.queryByText(/per \$1|of profit|Pays|Over the past year|Past 12 months/)).toBeNull();
  expect(screen.getByLabelText("About: Key stats")).toBeTruthy();
  // Never "N/A", never a negative multiple.
  expect(screen.queryByText(/N\/A/)).toBeNull();
});

it("puts the analysts in one quiet row that opens a sheet with the bar and the counts", async () => {
  allReady();
  await render(<KeyStats {...props} />);
  const row = screen.getByTestId("key-stat-analysts");
  expect(row.props.accessibilityRole).toBe("button");
  expect(row.props.accessibilityLabel).toBe("12 of 15 analysts say buy, 3 hold, in November.");
  expect(textOf("key-stat-analysts-text")).toBe("Analysts · 12 of 15 say buy");
  // Closed, the bar, the hold count and the month are not on the card.
  expect(screen.queryByTestId("analysts-split")).toBeNull();
  expect(screen.queryByText("Analysts in November")).toBeNull();
  expect(screen.queryByText(/hold/)).toBeNull();
  await fireEvent.press(row);
  expect(screen.getByText("Analysts in November")).toBeTruthy();
  expect(screen.getByTestId("analysts-split")).toBeTruthy();
  expect(screen.getByTestId("analysts-counts").props.accessibilityLabel).toBe("12 buy, 3 hold, 0 sell");
});

it("says a short cross under the averages and the whole sentence in the ⓘ", async () => {
  // Two years of rise, then a month's sharp fall: the 50-day crossed below the 200-day a week ago.
  const two = closes(510, (i) => (i < 485 ? 10 + i * 0.02 : 19.7 - (i - 485) * 0.6));
  allReady({ closes: ready(two), metrics: ready(null) });
  await render(<KeyStats {...props} price={5.3} />);
  expect(textOf("key-stat-averages-note")).toMatch(/^Death cross Nov \d{1,2}$/);
  // The sentence that used to sit on the card is in the ⓘ now, ahead of what a cross means.
  expect(screen.queryByText(/crossed below/)).toBeNull();
  await fireEvent.press(screen.getByLabelText("About: Key stats"));
  expect(screen.getByText(/^The 50-day crossed below the 200-day .*: a “death cross”\. When the 50-day crosses above/)).toBeTruthy();
});

it("says a loss in words, a dividend of nothing as None, and has no analysts' row without ratings", async () => {
  allReady({ metrics: ready({ ...STWD, pe: null, eps: -2.39, dividendYield: null }), ratings: ready(null) });
  await render(<KeyStats {...props} />);
  expect(screen.getByTestId("key-stat-pe").props.accessibilityLabel).toBe("P/E: none, it lost money over the past year.");
  expect(screen.getByText("Lost money")).toBeTruthy();
  expect(screen.getByTestId("key-stat-dividend").props.accessibilityLabel).toBe("Dividend: none.");
  expect(screen.getByText("None")).toBeTruthy();
  expect(screen.queryByTestId("key-stat-analysts")).toBeNull();
});

it("a recent listing has the 50-day average only, and says why; no past 12 months", async () => {
  allReady({ closes: ready(closes(98, (i) => 80 + i * 0.05)), metrics: ready(null), ratings: ready(null) });
  await render(<KeyStats {...props} ticker="HONA" price={84} />);
  expect(screen.getByTestId("key-stat-averages").props.accessibilityLabel).toMatch(/^Moving averages: 50-day \$[\d.]+, price above\. No 200-day average yet: 98 days of prices$/);
  expect(screen.queryByTestId("key-stat-year")).toBeNull();
  // Without the company's figures nothing is said about a dividend.
  expect(screen.queryByTestId("key-stat-dividend")).toBeNull();
});

it("keeps the database's market cap when it is real", async () => {
  allReady();
  await render(<KeyStats {...props} marketCap={5_200_000_000} />);
  expect(screen.getByTestId("key-stat-cap").props.accessibilityLabel).toBe("Market cap: $5.2B");
});

it("is two by two on a 390pt phone and on a 320pt phone", async () => {
  allReady({ width: 390 });
  const wide = await render(<KeyStats {...props} />);
  const half = [screen.getByTestId("key-stat-pe").props.style].flat();
  expect(half).toEqual(expect.arrayContaining([expect.objectContaining({ width: "50%" })]));
  await wide.unmount();
  allReady({ width: 320 });
  await render(<KeyStats {...props} />);
  const small = [screen.getByTestId("key-stat-pe").props.style].flat();
  expect(small).toEqual(expect.arrayContaining([expect.objectContaining({ width: "50%" })]));
  // The range's words leave the row of prices for a line of their own, so the high is never pushed off the card.
  expect((screen.getByTestId("year-range-words").props.style as object[]).flat()).toEqual(expect.arrayContaining([expect.objectContaining({ marginTop: 4 })]));
});

it("is nothing at all when nothing is known", async () => {
  allReady({ metrics: ready(null), ratings: ready(null), closes: ready([]), market: ready({ days: [], closes: [] }) });
  await render(<KeyStats {...props} price={null} />);
  expect(screen.queryByTestId("key-stats")).toBeNull();
  expect(screen.queryByTestId("key-stats-loading")).toBeNull();
});
