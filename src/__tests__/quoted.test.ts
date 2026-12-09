import { withQuote, withQuotes } from "../lib/quoted";
import { dayChange } from "../lib/prices";
import { buildTape, tapeQuote, tapeTag } from "../lib/tape";

// Friday Nov 13, 2026, 4:00 PM in New York.
const FRIDAY_CLOSE = Date.UTC(2026, 10, 13, 21, 0) / 1000;
const NOW = Date.UTC(2026, 10, 14, 15, 0);

describe("withQuote", () => {
  it("adds the previous close and the quote after a line that stopped days ago", () => {
    const line = { days: ["2026-10-29", "2026-10-30"], closes: [167.43, 157.91] };
    const out = withQuote(line, { current: 162.85, previousClose: 166.19, timestamp: FRIDAY_CLOSE }, NOW)!;
    expect(out.days).toEqual(["2026-10-29", "2026-10-30", "2026-11-12", "2026-11-13"]);
    expect(out.closes.slice(-2)).toEqual([166.19, 162.85]);
    expect(dayChange(out.closes)).toBeCloseTo(162.85 / 166.19 - 1, 6);
    // The stored line is left alone.
    expect(line.closes).toHaveLength(2);
  });

  it("adds only the quote when the line already has the session before", () => {
    const out = withQuote({ days: ["2026-11-11", "2026-11-12"], closes: [100, 102] }, { current: 103, previousClose: 102, timestamp: FRIDAY_CLOSE }, NOW)!;
    expect(out.days).toEqual(["2026-11-11", "2026-11-12", "2026-11-13"]);
    expect(out.closes).toEqual([100, 102, 103]);
  });

  it("replaces the close of the quote's own day", () => {
    const out = withQuote({ days: ["2026-11-12", "2026-11-13"], closes: [102, 103] }, { current: 103.4, previousClose: 102, timestamp: FRIDAY_CLOSE }, NOW)!;
    expect(out.days).toEqual(["2026-11-12", "2026-11-13"]);
    expect(out.closes).toEqual([102, 103.4]);
  });

  it("keeps the line when there is no usable quote, or the line is newer", () => {
    const line = { days: ["2026-11-13"], closes: [50] };
    expect(withQuote(line, undefined, NOW)).toBe(line);
    expect(withQuote(line, { current: 0, previousClose: 49, timestamp: FRIDAY_CLOSE }, NOW)).toBe(line);
    const newer = { days: ["2026-11-16"], closes: [51] };
    expect(withQuote(newer, { current: 50, previousClose: 49, timestamp: FRIDAY_CLOSE }, NOW)).toBe(newer);
  });

  it("makes a line for a company that has a quote and nothing stored", () => {
    const out = withQuotes(undefined, [{ id: "a", ticker: "KO" }, { id: "b", ticker: "PEP" }], { KO: { current: 71, previousClose: 70, timestamp: FRIDAY_CLOSE } }, NOW)!;
    expect(out.a).toEqual({ days: ["2026-11-12", "2026-11-13"], closes: [70, 71] });
    expect(out.b).toBeUndefined();
    expect(withQuotes(undefined, [], {}, NOW)).toBeUndefined();
  });
});

describe("the tape with quotes", () => {
  const stale = { closes: [150, 157.91], days: ["2026-10-29", "2026-10-30"] };

  it("shows the quote and its own day's move over old stored closes", () => {
    const q = tapeQuote(stale, undefined, "2026-11-14", { current: 162.85, previousClose: 166.19 })!;
    expect(q).toEqual({ price: 162.85, change: 162.85 / 166.19 - 1, live: false, quoted: true });
  });

  it("measures a streamed trade against the quote's previous close", () => {
    const q = tapeQuote(stale, 168, "2026-11-16", { current: 162.85, previousClose: 166.19 })!;
    expect(q.live).toBe(true);
    expect(q.change).toBeCloseTo(168 / 166.19 - 1, 6);
  });

  it("falls back to the percent the provider gives, and to stored closes without a quote", () => {
    expect(tapeQuote(undefined, undefined, "2026-11-14", { current: 10, previousClose: null, percentChange: -2 })!.change).toBeCloseTo(-0.02, 6);
    expect(tapeQuote(stale, undefined, "2026-11-14", null)).toEqual({ price: 157.91, change: 157.91 / 150 - 1, live: false });
  });

  it("puts indexes on the tape from quotes alone and words the tag by market phase", () => {
    const items = buildTape({
      markets: {},
      companies: [{ id: "id-KO", ticker: "KO" }],
      lines: { "id-KO": stale },
      quotes: { SPY: { current: 754.37, previousClose: 757.12 }, KO: { current: 71, previousClose: 70 } },
      today: "2026-11-14",
    });
    expect(items.map((i) => i.label)).toEqual(["S&P", "KO"]);
    expect(items[0].price).toBeNull();
    expect(items[0].change).toBeCloseTo(754.37 / 757.12 - 1, 6);
    // Stored closes are from Oct 30, but the prices shown are not: no "Close of Oct 30".
    expect(tapeTag(items, { phase: "closed", lastSession: "2026-11-13" }, "2026-10-30")).toBe("At close");
    expect(tapeTag(items, { phase: "open", lastSession: "2026-11-13" }, "2026-10-30")).toBeNull();
  });
});
