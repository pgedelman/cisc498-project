import { render, screen } from "@testing-library/react-native";
import { ReportFeedCard, ReportItemCard } from "../components/ReportParts";
import {
  type CompanyEarnings,
  earningsOutcome,
  type EarningsEvent,
  formatEps,
  formatSurprise,
  dayHeading,
  groupByDay,
  localDay,
  nextEarnings,
  pickReported,
  pickUpcoming,
  prepareCalendar,
} from "../lib/earnings";
import { watchlistMeta } from "../lib/api";
import {
  alignment,
  filingTitle,
  metricChange,
  riskChangeSummary,
  scoreDelta,
  scoreTone,
  sortReports,
} from "../lib/reports";

const feedRow = (over: Partial<Parameters<typeof ReportFeedCard>[0]["row"]> = {}) => ({
  report_id: "r1",
  company_id: "c1",
  ticker: "INTC",
  company_name: "Intel Corporation",
  form: "10-K",
  fiscal_year: 2025,
  fiscal_period: "FY",
  filed_at: "2026-01-30T21:05:00Z",
  report_score: 50,
  score_label: "Weak" as const,
  prior_score: 44,
  new_risks: 2,
  biggest_change: "Intel may pause next-gen 14A chip process without an external customer",
  revenue_yoy: -0.005,
  ...over,
});

const event = (over: Partial<EarningsEvent> = {}): EarningsEvent => ({
  company_id: "c1",
  ticker: "AAPL",
  company_name: "Apple Inc.",
  logo_url: null,
  market_cap: 3e12,
  report_date: "2026-10-30",
  hour: "amc",
  fiscal_year: 2026,
  fiscal_quarter: 4,
  eps_estimate: 1.8,
  eps_actual: null,
  eps_surprise_pct: null,
  revenue_estimate: null,
  revenue_actual: null,
  insider_buys_30d: 0,
  insider_sells_30d: 0,
  report_id: null,
  report_score: null,
  ...over,
});

describe("report helpers", () => {
  it("labels, titles and score movement", () => {
    expect(scoreTone("Strong")).toBe("buy");
    expect(scoreTone("Mixed")).toBe("neutral");
    expect(scoreTone("Concerning")).toBe("sell");
    expect(filingTitle({ form: "10-Q", fiscal_period: "Q2", fiscal_year: 2026 })).toBe("10-Q \u00b7 Q2 2026");
    expect(filingTitle({ form: "10-K", fiscal_period: null, fiscal_year: null })).toBe("10-K");
    expect(scoreDelta(80, 73)).toBe(7);
    expect(scoreDelta(80, null)).toBeNull();
    expect(metricChange({ value: 120, yoy_value: 100 })).toBeCloseTo(0.2);
    expect(metricChange({ value: -5, yoy_value: -10 })).toBeCloseTo(0.5);
    expect(metricChange({ value: 5, yoy_value: 0 })).toBeNull();
  });

  it("describes risk changes in plain English", () => {
    const counts = { new_risks: 2, changed_risks: 8, removed_risks: 4, unchanged_risks: 12, positives: 3 };
    expect(riskChangeSummary({ risk_factors_unchanged: false, risk_similarity: 0.99, counts })).toBe(
      "2 new risks, 8 reworded, 4 dropped since the previous filing.",
    );
    expect(riskChangeSummary({ risk_factors_unchanged: true, risk_similarity: null, counts })).toMatch(/unchanged/);
    expect(riskChangeSummary({ risk_factors_unchanged: false, risk_similarity: null, counts })).toMatch(/First report/);
  });

  it("sorts and filters the Filings tab", () => {
    const rows = [
      feedRow({ report_id: "a", report_score: 50, new_risks: 2 }),
      feedRow({ report_id: "b", report_score: 80, new_risks: 0 }),
      feedRow({ report_id: "c", report_score: null, new_risks: 1 }),
    ];
    expect(sortReports(rows, "newest").map((r) => r.report_id)).toEqual(["a", "b", "c"]);
    expect(sortReports(rows, "best").map((r) => r.report_id)).toEqual(["b", "a", "c"]);
    expect(sortReports(rows, "worst").map((r) => r.report_id)).toEqual(["a", "b"]);
    expect(sortReports(rows, "risks").map((r) => r.report_id)).toEqual(["a", "c"]);
  });

  it("calls insiders and the filing aligned or split", () => {
    expect(alignment("buy", "buy")).toBe("aligned");
    expect(alignment("buy", "sell")).toBe("split");
    expect(alignment("neutral", "sell")).toBeNull();
  });
});

