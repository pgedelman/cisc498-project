/**
 * The company page's summary rows: each section under the Timeline is one row
 * that says what is inside and opens it; the empty ones are one quiet line.
 */
import { fireEvent, render, screen } from "@testing-library/react-native";
import type { CompanyEarnings } from "../lib/earnings";
import type { FilingReport } from "../lib/reports";
import { congressSummary, earningsSummary, emptyLine, filingSummary, tradesSummary } from "../lib/companySummary";

const query = (over: Record<string, unknown> = {}) => ({ data: undefined, isPending: false, isLoadingError: false, isError: false, fetchStatus: "idle", refetch: jest.fn(), notSwitchedOn: false, ...over });
const mockKey = jest.fn();
const mockAll = jest.fn();
const mockEarnings = jest.fn();
const mockReport = jest.fn();
const mockFunds = jest.fn();
const mockStakes = jest.fn();
const mockCongress = jest.fn();
jest.mock("../hooks/useCompany", () => ({ useCompanyTransactions: () => mockKey() }));
jest.mock("@tanstack/react-query", () => ({ useQuery: () => mockAll() }));
jest.mock("../hooks/useEarnings", () => ({ useCompanyEarnings: () => mockEarnings() }));
jest.mock("../hooks/useReports", () => ({ useCompanyReport: () => mockReport() }));
jest.mock("../hooks/useFunds", () => ({ useCompanyFunds: () => mockFunds() }));
jest.mock("../hooks/useStakes", () => ({ useCompanyStakes: () => mockStakes() }));
jest.mock("../hooks/useCongress", () => ({ useCompanyCongress: () => mockCongress() }));

import { CompanySummaries } from "../components/CompanySummaries";

const NOW = Date.parse("2026-11-20T15:00:00Z");
const trade = (day: string, direction: number, value: number) => ({ transaction_date: day, signal_direction: direction, total_value: value });
const quarter = (q: number, day: string | null, actual: number | null, estimate: number | null): CompanyEarnings => ({
  fiscal_year: 2026, fiscal_quarter: q, report_date: day, hour: "amc", period_end: null, eps_estimate: estimate, eps_actual: actual, eps_surprise_pct: null, revenue_estimate: null, revenue_actual: null,
});
const report = {
  id: "rep-1",
  filing: { form: "10-Q", fiscal_period: "Q3", fiscal_year: 2026, filed_at: "2026-10-28T20:00:00Z" },
  risk_factors_unchanged: false,
  counts: { new_risks: 2, changed_risks: 0, removed_risks: 1, unchanged_risks: 0, positives: 0 },
  metrics: [{ metric: "revenue", value: 115, yoy_value: 100 }],
} as unknown as FilingReport;

describe("the summary lines", () => {
  it("count a year of insider trades and their net, in the direction's colour", () => {
    expect(tradesSummary([trade("2026-10-01", 1, 6_000_000), trade("2026-06-01", -1, 800_000), trade("2025-01-01", 1, 1e9)], 0, "2026-11-20")).toEqual([
      { text: "2", mono: true },
      { text: "net +$5.2M", mono: true, tone: "buy" },
    ]);
    expect(tradesSummary([trade("2026-10-01", -1, 2_000_000)], 0, "2026-11-20")?.[1]).toMatchObject({ text: "net −$2.0M", tone: "sell" });
    expect(tradesSummary([trade("2024-10-01", 1, 2_000_000)], 0, "2026-11-20")).toEqual([{ text: "none in the past year" }]);
    expect(tradesSummary([], 15, "2026-11-20")).toEqual([{ text: "routine filings only" }]);
    expect(tradesSummary([], 0, "2026-11-20")).toBeNull();
  });

  it("say the earnings record, or when the next report is", () => {
    expect(earningsSummary([quarter(1, "2026-05-01", 1.2, 1), quarter(2, "2026-08-01", 1.3, 1), quarter(3, "2026-10-30", 1.1, 1), quarter(4, "2026-02-01", 1, 0.8)], "2026-11-20")).toEqual([{ text: "beat 4 of last 4" }]);
    expect(earningsSummary([quarter(4, "2026-11-25", null, 1)], "2026-11-20")).toEqual([{ text: "reports in 5 days" }]);
    expect(earningsSummary([], "2026-11-20")).toBeNull();
  });

  it("give the latest filing's form and what matters most in it", () => {
    expect(filingSummary(report)).toEqual([{ text: "10-Q", mono: true }, { text: "2 new risks", tone: "risk" }]);
    expect(filingSummary({ ...report, counts: { ...report.counts, new_risks: 0 } })).toEqual([{ text: "10-Q", mono: true }, { lead: "revenue ", text: "+15.0%", mono: true, tone: "buy" }]);
    expect(filingSummary(null)).toBeNull();
  });

  it("count members of Congress and their trades", () => {
    expect(congressSummary([{ member_id: "a" }, { member_id: "b" }, { member_id: "a" }])).toEqual([{ text: "2 members" }, { text: "3 trades" }]);
  });

  it("put every empty section in one quiet line", () => {
    expect(emptyLine(["funds", "congress"])).toBe("No fund holdings or Congress trades on record.");
    expect(emptyLine(["trades", "stakes", "congress"])).toBe("No insider trades, 5% stakes or Congress trades on record.");
    expect(emptyLine(["congress"])).toBe("No Congress trades on record.");
    expect(emptyLine([])).toBeNull();
  });
});

