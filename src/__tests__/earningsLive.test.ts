import type { EarningsEvent } from "../lib/earnings";
import { mergeEarnings, type ProviderEarning, type UniverseCompany } from "../lib/earningsLive";

const company = (ticker: string, cap: number | null): UniverseCompany => ({ id: `id-${ticker}`, ticker, company_name: `${ticker} Inc`, logo_url: null, market_cap: cap });
const companies = new Map([company("CSCO", 280e9), company("NVDA", 4e12), company("BRK-B", 1e12)].map((c) => [c.ticker.replace("-", "."), c]));
const row = (symbol: string, date: string, extra: Partial<ProviderEarning> = {}): ProviderEarning => ({
  symbol, date, hour: "amc", quarter: 3, year: 2026, epsEstimate: 1, epsActual: null, revenueEstimate: 10e9, revenueActual: null, ...extra,
});
const stored = (ticker: string, date: string, extra: Partial<EarningsEvent> = {}): EarningsEvent => ({
  company_id: `id-${ticker}`, ticker, company_name: `${ticker} Inc`, logo_url: null, market_cap: 1, report_date: date, hour: null,
  fiscal_year: 2026, fiscal_quarter: 3, eps_estimate: null, eps_actual: null, eps_surprise_pct: null, revenue_estimate: null, revenue_actual: null,
  insider_buys_30d: 0, insider_sells_30d: 0, report_id: null, report_score: null, ...extra,
});

describe("mergeEarnings", () => {
  it("takes dates and results from the provider and drops stored rows it does not list", () => {
    // The stored calendar still has Cisco next week; the provider says it reported on the 12th.
    const out = mergeEarnings(
      [stored("CSCO", "2026-11-18", { insider_buys_30d: 2, report_id: "r1", report_score: 71 }), stored("NVDA", "2026-11-12")],
      [row("CSCO", "2026-11-12", { epsEstimate: 1.3524, epsActual: 1.4, revenueActual: 18.5e9 })],
      companies,
    );
    expect(out).toHaveLength(1);
    expect(out[0]).toMatchObject({ ticker: "CSCO", report_date: "2026-11-12", hour: "amc", eps_actual: 1.4, revenue_actual: 18.5e9, report_id: "r1", report_score: 71 });
    expect(out[0].eps_surprise_pct).toBeCloseTo((1.4 - 1.3524) / 1.3524, 6);
    // Counts measured against the wrong day are not carried over.
    expect(out[0].insider_buys_30d).toBe(0);
  });

  it("keeps stored insider counts for the same day, and prefers fresh counts", () => {
    const s = [stored("NVDA", "2026-11-17", { insider_buys_30d: 3, insider_sells_30d: 1 })];
    expect(mergeEarnings(s, [row("NVDA", "2026-11-17")], companies)[0]).toMatchObject({ insider_buys_30d: 3, insider_sells_30d: 1 });
    expect(mergeEarnings(s, [row("NVDA", "2026-11-17")], companies, new Map([["id-NVDA", { buys: 5, sells: 0 }]]))[0]).toMatchObject({ insider_buys_30d: 5, insider_sells_30d: 0 });
  });

  it("leaves out symbols the app does not cover, lists a company once, and matches share classes", () => {
    const out = mergeEarnings([], [row("ZZZZ", "2026-11-16"), row("NVDA", "2026-11-17"), row("NVDA", "2026-11-18"), row("BRK.B", "2026-11-16")], companies);
    expect(out.map((e) => [e.ticker, e.report_date])).toEqual([["BRK-B", "2026-11-16"], ["NVDA", "2026-11-17"]]);
  });

  it("sorts by day, then the largest company first", () => {
    const out = mergeEarnings([], [row("CSCO", "2026-11-17"), row("NVDA", "2026-11-17"), row("BRK.B", "2026-11-16")], companies);
    expect(out.map((e) => e.ticker)).toEqual(["BRK-B", "NVDA", "CSCO"]);
  });

  it("has no surprise without both numbers or with a zero estimate, and ignores unknown hours", () => {
    const [a] = mergeEarnings([], [row("NVDA", "2026-11-17", { epsEstimate: 0, epsActual: 0.2, hour: "" })], companies);
    expect(a.eps_surprise_pct).toBeNull();
    expect(a.hour).toBeNull();
    expect(mergeEarnings([], [row("NVDA", "2026-11-17", { epsActual: null })], companies)[0].eps_surprise_pct).toBeNull();
    const [miss] = mergeEarnings([], [row("NVDA", "2026-11-17", { epsEstimate: -0.5, epsActual: -0.6 })], companies);
    expect(miss.eps_surprise_pct).toBeCloseTo(-0.2, 6);
  });
});

describe("the Earnings lead", () => {
  const { headliners, resultTally } = require("../lib/earnings");

  it("picks the week's largest companies across days and skips unknown sizes", () => {
    const days = [
      { data: [{ t: "A", market_cap: 5 }, { t: "B", market_cap: null }] },
      { data: [{ t: "C", market_cap: 9 }, { t: "D", market_cap: 1 }] },
    ];
    expect(headliners(days, 2).map((e: { t: string }) => e.t)).toEqual(["C", "A"]);
    expect(headliners(days).map((e: { t: string }) => e.t)).toEqual(["C", "A", "D"]);
  });

  it("counts beats, misses, in line and pending", () => {
    expect(resultTally([
      { eps_actual: 1.4, eps_estimate: 1.35 },
      { eps_actual: 1, eps_estimate: 1.2 },
      { eps_actual: 1, eps_estimate: 1.001 },
      { eps_actual: null, eps_estimate: 1 },
    ])).toEqual({ beat: 1, miss: 1, inline: 1, pending: 1 });
  });
});
