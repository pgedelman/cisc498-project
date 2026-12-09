import { fireEvent, render, screen } from "@testing-library/react-native";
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
import { earningsSoon, newFiling } from "../lib/api";
import { filingTitle, metricChange, riskChangeSummary, sortReports } from "../lib/reports";
import { changeSince, dayChange, earningsMove, indexOnOrAfter, rangeChange, tradeMarkers } from "../lib/prices";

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
  removed_risks: 1,
  logo_url: null,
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
  it("titles and metric changes", () => {
    expect(filingTitle({ form: "10-Q", fiscal_period: "Q2", fiscal_year: 2026 })).toBe("10-Q \u00b7 Q2 2026");
    expect(filingTitle({ form: "10-K", fiscal_period: null, fiscal_year: null })).toBe("10-K");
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
      feedRow({ report_id: "a", revenue_yoy: 0.25, new_risks: 2 }),
      feedRow({ report_id: "b", revenue_yoy: -0.1, new_risks: 0 }),
      feedRow({ report_id: "c", revenue_yoy: 0.05, new_risks: 1 }),
    ];
    expect(sortReports(rows, "newest").map((r) => r.report_id)).toEqual(["a", "b", "c"]);
    expect(sortReports(rows, "risks").map((r) => r.report_id)).toEqual(["a", "c"]);
    expect(sortReports(rows, "growth").map((r) => r.report_id)).toEqual(["a", "c"]);
    expect(sortReports(rows, "decline").map((r) => r.report_id)).toEqual(["b"]);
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
    expect([formatEps(1.854), formatEps(-0.44), formatEps(null)]).toEqual(["$1.85", "−$0.44", "\u2014"]);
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
    // Home: in date order, like a calendar; within a day insider buying first, then size.
    expect(pickUpcoming([event(), small], "2026-10-29").map((e) => e.ticker)).toEqual(["SMAL", "AAPL"]);
    const earlier = event({ ticker: "EARL", report_date: "2026-10-29", insider_buys_30d: 0 });
    const later = event({ ticker: "LATE", report_date: "2026-10-31", insider_buys_30d: 3 });
    expect(pickUpcoming([later, earlier], "2026-10-29").map((e) => e.ticker)).toEqual(["EARL", "LATE"]);
    expect(pickReported([reported, event()]).map((e) => e.ticker)).toEqual(["MSFT"]);
    expect(dayHeading("2026-10-29", "2026-10-29", "2026-10-30", "2026-10-28")).toBe("Today");
    expect(dayHeading("2026-11-02", "2026-10-29", "2026-10-30", "2026-10-28")).toMatch(/^Mon, Nov 2/);
  });

  it("flags earnings this week and new filings on watchlist rows", () => {
    const extras = {
      reports: { c1: { reportId: "r1", createdAt: "2026-10-27T12:00:00Z" } },
      earnings: { c1: { date: "2026-11-04", hour: "amc" } },
    };
    expect(earningsSoon(extras, "c1", "2026-10-29")).toBe(true);
    expect(earningsSoon(extras, "c1", "2026-10-20")).toBe(false);
    expect(newFiling(extras, "c1", Date.parse("2026-10-30T00:00:00Z"))).toBe(true);
    expect(newFiling(extras, "c1", Date.parse("2026-11-30T00:00:00Z"))).toBe(false);
    expect(newFiling(extras, "c2")).toBe(false);
  });
});

describe("price helpers", () => {
  const line = { days: ["2026-10-26", "2026-10-27", "2026-10-28", "2026-10-29"], closes: [100, 110, 99, 121] };
  it("changes over a range, a day and since a trade", () => {
    expect(rangeChange([100, 121])).toBeCloseTo(0.21);
    expect(rangeChange([5])).toBeNull();
    expect(dayChange(line.closes)).toBeCloseTo(121 / 99 - 1);
    expect(indexOnOrAfter(line.days, "2026-10-27")).toBe(1);
    expect(indexOnOrAfter(line.days, "2026-11-01")).toBe(-1);
    expect(changeSince(line, "2026-10-27")).toBeCloseTo(0.1);
    expect(changeSince(line, "2026-10-29")).toBeNull();
  });

  it("measures the session after an earnings report", () => {
    // After the close on the 27th: the 28th reacts (110 -> 99).
    expect(earningsMove(line, "2026-10-27", "amc")).toBeCloseTo(-0.1);
    // Before the open on the 28th: the 28th reacts too.
    expect(earningsMove(line, "2026-10-28", "bmo")).toBeCloseTo(-0.1);
    expect(earningsMove(line, "2026-10-29", "amc")).toBeNull();
  });

  it("places insider trades on the chart, netting several on one day", () => {
    const t = (date: string, dir: number, value: number) =>
      ({ transaction_date: date, signal_direction: dir, total_value: value }) as Parameters<typeof tradeMarkers>[1][number];
    const { markers, byIndex } = tradeMarkers(line.days, [
      t("2026-10-27", 1, 1_000_000),
      t("2026-10-27", -1, 200_000),
      t("2026-10-28", -1, 500_000),
      t("2026-10-28", 0, 9_000_000),
      t("2026-09-01", 1, 1),
    ]);
    expect(markers).toEqual([{ index: 1, kind: "buy" }, { index: 2, kind: "sell" }]);
    expect(byIndex.get(1)?.length).toBe(2);
  });
});