describe("the summary rows", () => {
  beforeEach(() => {
    mockKey.mockReturnValue(query({ data: [trade("2026-10-01", 1, 6_000_000), trade("2026-06-01", -1, 800_000)] }));
    mockAll.mockReturnValue(query());
    mockEarnings.mockReturnValue(query({ data: [quarter(2, "2026-08-01", 1.3, 1), quarter(3, "2026-10-30", 1.1, 1)] }));
    mockReport.mockReturnValue(query({ data: report }));
    mockFunds.mockReturnValue(query({ data: [] }));
    mockStakes.mockReturnValue(query({ data: [] }));
    mockCongress.mockReturnValue(query({ data: [{ member_id: "m1" }] }));
  });

  it("say what each section holds in one line, and open it", async () => {
    const onOpen = jest.fn();
    const onOpenReport = jest.fn();
    await render(<CompanySummaries companyId="c1" now={NOW} onOpen={onOpen} onOpenReport={onOpenReport} />);
    expect(screen.getByTestId("summary-trades").props.accessibilityLabel).toBe("Insider trades: 2, net +$5.2M.");
    expect(screen.getByTestId("summary-earnings").props.accessibilityLabel).toBe("Earnings: beat 2 of last 2.");
    expect(screen.getByTestId("summary-filing").props.accessibilityLabel).toBe("Latest filing: 10-Q, 2 new risks.");
    expect(screen.getByTestId("summary-congress").props.accessibilityLabel).toBe("Congress trades: 1 member, 1 trade.");
    // The empty sections are one quiet line, not three headings saying "nothing".
    expect(screen.getByTestId("summary-empty").props.children).toBe("No fund holdings or 5% stakes on record.");
    expect(screen.queryByTestId("summary-funds")).toBeNull();
    await fireEvent.press(screen.getByTestId("summary-trades"));
    expect(onOpen).toHaveBeenLastCalledWith("trades");
    await fireEvent.press(screen.getByTestId("summary-congress"));
    expect(onOpen).toHaveBeenLastCalledWith("congress");
    await fireEvent.press(screen.getByTestId("summary-filing"));
    expect(onOpenReport).toHaveBeenCalledWith("rep-1");
  });

  it("hold each row's place while it loads, and offer a retry when it failed", async () => {
    const retry = jest.fn();
    mockKey.mockReturnValue(query({ isPending: true, fetchStatus: "fetching" }));
    mockEarnings.mockReturnValue(query({ isLoadingError: true, isError: true, refetch: retry }));
    await render(<CompanySummaries companyId="c1" now={NOW} onOpen={jest.fn()} onOpenReport={jest.fn()} />);
    expect(screen.getByTestId("summary-trades-loading")).toBeTruthy();
    await fireEvent.press(screen.getByTestId("summary-earnings"));
    expect(retry).toHaveBeenCalled();
  });

  it("leave out the sections the backend does not have yet, and mark the row an alert points at", async () => {
    mockFunds.mockReturnValue(query({ isError: true, notSwitchedOn: true }));
    mockStakes.mockReturnValue(query({ isError: true, notSwitchedOn: true }));
    mockCongress.mockReturnValue(query({ isError: true, notSwitchedOn: true }));
    const onLayout = jest.fn();
    await render(<CompanySummaries companyId="c1" now={NOW} highlight="earnings" onHighlightLayout={onLayout} onOpen={jest.fn()} onOpenReport={jest.fn()} />);
    expect(screen.queryByTestId("summary-empty")).toBeNull();
    expect(screen.getByTestId("summary-earnings").props.style).toEqual(expect.arrayContaining([expect.objectContaining({ borderLeftWidth: 3 })]));
  });
});
