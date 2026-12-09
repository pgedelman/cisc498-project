/**
 * The offline snapshot: what a return visit starts from.
 *
 * Every query the app persists is fetched here through the app's own hooks and fetchers, against
 * real rows recorded from the backend (fixtures/persistence/responses.json, answered by a fake
 * transport under the real Supabase client). The cache is then saved the way the app saves it
 * (dehydrate with the app's rules, trim, JSON), read back into a new client, and compared: data
 * that would come back different (a Map as a plain object, a Date as a string, NaN as null) must
 * either survive exactly or not be saved at all. A screen then draws from the restored cache alone,
 * which is the first thing a returning visitor sees. This is the class of fault that once made the
 * Earnings tab fail on every open after the first.
 */
import { act, render, waitFor } from "@testing-library/react-native";
import { dehydrate, hydrate, type QueryClient as QC, QueryClient, QueryClientProvider, useQuery } from "@tanstack/react-query";
import type { ReactNode } from "react";
import fixture from "./fixtures/persistence/responses.json";
import { fetchBiggestBuys, fetchLargestCompanies, fetchLeaderboard, queryKeys } from "../lib/api";
import { persistOptions, serializePersistedClient, survivesJson } from "../lib/queryClient";
import { useCompany, useCompanyTransactions, useInsiderActivity, useSignalBreakdown } from "../hooks/useCompany";
import { useCompanyCongress, useCongressCoverage, useCongressFeed, useCongressMember } from "../hooks/useCongress";
import { useCompanyEarnings, useEarningsCalendar, useEarningsHistory, useInsidersBefore, useUsualMoves } from "../hooks/useEarnings";
import { useCompanyFunds, useFund, useFundHoldings, useFunds, useInsiderBuyers } from "../hooks/useFunds";
import { fetchInboxData } from "../lib/inboxApi";
import { useCompanyStakes, useStake, useStakeFeed } from "../hooks/useStakes";
import { useInsiderTrades } from "../hooks/useInsider";
import { useInsiderFeed } from "../hooks/useInsiderFeed";
import { useMarketHistory, usePriceHistory, useSparklines } from "../hooks/usePrices";
import { useCompanyReport, useFilingReport, useReportFeed } from "../hooks/useReports";
import { useWatchlist, useWatchlistTrades } from "../hooks/useWatchlist";

// --- A fake transport under the real client ------------------------------------------------------
// Answers by table (or RPC) and select list, ignoring filters: what matters here is the shape of
// real rows as the fetchers turn them into query data.
type Answers = Record<string, { body: unknown }>;
const answers = fixture as Answers;
const misses = new Set<string>();
let online = true;

function reply(status: number, body: unknown, range?: string) {
  const text = body === undefined ? "" : JSON.stringify(body);
  const headers = new Map<string, string>([["content-type", "application/json"]]);
  if (range) headers.set("content-range", range);
  return {
    ok: status >= 200 && status < 300,
    status,
    statusText: String(status),
    headers: { get: (k: string) => headers.get(k.toLowerCase()) ?? null, has: (k: string) => headers.has(k.toLowerCase()), forEach: (f: (v: string, k: string) => void) => headers.forEach(f) },
    text: async () => text,
    json: async () => JSON.parse(text),
  };
}

