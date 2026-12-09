import type { Sparkline } from "../lib/prices";
import {
  addDays,
  brokenBetween,
  decisions,
  insiderResults,
  isRealBuy,
  judgedWindow,
  moveWords,
  pastBuysLine,
  pastTrades,
  pendingShort,
  pendingWords,
  rankInsiders,
  recordSentence,
  type ResultTrade,
  type ResultWindow,
  soFarWords,
  tooFewWords,
  type WindowTally,
} from "../lib/insiderResults";

/** A close every weekday from `from` to `to`, by a rule. */
function line(from: string, to: string, close: (i: number, day: string) => number): Sparkline {
  const days: string[] = [];
  for (let t = Date.parse(`${from}T12:00:00Z`); t <= Date.parse(`${to}T12:00:00Z`); t += 86_400_000) {
    const d = new Date(t);
    if (d.getUTCDay() !== 0 && d.getUTCDay() !== 6) days.push(d.toISOString().slice(0, 10));
  }
  return { days, closes: days.map((d, i) => close(i, d)) };
}

let n = 0;
const buy = (day: string, over: Partial<ResultTrade> = {}): ResultTrade => ({
  id: `b${++n}`,
  company_id: "c1",
  transaction_date: day,
  total_value: 100_000,
  shares: 1000,
  price_per_share: 100,
  signal_direction: 1,
  transaction_code: "P",
  ...over,
});

// The stock: 100 until Aug 31, 120 from Sep 1, 150 from Nov 1 (2026).
const stock = line("2026-06-01", "2026-11-16", (_, d) => (d < "2026-09-01" ? 100 : d < "2026-11-01" ? 120 : 150));
// The market: 500 until Aug 31, then 510, then 525 from Nov 1.
const spy = line("2024-10-31", "2026-11-16", (_, d) => (d < "2026-09-01" ? 500 : d < "2026-11-01" ? 510 : 525));

const tallyOf = (measured: number, beat: number, averageExcess: number | null): WindowTally => ({ measured, beat, averageExcess, averageMove: averageExcess });
const windows = (w30: WindowTally, w90 = tallyOf(0, 0, null), w365 = tallyOf(0, 0, null)): Record<ResultWindow, WindowTally> => ({ 30: w30, 90: w90, 365: w365 });

describe("what counts as a buy", () => {
  it("is an open-market purchase only", () => {
    expect(isRealBuy(buy("2026-08-03"))).toBe(true);
    expect(isRealBuy(buy("2026-08-03", { signal_direction: 0, transaction_code: "A" }))).toBe(false); // award
    expect(isRealBuy(buy("2026-08-03", { signal_direction: 0, transaction_code: "M" }))).toBe(false); // exercise
    expect(isRealBuy(buy("2026-08-03", { is_10b5_1: true }))).toBe(false); // plan
    expect(isRealBuy(buy("2026-08-03", { price_suspect: true }))).toBe(false);
    expect(isRealBuy(buy("2026-08-03", { signal_direction: -1, transaction_code: "S" }))).toBe(false);
    expect(isRealBuy(buy("2026-08-03", { total_value: 0 }))).toBe(false);
  });
});

describe("decisions", () => {
  it("folds a buying spree into one decision and keeps a later buy apart", () => {
    const d = decisions([
      buy("2026-08-03"),
      buy("2026-08-05"),
      buy("2026-08-10"), // 5 days after the 5th: still the same spree
      buy("2026-08-20"), // 10 days later: a new decision
      buy("2026-08-04", { company_id: "c2" }),
      buy("2026-08-06", { signal_direction: 0, transaction_code: "A" }),
    ]);
    expect(d.map((x) => [x.company_id, x.day, x.lastDay, x.days, x.value])).toEqual([
      ["c1", "2026-08-20", "2026-08-20", 1, 100_000],
      ["c2", "2026-08-04", "2026-08-04", 1, 100_000],
      ["c1", "2026-08-03", "2026-08-10", 3, 300_000],
    ]);
  });

  it("counts lots on one day as one day of a decision", () => {
    const [d] = decisions([buy("2026-08-03"), buy("2026-08-03")]);
    expect(d.days).toBe(1);
    expect(d.trades).toHaveLength(2);
  });
});

