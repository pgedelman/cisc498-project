/**
 * The earnings screen reads its companies' history, the buys before their reports and (with the
 * provider's calendar) the insider counts in chunks of 100 companies. A busy week is several
 * chunks: they are asked for together, so the wait is one round trip, not one per chunk.
 */
let mockInFlight = 0;
let mockMaxInFlight = 0;
let mockRequests = 0;
/** Each request answers after 100 ms with one row per company it asked about. */
jest.mock("../lib/supabase", () => {
  const builder = () => {
    let ids: string[] = [];
    const b: Record<string, unknown> = {};
    for (const m of ["select", "not", "order", "eq", "gte", "range", "limit"]) b[m] = () => b;
    b.in = (col: string, values: string[]) => {
      if (col === "company_id") ids = values;
      return b;
    };
    b.then = (resolve: (v: unknown) => void) => {
      mockRequests++;
      mockInFlight++;
      mockMaxInFlight = Math.max(mockMaxInFlight, mockInFlight);
      setTimeout(() => {
        mockInFlight--;
        resolve({
          data: ids.map((id) => ({ company_id: id, fiscal_year: 2026, fiscal_quarter: 3, report_date: "2026-10-01", eps_actual: 1, eps_estimate: 1, transaction_date: "2026-10-01", total_value: 1, reporting_owner_name: "A", signal_direction: 1 })),
          error: null,
          status: 200,
        });
      }, 100);
    };
    return b;
  };
  return { supabase: { from: () => builder() } };
});

import { fetchEarningsHistory, fetchPurchasesSince, inChunks } from "../lib/earnings";
import { fetchInsiderCounts } from "../lib/earningsLive";

const ids = Array.from({ length: 450 }, (_, i) => `c${String(i).padStart(3, "0")}`);

beforeEach(() => {
  jest.useFakeTimers();
  mockInFlight = 0;
  mockMaxInFlight = 0;
  mockRequests = 0;
});
afterEach(() => jest.useRealTimers());

async function timed<T>(run: () => Promise<T>): Promise<{ ms: number; value: T }> {
  const start = Date.now();
  const p = run();
  let value!: T;
  let done = false;
  void p.then((v) => {
    value = v;
    done = true;
  });
  while (!done) await jest.advanceTimersByTimeAsync(10);
  return { ms: Date.now() - start, value };
}

it("reads a busy week's five chunks together: one round trip, not five", async () => {
  const reads: (() => Promise<{ company_id: string }[]>)[] = [() => fetchEarningsHistory(ids), () => fetchPurchasesSince(ids, "2026-07-01")];
  for (const read of reads) {
    mockMaxInFlight = 0;
    mockRequests = 0;
    const { ms, value } = await timed(read);
    expect(mockRequests).toBe(5);
    expect(mockMaxInFlight).toBe(5);
    // Before: 500 ms (five requests one after another).
    expect(ms).toBeLessThanOrEqual(110);
    // Rows come back in the order of the companies asked for.
    expect(value.map((r) => r.company_id)).toEqual(ids);
  }
  const reports = ids.map((id) => ({ company_id: id, report_date: "2026-10-20" }));
  const { ms, value } = await timed(() => fetchInsiderCounts(reports));
  expect(ms).toBeLessThanOrEqual(110);
  expect(value.size).toBe(450);
});

it("keeps chunk order and asks for nothing when there is nothing to read", async () => {
  const seen: string[][] = [];
  const rows = await inChunks(["a", "b", "c", "d", "e"], async (chunk) => (seen.push(chunk), chunk.map((x) => x.toUpperCase())), 2);
  expect(seen).toEqual([["a", "b"], ["c", "d"], ["e"]]);
  expect(rows).toEqual(["A", "B", "C", "D", "E"]);
  expect(await inChunks([], async () => [1])).toEqual([]);
});