function fakeFetch(input: unknown, init?: { method?: string; headers?: unknown }) {
  if (!online) return new Promise(() => {}); // a return visit with no connection: nothing ever answers
  const url = new URL(String(typeof input === "string" ? input : (input as { url: string }).url));
  const path = url.pathname.replace("/rest/v1/", "");
  const key = `${path}|${url.searchParams.get("select") ?? ""}`;
  const method = (init?.method ?? "GET").toUpperCase();
  const h = init?.headers as { get?: (k: string) => string | null } & Record<string, string> | undefined;
  const accept = String((typeof h?.get === "function" ? h.get("accept") : (h?.Accept ?? h?.accept)) ?? "");
  const found = answers[key];
  if (!found) misses.add(key);
  let body: unknown = found ? found.body : [];
  if (Array.isArray(body)) {
    let list = body as Record<string, unknown>[];
    // Equality filters on a column the rows have, and the limit: enough for single-row reads to find their row.
    for (const [col, value] of url.searchParams) {
      if (!value.startsWith("eq.") || col.includes(".")) continue;
      const want = value.slice(3);
      if (list.length && col in list[0]) list = list.filter((r) => String(r[col]) === want);
    }
    const limit = Number(url.searchParams.get("limit"));
    if (limit > 0) list = list.slice(0, limit);
    body = list;
  }
  if (method === "HEAD") return Promise.resolve(reply(200, undefined, `*/${Array.isArray(body) ? body.length : 0}`));
  if (accept.includes("vnd.pgrst.object+json")) body = Array.isArray(body) ? (body[0] ?? null) : body;
  const n = Array.isArray(body) ? body.length : 1;
  return Promise.resolve(reply(200, body, `0-${Math.max(0, n - 1)}/${n}`));
}

jest.mock("../lib/supabase", () => {
  const { createClient } = require("@supabase/supabase-js");
  return {
    supabase: createClient("https://fixture.supabase.co", "sb_publishable_fixture", {
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
      global: { fetch: (input: unknown, init: unknown) => (globalThis as unknown as { __fakeFetch: typeof fakeFetch }).__fakeFetch(input, init as never) },
    }),
  };
});
(globalThis as { __fakeFetch?: typeof fakeFetch }).__fakeFetch = fakeFetch;

jest.mock("@react-navigation/native", () => ({ useNavigation: () => ({ navigate: jest.fn() }) }));

// The snapshot's day (Mon Nov 16, 2026, 11:00 New York), so date windows land where the rows are.
// Only the clock moves; timers stay real, so React Query and the waits run as they do in the app.
const SNAPSHOT = Date.parse("2026-11-16T16:00:00Z");
const RealDate = Date;
beforeAll(() => {
  const offset = SNAPSHOT - RealDate.now();
  class SnapshotDate extends RealDate {
    constructor(...args: unknown[]) {
      if (args.length) super(...(args as [number]));
      else super(RealDate.now() + offset);
    }
    static now() {
      return RealDate.now() + offset;
    }
  }
  globalThis.Date = SnapshotDate as DateConstructor;
});
afterAll(() => {
  globalThis.Date = RealDate;
});

// --- Ids from the real rows ----------------------------------------------------------------------
const rows = (k: string) => (answers[k]?.body ?? []) as Record<string, unknown>[];
const firstKey = (prefix: string) => Object.keys(answers).find((k) => k.startsWith(prefix)) ?? "";
const calendar = rows("rpc/get_earnings_calendar|");
const company = String(rows(firstKey("companies|*"))[0].id); // the company page that was recorded
const companyIds = calendar.slice(0, 12).map((e) => String(e.company_id));
const report = String(rows("rpc/get_report_feed|")[0].report_id);
const member = String(rows(firstKey("congress_members|"))[0].id);
const fund = rows(firstKey("funds|"))[0] as { id: string; latest_period?: string };
const stake = rows(firstKey("stake_filings|"))[0] as { id: string; company_id: string };
const insider = rows(firstKey("insider_transactions|id,"))[0] as { reporting_owner_cik?: string | null; reporting_owner_name: string };

