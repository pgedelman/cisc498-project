import type { EarningsEvent } from "../lib/earnings";
import {
  BIG_MOVE,
  formatSurpriseHeadline,
  formatUsualMove,
  insidersBefore,
  insiderWindowStart,
  isBigMover,
  latestResults,
  measurableCompanies,
  MIN_USUAL_REPORTS,
  oldestDatedReport,
  type PastResult,
  passesFilter,
  reactionLabel,
  reportReaction,
  revenueOutcome,
  sessionsSince,
  splitByHour,
  trackRecord,
  usualMove,
  byCompany,
  dayWord,
  defaultDay,
  earningsSummary,
  hourLabel,
  insiderWords,
  reactionWords,
  recordWords,
  revenueWords,
  whenLabel,
} from "../lib/earningsInsight";

const q = (fiscal_year: number, fiscal_quarter: number, eps_actual: number | null, eps_estimate: number | null, extra: Partial<PastResult> = {}): PastResult => ({
  company_id: "c1",
  fiscal_year,
  fiscal_quarter,
  report_date: null,
  hour: null,
  eps_actual,
  eps_estimate,
  ...extra,
});

const event = (over: Partial<EarningsEvent> = {}): EarningsEvent => ({
  company_id: "c1",
  ticker: "AAA",
  company_name: "Aaa Inc",
  logo_url: null,
  market_cap: 1e9,
  report_date: "2026-11-18",
  hour: "amc",
  fiscal_year: 2026,
  fiscal_quarter: 3,
  eps_estimate: 1,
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

describe("track record", () => {
  it("marks the last eight quarters oldest first and counts beats against measured quarters", () => {
    const rows = [
      q(2024, 1, 1.0, 1.0), // dropped: ninth oldest
      q(2024, 2, 1.2, 1.0),
      q(2024, 3, 0.8, 1.0),
      q(2024, 4, 1.004, 1.0), // within 1%: in line
      q(2025, 1, 1.5, null), // no estimate: unknown
      q(2025, 2, 1.5, 1.0),
      q(2025, 3, 1.5, 1.0),
      q(2025, 4, 1.5, 1.0),
      q(2026, 1, 1.5, 1.0),
      q(2026, 2, null, 1.0), // not reported: ignored
    ];
    const t = trackRecord(rows);
    expect(t.marks).toEqual(["beat", "miss", "inline", "unknown", "beat", "beat", "beat", "beat"]);
    expect(t.beats).toBe(5);
    expect(t.measured).toBe(7);
    expect(t.label).toBe("Beat 5 of 7");
  });

  it("treats a rounding difference as in line, not a beat", () => {
    // $0.10 estimate, $0.104 actual: 4% higher, but within half a cent.
    expect(trackRecord([q(2026, 1, 0.104, 0.1), q(2026, 2, 0.1, 0.1)]).marks).toEqual(["inline", "inline"]);
  });

  it("says nothing with fewer than two measured quarters", () => {
    expect(trackRecord([q(2026, 1, 1.2, 1)]).label).toBeNull();
    expect(trackRecord([]).marks).toEqual([]);
  });

  it("keeps the newest quarters per company", () => {
    expect(latestResults([q(2025, 4, 1, 1), q(2026, 1, 1, 1), q(2024, 2, 1, 1)], 2).map((r) => r.fiscal_year * 10 + r.fiscal_quarter)).toEqual([20261, 20254]);
    expect([...byCompany([{ company_id: "a" }, { company_id: "b" }, { company_id: "a" }]).entries()].map(([k, v]) => [k, v.length])).toEqual([["a", 2], ["b", 1]]);
  });
});

describe("how the stock reacted to a report", () => {
  // Mon 2 to Mon 9 November, Wednesday the 4th is the report day.
  const days = ["2026-11-02", "2026-11-03", "2026-11-04", "2026-11-05", "2026-11-06", "2026-11-09"];
  const closes = [100, 100, 110, 99, 100, 100];

  it("before the open: the close before to the report day's close", () => {
    expect(reportReaction(days, closes, "2026-11-04", "bmo")).toEqual({ move: expect.closeTo(0.1), window: "same-day", day: "2026-11-04" });
    expect(reportReaction(days, closes, "2026-11-04", "dmh")?.window).toBe("same-day");
  });

  it("after the close: the report day's close to the next session's", () => {
    const r = reportReaction(days, closes, "2026-11-04", "amc")!;
    expect(r.move).toBeCloseTo(-0.1);
    expect(r).toMatchObject({ window: "next-day", day: "2026-11-05" });
  });

  it("time unknown: across both sessions, so the reaction is inside either way", () => {
    const r = reportReaction(days, closes, "2026-11-04", null)!;
    expect(r.move).toBeCloseTo(-0.01);
    expect(r).toMatchObject({ window: "two-day", day: "2026-11-05" });
  });

  it("a report on a day without a session (weekend) reacts on the next one", () => {
    expect(reportReaction(days, closes, "2026-11-07", "amc")?.day).toBe("2026-11-09");
    expect(reportReaction(days, closes, "2026-11-07", "bmo")?.day).toBe("2026-11-09");
  });

  it("is null when the closes do not reach the report", () => {
    expect(reportReaction(days, closes, "2026-11-09", "amc")).toBeNull();
    expect(reportReaction(days, closes, "2026-11-02", "bmo")).toBeNull();
    expect(reportReaction(days, closes, "2026-12-01", "bmo")).toBeNull();
    expect(reportReaction(["2026-01-02", "2026-03-02"], [1, 2], "2026-02-10", "bmo")).toBeNull();
  });

  it("labels each window plainly", () => {
    expect(reactionLabel("same-day")).toBe("that day");
    expect(reactionLabel("next-day")).toBe("next day");
    expect(reactionLabel("two-day")).toBe("over two days");
  });
});

describe("usual move", () => {
  const days = ["2026-01-05", "2026-01-06", "2026-01-07", "2026-04-06", "2026-04-07", "2026-04-08", "2026-07-06", "2026-07-07", "2026-07-08"];
  const closes = [100, 90, 90, 100, 108, 108, 100, 100, 112];
  const rows: PastResult[] = [
    q(2025, 4, 1, 1, { report_date: "2026-01-06", hour: "bmo" }), // −10%
    q(2026, 1, 1, 1, { report_date: "2026-04-07", hour: "bmo" }), // +8%
    q(2026, 2, 1, 1, { report_date: "2026-07-07", hour: "amc" }), // +12%
    q(2026, 3, 1, 1), // no date: not measured
  ];

  it("averages the absolute move over the dated reports", () => {
    const m = usualMove(rows, days, closes)!;
    expect(m.average).toBeCloseTo(0.1);
    expect(m.reports).toBe(3);
    expect(m.usual).toBe(true);
    expect(m.last).toMatchObject({ fiscal_year: 2026, fiscal_quarter: 2, window: "next-day" });
    expect(m.last.move).toBeCloseTo(0.12);
  });

  it("needs three measured reports before it is 'usual', and 8% to be a big mover", () => {
    expect(MIN_USUAL_REPORTS).toBe(3);
    expect(BIG_MOVE).toBe(0.08);
    const two = usualMove(rows.slice(1), days, closes)!;
    expect(two.usual).toBe(false);
    expect(isBigMover(two)).toBe(false);
    expect(isBigMover(usualMove(rows, days, closes))).toBe(true);
    expect(isBigMover({ ...usualMove(rows, days, closes)!, average: 0.079 })).toBe(false);
    expect(isBigMover(null)).toBe(false);
    expect(usualMove([q(2026, 3, 1, 1)], days, closes)).toBeNull();
  });

  it("asks for closes only where they can be used, and only as far back as needed", () => {
    const history = new Map([["c1", rows], ["c2", [q(2026, 2, 1, 1, { report_date: "2026-10-30" })]]]);
    expect(measurableCompanies(history)).toEqual(["c1"]);
    expect(oldestDatedReport(rows)).toBe("2026-01-06");
    expect(sessionsSince("2026-10-17", "2026-11-17")).toBe(31);
    expect(sessionsSince("2020-01-01", "2026-11-17")).toBe(520);
  });

  it("formats the move as a range either way", () => {
    expect(formatUsualMove(0.0912)).toBe("±9.1%");
    expect(formatUsualMove(0.08)).toBe("±8%");
    expect(formatUsualMove(0.126)).toBe("±13%");
  });
});

describe("results", () => {
  it("compares revenue with the same 1% band", () => {
    expect(revenueOutcome(102, 100)).toMatchObject({ outcome: "beat" });
    expect(revenueOutcome(98, 100)).toMatchObject({ outcome: "miss" });
    expect(revenueOutcome(100.5, 100)).toMatchObject({ outcome: "inline" });
    expect(revenueOutcome(null, 100)).toBeNull();
    expect(revenueOutcome(100, 0)).toBeNull();
  });

  it("writes the headline number with a true minus", () => {
    expect(formatSurpriseHeadline(1.434)).toBe("+143%");
    expect(formatSurpriseHeadline(-0.88)).toBe("−88%");
    expect(formatSurpriseHeadline(0.094)).toBe("+9.4%");
    expect(formatSurpriseHeadline(0)).toBe("0.0%");
  });
});

describe("before open and after close", () => {
  it("orders before the open, after the close, then time not confirmed", () => {
    const rows = [{ hour: "amc" as const, id: 1 }, { hour: null, id: 2 }, { hour: "bmo" as const, id: 3 }, { hour: "dmh" as const, id: 4 }];
    expect(splitByHour(rows).map((g) => [g.bucket, g.data.map((r) => r.id)])).toEqual([
      ["before", [3, 4]],
      ["after", [1]],
      ["unknown", [2]],
    ]);
  });
});

describe("insiders bought before", () => {
  const reports = [
    { company_id: "a", report_date: "2026-11-18" },
    { company_id: "b", report_date: "2026-11-20" },
  ];
  const buys = [
    { company_id: "a", transaction_date: "2026-11-10", total_value: 100_000, reporting_owner_name: "Jane Doe" },
    { company_id: "a", transaction_date: "2026-09-01", total_value: 50_000, reporting_owner_name: "jane doe " },
    { company_id: "a", transaction_date: "2026-08-01", total_value: 1e9, reporting_owner_name: "Too Early" }, // > 90 days
    { company_id: "a", transaction_date: "2026-11-18", total_value: 1e9, reporting_owner_name: "Same Day" }, // not before
    { company_id: "b", transaction_date: "2026-11-01", total_value: 2_000_000, reporting_owner_name: "John Roe" },
    { company_id: "z", transaction_date: "2026-11-01", total_value: 2_000_000, reporting_owner_name: "Elsewhere" },
  ];

  it("counts purchases in the 90 days before each report, people once", () => {
    const m = insidersBefore(reports, buys);
    expect(m.get("a")).toEqual({ buyers: 1, buys: 2, total: 150_000, latest: "2026-11-10" });
    expect(m.get("b")).toMatchObject({ buyers: 1, total: 2_000_000 });
    expect(m.has("z")).toBe(false);
    expect(insiderWindowStart(reports)).toBe("2026-08-20");
    expect(insiderWindowStart([])).toBeNull();
  });

});

describe("filters", () => {
  const ctx = { moves: new Map(), insiders: new Map([["i", { buyers: 1, buys: 1, total: 1, latest: "2026-11-01" }]]), watchlist: new Set(["w"]) };
  it("keeps what each chip promises", () => {
    expect(passesFilter(event(), "all", ctx)).toBe(true);
    expect(passesFilter(event({ company_id: "i" }), "insiders", ctx)).toBe(true);
    expect(passesFilter(event({ insider_buys_30d: 2 }), "insiders", ctx)).toBe(true);
    expect(passesFilter(event(), "insiders", ctx)).toBe(false);
    expect(passesFilter(event({ company_id: "w" }), "watchlist", ctx)).toBe(true);
    expect(passesFilter(event(), "movers", ctx)).toBe(false);
  });
});

describe("the company page", () => {
  const { reportsIn, longDay, epsChart, reportMarks } = require("../lib/earningsInsight") as typeof import("../lib/earningsInsight");

  it("counts down to the next report", () => {
    expect(reportsIn("2026-11-17", "2026-11-17")).toBe("Reports today");
    expect(reportsIn("2026-11-18", "2026-11-17")).toBe("Reports tomorrow");
    expect(reportsIn("2026-11-30", "2026-11-17")).toBe("Reports in 13 days");
    expect(longDay("2026-11-19")).toBe("Thu, Nov 19");
  });

  it("places estimates and actuals on one scale, with the next estimate last", () => {
    const chart = epsChart(
      [q(2026, 1, -0.5, -0.4), q(2026, 2, 1.5, 1.0), q(2026, 3, null, 1.2)],
      { fiscal_year: 2026, fiscal_quarter: 3, eps_estimate: 1.2 },
    );
    expect(chart.columns.map((c) => [c.label, c.mark])).toEqual([["Q1 26", "miss"], ["Q2 26", "beat"], ["Q3 26", "next"]]);
    expect(chart.columns[0].actualY).toBe(0);
    expect(chart.columns[1].actualY).toBe(1);
    expect(chart.columns[2].actualY).toBeNull();
    expect(chart.zeroY).toBeCloseTo(0.25);
    expect(epsChart([], null).columns).toEqual([]);
  });

  it("keeps a flat record drawable", () => {
    const chart = epsChart([q(2026, 1, 1, 1), q(2026, 2, 1, 1)], null);
    expect(chart.columns[0].actualY).toBeCloseTo(0.5);
    expect(chart.zeroY).toBeNull();
  });

  it("marks report days that fall inside a chart's dates", () => {
    const days = ["2026-11-02", "2026-11-03", "2026-11-04", "2026-11-05", "2026-11-06"];
    expect(reportMarks(days, ["2026-11-04", "2026-11-04", "2026-10-01", "2026-11-07"])).toEqual([{ day: "2026-11-04", p: 0.5 }]);
    expect(reportMarks(["2026-11-02"], ["2026-11-02"])).toEqual([]);
  });
});

describe("the words the tab uses", () => {
  const sp = (x: string | null | undefined) => (x ?? "").replace(/\u00A0/g, " ");
  const today = "2026-11-17"; // a Tuesday

  it("writes every day and time one way", () => {
    expect(dayWord("2026-11-17", today)).toBe("Today");
    expect(dayWord("2026-11-18", today)).toBe("Tomorrow");
    expect(dayWord("2026-11-16", today)).toBe("Yesterday");
    expect(dayWord("2026-11-19", today)).toBe("Thu");
    expect(dayWord("2026-11-13", today)).toBe("Fri");
    expect(dayWord("2026-11-24", today)).toBe("Tue");
    expect(dayWord("2026-11-25", today)).toBe("Nov 25");
    expect(whenLabel("2026-11-17", "amc", today)).toBe("Today · after the close");
    expect(whenLabel("2026-11-19", "bmo", today)).toBe("Thu · before the open");
    expect(whenLabel("2026-11-26", null, today)).toBe("Nov 26 · time not announced");
    expect(hourLabel("dmh")).toBe("During market hours");
    expect(hourLabel("amc")).toBe("After the close");
  });

  it("says the record against estimates with in line and misses named, never just 'Beat 1 of 4'", () => {
    const r = trackRecord([q(2025, 4, 1, 1), q(2026, 1, 1, 1), q(2026, 2, 1.2, 1), q(2026, 3, 1, 1)]);
    expect(sp(recordWords(r)!.parts.map((p) => p.text).join(""))).toBe("Beat estimates 1 of last 4 · 3 in line");
    const m = trackRecord([q(2026, 1, 0.5, 1), q(2026, 2, 1.2, 1), q(2026, 3, 1.3, 1)]);
    expect(recordWords(m)!.parts.map((p) => ({ ...p, text: sp(p.text) }))).toEqual([
      { text: "Beat estimates 2 of last 3", tone: "beat" },
      { text: " · 1 missed", tone: "miss" },
    ]);
    expect(recordWords(m)!.sentence).toBe("Against estimates over the last 3 quarters: 2 beat, 1 missed.");
    // A quarter without an estimate: the count is of recent quarters, not "last 2".
    const u = trackRecord([q(2026, 1, 1.2, 1), q(2026, 2, 1, null), q(2026, 3, 1.3, 1)]);
    expect(recordWords(u)!.parts[0].text).toBe("Beat estimates 2 of 2 recent");
    expect(recordWords(trackRecord([q(2026, 3, 1.3, 1)]))).toBeNull();
  });

  it("says who bought before, with the money and the window", () => {
    expect(sp(insiderWords({ buyers: 7, buys: 9, total: 5.6e6, latest: "2026-11-01" }))).toBe("7 insiders bought $5.6M in the last 90 days");
    expect(sp(insiderWords({ buyers: 1, buys: 1, total: 83_000, latest: "2026-11-01" }))).toBe("1 insider bought $83K in the last 90 days");
    expect(sp(insiderWords(undefined, 2))).toBe("Insiders bought 2 times in the last 30 days");
    expect(insiderWords(null, 2)).toBeNull();
  });

  it("sums the week in one line, naming the biggest once", () => {
    const days = [
      { day: "2026-11-17", data: [event({ ticker: "NVDA", company_name: "Nvidia", market_cap: 4e12, report_date: "2026-11-17", hour: "amc" }), event({ ticker: "HD" })] },
      { day: "2026-11-19", data: [event({ ticker: "WMT" })] },
    ];
    const text = (parts: { text: string }[] | null) => sp(parts!.map((p) => p.text).join(""));
    expect(text(earningsSummary(days, "upcoming", today, (e) => e.company_name))).toBe("3 reports in the next 7 days. Biggest: Nvidia, today after the close.");
    const done = [{ day: "2026-11-16", data: [event({ eps_actual: 2 }), event({ eps_actual: 0.5 }), event({ eps_actual: null })] }];
    expect(text(earningsSummary(done, "reported", today, (e) => e.company_name))).toBe("3 reported in the past 7 days: 1 beat, 1 missed, 1 not in yet.");
    expect(text(earningsSummary([{ data: [event()] }], "reported", today, (e) => e.company_name))).toBe("1 reported in the past 7 days. Their results are not in yet.");
    expect(earningsSummary([], "upcoming", today, (e) => e.company_name)).toBeNull();
  });

  it("opens on today, else the next day with reports; Just reported on the latest day with results", () => {
    const d = (day: string, data = [event()]) => ({ day, data });
    expect(defaultDay([d("2026-11-17"), d("2026-11-18")], "upcoming", today)).toBe("2026-11-17");
    expect(defaultDay([d("2026-11-19"), d("2026-11-18")], "upcoming", today)).toBe("2026-11-18");
    expect(defaultDay([d("2026-11-16"), d("2026-11-13", [event({ eps_actual: 1 })])], "reported", today)).toBe("2026-11-13");
    expect(defaultDay([d("2026-11-16")], "reported", today)).toBeNull();
  });

  it("puts a result's revenue and reaction in words", () => {
    expect(revenueWords({ outcome: "beat", surprise: 0.04 })).toEqual({ lead: "Revenue beat by", amount: "4.0%" });
    expect(revenueWords({ outcome: "miss", surprise: -0.021 })).toEqual({ lead: "Revenue missed by", amount: "2.1%" });
    expect(revenueWords({ outcome: "inline", surprise: 0.002 }).lead).toBe("Revenue in line");
    expect(reactionWords({ move: -0.062, window: "next-day", day: "x" })).toEqual({ verb: "Stock fell", amount: "6.2%", when: "the next day" });
    expect(reactionWords({ move: 0.168, window: "same-day", day: "x" })).toEqual({ verb: "Stock rose", amount: "16.8%", when: "that day" });
  });
});
