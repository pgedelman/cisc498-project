import { addDays } from "../lib/dates";
import {
  alignAverages,
  averageReading,
  brokenStep,
  CROSS_LOOKBACK,
  FAST_DAYS,
  movingAverageSeries,
  recentCross,
  simpleMovingAverage,
  SLOW_DAYS,
} from "../lib/movingAverage";

/** Trading days from a Monday, weekends skipped, with the given closes. */
function points(closes: number[], start = "2025-01-06") {
  const out: { day: string; close: number }[] = [];
  let day = start;
  for (const close of closes) {
    while ([0, 6].includes(new Date(`${day}T12:00:00Z`).getUTCDay())) day = addDays(day, 1);
    out.push({ day, close });
    day = addDays(day, 1);
  }
  return out;
}

const range = (n: number, f: (i: number) => number) => Array.from({ length: n }, (_, i) => f(i));

describe("simpleMovingAverage", () => {
  it("is the mean of the last `window` closes, and nothing before there are that many", () => {
    expect(simpleMovingAverage([10, 11, 12, 13, 14], 3)).toEqual([null, null, 11, 12, 13]);
    expect(simpleMovingAverage([10, 20], 3)).toEqual([null, null]);
    expect(simpleMovingAverage([], 50)).toEqual([]);
  });

  it("matches a plain mean over long series (no drift from the running sum)", () => {
    const closes = range(600, (i) => 100 + Math.sin(i / 7) * 20 + i * 0.01);
    const sma = simpleMovingAverage(closes, 200);
    for (const i of [199, 350, 599]) {
      const mean = closes.slice(i - 199, i + 1).reduce((a, b) => a + b, 0) / 200;
      expect(sma[i]).toBeCloseTo(mean, 9);
    }
    expect(sma[198]).toBeNull();
  });

  it("starts again after a gap or a split-sized jump, so no mean mixes two prices", () => {
    // A 2-for-1 split on day 4: a mean across it would be nonsense.
    expect(simpleMovingAverage([100, 100, 100, 100, 50, 50, 50], 3)).toEqual([null, null, 100, 100, null, null, 50]);
    // A missing close (0 or not a number) breaks the run too.
    expect(simpleMovingAverage([10, 10, 0, 10, 10, 10], 3)).toEqual([null, null, null, null, null, 10]);
    expect(simpleMovingAverage([10, 10, Number.NaN, 10, 10, 10], 2)).toEqual([null, 10, null, null, 10, 10]);
  });

  it("knows a split from a big day", () => {
    expect(brokenStep(100, 50)).toBe(true);
    expect(brokenStep(100, 200)).toBe(true);
    expect(brokenStep(100, 60)).toBe(false); // a 40% fall is a terrible day, not a split
    expect(brokenStep(100, 180)).toBe(false);
  });
});

describe("recentCross", () => {
  it("finds a golden cross: the 50-day moving up through the 200-day", () => {
    // 260 days falling, then a sharp rise: the 50-day turns up through the 200-day near the end.
    const closes = [...range(240, (i) => 200 - i * 0.4), ...range(60, (i) => 104 + i * 3)];
    const series = movingAverageSeries(points(closes));
    const cross = recentCross(series, 400);
    expect(cross?.kind).toBe("golden");
    const i = cross!.index;
    expect(series.fast[i]!).toBeGreaterThan(series.slow[i]!);
    expect(series.fast[i - 1]!).toBeLessThanOrEqual(series.slow[i - 1]!);
    expect(cross!.day).toBe(series.days[i]);
  });

  it("finds a death cross, and only the latest of several", () => {
    const closes = [...range(220, (i) => 100 + i * 0.5), ...range(80, (i) => 210 - i * 2.5)];
    const series = movingAverageSeries(points(closes));
    const cross = recentCross(series, 400);
    expect(cross?.kind).toBe("death");
    expect(series.fast[cross!.index]!).toBeLessThan(series.slow[cross!.index]!);
  });

  it("says nothing of a cross older than the lookback", () => {
    const closes = [...range(240, (i) => 200 - i * 0.4), ...range(60, (i) => 104 + i * 3)];
    const series = movingAverageSeries(points(closes));
    const cross = recentCross(series, 400)!;
    const after = series.days.length - 1 - cross.index;
    expect(recentCross(series, after + 1)).toEqual(cross);
    expect(recentCross(series, after)).toBeNull();
  });

  it("does not count touching as crossing, nor the first day both exist", () => {
    const days = ["d1", "d2", "d3", "d4", "d5"];
    expect(recentCross({ days, fast: [null, 5, 5, 6, 7], slow: [null, 4, 5, 5, 5] })).toBeNull();
    // Below, equal, above: one cross, on the day it went above.
    expect(recentCross({ days, fast: [3, 4, 5, 6, 6], slow: [5, 5, 5, 5, 5] })).toEqual({ kind: "golden", day: "d4", index: 3 });
    // A gap in either average: the side after it is not a cross.
    expect(recentCross({ days, fast: [3, 3, null, 7, 7], slow: [5, 5, null, 5, 5] })).toBeNull();
  });
});

describe("averageReading", () => {
  it("reads the latest 50-day and 200-day averages", () => {
    const series = movingAverageSeries(points(range(260, () => 12)));
    const r = averageReading(series)!;
    expect(r.fast).toBeCloseTo(12);
    expect(r.slow).toBeCloseTo(12);
    expect(r.closes).toBe(260);
    expect(r.cross).toBeNull();
  });

  it("with fewer than 200 closes has the 50-day only, and says how many closes there are", () => {
    const r = averageReading(movingAverageSeries(points(range(98, (i) => 10 + i / 10))))!;
    expect(r.fast).not.toBeNull();
    expect(r.slow).toBeNull();
    expect(r.closes).toBe(98);
    expect(r.cross).toBeNull();
  });

  it("is nothing with fewer than 50 closes", () => {
    expect(averageReading(movingAverageSeries(points(range(FAST_DAYS - 1, () => 10))))).toBeNull();
    expect(averageReading(movingAverageSeries([]))).toBeNull();
  });

  it("counts closes since a split, not before it", () => {
    const r = averageReading(movingAverageSeries(points([...range(300, () => 100), ...range(120, () => 50)])))!;
    expect(r.closes).toBe(120);
    expect(r.slow).toBeNull();
    expect(r.fast).toBeCloseTo(50);
  });

  it("uses the windows the card names", () => {
    expect([FAST_DAYS, SLOW_DAYS, CROSS_LOOKBACK]).toEqual([50, 200, 20]);
  });
});

describe("alignAverages", () => {
  it("puts the averages on the chart's own days, from the longer series", () => {
    const series = { days: ["a", "b", "c", "d", "e"], fast: [null, 1, 2, 3, 4], slow: [null, null, 20, 30, 40] };
    expect(alignAverages(series, ["c", "d", "e"])).toEqual({ fast: [2, 3, 4], slow: [20, 30, 40] });
    // A day the series lacks has no average.
    expect(alignAverages(series, ["b", "bb", "e"])).toEqual({ fast: [1, null, 4], slow: [null, null, 40] });
    expect(alignAverages(series, [])).toEqual({ fast: [], slow: [] });
  });
});