/** Every persisted query of the app's screens, through the app's own hooks. */
function EveryQuery() {
  useInsiderFeed("key");
  useQuery({ queryKey: queryKeys.biggestBuys(7), queryFn: () => fetchBiggestBuys(7) });
  useQuery({ queryKey: queryKeys.leaderboard("buying"), queryFn: () => fetchLeaderboard("buying") });
  useQuery({ queryKey: queryKeys.largestCompanies(20), queryFn: () => fetchLargestCompanies(20) });
  const week = useEarningsCalendar(0, 7);
  useEarningsCalendar(-7, 0);
  const history = useEarningsHistory((week.data ?? []).map((e) => e.company_id));
  useUsualMoves(history.data);
  useInsidersBefore((week.data ?? []).slice(0, 20));
  useCompanyEarnings(company);
  useCompany(company);
  useCompanyTransactions(company, "key");
  useSignalBreakdown(company);
  useInsiderActivity(company, 12);
  usePriceHistory(company, 90);
  useSparklines(companyIds, 60);
  useMarketHistory(30);
  useReportFeed();
  useFilingReport(report);
  useCompanyReport(company);
  useWatchlist();
  useWatchlistTrades(companyIds);
  useInsiderTrades(insider.reporting_owner_cik ? { cik: insider.reporting_owner_cik, name: insider.reporting_owner_name } : { name: insider.reporting_owner_name } as never);
  useCongressFeed({} as never);
  useCongressCoverage();
  useCongressMember(member);
  useCompanyCongress(company);
  useFunds();
  const f = useFund(fund.id);
  const periods = (f.quarters.data ?? []).map((q) => q.period);
  useFundHoldings(fund.id, periods[0] ?? null, periods[1] ?? null);
  useCompanyFunds(company);
  useInsiderBuyers(fund.id, periods[0] ?? null, companyIds);
  // The inbox behind the bell on every tab (its query, for the watched companies).
  useQuery({ queryKey: queryKeys.inbox(companyIds.join(",")), queryFn: () => fetchInboxData(companyIds) });
  // 5% stakes: the Stakes view, one filing, a company's holders (rows the parser read from real filings).
  useStakeFeed("all");
  useStake(stake.id);
  useCompanyStakes(stake.company_id);
  return null;
}

const wrap = (client: QC) => ({ children }: { children: ReactNode }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>;
const newClient = () => new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity, staleTime: Infinity } } });

/** Saves the cache the way the app does and reads it back into a new client. */
function returnVisit(client: QC): { restored: QC; savedKeys: string[] } {
  const saved = { timestamp: Date.now(), buster: "test", clientState: dehydrate(client, persistOptions.dehydrateOptions) };
  const fromDisk = JSON.parse(serializePersistedClient(saved)) as typeof saved;
  const restored = newClient();
  hydrate(restored, fromDisk.clientState);
  return { restored, savedKeys: fromDisk.clientState.queries.map((q) => JSON.stringify(q.queryKey)) };
}

let first: QC;
beforeAll(async () => {
  first = newClient();
  await render(<EveryQuery />, { wrapper: wrap(first) });
  await waitFor(() => expect(first.isFetching()).toBe(0), { timeout: 15_000 });
  // Dependent queries start after the ones they wait for: let them settle too.
  await act(async () => {
    await new Promise((r) => setTimeout(r, 50));
  });
  await waitFor(() => expect(first.isFetching()).toBe(0), { timeout: 15_000 });
}, 30_000);

