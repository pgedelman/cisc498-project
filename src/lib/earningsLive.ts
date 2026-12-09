/**
 * The earnings calendar read straight from the price provider, so dates,
 * estimates and results are current even when the backend's stored calendar
 * has fallen behind. The provider knows symbols only; companies, logos, sizes
 * and what insiders did before each report still come from the backend.
 */

import { knownMarketCap } from "./marketCap";
import { env, hasFinnhubKey } from "../config/env";
import { type EarningsEvent, type EarningsHour, fetchEarningsCalendar, inChunks } from "./earnings";
import { toFinnhubSymbol } from "./finnhub";
import { supabase } from "./supabase";

/** One row of the provider's calendar. */
export interface ProviderEarning {
  symbol: string;
  date: string;
  hour: string | null;
  quarter: number | null;
  year: number | null;
  epsEstimate: number | null;
  epsActual: number | null;
  revenueEstimate: number | null;
  revenueActual: number | null;
}

/** A company the app covers, as the calendar needs it. */
export interface UniverseCompany {
  id: string;
  ticker: string;
  company_name: string;
  logo_url: string | null;
  market_cap: number | null;
}

export interface InsiderCounts {
  buys: number;
  sells: number;
}

const finite = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);
const HOURS = new Set(["bmo", "amc", "dmh"]);

/** Every report the provider lists between two days (inclusive). Throws when the request fails. */
export async function fetchProviderCalendar(from: string, to: string, apiKey: string = env.finnhubApiKey): Promise<ProviderEarning[]> {
  const res = await fetch(`https://finnhub.io/api/v1/calendar/earnings?from=${from}&to=${to}`, { headers: { "X-Finnhub-Token": apiKey } });
  if (!res.ok) throw new Error(`Earnings calendar request failed (${res.status})`);
  const body = (await res.json()) as { earningsCalendar?: Record<string, unknown>[] };
  return (body.earningsCalendar ?? [])
    .filter((r) => typeof r.symbol === "string" && typeof r.date === "string")
    .map((r) => ({
      symbol: String(r.symbol).toUpperCase(),
      date: String(r.date),
      hour: typeof r.hour === "string" && r.hour ? r.hour : null,
      quarter: finite(r.quarter),
      year: finite(r.year),
      epsEstimate: finite(r.epsEstimate),
      epsActual: finite(r.epsActual),
      revenueEstimate: finite(r.revenueEstimate),
      revenueActual: finite(r.revenueActual),
    }));
}

const DAY = 24 * 60 * 60_000;
let universe: { at: number; bySymbol: Promise<Map<string, UniverseCompany>> } | null = null;

/** The companies the app covers, by the provider's symbol. Asked for once a day. */
export function fetchUniverse(now = Date.now()): Promise<Map<string, UniverseCompany>> {
  if (universe && now - universe.at < DAY) return universe.bySymbol;
  const load = async () => {
    const map = new Map<string, UniverseCompany>();
    for (let page = 0; page < 5; page++) {
      const { data, error } = await supabase
        .from("companies")
        .select("id,ticker,company_name,logo_url,market_cap,market_cap_updated_at")
        .eq("in_universe", true)
        .order("ticker")
        .range(page * 1000, page * 1000 + 999);
      if (error) throw error;
      for (const { market_cap_updated_at, ...c } of data ?? []) map.set(toFinnhubSymbol(c.ticker), { ...c, market_cap: knownMarketCap(c.market_cap, market_cap_updated_at) });
      if ((data ?? []).length < 1000) break;
    }
    return map;
  };
  const bySymbol = load();
  universe = { at: now, bySymbol };
  bySymbol.catch(() => {
    universe = null;
  });
  return bySymbol;
}

/** For tests. */
export function resetUniverse() {
  universe = null;
}

const addDays = (day: string, n: number) => new Date(Date.UTC(Number(day.slice(0, 4)), Number(day.slice(5, 7)) - 1, Number(day.slice(8, 10)) + n)).toISOString().slice(0, 10);

