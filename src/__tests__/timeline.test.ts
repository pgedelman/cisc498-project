import type { CompanyEarnings } from "../lib/earnings";
import type { FilingReport } from "../lib/reports";
import { buildTimeline, type TimelineTrade } from "../lib/timeline";

const trade = (id: string, day: string, owner: string, title: string, direction: number, value: number): TimelineTrade => ({
  id,
  accession_number: `acc-${id}`,
  transaction_date: day,
  reporting_owner_name: owner,
  owner_title: title,
  transaction_code: direction > 0 ? "P" : "S",
  shares: 1000,
  price_per_share: value / 1000,
  total_value: value,
  signal_direction: direction,
  post_transaction_shares: 5000,
  stake_change_pct: 25,
});

const quarter = (q: number, day: string | null, actual: number | null, estimate: number | null, surprise: number | null = null): CompanyEarnings => ({
  fiscal_year: 2026,
  fiscal_quarter: q,
  report_date: day,
  hour: "amc",
  period_end: null,
  eps_estimate: estimate,
  eps_actual: actual,
  eps_surprise_pct: surprise,
  revenue_estimate: null,
  revenue_actual: null,
});

const report = {
  id: "rep-1",
  filing: { form: "10-Q", fiscal_period: "Q3", fiscal_year: 2026, filed_at: "2026-10-28T20:00:00Z" },
  risk_factors_unchanged: false,
  counts: { new_risks: 2, changed_risks: 0, removed_risks: 1, unchanged_risks: 0, positives: 0 },
  metrics: [{ metric: "revenue", value: 115, yoy_value: 100 }],
} as unknown as FilingReport;

describe("buildTimeline", () => {
  const timeline = buildTimeline({
    today: "2026-11-13",
    trades: [
      trade("a", "2026-11-09", "WHITFORD DANIEL", "Chief Executive Officer", 1, 1_000_000),
      trade("b", "2026-11-06", "ELLISON MARGARET", "Director", 1, 500_000),
      trade("c", "2026-11-06", "RAMAN PRIYA", "CFO", 1, 251_000),
      trade("d", "2026-10-28", "RAMAN PRIYA", "CFO", -1, 90_000),
      trade("routine", "2026-11-10", "X", "Director", 0, 5_000_000),
      trade("old", "2025-01-02", "X", "Director", 1, 5_000_000),
    ],
    earnings: [
      quarter(4, "2027-02-10", null, 0.3),
      quarter(3, "2026-11-16", null, 0.23),
      quarter(2, "2026-08-14", 0.25, 0.23, 0.087),
      quarter(1, "2026-05-01", 0.1, 0.2, -0.5),
    ],
    report,
  });

  it("merges trades, earnings and the filing, newest first, with the next report leading", () => {
    expect(timeline.map((e) => `${e.day} ${e.kind}`)).toEqual([
      "2026-11-16 earnings",
      "2026-11-09 insider",
      "2026-11-06 insider",
      "2026-10-28 filing",
      "2026-10-28 insider",
      "2026-08-14 earnings",
      "2026-05-01 earnings",
    ]);
  });

  it("says what happened in plain words", () => {
    expect(timeline.map((e) => e.title)).toEqual([
      "Reports Mon, Nov 16, after the close",
      "The CEO bought $1.0M",
      "Two insiders bought $751K",
      "10-Q filed with 2 new risks",
      "The CFO sold $90K",
      "Earnings beat expectations by 8.7%",
      "Earnings missed expectations by 50%",
    ]);
    expect(timeline[0]).toMatchObject({ upcoming: true, detail: "Q3 2026 · EPS $0.23 expected" });
    expect(timeline[1].detail).toBe("Whitford Daniel · stake up 25%");
    expect(timeline[2].detail).toBe("Director and CFO");
    expect(timeline[3].detail).toBe("Q3 2026 · revenue grew 15%");
    expect(timeline[5]).toMatchObject({ tone: "buy", detail: "Q2 2026 · EPS $0.25 against $0.23 expected" });
  });

  it("points each entry at what it refers to", () => {
    expect(timeline.map((e) => e.target.type)).toEqual(["earnings", "form4", "trades", "report", "form4", "earnings", "earnings"]);
    expect(timeline[1].target).toEqual({ type: "form4", accession: "acc-a" });
  });

  it("leaves out routine filings, anything over a year old, and later placeholder dates", () => {
    expect(timeline.some((e) => e.id.includes("2025-01-02") || e.day === "2026-11-10" || e.day === "2027-02-10")).toBe(false);
  });

  it("is empty when the page has nothing", () => {
    expect(buildTimeline({ today: "2026-11-13", trades: [], earnings: [], report: null })).toEqual([]);
  });

  it("marks a passed date without a result as pending, never as a miss", () => {
    const [entry] = buildTimeline({ today: "2026-11-13", trades: [], earnings: [quarter(3, "2026-11-05", null, 0.2)], report: null });
    expect(entry).toMatchObject({ title: "Reported Q3 2026", detail: "Results pending" });
    expect(entry.tone).toBeUndefined();
  });

  it("adds why a single insider's trade matters, and nothing when it has little to say", () => {
    const entries = buildTimeline({
      today: "2026-11-13",
      trades: [
        trade("n1", "2026-11-09", "DOE JANE", "Director", 1, 400_000),
        trade("n2", "2026-02-02", "DOE JANE", "Director", 1, 100_000),
        trade("n3", "2026-09-01", "ROE RICHARD", "CEO", -1, 100_000),
      ],
      earnings: [],
      report: null,
    });
    expect(entries.map((e) => e.note ?? null)).toEqual(["First buy in nine months in the app's records.", null, null]);
  });
});
