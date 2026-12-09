import {
  analystView,
  averageWords,
  closesRange,
  dividendWords,
  marketCapWords,
  monthWord,
  parseAnalystRatings,
  parseKeyMetrics,
  peReading,
  peWords,
  type Phrase,
  returnWords,
  yearRange,
  yearReturn,
} from "../lib/keyStats";
import { addDays } from "../lib/dates";
import { marketCapFor, PLACEHOLDER_MARKET_CAP } from "../lib/marketCap";
import { survivesJson } from "../lib/queryClient";

const text = (p: Phrase | null | undefined) => (p ? p.map((x) => x.text).join("") : null);
const TODAY = "2026-11-20";

/** Starwood Property Trust as Finnhub answered on Nov 20, 2026 (trimmed). */
const STWD = {
  metric: {
    "52WeekHigh": 18.66,
    "52WeekHighDate": "2025-12-11",
    "52WeekLow": 11.09,
    "52WeekLowDate": "2026-11-18",
    peTTM: 18.0158,
    peBasicExclExtraTTM: 18.0158,
    epsTTM: 0.6246,
    dividendYieldIndicatedAnnual: 9.64824,
    currentDividendYieldTTM: 17.0439,
    marketCapitalization: 4105.976,
    beta: 1.11,
  },
  metricType: "all",
  series: {},
  symbol: "STWD",
};

describe("parseKeyMetrics", () => {
  it("keeps what the card reads, in plain numbers and days the offline cache can hold", () => {
    const m = parseKeyMetrics(STWD)!;
    expect(m).toEqual({
      high: 18.66,
      highDay: "2025-12-11",
      low: 11.09,
      lowDay: "2026-11-18",
      pe: 18.0158,
      eps: 0.6246,
      dividendYield: 9.64824,
      marketCap: 4_105_976_000,
    });
    expect(survivesJson(m)).toBe(true);
    expect(JSON.parse(JSON.stringify(m))).toEqual(m);
  });

  it("uses the indicated yield, not the trailing one that a cut leaves far off", () => {
    // Starwood: 17.0% trailing against 9.6% indicated.
    expect(parseKeyMetrics(STWD)!.dividendYield).toBeCloseTo(9.648, 3);
    expect(parseKeyMetrics({ metric: { currentDividendYieldTTM: 4.2 } })).toBeNull();
  });

  it("has no dividend for a zero, a missing or an impossible yield", () => {
    expect(parseKeyMetrics({ metric: { dividendYieldIndicatedAnnual: 0, peTTM: 10 } })!.dividendYield).toBeNull();
    expect(parseKeyMetrics({ metric: { dividendYieldIndicatedAnnual: null, peTTM: 10 } })!.dividendYield).toBeNull();
    expect(parseKeyMetrics({ metric: { dividendYieldIndicatedAnnual: 640, peTTM: 10 } })!.dividendYield).toBeNull();
    expect(parseKeyMetrics({ metric: { dividendYieldIndicatedAnnual: "9.6", peTTM: 10 } })!.dividendYield).toBeNull();
  });

  it("falls back to the basic P/E, and keeps a negative one (a loss) for the words to say so", () => {
    expect(parseKeyMetrics({ metric: { peBasicExclExtraTTM: 22.5 } })!.pe).toBe(22.5);
    expect(parseKeyMetrics({ metric: { peTTM: 0, peBasicExclExtraTTM: 22.5 } })!.pe).toBe(22.5);
    expect(parseKeyMetrics({ metric: { peTTM: -4.2 } })!.pe).toBe(-4.2);
    // Intel on Nov 20, 2026: no P/E at all, earnings per share below zero.
    expect(parseKeyMetrics({ metric: { epsTTM: -2.3913 } })).toMatchObject({ pe: null, eps: -2.3913 });
  });

  it("drops a 52-week range that cannot be one, and dates that are not days", () => {
    expect(parseKeyMetrics({ metric: { "52WeekHigh": 10, "52WeekLow": 12, peTTM: 5 } })).toMatchObject({ high: null, low: null, highDay: null, lowDay: null });
    expect(parseKeyMetrics({ metric: { "52WeekHigh": 10, "52WeekLow": 0, peTTM: 5 } })).toMatchObject({ high: null, low: null });
    expect(parseKeyMetrics({ metric: { "52WeekHigh": 10, "52WeekLow": 8, "52WeekHighDate": "soon", "52WeekLowDate": "2026-03-30T00:00:00" } })).toMatchObject({
      high: 10,
      highDay: null,
      low: 8,
      lowDay: "2026-03-30",
    });
  });

  it("is null for an answer with nothing in it (an unknown symbol, an error, an empty body)", () => {
    expect(parseKeyMetrics({ metric: {}, metricType: "all", series: {}, symbol: "ZZZZ" })).toBeNull();
    expect(parseKeyMetrics({ error: "You don't have access to this resource." })).toBeNull();
    expect(parseKeyMetrics(null)).toBeNull();
    expect(parseKeyMetrics([])).toBeNull();
    expect(parseKeyMetrics({ metric: [] })).toBeNull();
  });

  it("reads Finnhub's market cap in millions as dollars", () => {
    expect(parseKeyMetrics({ metric: { marketCapitalization: 5083502.5 } })!.marketCap).toBe(5_083_502_500_000);
    expect(parseKeyMetrics({ metric: { marketCapitalization: 0, peTTM: 3 } })!.marketCap).toBeNull();
  });
});

