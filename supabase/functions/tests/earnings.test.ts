import { assert, assertEquals } from "jsr:@std/assert@1";
import {
  CALENDAR_CAP,
  calendarRange,
  type CompanyRef,
  type EarningsRepository,
  type EarningsRow,
  FinnhubClient,
  fromFinnhubSymbol,
  runEarnings,
} from "../_shared/earnings.ts";

/** Finnhub responses in the documented shapes. */
function fakeFinnhub(): { fetchFn: typeof fetch; paths: string[] } {
  const paths: string[] = [];
  const fetchFn = ((input: string | URL | Request, init?: RequestInit) => {
    const url = new URL(String(input));
    paths.push(`${url.pathname}${url.search}`);
    assertEquals(new Headers(init?.headers).get("X-Finnhub-Token"), "key");
    const sym = url.searchParams.get("symbol");
    if (url.pathname === "/api/v1/calendar/earnings") {
      return Promise.resolve(Response.json({
        earningsCalendar: [
          { date: "2026-10-30", epsActual: null, epsEstimate: 0.06, hour: "amc", quarter: 3, revenueActual: null, revenueEstimate: 13.5e9, symbol: "INTC", year: 2026 },
          { date: "2026-10-28", epsActual: 1.95, epsEstimate: 1.8, hour: "bmo", quarter: 4, revenueActual: 102e9, revenueEstimate: 101e9, symbol: "BRK.B", year: 2026 },
          { date: "2026-10-29", epsActual: null, epsEstimate: null, hour: "", quarter: 1, revenueActual: null, revenueEstimate: null, symbol: "NOTOURS", year: 2027 },
          { date: "2026-10-29", symbol: "BROKEN" },
        ],
      }));
    }
    if (url.pathname === "/api/v1/stock/earnings" && sym === "INTC") {
      return Promise.resolve(Response.json([
        { actual: 0.23, estimate: 0.01, period: "2026-06-30", quarter: 2, surprise: 0.22, surprisePercent: 2200, symbol: "INTC", year: 2026 },
        { actual: 0.13, estimate: 0.12, period: "2026-03-31", quarter: 1, surprise: 0.01, surprisePercent: 8.3, symbol: "INTC", year: 2026 },
      ]));
    }
    if (url.pathname === "/api/v1/stock/profile2" && sym === "INTC") {
      return Promise.resolve(Response.json({ logo: "https://static.finnhub.io/logo/intc.png", finnhubIndustry: "Semiconductors", name: "Intel Corp" }));
    }
    if (url.pathname === "/api/v1/stock/profile2" && sym === "BRK.B") return Promise.resolve(Response.json({}));
    return Promise.resolve(new Response("limit", { status: 429 }));
  }) as typeof fetch;
  return { fetchFn, paths };
}

class MemoryEarnings implements EarningsRepository {
  rows: EarningsRow[] = [];
  profiles = new Map<string, unknown>();
  checked: string[] = [];
  constructor(private readonly companies: CompanyRef[]) {}
  companiesByTicker(tickers: string[]) {
    return Promise.resolve(this.companies.filter((c) => tickers.includes(c.ticker)));
  }
  upsertEarnings(rows: EarningsRow[]) {
    this.rows.push(...rows);
    return Promise.resolve(rows.length);
  }
  refreshCandidates(kind: "profile" | "history", limit: number) {
    return Promise.resolve((kind === "history" ? this.companies.slice(0, 2) : this.companies).slice(0, limit));
  }
  saveProfile(id: string, p: unknown) {
    this.profiles.set(id, p);
    return Promise.resolve();
  }
  markEarningsChecked(ids: string[]) {
    this.checked.push(...ids);
    return Promise.resolve();
  }
}

Deno.test("fromFinnhubSymbol maps share classes to EDGAR spelling", () => {
  assertEquals(fromFinnhubSymbol("brk.b"), "BRK-B");
});

Deno.test("runEarnings: calendar for our companies, past results, logos; failures are retried later", async () => {
  const fake = fakeFinnhub();
  const repo = new MemoryEarnings([
    { id: "c-intc", ticker: "INTC" },
    { id: "c-brk", ticker: "BRK-B" },
    { id: "c-xyz", ticker: "XYZ" },
  ]);
  const report = await runEarnings({ finnhub: new FinnhubClient("key", fake.fetchFn, 0), repo }, {
    daysBack: 7,
    daysAhead: 21,
    profileLimit: 10,
    historyLimit: 10,
    deadline: Date.now() + 10_000,
    now: new Date("2026-10-29T12:00:00Z"),
  });

  assertEquals(fake.paths[0], "/api/v1/calendar/earnings?from=2026-10-22&to=2026-11-19");
  assertEquals([report.calendarEntries, report.calendarMatched], [3, 2]);
  const intc = repo.rows.find((r) => r.company_id === "c-intc" && r.fiscal_quarter === 3)!;
  assertEquals([intc.report_date, intc.hour, intc.eps_estimate, intc.eps_actual], ["2026-10-30", "amc", 0.06, null]);
  const brk = repo.rows.find((r) => r.company_id === "c-brk")!;
  assertEquals([brk.fiscal_year, brk.eps_actual, brk.revenue_actual], [2026, 1.95, 102e9]);

  // History for INTC; BRK-B's call fails (429) and is not stored.
  assertEquals(report.histories, 1);
  const q2 = repo.rows.find((r) => r.company_id === "c-intc" && r.fiscal_quarter === 2)!;
  assertEquals([q2.period_end, q2.eps_estimate, q2.eps_actual, q2.report_date], ["2026-06-30", 0.01, 0.23, null]);
  assertEquals(repo.checked, ["c-intc", "c-brk"]);

  // Logos: INTC's, an empty profile for BRK-B (checked, no logo), XYZ's call failed (retried later).
  assertEquals(repo.profiles.get("c-intc"), { logo_url: "https://static.finnhub.io/logo/intc.png", industry: "Semiconductors" });
  assertEquals(repo.profiles.get("c-brk"), { logo_url: null, industry: null });
  assert(!repo.profiles.has("c-xyz"));
  assertEquals(report.profiles, 2);
  assertEquals(report.finnhubCalls, 1 + 2 + 3);
});

Deno.test("calendarRange splits a range whose reply hits Finnhub's 1,500-row cap", async () => {
  const asked: string[] = [];
  const fetchFn = ((input: string | URL | Request) => {
    const url = new URL(String(input));
    const from = url.searchParams.get("from")!;
    const to = url.searchParams.get("to")!;
    asked.push(`${from}..${to}`);
    // 90 companies a day; a reply keeps only the latest CALENDAR_CAP rows, like Finnhub.
    const rows = [];
    for (let d = Date.parse(from); d <= Date.parse(to); d += 86_400_000) {
      for (let i = 0; i < 90; i++) {
        rows.push({ date: new Date(d).toISOString().slice(0, 10), symbol: `S${i}`, year: 2026, quarter: 3 });
      }
    }
    return Promise.resolve(Response.json({ earningsCalendar: rows.reverse().slice(0, CALENDAR_CAP) }));
  }) as typeof fetch;
  const entries = await calendarRange(new FinnhubClient("key", fetchFn, 0), "2026-10-22", "2026-11-19");
  assertEquals(entries.length, 29 * 90);
  assertEquals(new Set(entries.map((e) => e.report_date)).size, 29);
  assertEquals(asked, ["2026-10-22..2026-11-19", "2026-10-22..2026-11-05", "2026-11-06..2026-11-19"]);
});
