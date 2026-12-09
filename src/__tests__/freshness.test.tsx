import { render, screen } from "@testing-library/react-native";
import { EarningsRow } from "../components/EarningsRow";
import { UpdatedLine } from "../components/ui";
import { awaitingResults, type EarningsEvent, prepareCalendar } from "../lib/earnings";
import { earningsSummary } from "../lib/earningsInsight";
import { businessDaysBetween, newest, STALE_AFTER, staleness } from "../lib/freshness";

/** Local noon on a calendar day, so the tests read the same in any time zone. */
const at = (y: number, m: number, d: number, h = 12) => new Date(y, m - 1, d, h).getTime();

const event = (over: Partial<EarningsEvent> = {}): EarningsEvent => ({
  company_id: "c1",
  ticker: "AAPL",
  company_name: "Apple Inc.",
  logo_url: null,
  market_cap: 3e12,
  report_date: "2026-11-10",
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

describe("stale data", () => {
  it("counts the weekdays that passed in between", () => {
    // Fri Nov 6 to Mon Nov 9 2026: only a weekend in between.
    expect(businessDaysBetween(at(2026, 11, 6), at(2026, 11, 9))).toBe(0);
    // Wed Oct 28 to Fri Nov 13: Oct 29, 30, Nov 2-6, 9-12.
    expect(businessDaysBetween(at(2026, 10, 28), at(2026, 11, 13))).toBe(11);
    expect(businessDaysBetween(at(2026, 11, 13), at(2026, 11, 13))).toBe(0);
    expect(businessDaysBetween(at(2026, 11, 13), at(2026, 11, 10))).toBe(0);
    // Sun Nov 1 2026 is 25 hours long in New York (clocks go back): Monday Nov 2 still counts.
    expect(businessDaysBetween(at(2026, 11, 1), at(2026, 11, 4))).toBe(2);
    // Sun Mar 8 2026 is 23 hours long.
    expect(businessDaysBetween(at(2026, 3, 8), at(2026, 3, 11))).toBe(2);
  });

  it("stays silent while data is fresh, weekends included", () => {
    const friday = new Date(2026, 10, 6, 17, 30).toISOString();
    expect(staleness(friday, at(2026, 11, 6, 18), STALE_AFTER.insiders)).toBeNull();
    expect(staleness(friday, at(2026, 11, 9, 9), STALE_AFTER.insiders)).toBeNull(); // Monday morning
    expect(staleness(friday, at(2026, 11, 10, 9), STALE_AFTER.insiders)).toBeNull(); // one quiet weekday
    expect(staleness(null, at(2026, 11, 13), 2)).toBeNull();
    expect(staleness("not a date", at(2026, 11, 13), 2)).toBeNull();
    // A newest row from the future (clock skew) is not stale.
    expect(staleness(new Date(2026, 10, 14).toISOString(), at(2026, 11, 13), 2)).toBeNull();
  });

  it("says when the newest row is from once it is old", () => {
    const stale = staleness(new Date(2026, 9, 28, 8, 34).toISOString(), at(2026, 11, 13), STALE_AFTER.insiders);
    expect(stale).toEqual({ days: 16, label: "Updated Oct 28, 16 days ago" });
    // A plain day (end-of-day prices) reads the same way.
    expect(staleness("2026-10-30", at(2026, 11, 13), STALE_AFTER.prices)?.label).toBe("Updated Oct 30, 14 days ago");
    expect(staleness("2026-11-10", at(2026, 11, 13), STALE_AFTER.prices)?.label).toBe("Updated Nov 10, 3 days ago");
    // Reports come in bursts: the same gap is not stale for filings.
    expect(staleness("2026-11-10", at(2026, 11, 13), STALE_AFTER.filings)).toBeNull();
    expect(staleness("2025-12-30", at(2026, 1, 9), 2)?.label).toBe("Updated Dec 30, 2025, 10 days ago");
  });

  it("finds the newest of several rows", () => {
    expect(newest(["2026-10-28", null, "2026-10-30", undefined, "2026-10-29"])).toBe("2026-10-30");
    expect(newest([null, undefined])).toBeNull();
    expect(newest([])).toBeNull();
  });

  it("draws the line only when the data is old", async () => {
    const now = at(2026, 11, 13);
    await render(<UpdatedLine latest={new Date(2026, 10, 12, 9).toISOString()} kind="insiders" now={now} />);
    expect(screen.queryByTestId("updated-line")).toBeNull();
    await render(<UpdatedLine latest={new Date(2026, 9, 28, 9).toISOString()} kind="insiders" what="Insider trades" now={now} />);
    expect(screen.getByText("Insider trades updated Oct 28, 16 days ago")).toBeTruthy();
  });
});

describe("earnings whose results have not arrived", () => {
  const today = "2026-11-13";
  const late = event({ ticker: "PANW", report_date: "2026-11-12" });
  const dueToday = event({ ticker: "AMZN", report_date: today });
  const landed = event({ ticker: "MSFT", report_date: "2026-11-11", eps_actual: 4.1, eps_estimate: 3.6, eps_surprise_pct: 0.139 });

  it("tells a late result from a report that is still due", () => {
    expect(awaitingResults(late, today)).toBe(true);
    expect(awaitingResults(dueToday, today)).toBe(false);
    expect(awaitingResults(landed, today)).toBe(false);
  });

  it("keeps them in Just reported and out of This week", () => {
    const reported = prepareCalendar([late, dueToday, landed], "reported", false, today);
    expect(reported.map((s) => [s.day, s.data.map((e) => e.ticker)])).toEqual([
      ["2026-11-12", ["PANW"]],
      ["2026-11-11", ["MSFT"]],
    ]);
    expect(prepareCalendar([late, dueToday, landed], "upcoming", false, today).flatMap((s) => s.data.map((e) => e.ticker))).toEqual(["AMZN"]);
    // Without a date the old behaviour holds: results only.
    expect(prepareCalendar([late, landed], "reported", false).flatMap((s) => s.data.map((e) => e.ticker))).toEqual(["MSFT"]);
  });

  it("never counts a missing result as a miss in the tab's summary", () => {
    const days = (events: EarningsEvent[]) => prepareCalendar(events, "reported", false, today);
    const line = (events: EarningsEvent[]) => earningsSummary(days(events), "reported", today, (e) => e.ticker)!.map((p) => p.text).join("").replace(/\u00A0/g, " ");
    expect(line([late])).toBe("1 reported in the past 7 days. Their results are not in yet.");
    expect(line([late, landed])).toBe("2 reported in the past 7 days: 1 beat, 0 missed, 1 not in yet.");
    expect(line([landed])).toBe("1 reported in the past 7 days: 1 beat, 0 missed.");
  });

  it("shows Results pending on the row, and the estimate as before when it is still due", async () => {
    await render(<EarningsRow event={late} today={today} onPress={() => {}} />);
    expect(screen.getByText("est. · pending")).toBeTruthy();
    expect(screen.getByText("$1.80")).toBeTruthy();
    await render(<EarningsRow event={dueToday} today={today} onPress={() => {}} />);
    expect(screen.getByText("est.")).toBeTruthy();
  });
});