describe("results", () => {
  it("measures each window from the paid price against the market over the same days", () => {
    const r = insiderResults([buy("2026-08-03")], { c1: stock }, spy);
    const [row] = r.rows;
    expect(r.latestDay).toBe("2026-11-16");
    expect(row.entry).toMatchObject({ day: "2026-08-03", price: 100, basis: "paid" });
    // 30 days: Sep 2 → 120 vs 100; SPY 510 vs 500.
    expect(row.windows[30]).toMatchObject({ status: "measured", endDay: "2026-09-02" });
    if (row.windows[30].status !== "measured") throw new Error();
    expect(row.windows[30].stock).toBeCloseTo(0.2);
    expect(row.windows[30].market).toBeCloseTo(0.02);
    expect(row.windows[30].excess).toBeCloseTo(0.18);
    // 90 days: Nov 1 is a Sunday → Nov 2 at 150.
    expect(row.windows[90]).toMatchObject({ status: "measured", endDay: "2026-11-02" });
    // A year has not passed: not yet, with the day it is due.
    expect(row.windows[365]).toEqual({ status: "pending", dueDay: "2027-08-03" });
    expect(row.soFar?.stock).toBeCloseTo(0.5);
    expect(row.soFar?.market).toBeCloseTo(0.05);
  });

  it("measures from the day's close when the filed price is far from it (a split since, a typing slip)", () => {
    const r = insiderResults([buy("2026-08-03", { price_per_share: 200 })], { c1: stock }, spy);
    expect(r.rows[0].entry).toMatchObject({ price: 100, basis: "close" });
    const w = r.rows[0].windows[30];
    expect(w.status === "measured" && w.stock).toBeCloseTo(0.2);
  });

  it("uses a filed price within the band (share-weighted across the first day's lots)", () => {
    const r = insiderResults(
      [buy("2026-08-03", { shares: 1000, price_per_share: 96 }), buy("2026-08-03", { shares: 3000, price_per_share: 100 })],
      { c1: stock },
      spy,
    );
    expect(r.rows[0].entry?.price).toBeCloseTo(99);
    expect(r.rows[0].entry?.basis).toBe("paid");
  });

  it("is not yet when the window's day is past the newest close, and never zero or averaged", () => {
    const r = insiderResults([buy("2026-10-20"), buy("2026-08-03")], { c1: stock }, spy);
    expect(r.rows[0].windows[30]).toEqual({ status: "pending", dueDay: "2026-11-19" });
    expect(r.windows[30]).toMatchObject({ measured: 1, beat: 1 });
  });

  it("waits for a stock whose closes run a session or two behind the market", () => {
    const behind = { days: stock.days.slice(0, -2), closes: stock.closes.slice(0, -2) };
    const r = insiderResults([buy("2026-10-15")], { c1: behind }, spy); // 30 days → Nov 14 (Sat)
    expect(r.rows[0].windows[30]).toEqual({ status: "pending", dueDay: "2026-11-14" });
  });

  it("is not measured without prices: none at all, missing closes, or a delisted stock", () => {
    expect(insiderResults([buy("2026-08-03")], {}, spy).rows[0].windows[30]).toEqual({ status: "missing" });
    // A hole in the closes around the window's day.
    const holed = { days: stock.days.filter((d) => d < "2026-08-25" || d > "2026-09-20"), closes: [] as number[] };
    holed.closes = holed.days.map((d) => (d < "2026-09-01" ? 100 : 120));
    expect(insiderResults([buy("2026-08-03")], { c1: holed }, spy).rows[0].windows[30]).toEqual({ status: "missing" });
    // Delisted in August: its last close is long before the window's day.
    const delisted = { days: stock.days.filter((d) => d < "2026-08-15"), closes: [] as number[] };
    delisted.closes = delisted.days.map(() => 100);
    const r = insiderResults([buy("2026-08-03")], { c1: delisted }, spy);
    expect(r.rows[0].windows[30]).toEqual({ status: "missing" });
    expect(r.rows[0].soFar?.endDay).toBe("2026-08-14");
    // Closes that start weeks after the buy cannot measure it.
    expect(insiderResults([buy("2026-05-01")], { c1: stock }, spy).rows[0].entry).toBeNull();
  });

  it("does not measure across a jump the size of a split", () => {
    const split = line("2026-06-01", "2026-11-16", (_, d) => (d < "2026-08-20" ? 100 : 52));
    const r = insiderResults([buy("2026-08-03")], { c1: split }, spy);
    expect(r.rows[0].windows[30]).toEqual({ status: "missing" });
    expect(r.rows[0].soFar).toBeNull();
    expect(brokenBetween([100, 101, 50.5], 0, 2)).toBe(true);
    expect(brokenBetween([100, 70, 75], 0, 2)).toBe(false); // a 30% fall is a real move
  });

  it("still reports the stock when the market's closes are missing", () => {
    const r = insiderResults([buy("2026-08-03")], { c1: stock }, undefined);
    const w = r.rows[0].windows[30];
    expect(w).toMatchObject({ status: "measured", market: null, excess: null });
    // Without the market it beat nothing: not counted.
    expect(r.windows[30].measured).toBe(0);
  });

  it("tallies beats and the average excess per window", () => {
    // Three decisions: Aug 3 (+20% vs +2%), Sep 2 at $120 (flat vs flat), Jul 1 (flat vs flat): one beat.
    const r = insiderResults([buy("2026-08-03"), buy("2026-09-02", { price_per_share: 120 }), buy("2026-07-01")], { c1: stock }, spy);
    expect(r.windows[30].measured).toBe(3);
    expect(r.windows[30].beat).toBe(1);
    expect(r.windows[30].averageExcess).toBeCloseTo(0.18 / 3);
  });
});