describe("P/E in words", () => {
  const pe = (body: unknown) => peWords(peReading(parseKeyMetrics(body)));

  it("says a positive P/E as the multiple alone, and in words for a screen reader", () => {
    expect(text(pe(STWD)!.value)).toBe("18×");
    expect(pe(STWD)!.spoken).toBe("P/E: 18 times earnings.");
    expect(text(pe({ metric: { peTTM: 8.43 } })!.value)).toBe("8.4×");
    expect(text(pe({ metric: { peTTM: 1240.2 } })!.value)).toBe("Over 1,000×");
    // What a multiple means is the card's ⓘ, never a sub-caption.
    expect(JSON.stringify(pe(STWD))).not.toMatch(/per \$1|profit/);
  });

  it("never shows a negative multiple: a loss is said in words", () => {
    expect(text(pe({ metric: { peTTM: -12.7 } })!.value)).toBe("Lost money");
    expect(pe({ metric: { peTTM: -12.7 } })!.spoken).toBe("P/E: none, it lost money over the past year.");
    expect(text(pe({ metric: { epsTTM: -2.39 } })!.value)).toBe("Lost money");
    expect(JSON.stringify(pe({ metric: { peTTM: -12.7 } }))).not.toMatch(/[-−]\d/);
  });

  it("says nothing when nothing is known", () => {
    expect(pe({ metric: { epsTTM: 1.2 } })).toBeNull();
    expect(peReading(null)).toBeNull();
    expect(peWords(null)).toBeNull();
  });

  it("marks the figures for the mono face", () => {
    expect(pe(STWD)!.value[0]).toEqual({ text: "18×", mono: true });
  });
});

describe("dividendWords", () => {
  it("is the yield alone", () => {
    expect(text(dividendWords(9.64824))).toBe("9.6%");
    expect(text(dividendWords(0.50534))).toBe("0.5%");
    expect(dividendWords(9.64824)![0]).toEqual({ text: "9.6%", mono: true });
  });
  it("says a token dividend is under a tenth of a percent rather than 0.0%", () => {
    // NVIDIA: 0.03%.
    expect(text(dividendWords(0.03349))).toBe("Under 0.1%");
  });
  it("is hidden for no dividend", () => {
    expect(dividendWords(0)).toBeNull();
    expect(dividendWords(null)).toBeNull();
    expect(dividendWords(undefined)).toBeNull();
    expect(dividendWords(Number.NaN)).toBeNull();
  });
});

