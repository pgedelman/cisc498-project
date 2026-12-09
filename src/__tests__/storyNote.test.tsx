import { render, screen } from "@testing-library/react-native";
import { StoryTradeNote } from "../components/TradeNote";
import { insiderResults, type ResultTrade } from "../lib/insiderResults";
import type { Sparkline } from "../lib/prices";

const mockHistory = jest.fn();
const mockMine = jest.fn();
const mockResults = jest.fn();
jest.mock("../hooks/useCompany", () => ({ useCompanyTransactions: () => mockHistory() }));
jest.mock("../hooks/useInsider", () => ({
  useInsiderTrades: () => mockMine(),
  useInsiderResults: (rows: ResultTrade[] | undefined, enabled: boolean) => mockResults(rows, enabled),
}));

let n = 0;
const trade = (day: string, over: Record<string, unknown> = {}) => ({
  id: `t${++n}`,
  company_id: "c1",
  reporting_owner_name: "DOE JANE",
  insider_cik: "9",
  owner_title: "Chief Financial Officer",
  transaction_date: day,
  transaction_code: "P",
  shares: 1000,
  price_per_share: 100,
  total_value: 100_000,
  signal_direction: 1,
  parser_version: 3,
  ...over,
});
function rising(from: string, to: string): Sparkline {
  const days: string[] = [];
  for (let t = Date.parse(`${from}T12:00:00Z`); t <= Date.parse(`${to}T12:00:00Z`); t += 86_400_000) {
    const d = new Date(t);
    if (d.getUTCDay() !== 0 && d.getUTCDay() !== 6) days.push(d.toISOString().slice(0, 10));
  }
  return { days, closes: days.map((_, i) => 100 + i) };
}
const line = rising("2026-01-01", "2026-10-30");
const flat: Sparkline = { days: line.days, closes: line.days.map(() => 500) };
const ok = (data: unknown) => ({ data, isPending: false, isPaused: false });

beforeEach(() => {
  mockHistory.mockReturnValue(ok([]));
  mockResults.mockImplementation((rows: ResultTrade[] | undefined, enabled: boolean) =>
    ({ results: enabled && rows ? insiderResults(rows, { c1: line }, flat) : null, pending: false, lines: {}, refetch: jest.fn() }));
});

describe("the buy story's note", () => {
  it("says how the buyer's past buys did against the market from three measured ones", async () => {
    const now = trade("2026-10-28");
    mockMine.mockReturnValue(ok([now, trade("2026-08-03"), trade("2026-06-01"), trade("2026-04-01")]));
    await render(<StoryTradeNote trade={now} />);
    expect(screen.getByText("This CFO's past buys beat the S&P 500 3 of 3 times after 30 days.")).toBeTruthy();
  });

  it("falls back to the usual note with fewer past buys", async () => {
    const now = trade("2026-10-28");
    mockMine.mockReturnValue(ok([now, trade("2026-06-01")]));
    mockHistory.mockReturnValue(ok([now, trade("2026-06-01")]));
    await render(<StoryTradeNote trade={now} />);
    expect(screen.queryByText(/past buys beat/)).toBeNull();
    expect(screen.getByText(/^Their first buy in/)).toBeTruthy();
  });

  it("keeps a group of insiders ahead of the record", async () => {
    const now = trade("2026-10-28");
    mockMine.mockReturnValue(ok([now, trade("2026-08-03"), trade("2026-06-01"), trade("2026-04-01")]));
    mockHistory.mockReturnValue(ok([now, trade("2026-10-27", { reporting_owner_name: "ROE RICH", insider_cik: "10" })]));
    await render(<StoryTradeNote trade={now} />);
    expect(screen.getByText("One of two insiders who bought within days of each other.")).toBeTruthy();
  });
});