/** Open-market buys and sales in the 30 days before each report, for companies the stored calendar does not cover. */
export async function fetchInsiderCounts(reports: { company_id: string; report_date: string }[]): Promise<Map<string, InsiderCounts>> {
  const out = new Map<string, InsiderCounts>();
  if (reports.length === 0) return out;
  const dateOf = new Map(reports.map((r) => [r.company_id, r.report_date]));
  const earliest = addDays(reports.map((r) => r.report_date).sort()[0], -30);
  const rows = await inChunks([...dateOf.keys()], async (chunk) => {
    const { data, error } = await supabase
      .from("insider_transactions")
      .select("company_id,signal_direction,transaction_date")
      .in("company_id", chunk)
      .in("signal_direction", [1, -1])
      .gte("transaction_date", earliest)
      .limit(1000);
    if (error) throw error;
    return data ?? [];
  });
  for (const t of rows) {
    const report = dateOf.get(t.company_id);
    if (!report || !t.transaction_date || t.transaction_date >= report || t.transaction_date < addDays(report, -30)) continue;
    const c = out.get(t.company_id) ?? { buys: 0, sells: 0 };
    if (t.signal_direction === 1) c.buys += 1;
    else c.sells += 1;
    out.set(t.company_id, c);
  }
  return out;
}

/**
 * The provider's calendar as the app's events: only companies the app covers,
 * one report each, with the stored row's insider counts and filing report
 * where there is one. Sorted by day, then the largest companies first.
 */
export function mergeEarnings(
  stored: EarningsEvent[],
  provider: ProviderEarning[],
  companies: Map<string, UniverseCompany>,
  counts: Map<string, InsiderCounts> = new Map(),
): EarningsEvent[] {
  const storedById = new Map(stored.map((e) => [e.company_id, e]));
  const seen = new Set<string>();
  const out: EarningsEvent[] = [];
  for (const p of [...provider].sort((a, b) => a.date.localeCompare(b.date))) {
    const c = companies.get(p.symbol);
    if (!c || seen.has(c.id)) continue;
    seen.add(c.id);
    const old = storedById.get(c.id);
    // Insider counts are measured against the report's day: a stored row for another day does not carry over.
    const sameDay = old && old.report_date === p.date ? old : undefined;
    const n = counts.get(c.id);
    const surprise = p.epsActual !== null && p.epsEstimate !== null && Math.abs(p.epsEstimate) > 1e-9 ? (p.epsActual - p.epsEstimate) / Math.abs(p.epsEstimate) : null;
    out.push({
      company_id: c.id,
      ticker: c.ticker,
      company_name: c.company_name,
      logo_url: c.logo_url,
      market_cap: c.market_cap,
      report_date: p.date,
      hour: (p.hour && HOURS.has(p.hour) ? p.hour : null) as EarningsHour,
      fiscal_year: p.year ?? old?.fiscal_year ?? Number(p.date.slice(0, 4)),
      fiscal_quarter: p.quarter ?? old?.fiscal_quarter ?? 0,
      eps_estimate: p.epsEstimate,
      eps_actual: p.epsActual,
      eps_surprise_pct: surprise,
      revenue_estimate: p.revenueEstimate,
      revenue_actual: p.revenueActual,
      insider_buys_30d: n?.buys ?? sameDay?.insider_buys_30d ?? 0,
      insider_sells_30d: n?.sells ?? sameDay?.insider_sells_30d ?? 0,
      report_id: old?.report_id ?? null,
      report_score: old?.report_score ?? null,
    });
  }
  return out.sort(
    (a, b) => a.report_date.localeCompare(b.report_date) || (b.market_cap ?? -1) - (a.market_cap ?? -1) || a.ticker.localeCompare(b.ticker),
  );
}

/**
 * The calendar between two days. With a provider key it is the provider's
 * calendar; if that cannot be read (no key, offline, rate limit), the stored
 * calendar is returned instead.
 */
export async function fetchLiveEarningsCalendar(from: string, to: string): Promise<EarningsEvent[]> {
  const storedRequest = fetchEarningsCalendar(from, to);
  if (!hasFinnhubKey) return storedRequest;
  let provider: ProviderEarning[];
  let companies: Map<string, UniverseCompany>;
  try {
    [provider, companies] = await Promise.all([fetchProviderCalendar(from, to), fetchUniverse()]);
  } catch {
    return storedRequest;
  }
  const stored = await storedRequest.catch(() => [] as EarningsEvent[]);
  if (provider.length === 0) return stored;
  const first = mergeEarnings(stored, provider, companies);
  const storedDay = new Map(stored.map((e) => [e.company_id, e.report_date]));
  const uncounted = first.filter((e) => storedDay.get(e.company_id) !== e.report_date);
  const counts = await fetchInsiderCounts(uncounted).catch(() => new Map<string, InsiderCounts>());
  return counts.size ? mergeEarnings(stored, provider, companies, counts) : first;
}