describe("analyst ratings", () => {
  const AAPL = [
    { buy: 19, hold: 15, period: "2026-11-01", sell: 3, strongBuy: 11, strongSell: 1, symbol: "AAPL" },
    { buy: 20, hold: 14, period: "2026-10-01", sell: 3, strongBuy: 11, strongSell: 1, symbol: "AAPL" },
  ];

  it("reads the latest month, wherever it is in the list", () => {
    expect(parseAnalystRatings(AAPL)).toEqual({ period: "2026-11-01", strongBuy: 11, buy: 19, hold: 15, sell: 3, strongSell: 1 });
    expect(parseAnalystRatings([...AAPL].reverse())!.period).toBe("2026-11-01");
  });

  it("is null with no ratings, or a latest month nobody rated", () => {
    expect(parseAnalystRatings([])).toBeNull();
    expect(parseAnalystRatings({ error: "limit" })).toBeNull();
    expect(parseAnalystRatings([{ period: "2026-11-01", buy: 0, hold: 0, sell: 0, strongBuy: 0, strongSell: 0 }, AAPL[1]])).toBeNull();
    expect(parseAnalystRatings([{ period: "bad", buy: 3 }])).toBeNull();
  });

  it("says how many of them say buy, counting strong buys, with hold and sell under it and the month for the label", () => {
    const v = analystView(parseAnalystRatings(AAPL), TODAY)!;
    expect([v.buy, v.hold, v.sell, v.total]).toEqual([30, 15, 4, 49]);
    expect(text(v.value)).toBe("30 of 49 say buy");
    expect(text(v.note)).toBe("15 hold · 4 sell");
    expect(v.month).toBe("November");
    expect(v.spoken).toBe("30 of 49 analysts say buy, 15 hold, 4 sell, in November.");
  });

  it("leaves out what nobody said, and reads one analyst and no buyers plainly", () => {
    const one = analystView({ period: "2026-11-01", strongBuy: 0, buy: 1, hold: 0, sell: 0, strongSell: 0 }, TODAY)!;
    expect(text(one.value)).toBe("1 of 1 says buy");
    expect(one.note).toBeNull();
    const none = analystView({ period: "2026-11-01", strongBuy: 0, buy: 0, hold: 2, sell: 0, strongSell: 1 }, TODAY)!;
    expect(text(none.value)).toBe("None of 3 say buy");
    expect(text(none.note)).toBe("2 hold · 1 sell");
  });

  it("names the year of an older month, and drops ratings over a year old", () => {
    expect(analystView({ period: "2025-12-01", strongBuy: 1, buy: 1, hold: 0, sell: 0, strongSell: 0 }, TODAY)!.month).toBe("December 2025");
    expect(analystView({ period: "2025-05-01", strongBuy: 1, buy: 1, hold: 0, sell: 0, strongSell: 0 }, TODAY)).toBeNull();
    expect(analystView(null, TODAY)).toBeNull();
    expect(monthWord("2026-03-01", TODAY)).toBe("March");
  });

  it("is never coloured: no tone on any of its words", () => {
    const v = analystView(parseAnalystRatings(AAPL), TODAY)!;
    expect([...v.value, ...(v.note ?? [])].some((p) => "tone" in p)).toBe(false);
  });
});

/** Daily closes from `start`, weekdays only. */
function line(start: string, closes: number[]) {
  const days: string[] = [];
  let day = start;
  for (let i = 0; i < closes.length; i++) {
    while ([0, 6].includes(new Date(`${day}T12:00:00Z`).getUTCDay())) day = addDays(day, 1);
    days.push(day);
    day = addDays(day, 1);
  }
  return { days, closes };
}