describe("words", () => {
  it("says the result so far with the market beside it", () => {
    expect(soFarWords({ stock: 0.183, market: 0.031 })).toEqual({ stock: "Up 18% since the buy", market: "S&P up 3.1%" });
    expect(soFarWords({ stock: -0.042, market: null })).toEqual({ stock: "Down 4.2% since the buy", market: null });
    expect(moveWords(0.0001)).toBe("Flat");
  });

  it("says when a window's result is due", () => {
    expect(pendingWords(90, "2026-12-12", "2026-11-18")).toBe("90-day result in 24 days");
    expect(pendingWords(30, "2026-11-19", "2026-11-18")).toBe("30-day result in 1 day");
    expect(pendingWords(30, "2026-11-17", "2026-11-18")).toBe("30-day result due");
    expect(pendingShort("2026-12-12", "2026-11-18")).toBe("in 24 days");
  });

  it("sums up a record only from three measured buys, in the longest such window", () => {
    expect(recordSentence(windows(tallyOf(2, 2, 0.1)))).toBeNull();
    expect(recordSentence(windows(tallyOf(9, 7, 0.061)))).toBe("Beat the market in 7 of 9 buys after 30 days, by 6.1% on average.");
    expect(recordSentence(windows(tallyOf(9, 7, 0.06), tallyOf(3, 1, -0.12)))).toBe("Beat the market in 1 of 3 buys after 90 days; on average they trailed it by 12%.");
    expect(recordSentence(windows(tallyOf(5, 3, -0.02)))).toBe("Beat the market in 3 of 5 buys after 30 days, but on average they trailed it by 2%.");
    expect(recordSentence(windows(tallyOf(4, 2, 0)))).toBe("Beat the market in 2 of 4 buys after 30 days, matching it on average.");
    expect(judgedWindow(windows(tallyOf(9, 7, 0.06), tallyOf(3, 1, -0.12), tallyOf(3, 3, 0.2)))).toBe(365);
  });

  it("says plainly when there are too few to judge", () => {
    expect(tooFewWords(windows(tallyOf(0, 0, null)), 1)).toBe("Too few buys to judge yet. It takes three buys with a result to judge a record; none has a 30-day result so far.");
    expect(tooFewWords(windows(tallyOf(2, 1, 0.01)), 2)).toBe("Too few buys to judge yet. It takes three buys with a result to judge a record; two have one so far.");
  });

  it("writes the trade's context line only from three measured buys", () => {
    expect(pastBuysLine(windows(tallyOf(9, 7, 0.06)), "CFO")).toBe("This CFO's past buys beat the S&P 500 7 of 9 times after 30 days.");
    expect(pastBuysLine(windows(tallyOf(3, 1, -0.1)), null)).toBe("This insider's past buys beat the S&P 500 1 of 3 times after 30 days.");
    expect(pastBuysLine(windows(tallyOf(2, 2, 0.3)), "CEO")).toBeNull();
    expect(pastBuysLine(windows(tallyOf(4, 3, 0.1)), "Director")).toBe("This director's past buys beat the S&P 500 3 of 4 times after 30 days.");
  });
});