describe("report components", () => {
  it("renders a feed row with its headline and change chips, no score", async () => {
    await render(<ReportFeedCard row={feedRow()} onPress={() => {}} />);
    expect(screen.queryByText("50")).toBeNull();
    expect(screen.getByText(/14A chip process/)).toBeTruthy();
    expect(screen.getByText("2 new risks")).toBeTruthy();
    expect(screen.getByText("1 dropped")).toBeTruthy();
    expect(screen.getByText("Revenue \u22120.5%")).toBeTruthy();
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
    // The plain summary shows; the legal quote waits behind one labelled tap and opens in place.
    expect(screen.getByText("Borrowing may get more expensive.")).toBeTruthy();
    expect(screen.queryByText(/downgraded our corporate credit rating/)).toBeNull();
    const words = screen.getByTestId("report-item-words");
    expect(words.props.accessibilityLabel).toBe("The filing's words, page 32");
    await fireEvent.press(words);
    expect(screen.getByTestId("report-item-words").props.accessibilityState).toEqual({ expanded: true });
    expect(screen.getByText("Filing, page 32")).toBeTruthy();
    expect(screen.getByText(/downgraded our corporate credit rating/)).toBeTruthy();
  });
});

describe("filing verdicts and the reading view", () => {
  const { filingVerdict, splitStandfirst, pullText, pullQuotes } = require("../lib/reports") as typeof import("../lib/reports");

  it("describes a filing in one factual word", () => {
    expect(filingVerdict({ new_risks: 7, removed_risks: 2, revenue_yoy: 0.188 })).toMatchObject({ word: "More risk", tone: "risk", because: "7 new risks, 2 dropped" });
    expect(filingVerdict({ new_risks: 2, removed_risks: 4, revenue_yoy: -0.005 })).toMatchObject({ word: "Shrinking", tone: "sell" });
    expect(filingVerdict({ new_risks: 0, removed_risks: 0, revenue_yoy: 0.25 })).toMatchObject({ word: "Growing", tone: "buy", because: "revenue grew 25.0% from a year earlier" });
    expect(filingVerdict({ new_risks: 0, removed_risks: 1, revenue_yoy: null })).toMatchObject({ word: "Fewer risks", tone: "neutral" });
    expect(filingVerdict({ new_risks: 1, removed_risks: 1, revenue_yoy: null }).word).toBe("Steady");
  });

  it("never uses a rating word", () => {
    const words = [
      filingVerdict({ new_risks: 1, revenue_yoy: null }),
      filingVerdict({ new_risks: 0, revenue_yoy: 0.1 }),
      filingVerdict({ new_risks: 0, revenue_yoy: -0.1 }),
      filingVerdict({ new_risks: 0, removed_risks: 2, revenue_yoy: null }),
      filingVerdict({ new_risks: 0, revenue_yoy: null }),
    ].map((v) => v.word);
    expect(words.join(" ")).not.toMatch(/strong|weak|bullish|bearish|buy|sell|good|bad/i);
  });

  it("splits a summary into a standfirst and the rest without breaking figures", () => {
    expect(splitStandfirst("Revenue grew 12% to $28.1B on record energy storage deployments. Two new risks appeared. Net income fell 37%.")).toEqual({
      standfirst: "Revenue grew 12% to $28.1B on record energy storage deployments.",
      rest: "Two new risks appeared. Net income fell 37%.",
    });
    expect(splitStandfirst("Short. Then more.")).toEqual({ standfirst: "Short. Then more.", rest: "" });
    expect(splitStandfirst(null)).toEqual({ standfirst: "", rest: "" });
  });

  it("keeps a pull quote word for word, taking the opening sentence of a long one", () => {
    expect(pullText("  We may lose customers.  ")).toBe("We may lose customers.");
    const long = `${"These investments are being made at significant scale and on an accelerated timeline."} ${"x".repeat(200)}`;
    expect(pullText(long)).toBe("These investments are being made at significant scale and on an accelerated timeline.");
  });

  it("pulls the most severe new risk, then a positive", () => {
    const item = (id: string, over: object) => ({ id, kind: "risk", change: "changed", severity: "medium", category: "", title: id, why_it_matters: null, quote: "Quoted.", section: "risk_factors", page: 1, ...over });
    const items = [
      item("reworded", {}),
      item("unquoted", { change: "new", severity: "high", quote: null }),
      item("new-high", { change: "new", severity: "high" }),
      item("good", { kind: "positive", change: "new", severity: null }),
      item("gone", { change: "removed" }),
    ] as never;
    expect(pullQuotes({ items }).map((i) => i.id)).toEqual(["new-high", "good"]);
    expect(pullQuotes({ items: [] })).toEqual([]);
  });
});

describe("calendar tile sizes", () => {
  const { featuredEarnings } = require("../lib/earnings") as typeof import("../lib/earnings");
  const day = (...caps: (number | null)[]) => caps.map((market_cap, i) => ({ id: i, market_cap }));

  it("draws the day's biggest company large, and the runner-up on a busy day", () => {
    expect(featuredEarnings(day(5, 900, 20)).map((e) => e.id)).toEqual([1]);
    expect(featuredEarnings(day(5, 900, 20, 1, 2, 3, 400, 6)).map((e) => e.id)).toEqual([1, 6]);
    // A runner-up far smaller than the leader stays small.
    expect(featuredEarnings(day(5, 900, 20, 1, 2, 3, 100, 6)).map((e) => e.id)).toEqual([1]);
  });

  it("has no large tile on a day of one or two, or when no size is known", () => {
    expect(featuredEarnings(day(900, 20))).toEqual([]);
    expect(featuredEarnings(day(null, null, null))).toEqual([]);
  });
});
