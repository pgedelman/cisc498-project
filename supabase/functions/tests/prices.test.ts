import { assertEquals } from "jsr:@std/assert@1";
import { parseAnalyzeRequest } from "../analyze-filings/request.ts";
import { type DayBar, MassiveClient, type PriceRepository, runPrices, sessionDays } from "../_shared/prices.ts";

Deno.test("sessionDays: weekdays only, today once the market has closed", () => {
  // Thursday 2026-10-29.
  assertEquals(sessionDays(new Date("2026-10-29T15:00:00Z"), 7), [
    "2026-10-28", "2026-10-27", "2026-10-26", "2026-10-23", "2026-10-22",
  ]);
  assertEquals(sessionDays(new Date("2026-10-29T22:00:00Z"), 1), ["2026-10-29", "2026-10-28"]);
});

class MemoryPrices implements PriceRepository {
  saved = new Map<string, DayBar[]>();
  constructor(private readonly done: string[] = []) {}
  fetchedDays() {
    return Promise.resolve(new Set([...this.done, ...this.saved.keys()]));
  }
  saveDay(day: string, bars: DayBar[]) {
    this.saved.set(day, bars);
    return Promise.resolve(bars.length);
  }
}

Deno.test("runPrices: newest missing days first, holidays remembered, fetched days skipped", async () => {
  const asked: string[] = [];
  const fetchFn = ((input: string | URL | Request, init?: RequestInit) => {
    const url = new URL(String(input));
    assertEquals(new Headers(init?.headers).get("Authorization"), "Bearer key");
    const day = url.pathname.split("/").pop()!;
    asked.push(day);
    const results = day === "2026-10-26" ? [] : [{ T: "AAPL", c: 231.5, v: 4.1e7 }, { T: "BRK.B", c: 480, v: 1e6 }, { T: "BAD", c: 0 }];
    return Promise.resolve(Response.json({ resultsCount: results.length, results }));
  }) as typeof fetch;
  const repo = new MemoryPrices(["2026-10-27"]);
  const report = await runPrices({ massive: new MassiveClient("key", fetchFn, 0), repo }, {
    days: 7,
    maxCalls: 9,
    deadline: Date.now() + 60_000,
    now: new Date("2026-10-29T15:00:00Z"),
  });
  assertEquals(asked, ["2026-10-28", "2026-10-26", "2026-10-23", "2026-10-22"]);
  assertEquals(report.holidays, ["2026-10-26"]);
  assertEquals(report.fetched, ["2026-10-28", "2026-10-23", "2026-10-22"]);
  assertEquals(repo.saved.get("2026-10-28"), [
    { ticker: "AAPL", close: 231.5, volume: 41_000_000 },
    { ticker: "BRK.B", close: 480, volume: 1_000_000 },
  ]);
});

Deno.test("runPrices: a rejected key stops after two failures", async () => {
  let calls = 0;
  const fetchFn = (() => {
    calls++;
    return Promise.resolve(new Response('{"status":"NOT_AUTHORIZED"}', { status: 403 }));
  }) as typeof fetch;
  const report = await runPrices({ massive: new MassiveClient("bad", fetchFn, 0), repo: new MemoryPrices() }, {
    days: 30,
    maxCalls: 9,
    deadline: Date.now() + 60_000,
    now: new Date("2026-10-29T15:00:00Z"),
  });
  assertEquals(calls, 2);
  assertEquals(report.failed.length, 2);
});

Deno.test("parseAnalyzeRequest: profiles and prices are scheduler-only", () => {
  assertEquals(parseAnalyzeRequest({ mode: "prices", days: 740 }, "service").priceDays, 740);
  assertEquals(parseAnalyzeRequest({ mode: "profiles" }, "service").mode, "profiles");
  let status = 0;
  try {
    parseAnalyzeRequest({ mode: "prices" }, "user");
  } catch (err) {
    status = (err as { status: number }).status;
  }
  assertEquals(status, 403);
});
