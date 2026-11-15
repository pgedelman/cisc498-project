import { alphaHex, blend, FADE_STOPS, heightAt, morphPair, polyline, rgb, sharedPositions } from "../lib/chartMorph";

describe("the chart's line as geometry", () => {
  it("puts the highest close at the top margin and the lowest at the bottom", () => {
    const line = polyline([10, 20, 15], 100, 10);
    expect(line.ps).toEqual([0, 0.5, 1]);
    expect(line.ys).toEqual([90, 10, 50]);
  });

  it("draws a flat series as a level line", () => {
    const line = polyline([5, 5, 5], 100, 10);
    expect(new Set(line.ys).size).toBe(1);
  });

  it("reads the height anywhere along the line", () => {
    const line = { ps: [0, 0.5, 1], ys: [0, 100, 50] };
    expect(heightAt(line, 0.25)).toBe(50);
    expect(heightAt(line, 0.75)).toBe(75);
    expect(heightAt(line, -1)).toBe(0);
    expect(heightAt(line, 2)).toBe(50);
  });
});

describe("one range bending into another", () => {
  const week = polyline([1, 3, 2, 5, 4], 200, 20);
  const quarter = polyline(Array.from({ length: 64 }, (_, i) => 50 + Math.sin(i / 5) * 10 + i / 8), 200, 20);

  it("cuts both lines wherever either has a point, once", () => {
    expect(sharedPositions([0, 0.5, 1], [0, 0.25, 0.5, 0.75, 1])).toEqual([0, 0.25, 0.5, 0.75, 1]);
    expect(sharedPositions([0, 1 / 3, 2 / 3, 1], [0, 0.5, 1])).toEqual([0, 1 / 3, 0.5, 2 / 3, 1]);
  });

  it("starts exactly on the old line and ends exactly on the new one", () => {
    const pair = morphPair(week, quarter);
    const start = blend(pair, 0);
    const end = blend(pair, 1);
    week.ps.forEach((p, i) => expect(heightAt(start, p)).toBeCloseTo(week.ys[i], 6));
    quarter.ps.forEach((p, i) => expect(heightAt(end, p)).toBeCloseTo(quarter.ys[i], 6));
    // Between the old line's points the cut line still lies on its straight segments.
    expect(heightAt(start, 0.125)).toBeCloseTo((week.ys[0] + week.ys[1]) / 2, 6);
  });

  it("is halfway between the two at the midpoint, and never leaves the range", () => {
    const pair = morphPair(week, quarter);
    const mid = blend(pair, 0.5);
    mid.ys.forEach((y, i) => expect(y).toBeCloseTo((pair.from[i] + pair.to[i]) / 2, 6));
    expect(blend(pair, -3).ys).toEqual(blend(pair, 0).ys);
    expect(blend(pair, 7).ys).toEqual(blend(pair, 1).ys);
  });

  it("can pick up from a morph that was interrupted", () => {
    const first = morphPair(week, quarter);
    const halfway = blend(first, 0.4);
    const year = polyline(Array.from({ length: 252 }, (_, i) => 100 - i / 4 + Math.cos(i / 9) * 6), 200, 20);
    const second = morphPair(halfway, year);
    halfway.ps.forEach((p, i) => expect(heightAt(blend(second, 0), p)).toBeCloseTo(halfway.ys[i], 6));
    expect(second.ps.length).toBeLessThanOrEqual(halfway.ps.length + year.ps.length);
  });
});

describe("the wash under a line", () => {
  it("is strongest at the line and gone at the bottom, falling all the way", () => {
    expect(FADE_STOPS[0]).toEqual({ at: 0, alpha: 1 });
    expect(FADE_STOPS[FADE_STOPS.length - 1]).toEqual({ at: 1, alpha: 0 });
    for (let i = 1; i < FADE_STOPS.length; i++) {
      expect(FADE_STOPS[i].at).toBeGreaterThan(FADE_STOPS[i - 1].at);
      expect(FADE_STOPS[i].alpha).toBeLessThan(FADE_STOPS[i - 1].alpha);
    }
  });

  it("reads hex colours and writes hex alpha", () => {
    expect(rgb("#FF8000")).toEqual([1, 128 / 255, 0]);
    expect(rgb("tomato")).toEqual([0.5, 0.5, 0.5]);
    expect(alphaHex(0)).toBe("00");
    expect(alphaHex(1)).toBe("ff");
    expect(alphaHex(0.2)).toBe("33");
  });
});