describe("the past 12 months against the market", () => {
  // Two years of weekdays from Nov 2024 to Nov 13, 2026.
  const n = 530;
  const stock = line("2024-11-15", Array.from({ length: n }, (_, i) => 20 - (i / n) * 8));
  const spy = line("2024-11-15", Array.from({ length: n }, (_, i) => 500 + i * 0.25));

  it("measures from the close a year before the latest one, and the S&P 500 over the same days", () => {
    const r = yearReturn(stock, spy)!;
    expect(r.to).toBe(stock.days[n - 1]);
    expect(r.from <= addDays(r.to, -365)).toBe(true);
    expect(r.from > addDays(r.to, -372)).toBe(true);
    const i = stock.days.indexOf(r.from);
    expect(r.stock).toBeCloseTo(stock.closes[n - 1] / stock.closes[i] - 1, 10);
    expect(r.market).toBeCloseTo(spy.closes[n - 1] / spy.closes[i] - 1, 10);
  });

  it("writes the move with a true minus in its colour, and the market's under it", () => {
    const w = returnWords({ stock: -0.3716, market: 0.1234, from: "2025-11-13", to: "2026-11-13" })!;
    expect(text(w.value)).toBe("−37%");
    expect(w.value[0]).toMatchObject({ mono: true, tone: "down" });
    expect(text(w.note)).toBe("S&P 500 +12%");
    expect(returnWords({ stock: 0.05, market: null, from: "a", to: "b" })!.note).toBeNull();
    // A small move keeps a decimal, so it is never "+0%".
    expect(text(returnWords({ stock: -0.004, market: 0.0921, from: "a", to: "b" })!.value)).toBe("−0.4%");
    expect(text(returnWords({ stock: -0.004, market: 0.0921, from: "a", to: "b" })!.note)).toBe("S&P 500 +9.2%");
    expect(text(returnWords({ stock: 0.0951, market: null, from: "a", to: "b" })!.value)).toBe("+10%");
    expect(returnWords({ stock: 0.05, market: null, from: "a", to: "b" })!.value[0]).toMatchObject({ tone: "up" });
  });

  it("is nothing for a stock listed less than a year ago", () => {
    expect(yearReturn(line("2026-06-01", Array.from({ length: 120 }, () => 10)), spy)).toBeNull();
  });

  it("is nothing across a split, and the market is null when its closes are missing", () => {
    const split = { days: stock.days, closes: stock.closes.map((c, i) => (i > 400 ? c / 2 : c)) };
    expect(yearReturn(split, spy)).toBeNull();
    expect(yearReturn(stock, null)!.market).toBeNull();
    expect(yearReturn(stock, { days: [], closes: [] })!.market).toBeNull();
    expect(yearReturn(null, spy)).toBeNull();
  });
});

describe("the 52-week range", () => {
  const closes = line("2025-11-17", Array.from({ length: 260 }, (_, i) => 18 - i * 0.025)).days.map((day, i) => ({ day, close: 18 - i * 0.025 }));

  it("uses Finnhub's high and low with their days, and says how far below the high the price is", () => {
    const r = yearRange(parseKeyMetrics(STWD), closes, 11.61, TODAY)!;
    expect(r).toMatchObject({ low: 11.09, high: 18.66, lowDay: "2026-11-18", highDay: "2025-12-11", source: "finnhub", words: "38% below the high" });
    expect(r.at).toBeCloseTo((11.61 - 11.09) / (18.66 - 11.09), 10);
    expect(r.spoken).toBe("52-week range: low $11.09 on Nov 18, high $18.66 on Dec 11, 2025; now $11.61, 38% below the high.");
  });

  it("falls back to the closes, with their days, and says so", () => {
    const r = yearRange(null, closes, null, TODAY)!;
    expect(r.source).toBe("closes");
    expect(r.high).toBe(18);
    expect(r.highDay).toBe(closes[0].day);
    expect(r.low).toBeCloseTo(closes[closes.length - 1].close, 10);
    expect(r.words).toBe("At its low");
    expect(r.spoken).toMatch(/^52-week range, from closing prices: /);
    // Finnhub's figures that cannot be this stock's (a split one side has and the other has not) are not used.
    expect(yearRange({ ...parseKeyMetrics(STWD)!, high: 9, low: 4 }, closes, 11.61, TODAY)!.source).toBe("closes");
  });

  it("says when the price is at or near the high", () => {
    const m = parseKeyMetrics(STWD);
    expect(yearRange(m, null, 18.66, TODAY)!.words).toBe("At its high");
    expect(yearRange(m, null, 18.3, TODAY)!.words).toBe("Near the high");
    expect(yearRange(m, null, 19.2, TODAY)!.at).toBe(1);
  });

  it("reads the closes of the past 365 days only", () => {
    const old = [{ day: "2024-11-20", close: 500 }, ...closes];
    expect(closesRange(old)!.high).toBe(18);
    expect(closesRange([])).toBeNull();
    expect(yearRange(null, null, 12, TODAY)).toBeNull();
  });
});

