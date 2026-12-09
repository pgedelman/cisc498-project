import { mergeEarnings, type UniverseCompany } from "../lib/earningsLive";
import { knownMarketCap, PLACEHOLDER_MARKET_CAP } from "../lib/marketCap";

describe("knownMarketCap: the column's placeholder is not a size", () => {
  it("drops a value the market-cap job never refreshed", () => {
    // Lowe's and TJX on the live backend: $1,000,000,000 and no refresh stamp.
    expect(knownMarketCap(1_000_000_000, null)).toBeNull();
    // A value that is not the placeholder but was never refreshed is the default all the same.
    expect(knownMarketCap(2_000_000_000, null)).toBeNull();
  });

  it("keeps a refreshed value, even one near a billion", () => {
    expect(knownMarketCap(347_884_409_013, "2026-11-16T23:40:59Z")).toBe(347_884_409_013);
    expect(knownMarketCap(PLACEHOLDER_MARKET_CAP, "2026-11-16T23:40:59Z")).toBe(PLACEHOLDER_MARKET_CAP);
    expect(knownMarketCap(1_000_412_000)).toBe(1_000_412_000);
  });

  it("without the stamp, reads exactly one billion dollars as the placeholder", () => {
    expect(knownMarketCap(1_000_000_000)).toBeNull();
    expect(knownMarketCap("1000000000")).toBeNull();
    expect(knownMarketCap("5223964049")).toBe(5_223_964_049);
  });

  it("is nothing for nothing", () => {
    expect(knownMarketCap(null)).toBeNull();
    expect(knownMarketCap(undefined)).toBeNull();
    expect(knownMarketCap(0, "2026-11-16")).toBeNull();
    expect(knownMarketCap("n/a")).toBeNull();
  });
});

it("ranks a company of unknown size after every known one, so a placeholder never leads a day", () => {
  const co = (id: string, cap: number | null): UniverseCompany => ({ id, ticker: id, company_name: id, logo_url: null, market_cap: cap });
  const companies = new Map([
    ["LOW", co("LOW", knownMarketCap(1_000_000_000, null))],
    ["SR", co("SR", 4_100_000_000)],
    ["HD", co("HD", 347_884_409_013)],
  ]);
  const provider = ["LOW", "SR", "HD"].map((symbol) => ({ symbol, date: "2026-11-18", hour: "bmo", quarter: 3, year: 2026, epsEstimate: 1, epsActual: null, revenueEstimate: null, revenueActual: null }));
  expect(mergeEarnings([], provider, companies).map((e) => [e.ticker, e.market_cap])).toEqual([
    ["HD", 347_884_409_013],
    ["SR", 4_100_000_000],
    ["LOW", null],
  ]);
});
