import { openVisit, parseVisit, sinceLastVisit, stakeContext, VISIT_MAX_AGE_MS, visitAgo } from "../lib/lastVisit";

const NOW = Date.parse("2026-11-13T15:00:00Z");
const HOUR = 3_600_000;

describe("openVisit", () => {
  it("has nothing to compare with on the first run", () => {
    expect(openVisit(null, NOW)).toEqual({ since: null, seenAt: NOW });
  });
  it("makes the previous visit the baseline after a real absence", () => {
    expect(openVisit({ since: null, seenAt: NOW - 5 * HOUR }, NOW)).toEqual({ since: NOW - 5 * HOUR, seenAt: NOW });
  });
  it("keeps the same baseline when the app was only left for a moment", () => {
    expect(openVisit({ since: NOW - 50 * HOUR, seenAt: NOW - 60_000 }, NOW)).toEqual({ since: NOW - 50 * HOUR, seenAt: NOW });
  });
  it("never reaches back more than two weeks", () => {
    expect(openVisit({ since: null, seenAt: NOW - 90 * 24 * HOUR }, NOW).since).toBe(NOW - VISIT_MAX_AGE_MS);
  });
  it("reads storage safely", () => {
    expect(parseVisit(null)).toBeNull();
    expect(parseVisit("nope")).toBeNull();
    expect(parseVisit('{"since":"x","seenAt":5}')).toEqual({ since: null, seenAt: 5 });
  });
});

describe("sinceLastVisit", () => {
  const companies = [
    { id: "intc", ticker: "INTC" },
    { id: "ko", ticker: "KO" },
    { id: "pltr", ticker: "PLTR" },
  ];
  const trade = (company: string, filed: string, owner: string, direction: number, value: number) => ({
    company_id: company,
    filing_date: filed,
    transaction_date: filed.slice(0, 10),
    reporting_owner_name: owner,
    owner_title: "Chief Executive Officer",
    signal_direction: direction,
    total_value: value,
  });
  const input = {
    since: Date.parse("2026-11-10T15:00:00Z"),
    companies,
    trades: [
      trade("intc", "2026-11-12T14:00:00Z", "A", 1, 1_000_000),
      trade("intc", "2026-11-01T14:00:00Z", "B", 1, 9_000_000),
      trade("ko", "2026-11-11T14:00:00Z", "C", -1, 400_000),
      trade("ko", "2026-11-11T15:00:00Z", "D", -1, 100_000),
      trade("other", "2026-11-12T14:00:00Z", "E", 1, 5_000_000),
    ],
    reports: {
      pltr: { reportId: "r1", createdAt: "2026-11-11T20:00:00Z", newRisks: 1 },
      ko: { reportId: "r0", createdAt: "2026-10-01T20:00:00Z", newRisks: 4 },
    },
    reported: [
      { company_id: "pltr", report_date: "2026-11-11", eps_actual: 0.2, eps_estimate: 0.1, fiscal_year: 2026, fiscal_quarter: 3 },
      { company_id: "intc", report_date: "2026-11-05", eps_actual: 0.2, eps_estimate: 0.1, fiscal_year: 2026, fiscal_quarter: 3 },
      { company_id: "ko", report_date: "2026-11-12", eps_actual: null, eps_estimate: 0.1, fiscal_year: 2026, fiscal_quarter: 3 },
    ],
  };

  it("lists only what is new at watched companies, newest first", () => {
    expect(sinceLastVisit(input).map((i) => `${i.ticker} ${i.text}`)).toEqual([
      "INTC CEO bought $1.0M",
      "PLTR New report, 1 new risk",
      "KO 2 insiders sold $500K",
      "PLTR Beat expectations",
    ]);
  });
  it("carries what each one opens", () => {
    const items = sinceLastVisit(input);
    expect(items[1]).toMatchObject({ kind: "filing", reportId: "r1" });
    expect(items[0]).toMatchObject({ kind: "insider", tone: "buy", companyId: "intc" });
  });
  it("counts a result from the day of an evening visit in New York", () => {
    // Tests run on a New York clock (scripts/jest-global-setup.js).
    expect(new Date(Date.parse("2026-11-12T02:00:00Z")).getDate()).toBe(11);
    // 9pm Eastern on Nov 11 is Nov 12 in UTC; PLTR's results are dated Nov 11 and may have landed after the visit.
    const items = sinceLastVisit({ ...input, since: Date.parse("2026-11-12T02:00:00Z") });
    expect(items.map((i) => `${i.ticker} ${i.text}`)).toContain("PLTR Beat expectations");
  });
  it("is empty on the first run and when nothing is new", () => {
    expect(sinceLastVisit({ ...input, since: null })).toEqual([]);
    expect(sinceLastVisit({ ...input, since: NOW })).toEqual([]);
  });
});

describe("visitAgo", () => {
  it("says when the last visit was", () => {
    expect(visitAgo(NOW - 20 * 60_000, NOW)).toBe("earlier today");
    expect(visitAgo(NOW - 3 * HOUR, NOW)).toBe("3 hours ago");
    expect(visitAgo(NOW - 26 * HOUR, NOW)).toBe("yesterday");
    expect(visitAgo(NOW - 5 * 24 * HOUR, NOW)).toBe("5 days ago");
  });
});

describe("stakeContext", () => {
  const buy = (shares: number, post: number | null, pct?: number | null) => ({ transaction_code: "P", shares, post_transaction_shares: post, stake_change_pct: pct });
  it("compares the purchase with what the insider already held", () => {
    expect(stakeContext(buy(730_000, 9_850_000))).toBe("It added 8% to their stake, now 9,850,000 shares.");
    expect(stakeContext(buy(1_000, 1_000))).toBe("A first stake: they held no shares before and now hold 1,000 shares.");
    expect(stakeContext(buy(3_000, 4_000))).toBe("It multiplied their stake 4 times, to 4,000 shares.");
    expect(stakeContext(buy(5, 100_000))).toBe("It added under 0.1% to their stake, now 100,000 shares.");
  });
  it("says nothing when the filing does not report holdings", () => {
    expect(stakeContext(buy(1_000, null))).toBeNull();
    expect(stakeContext(buy(0, 500))).toBeNull();
  });
});