describe("averageWords", () => {
  it("says where the price is against both averages, with their values", () => {
    const r = { fast: 12.4, slow: 15.1, closes: 500, cross: null };
    const tones = (p: number, rr = r) => averageWords(rr, p, TODAY)!.value.filter((x) => x.mono).map((x) => x.tone);
    expect(text(averageWords(r, 11.61, TODAY)!.value)).toBe("50-day $12.40  ·  200-day $15.10");
    expect(tones(11.61)).toEqual(["down", "down"]);
    expect(tones(16)).toEqual(["up", "up"]);
    expect(tones(13)).toEqual(["up", "down"]);
    expect(tones(15.5, { ...r, fast: 16 })).toEqual(["down", "up"]);
    expect(averageWords(r, 11.61, TODAY)!.note).toBeNull();
  });

  it("names a recent cross in a short line, and in a sentence for the ⓘ and a screen reader", () => {
    const golden = averageWords({ fast: 16, slow: 15.1, closes: 500, cross: { kind: "golden", day: "2026-11-03", index: 490 } }, 17, TODAY)!;
    expect(text(golden.note)).toBe("Golden cross Nov 3");
    expect(golden.cross).toBe("The 50-day crossed above the 200-day on Nov 3: a “golden cross”.");
    const death = averageWords({ fast: 12, slow: 15.1, closes: 500, cross: { kind: "death", day: "2026-11-18", index: 498 } }, 11, TODAY)!;
    expect(text(death.note)).toBe("Death cross Nov 18");
    expect(death.note![1]).toMatchObject({ mono: true });
    expect(death.cross).toBe("The 50-day crossed below the 200-day on Wednesday: a “death cross”.");
    expect(death.spoken).toMatch(/price below\. The 50-day crossed below the 200-day on Wednesday: a “death cross”\.$/);
    expect(averageWords({ fast: 12.4, slow: 15.1, closes: 500, cross: null }, 11.61, TODAY)!.cross).toBeNull();
  });

  it("with fewer than 200 closes has the 50-day only, and says why", () => {
    const w = averageWords({ fast: 81.2, slow: null, closes: 98, cross: null }, 84, TODAY)!;
    expect(text(w.value)).toBe("50-day $81.20");
    expect(text(w.note)).toBe("No 200-day average yet: 98 days of prices");
  });

  it("is nothing without a 50-day average or a price", () => {
    expect(averageWords(null, 10, TODAY)).toBeNull();
    expect(averageWords({ fast: null, slow: null, closes: 20, cross: null }, 10, TODAY)).toBeNull();
    expect(averageWords({ fast: 10, slow: 10, closes: 300, cross: null }, null, TODAY)).toBeNull();
  });
});

describe("market cap on the company page", () => {
  it("prefers the database's value when it is real", () => {
    expect(marketCapFor(347_884_409_013, "2026-11-16T23:40:59Z", 350_000_000_000)).toBe(347_884_409_013);
  });

  it("uses Finnhub's when the database holds the placeholder or nothing", () => {
    // Comcast on the live backend: the $1B default, never refreshed.
    expect(marketCapFor(PLACEHOLDER_MARKET_CAP, null, 106_336_000_000)).toBe(106_336_000_000);
    expect(marketCapFor(PLACEHOLDER_MARKET_CAP, undefined, 106_336_000_000)).toBe(106_336_000_000);
    expect(marketCapFor(null, undefined, parseKeyMetrics(STWD)!.marketCap)).toBe(4_105_976_000);
  });

  it("is nothing when neither is known", () => {
    expect(marketCapFor(PLACEHOLDER_MARKET_CAP, null, null)).toBeNull();
    expect(marketCapFor(null, undefined, 0)).toBeNull();
    expect(marketCapFor(null, undefined, Number.NaN)).toBeNull();
    expect(marketCapWords(null)).toBeNull();
    expect(text(marketCapWords(4_105_976_000))).toBe("$4.1B");
  });
});
