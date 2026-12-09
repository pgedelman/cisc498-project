import { type AnchorTrade, buyAnchor, indexAt, sinceBuy, snapIndex, spanReading } from "../lib/chartSpan";

const closes = [100, 102, 98, 110, 121];
const days = ["2026-11-02", "2026-11-03", "2026-11-04", "2026-11-05", "2026-11-06"];

const trade = (over: Partial<AnchorTrade> = {}): AnchorTrade => ({
  reporting_owner_name: "DOE JANE",
  owner_title: "Chief Executive Officer",
  signal_direction: 1,
  shares: 1000,
  price_per_share: 99,
  total_value: 99_000,
  ...over,
});

describe("indexAt", () => {
  it("picks the nearest close and stays on the line", () => {
    expect(indexAt(0, 400, 5)).toBe(0);
    expect(indexAt(149, 400, 5)).toBe(1);
    expect(indexAt(151, 400, 5)).toBe(2);
    expect(indexAt(400, 400, 5)).toBe(4);
    expect(indexAt(-30, 400, 5)).toBe(0);
    expect(indexAt(900, 400, 5)).toBe(4);
  });

  it("is 0 when there is no line to read", () => {
    expect(indexAt(50, 0, 5)).toBe(0);
    expect(indexAt(50, 400, 1)).toBe(0);
  });
});

describe("snapIndex", () => {
  it("lands on a trade within reach, and on the nearest close otherwise", () => {
    // Closes sit at x = 0, 100, 200, 300, 400; a trade on index 3.
    expect(snapIndex(288, 400, 5, [3], 14)).toEqual({ index: 3, snapped: true });
    expect(snapIndex(240, 400, 5, [3], 14)).toEqual({ index: 2, snapped: false });
  });

  it("is drawn to a trade even when another close is nearer", () => {
    // 40 closes 10pt apart: x = 153 is nearest to index 15, but the trade on 16 is 7pt away.
    expect(snapIndex(153, 390, 40, [16], 14)).toEqual({ index: 16, snapped: true });
  });

  it("takes the closest of two trades and ignores ones off the line", () => {
    expect(snapIndex(205, 400, 5, [1, 2, 9, -1], 120)).toEqual({ index: 2, snapped: true });
  });

  it("exactly at the edge of reach does not snap", () => {
    expect(snapIndex(314, 400, 5, [3], 14).snapped).toBe(false);
  });
});

describe("spanReading", () => {
  it("reads the change between two points", () => {
    expect(spanReading(closes, days, 1, 4)).toEqual({
      from: 1,
      to: 4,
      fromDay: "2026-11-03",
      toDay: "2026-11-06",
      fromPrice: 102,
      toPrice: 121,
      change: 19,
      percent: 121 / 102 - 1,
      sessions: 3,
    });
  });

  it("orders the points, whichever finger is on which", () => {
    expect(spanReading(closes, days, 4, 1)).toEqual(spanReading(closes, days, 1, 4));
  });

  it("a fall is negative", () => {
    const r = spanReading(closes, days, 1, 2)!;
    expect(r.change).toBe(-4);
    expect(r.percent).toBeCloseTo(-0.0392, 4);
  });

  it("two fingers on the same day read no change", () => {
    const r = spanReading(closes, days, 2, 2)!;
    expect(r.change).toBe(0);
    expect(r.percent).toBe(0);
    expect(r.sessions).toBe(0);
  });

  it("is null off the line, and has no percentage from a close of zero", () => {
    expect(spanReading(closes, days, -1, 3)).toBeNull();
    expect(spanReading(closes, days, 0, 5)).toBeNull();
    expect(spanReading([0, 5], ["2026-11-02", "2026-11-03"], 0, 1)!.percent).toBeNull();
  });
});

describe("buyAnchor", () => {
  it("measures from the price the insider paid", () => {
    expect(buyAnchor([trade()], 100)).toEqual({ owner: "DOE JANE", title: "Chief Executive Officer", buyers: 1, total: 99_000, price: 99, basis: "paid" });
  });

  it("weights the price by shares across the day's buys and names the biggest buyer", () => {
    const a = buyAnchor(
      [trade({ shares: 1000, price_per_share: 98, total_value: 98_000 }), trade({ reporting_owner_name: "ROE RICHARD", owner_title: "Director", shares: 3000, price_per_share: 102, total_value: 306_000 })],
      100,
    )!;
    expect(a.price).toBe(101);
    expect(a.owner).toBe("ROE RICHARD");
    expect(a.buyers).toBe(2);
    expect(a.total).toBe(404_000);
  });

  it("one person's two lots are one buyer", () => {
    expect(buyAnchor([trade(), trade({ price_per_share: 101 })], 100)!.buyers).toBe(1);
  });

  it("falls back to the day's close when the filing has no price or is far from the line", () => {
    expect(buyAnchor([trade({ price_per_share: 0 })], 100)).toMatchObject({ price: 100, basis: "close" });
    // Filed before a 10-for-1 split: the stored closes are split-adjusted, the filing is not.
    expect(buyAnchor([trade({ price_per_share: 1000 })], 100)).toMatchObject({ price: 100, basis: "close" });
    expect(buyAnchor([trade({ price_per_share: 124 })], 100)).toMatchObject({ price: 124, basis: "paid" });
  });

  it("a sale never anchors, nor a routine filing", () => {
    expect(buyAnchor([trade({ signal_direction: -1 })], 100)).toBeNull();
    expect(buyAnchor([trade({ signal_direction: 0 })], 100)).toBeNull();
    expect(buyAnchor([], 100)).toBeNull();
  });

  it("only the buys of a mixed day count", () => {
    const a = buyAnchor([trade({ signal_direction: -1, reporting_owner_name: "SELLER", total_value: 9e6 }), trade()], 100)!;
    expect(a.owner).toBe("DOE JANE");
    expect(a.total).toBe(99_000);
  });
});

describe("sinceBuy", () => {
  it("is the gain from the purchase price to the second point", () => {
    const a = buyAnchor([trade({ price_per_share: 100 })], 100)!;
    expect(sinceBuy(a, 121)).toEqual({ change: 21, percent: 121 / 100 - 1 });
    expect(sinceBuy(a, 90)!.percent).toBeCloseTo(-0.1);
  });

  it("is null without a usable price", () => {
    expect(sinceBuy({ owner: "X", title: null, buyers: 1, total: 0, price: 0, basis: "close" }, 10)).toBeNull();
    expect(sinceBuy(buyAnchor([trade()], 100)!, NaN)).toBeNull();
  });
});