describe("earnings helpers", () => {
  it("beat, miss, in line and pending", () => {
    expect(earningsOutcome({ eps_actual: null, eps_estimate: 1 })).toBe("pending");
    expect(earningsOutcome({ eps_actual: 1.1, eps_estimate: 1 })).toBe("beat");
    expect(earningsOutcome({ eps_actual: 0.9, eps_estimate: 1 })).toBe("miss");
    expect(earningsOutcome({ eps_actual: 1.005, eps_estimate: 1 })).toBe("inline");
    expect(earningsOutcome({ eps_actual: -0.2, eps_estimate: -0.3 })).toBe("beat");
    expect(earningsOutcome({ eps_actual: 0.5, eps_estimate: null })).toBe("inline");
    expect([formatEps(1.854), formatEps(-0.44), formatEps(null)]).toEqual(["$1.85", "-$0.44", "\u2014"]);
    expect([formatSurprise(0.0941), formatSurprise(19.71), formatSurprise(null)]).toEqual([" +9.41%", "", ""]);
  });

  it("finds the next report and groups the calendar by day", () => {
    const rows: CompanyEarnings[] = [
      { fiscal_year: 2026, fiscal_quarter: 3, report_date: "2026-07-30", hour: "amc", period_end: null, eps_estimate: 1, eps_actual: 1.1, eps_surprise_pct: 0.1, revenue_estimate: null, revenue_actual: null },
      { fiscal_year: 2026, fiscal_quarter: 4, report_date: "2026-10-30", hour: "amc", period_end: null, eps_estimate: 1.8, eps_actual: null, eps_surprise_pct: null, revenue_estimate: null, revenue_actual: null },
    ];
    expect(nextEarnings(rows, "2026-10-29")?.fiscal_quarter).toBe(4);
    expect(nextEarnings(rows, "2026-10-31")).toBeNull();
    const grouped = groupByDay([event({ report_date: "2026-11-02" }), event({ report_date: "2026-10-30" }), event()]);
    expect(grouped.map((g) => [g.day, g.data.length])).toEqual([["2026-10-30", 2], ["2026-11-02", 1]]);
    expect(groupByDay([event({ report_date: "2026-11-02" }), event()], true)[0].day).toBe("2026-11-02");
    expect(localDay(1, new Date(2026, 11, 31, 23, 0))).toBe("2027-01-01");
  });

  it("prepares the Earnings tab and Home's picks", () => {
    const small = event({ ticker: "SMAL", market_cap: 1e9, insider_buys_30d: 2 });
    const reported = event({ ticker: "MSFT", eps_actual: 4.1, eps_estimate: 3.6, eps_surprise_pct: 0.139, report_date: "2026-10-28" });
    const sections = prepareCalendar([small, event(), reported], "upcoming", false);
    expect(sections[0].data.map((e) => e.ticker)).toEqual(["AAPL", "SMAL"]); // biggest first
    expect(prepareCalendar([small, event(), reported], "upcoming", true)[0].data.map((e) => e.ticker)).toEqual(["SMAL"]);
    expect(prepareCalendar([small, event(), reported], "reported", false)[0].data[0].ticker).toBe("MSFT");
    // Home: insider buying first, then date.
    expect(pickUpcoming([event(), small], "2026-10-29").map((e) => e.ticker)).toEqual(["SMAL", "AAPL"]);
    expect(pickReported([reported, event()]).map((e) => e.ticker)).toEqual(["MSFT"]);
    expect(dayHeading("2026-10-29", "2026-10-29", "2026-10-30", "2026-10-28")).toBe("Today");
    expect(dayHeading("2026-11-02", "2026-10-29", "2026-10-30", "2026-10-28")).toMatch(/^Mon, Nov 2/);
  });

  it("summarises a watchlist row's report and next earnings", () => {
    const extras = { reports: { c1: { reportId: "r1", score: 72, label: "Strong" } }, earnings: { c1: { date: "2026-11-04", hour: "amc" } } };
    expect(watchlistMeta("c1", extras)).toMatch(/^Report 72 \u00b7 Earnings Nov 4.*, after close$/);
    expect(watchlistMeta("c2", extras)).toBeUndefined();
  });
});

describe("report components", () => {
  it("renders a feed row with its score, change and headline", async () => {
    await render(<ReportFeedCard row={feedRow()} onPress={() => {}} />);
    expect(screen.getByText("50")).toBeTruthy();
    expect(screen.getByText(/14A chip process/)).toBeTruthy();
    expect(screen.getByText("2 new risks")).toBeTruthy();
    expect(screen.getByText(/Revenue -0.50% y\/y/)).toBeTruthy();
  });

  it("renders an item with its badges and the filing's own words", async () => {
    await render(
      <ReportItemCard
        item={{
          id: "i1",
          kind: "risk",
          change: "new",
          severity: "high",
          category: "financial",
          title: "Credit rating cut to BBB",
          why_it_matters: "Borrowing may get more expensive.",
          quote: "In August 2025, a major credit rating agency downgraded our corporate credit rating from BBB+ to BBB.",
          section: "risk_factors",
          page: 32,
        }}
      />,
    );
    expect(screen.getByText("High risk")).toBeTruthy();
    expect(screen.getByText("New")).toBeTruthy();
    expect(screen.getByText("Filing, page 32")).toBeTruthy();
    expect(screen.getByText(/downgraded our corporate credit rating/)).toBeTruthy();
  });
});
