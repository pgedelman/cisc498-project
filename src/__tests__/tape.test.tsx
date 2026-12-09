import { act, render, renderHook } from "@testing-library/react-native";
import { FinnhubSocket } from "../lib/finnhub";
import { nyInstant, nyOffsetHours, nyTime } from "../lib/marketClock";
import { buildTape, freshPrices, TAPE_MAX, tapeCompanies, tapeQuote, tapeSummary } from "../lib/tape";

const mockSubscribe = jest.fn();
jest.mock("../config/env", () => ({ ...jest.requireActual("../config/env"), hasFinnhubKey: true }));
jest.mock("../lib/finnhub", () => ({
  ...jest.requireActual("../lib/finnhub"),
  finnhubSocket: { subscribe: (...args: unknown[]) => mockSubscribe(...args) },
  // Quotes are covered in quoted.test.ts; here they never arrive, so the tape reads stored closes and the stream.
  fetchQuote: () => new Promise(() => {}),
}));
jest.mock("@react-navigation/native", () => ({ ...jest.requireActual("@react-navigation/native"), useIsFocused: () => true }));

const company = (ticker: string, id = `id-${ticker}`) => ({ id, ticker, name: `${ticker} Inc` });

describe("New York time", () => {
  it("follows US daylight saving", () => {
    expect(nyOffsetHours(Date.UTC(2026, 0, 15, 12))).toBe(5);
    expect(nyOffsetHours(Date.UTC(2026, 6, 15, 12))).toBe(4);
    // 2026: clocks go forward on March 8 and back on November 1, at 2:00 local.
    expect(nyOffsetHours(Date.UTC(2026, 2, 8, 6, 59))).toBe(5);
    expect(nyOffsetHours(Date.UTC(2026, 2, 8, 7, 0))).toBe(4);
    expect(nyOffsetHours(Date.UTC(2026, 10, 1, 5, 59))).toBe(4);
    expect(nyOffsetHours(Date.UTC(2026, 10, 1, 6, 0))).toBe(5);
  });

  it("gives the New York day, weekday and minutes", () => {
    // 01:30 UTC on Saturday is still Friday evening in New York.
    expect(nyTime(Date.UTC(2026, 10, 14, 1, 30))).toMatchObject({ day: "2026-11-13", weekday: 5, minutes: 20 * 60 + 30 });
    expect(nyTime(Date.UTC(2026, 6, 1, 13, 30))).toMatchObject({ day: "2026-07-01", weekday: 3, minutes: 9 * 60 + 30 });
  });

  it("turns a New York wall-clock time back into an instant", () => {
    expect(nyInstant("2026-07-01", 9 * 60 + 30)).toBe(Date.UTC(2026, 6, 1, 13, 30));
    expect(nyInstant("2026-12-01", 16 * 60)).toBe(Date.UTC(2026, 11, 1, 21, 0));
  });
});

describe("what the tape carries", () => {
  it("puts the watchlist first, then the largest, without repeats", () => {
    const list = tapeCompanies([company("KO"), company("NVDA")], [company("AAPL"), company("NVDA"), company("MSFT")]);
    expect(list.map((c) => c.ticker)).toEqual(["KO", "NVDA", "AAPL", "MSFT"]);
  });

  it("never carries more than its cap, indexes included", () => {
    const many = Array.from({ length: 40 }, (_, i) => company(`T${i}`));
    const companies = tapeCompanies(many.slice(0, 20), many.slice(20));
    expect(companies).toHaveLength(TAPE_MAX - 3);
    const line = { closes: [10, 11] };
    const items = buildTape({
      markets: { SPY: line, QQQ: line, DIA: line },
      companies,
      lines: Object.fromEntries(companies.map((c) => [c.id, line])),
      today: "2026-11-13",
    });
    expect(items).toHaveLength(TAPE_MAX);
    expect(items.slice(0, 3).map((i) => i.label)).toEqual(["S&P", "Nasdaq", "Dow"]);
    // Twelve watched companies at most, then the largest.
    expect(items[3 + 12].label).toBe("T20");
  });

  it("shows an index's move but never the fund's price as if it were the index", () => {
    const [spy] = buildTape({ markets: { SPY: { closes: [600, 606] } }, companies: [], lines: {}, today: "2026-11-13" });
    expect(spy).toMatchObject({ kind: "index", label: "S&P", price: null, live: false });
    expect(spy.change).toBeCloseTo(0.01);
  });

  it("leaves out a company with no price and an index with one close", () => {
    const items = buildTape({ markets: { SPY: { closes: [600] } }, companies: [company("KO"), company("NVDA")], lines: { "id-KO": { closes: [70, 71] } }, today: "2026-11-13" });
    expect(items.map((i) => i.label)).toEqual(["KO"]);
  });
});