describe("the offline snapshot", () => {
  it("fetched real data for every screen's queries", () => {
    const queries = first.getQueryCache().getAll();
    const failed = queries.filter((q) => q.state.status === "error").map((q) => `${JSON.stringify(q.queryKey)}: ${String(q.state.error)}`);
    expect(failed).toEqual([]);
    const families = new Set(queries.filter((q) => q.state.status === "success").map((q) => String(q.queryKey[0])));
    for (const family of ["feed", "leaderboard", "companies", "earnings", "earnings-history", "company", "prices", "sparklines", "market-lines", "reports", "watchlist", "insider", "congress", "funds", "inbox", "stakes"]) {
      expect(families).toContain(family);
    }
    expect(queries.length).toBeGreaterThanOrEqual(30);
  });

  it("brings back every saved query exactly as it was", () => {
    const { restored, savedKeys } = returnVisit(first);
    expect(savedKeys.length).toBeGreaterThanOrEqual(25);
    for (const key of savedKeys) {
      const before = first.getQueryData(JSON.parse(key));
      const after = restored.getQueryData(JSON.parse(key));
      // toEqual tells a Map from an object, a Date from a string and NaN from null.
      expect({ key, data: after }).toEqual({ key, data: before });
    }
  });

  it("leaves out only what could not come back, and says so on the query", () => {
    const { savedKeys } = returnVisit(first);
    const saved = new Set(savedKeys);
    for (const q of first.getQueryCache().getAll()) {
      if (q.state.status !== "success" || saved.has(JSON.stringify(q.queryKey))) continue;
      // Not saved: it must be marked memory-only, and that must be because JSON would change it.
      expect({ key: q.queryKey, persist: q.meta?.persist }).toEqual({ key: q.queryKey, persist: false });
    }
    for (const q of first.getQueryCache().getAll()) {
      if (saved.has(JSON.stringify(q.queryKey))) expect(survivesJson(q.state.data)).toBe(true);
    }
  });

  it("saves the inbox's rows and builds the same items from them on a return visit", () => {
    const { inboxItems } = require("../lib/inbox");
    const key = queryKeys.inbox(companyIds.join(","));
    const before = first.getQueryData(key) as { trades: unknown[]; congress: unknown[] | null; stakes: unknown[] | null };
    expect(before.trades.length).toBeGreaterThan(0);
    expect(before.congress?.length).toBeGreaterThan(0);
    const { restored, savedKeys } = returnVisit(first);
    expect(savedKeys).toContain(JSON.stringify(key));
    const watched = calendar.slice(0, 12).map((e) => ({ id: String(e.company_id), ticker: String(e.ticker) }));
    const later = Date.parse("2026-11-16T16:00:00Z");
    expect(inboxItems(restored.getQueryData(key), watched, undefined, later)).toEqual(inboxItems(before, watched, undefined, later));
  });

  it("refuses data JSON would change even when nobody marked the query", () => {
    const client = newClient();
    client.setQueryData(["map-inside"], { pages: [{ byCompany: new Map([["a", 1]]) }] });
    client.setQueryData(["date-inside"], [{ at: new Date(0) }]);
    client.setQueryData(["plain"], [{ at: "2026-11-16" }]);
    const { savedKeys } = returnVisit(client);
    expect(savedKeys).toEqual([JSON.stringify(["plain"])]);
  });
});

// --- A screen drawn from the restored cache alone ------------------------------------------------
jest.mock("react-native-safe-area-context", () => {
  const React = require("react");
  const insets = { top: 0, bottom: 0, left: 0, right: 0 };
  return { useSafeAreaInsets: () => insets, SafeAreaInsetsContext: React.createContext(insets) };
});
jest.mock("../components/HeaderActions", () => ({ HeaderActions: () => null }));
jest.mock("../components/BrandRefresh", () => ({
  useBrandRefresh: () => ({ scroll: {} }),
  BrandRefreshView: ({ children }: { children: unknown }) => children,
}));

describe("a return visit with no connection", () => {
  afterEach(() => {
    online = true;
  });

  it("draws the Earnings tab from the saved data alone", async () => {
    const { EarningsScreen } = require("../screens/EarningsScreen");
    const { restored } = returnVisit(first);
    online = false;
    const view = await render(<EarningsScreen />, { wrapper: wrap(restored) });
    // The first report of the week is on screen, from the snapshot alone.
    const biggest = calendar[0] as { ticker: string };
    // (A group's biggest company leads with its name, its ticker under it: "WMT · $979.9B".)
    expect(await view.findAllByText(new RegExp(`^${biggest.ticker}( ·|$)`), {}, { timeout: 5000 })).not.toHaveLength(0);
    expect(view.queryByText(/couldn.t be shown/)).toBeNull();
    view.unmount();
    restored.clear();
  });
});