describe("ranking (no screen yet)", () => {
  it("needs three measured decisions and shrinks small samples toward the market", () => {
    const ranked = rankInsiders([
      { key: "two-lucky", windows: windows(tallyOf(0, 0, null), tallyOf(2, 2, 0.5)) },
      { key: "three-lucky", windows: windows(tallyOf(0, 0, null), tallyOf(3, 3, 0.3)) },
      { key: "nine-good", windows: windows(tallyOf(0, 0, null), tallyOf(9, 7, 0.2)) },
      { key: "five-poor", windows: windows(tallyOf(0, 0, null), tallyOf(5, 1, -0.1)) },
    ]);
    expect(ranked.map((r) => r.key)).toEqual(["nine-good", "three-lucky", "five-poor"]);
    expect(ranked[0].shrunkExcess).toBeCloseTo((9 / 15) * 0.2);
    expect(ranked[1].shrunkExcess).toBeCloseTo((3 / 9) * 0.3);
    expect(ranked[0].shrunkHitRate).toBeCloseTo(10 / 15);
  });

  it("ranks in the window asked for and breaks ties by hit rate, then count", () => {
    const ranked = rankInsiders(
      [
        { key: "a", windows: windows(tallyOf(4, 2, 0.1)) },
        { key: "b", windows: windows(tallyOf(4, 3, 0.1)) },
      ],
      30,
    );
    expect(ranked.map((r) => r.key)).toEqual(["b", "a"]);
    expect(rankInsiders([{ key: "a", windows: windows(tallyOf(4, 2, 0.1)) }], 90)).toEqual([]);
  });

  it("adds calendar days", () => {
    expect(addDays("2026-08-03", 30)).toBe("2026-09-02");
    expect(addDays("2026-12-20", 30)).toBe("2027-01-19");
  });
});

describe("a trade's past", () => {
  it("is every earlier buy, less the spree the trade belongs to", () => {
    const rows = [buy("2026-06-01"), buy("2026-07-01"), buy("2026-08-01", { id: "x1" }), buy("2026-08-03", { id: "x2" }), buy("2026-09-01", { id: "later" })];
    const past = pastTrades(rows, rows[3]);
    expect(past.map((t) => t.transaction_date)).toEqual(["2026-06-01", "2026-07-01"]);
    expect(pastTrades(rows, rows[0])).toEqual([]);
  });
});

describe("the company cover's light and the fund ring's words", () => {
  it("takes the tone of the insiders' year", () => {
    const { insiderMood } = require("../lib/mood");
    expect(insiderMood(0, 0)).toEqual({ tone: "neutral", strength: 0, change: null });
    expect(insiderMood(16_700_000, 0)).toMatchObject({ tone: "up", strength: 1 });
    expect(insiderMood(1_000_000, 4_000_000)).toMatchObject({ tone: "down" });
    expect(insiderMood(1_000_000, 4_000_000).strength).toBeCloseTo(0.35 + 0.65 * 0.75);
  });

  it("adds up the top three weights", () => {
    const { topShare } = require("../components/FundRow");
    const h = (weight: number | null) => ({ cusip: String(weight), ticker: null, name: null, weight, value: null, company_id: null, logo_url: null });
    expect(topShare([h(0.22), h(0.17), h(0.1), h(0.05)])).toEqual({ count: 3, share: expect.closeTo(0.49) });
    expect(topShare([h(null)])).toBeNull();
  });
});