describe("the price on the tape", () => {
  const line = { closes: [100, 102, 104], days: ["2026-11-10", "2026-11-11", "2026-11-12"] };

  it("falls back to the last close and the day's move", () => {
    const quote = tapeQuote(line, undefined, "2026-11-13");
    expect(quote).toMatchObject({ price: 104, live: false });
    expect(quote?.change).toBeCloseTo(104 / 102 - 1);
  });

  it("measures a live trade against the last close", () => {
    const quote = tapeQuote(line, 106.08, "2026-11-13");
    expect(quote).toMatchObject({ price: 106.08, live: true });
    expect(quote?.change).toBeCloseTo(0.02);
  });

  it("does not take today's stored close for yesterday's", () => {
    // After the close the backend may already hold today's price: the move is still against the day before.
    const quote = tapeQuote(line, 103, "2026-11-12");
    expect(quote?.change).toBeCloseTo(103 / 102 - 1);
    const market = tapeQuote({ closes: [600, 606], lastDay: "2026-11-12" }, 609, "2026-11-12");
    expect(market?.change).toBeCloseTo(609 / 600 - 1);
  });

  it("is null when there is nothing to show", () => {
    expect(tapeQuote(undefined, undefined, "2026-11-13")).toBeNull();
    expect(tapeQuote({ closes: [] }, undefined, "2026-11-13")).toBeNull();
    expect(tapeQuote({ closes: [50] }, undefined, "2026-11-13")).toEqual({ price: 50, change: null, live: false });
  });

  it("drops streamed trades that are no longer recent", () => {
    const now = 1_000_000_000;
    expect(freshPrices({ KO: { price: 70, at: now - 60_000 }, NVDA: { price: 190, at: now - 20 * 60_000 } }, now)).toEqual({ KO: 70 });
  });

  it("uses live prices by ticker when building the tape", () => {
    const [ko] = buildTape({ markets: {}, companies: [company("KO")], lines: { "id-KO": { closes: [70, 70] } }, live: { KO: 71.4 }, today: "2026-11-13" });
    expect(ko).toMatchObject({ price: 71.4, live: true });
    expect(ko.change).toBeCloseTo(0.02);
  });
});

it("sums the tape in one sentence for screen readers", () => {
  const items = buildTape({
    markets: { SPY: { closes: [100, 99.46] } },
    companies: [company("KO"), company("AAPL")],
    lines: { "id-KO": { closes: [100, 101] }, "id-AAPL": { closes: [100, 98] } },
    today: "2026-11-13",
  });
  expect(tapeSummary(items, ["id-KO"])).toBe("Markets: S&P down 0.54%. Your watchlist: KO up 1.00%. Largest companies: AAPL down 2.00%.");
  expect(tapeSummary([])).toBe("");
});

it("words the day a company reports", () => {
  const { reportDayLabel } = require("../lib/earnings");
  expect(reportDayLabel("2026-11-13", "2026-11-13")).toEqual({ short: "Today", long: "today" });
  expect(reportDayLabel("2026-11-14", "2026-11-13")).toEqual({ short: "Tomorrow", long: "tomorrow" });
  expect(reportDayLabel("2026-11-16", "2026-11-13")).toEqual({ short: "Mon", long: "on Monday" });
  // A week out the weekday would be ambiguous: the date instead.
  expect(reportDayLabel("2026-11-20", "2026-11-13").short).toBe("Nov 20");
  // Across a month end.
  expect(reportDayLabel("2026-12-01", "2026-11-30").short).toBe("Tomorrow");
});

it("carries each company's logo on the tape", () => {
  const [ko] = buildTape({ markets: {}, companies: [{ ...company("KO"), logoUrl: "https://example.com/ko.png" }], lines: { "id-KO": { closes: [70, 71] } }, today: "2026-11-13" });
  expect(ko.logoUrl).toBe("https://example.com/ko.png");
});

it("says what the prices are when they are not live", () => {
  const { tapeTag } = require("../lib/tape");
  const closed = { phase: "closed" as const, lastSession: "2026-11-13" };
  const items = buildTape({ markets: {}, companies: [company("KO")], lines: { "id-KO": { closes: [70, 71] } }, today: "2026-11-14" });
  expect(tapeTag(items, closed, "2026-11-13")).toBe("At close");
  expect(tapeTag(items, { phase: "after", lastSession: "2026-11-13" }, "2026-11-13")).toBe("At close");
  // The market trades but nothing is streaming: these are yesterday's closes.
  expect(tapeTag(items, { phase: "open", lastSession: "2026-11-12" }, "2026-11-12")).toBe("Last close");
  // Closes older than the last finished session carry their day.
  expect(tapeTag(items, closed, "2026-10-28")).toBe("Close of Oct 28");
  expect(tapeTag(items, closed, null)).toBe("At close");
  // Live prices need no tag, and an empty tape has none.
  const live = buildTape({ markets: {}, companies: [company("KO")], lines: { "id-KO": { closes: [70, 71] } }, live: { KO: 72 }, today: "2026-11-13" });
  expect(tapeTag(live, { phase: "open", lastSession: "2026-11-12" }, "2026-11-12")).toBeNull();
  expect(tapeTag([], closed, "2026-11-13")).toBeNull();
});

it("shows the market's state in one labelled line", async () => {
  const { MarketLine } = require("../components/MarketLine");
  jest.useFakeTimers().setSystemTime(nyInstant("2026-11-14", 11 * 60));
  const view = await render(<MarketLine />);
  expect(view.getByText("Market closed, opens Mon 9:30 AM ET")).toBeTruthy();
  expect(view.getByLabelText("The market is closed. It opens Monday at 9:30 AM Eastern.")).toBeTruthy();
  view.unmount();
  jest.useRealTimers();
});

it("refuses a subscription past the plan's symbol limit", () => {
  const sent: string[] = [];
  const socket = new FinnhubSocket({
    apiKey: "k",
    maxSymbols: 2,
    createSocket: () => ({ readyState: 1, send: (d: string) => sent.push(d), close: () => {}, onopen: null, onmessage: null, onerror: null, onclose: null }),
  });
  socket.subscribe("AAPL", () => {});
  const offMsft = socket.subscribe("MSFT", () => {});
  const got: number[] = [];
  socket.subscribe("NVDA", (t) => got.push(t.price));
  // A second listener on a symbol already streamed is still allowed.
  socket.subscribe("AAPL", () => {});
  expect(sent.filter((m) => m.includes("NVDA"))).toHaveLength(0);
  // Once a symbol is released there is room again.
  offMsft();
  socket.subscribe("NVDA", () => {});
  expect(sent.filter((m) => m.includes('"subscribe"') && m.includes("NVDA"))).toHaveLength(1);
});

describe("streamed prices", () => {
  beforeEach(() => {
    jest.useFakeTimers();
    mockSubscribe.mockReset();
  });
  afterEach(() => jest.useRealTimers());

  it("subscribes only while active and batches trades into one update", async () => {
    const { useStreamedPrices } = require("../hooks/useTape");
    const listeners: Record<string, (t: { price: number; timestamp: number }) => void> = {};
    const off = jest.fn();
    mockSubscribe.mockImplementation((ticker: string, listener: (t: { price: number; timestamp: number }) => void) => {
      listeners[ticker] = listener;
      return off;
    });
    const hook = await renderHook(({ active }: { active: boolean }) => useStreamedPrices(["KO", "NVDA"], active), { initialProps: { active: false } });
    expect(mockSubscribe).not.toHaveBeenCalled();

    await hook.rerender({ active: true });
    expect(mockSubscribe).toHaveBeenCalledTimes(2);
    await act(async () => {
      listeners.KO({ price: 70.1, timestamp: 1 });
      listeners.KO({ price: 70.2, timestamp: 2 });
      listeners.NVDA({ price: 190, timestamp: 3 });
    });
    // Nothing reaches the screen until the batch is flushed.
    expect(hook.result.current).toEqual({});
    await act(async () => {
      jest.advanceTimersByTime(2000);
    });
    expect(hook.result.current).toEqual({ KO: { price: 70.2, at: 2 }, NVDA: { price: 190, at: 3 } });

    // Leaving Today releases every symbol.
    await hook.rerender({ active: false });
    expect(off).toHaveBeenCalledTimes(2);
  });
});

describe("TickerTape", () => {
  const { TickerTape } = require("../components/TickerTape");
  // Gesture Handler 3 requires every GestureDetector to sit under a GestureHandlerRootView, as App.tsx provides.
  const { GestureHandlerRootView } = require("react-native-gesture-handler");
  const wrapper = GestureHandlerRootView;
  const items = buildTape({
    markets: { SPY: { closes: [100, 99.46] } },
    companies: [company("KO")],
    lines: { "id-KO": { closes: [100, 101] } },
    today: "2026-11-13",
  });

  it("is one labelled element with the quotes inside", async () => {
    const view = await render(<TickerTape items={items} loading={false} summary="Markets: S&P down 0.54%." active onOpen={() => {}} />, { wrapper });
    expect(view.getByLabelText("Markets: S&P down 0.54%.")).toBeTruthy();
    expect(view.getAllByText("KO", { includeHiddenElements: true }).length).toBeGreaterThan(0);
    expect(view.getAllByText("−0.54%", { includeHiddenElements: true }).length).toBeGreaterThan(0);
    expect(view.getAllByText("101.00", { includeHiddenElements: true }).length).toBeGreaterThan(0);
  });

  it("shows a skeleton while loading and nothing when nothing loaded", async () => {
    const loading = await render(<TickerTape items={[]} loading summary="" active onOpen={() => {}} />);
    expect(loading.getByLabelText("Loading prices")).toBeTruthy();
    const empty = await render(<TickerTape items={[]} loading={false} summary="" active onOpen={() => {}} />);
    expect(empty.toJSON()).toBeNull();
  });
});
