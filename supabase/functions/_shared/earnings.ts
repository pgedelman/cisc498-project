/**
 * Earnings data from Finnhub's free tier, cached in the database so phones
 * never spend the shared key's 60 calls a minute on it:
 *   /calendar/earnings   every company reporting in a date range (one call)
 *   /stock/earnings      a company's last quarters: EPS estimate vs actual
 *   /stock/profile2      logo and industry (once per company)
 */

import { toFinnhubSymbol } from "./finnhub.ts";

const FINNHUB_BASE = "https://finnhub.io/api/v1";

export interface EarningsRow {
  company_id: string;
  fiscal_year: number;
  fiscal_quarter: number;
  report_date: string | null;
  hour: string | null;
  period_end: string | null;
  eps_estimate: number | null;
  eps_actual: number | null;
  revenue_estimate: number | null;
  revenue_actual: number | null;
}

export interface CompanyRef {
  id: string;
  ticker: string;
}

export interface EarningsRepository {
  companiesByTicker(tickers: string[]): Promise<CompanyRef[]>;
  upsertEarnings(rows: EarningsRow[]): Promise<number>;
  refreshCandidates(kind: "profile" | "history", limit: number): Promise<CompanyRef[]>;
  saveProfile(companyId: string, profile: { logo_url: string | null; industry: string | null }): Promise<void>;
  markEarningsChecked(companyIds: string[]): Promise<void>;
}

const num = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);
const day = (v: unknown): string | null => (typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : null);

/** Finnhub uses dots for share classes (BRK.B); the database uses dashes. */
export const fromFinnhubSymbol = (symbol: string) => symbol.toUpperCase().replace(/\./g, "-");

export class FinnhubClient {
  calls = 0;
  private last = 0;

  constructor(
    private readonly apiKey: string,
    private readonly fetchFn: typeof fetch = fetch,
    /** Spacing between calls; the free tier allows 60 a minute, shared with the app. */
    private readonly spacingMs = 1500,
  ) {}

  private async get<T>(path: string): Promise<T | null> {
    const wait = this.last + this.spacingMs - Date.now();
    if (this.last > 0 && wait > 0) await new Promise((r) => setTimeout(r, wait));
    this.last = Date.now();
    this.calls++;
    try {
      const res = await this.fetchFn(`${FINNHUB_BASE}${path}`, { headers: { "X-Finnhub-Token": this.apiKey } });
      if (!res.ok) {
        await res.body?.cancel();
        console.warn(`[finnhub] ${path.split("?")[0]} -> HTTP ${res.status}`);
        return null;
      }
      return await res.json() as T;
    } catch (err) {
      console.warn(`[finnhub] ${path.split("?")[0]} failed: ${(err as Error).message}`);
      return null;
    }
  }

  /** Every company reporting between two days (YYYY-MM-DD), keyed by our ticker spelling. */
  async calendar(from: string, to: string) {
    const body = await this.get<{ earningsCalendar?: Record<string, unknown>[] }>(
      `/calendar/earnings?from=${from}&to=${to}`,
    );
    return (body?.earningsCalendar ?? []).flatMap((e) => {
      const year = num(e.year);
      const quarter = num(e.quarter);
      if (typeof e.symbol !== "string" || year === null || quarter === null) return [];
      return [{
        ticker: fromFinnhubSymbol(e.symbol),
        fiscal_year: year,
        fiscal_quarter: quarter,
        report_date: day(e.date),
        hour: typeof e.hour === "string" && e.hour ? e.hour : null,
        eps_estimate: num(e.epsEstimate),
        eps_actual: num(e.epsActual),
        revenue_estimate: num(e.revenueEstimate),
        revenue_actual: num(e.revenueActual),
      }];
    });
  }

  /** A company's recent quarters: EPS estimate and actual by fiscal period. */
  async history(ticker: string) {
    const body = await this.get<Record<string, unknown>[]>(`/stock/earnings?symbol=${encodeURIComponent(toFinnhubSymbol(ticker))}`);
    return (Array.isArray(body) ? body : []).flatMap((e) => {
      const year = num(e.year);
      const quarter = num(e.quarter);
      if (year === null || quarter === null) return [];
      return [{
        fiscal_year: year,
        fiscal_quarter: quarter,
        period_end: day(e.period),
        eps_estimate: num(e.estimate),
        eps_actual: num(e.actual),
      }];
    });
  }

  async profile(ticker: string) {
    const body = await this.get<Record<string, unknown>>(`/stock/profile2?symbol=${encodeURIComponent(toFinnhubSymbol(ticker))}`);
    if (!body) return null;
    const logo = typeof body.logo === "string" && body.logo.startsWith("https://") ? body.logo : null;
    const industry = typeof body.finnhubIndustry === "string" && body.finnhubIndustry ? body.finnhubIndustry : null;
    return { logo_url: logo, industry };
  }
}

export interface EarningsRunOptions {
  /** Calendar window around today. */
  daysBack: number;
  daysAhead: number;
  /** Finnhub calls for logos and past results per run (the calendar is one more). */
  profileLimit: number;
  historyLimit: number;
  deadline: number;
  now?: Date;
}

export interface EarningsRunReport {
  calendarEntries: number;
  calendarMatched: number;
  upserted: number;
  histories: number;
  profiles: number;
  finnhubCalls: number;
}

const isoDay = (d: Date) => d.toISOString().slice(0, 10);

/** Finnhub returns at most this many calendar entries per call (the rest are silently dropped). */
export const CALENDAR_CAP = 1500;

/** The calendar for a date range, split in halves until no reply hits the cap. */
export type CalendarEntry = Awaited<ReturnType<FinnhubClient["calendar"]>>[number];

export async function calendarRange(finnhub: FinnhubClient, from: string, to: string): Promise<CalendarEntry[]> {
  const entries = await finnhub.calendar(from, to);
  if (entries.length < CALENDAR_CAP || from === to) return entries;
  const days = (Date.parse(to) - Date.parse(from)) / 86_400_000;
  const mid = isoDay(new Date(Date.parse(from) + Math.floor(days / 2) * 86_400_000));
  const next = isoDay(new Date(Date.parse(mid) + 86_400_000));
  return [...await calendarRange(finnhub, from, mid), ...await calendarRange(finnhub, next, to)];
}

export async function runEarnings(
  deps: { finnhub: FinnhubClient; repo: EarningsRepository },
  options: EarningsRunOptions,
): Promise<EarningsRunReport> {
  const { finnhub, repo } = deps;
  const now = options.now ?? new Date();
  const from = isoDay(new Date(now.getTime() - options.daysBack * 86_400_000));
  const to = isoDay(new Date(now.getTime() + options.daysAhead * 86_400_000));
  const report: EarningsRunReport = {
    calendarEntries: 0,
    calendarMatched: 0,
    upserted: 0,
    histories: 0,
    profiles: 0,
    finnhubCalls: 0,
  };

  // 1. Calendar (whole market), kept for the companies we track.
  const calendar = await calendarRange(finnhub, from, to);
  report.calendarEntries = calendar.length;
  const companies = await repo.companiesByTicker([...new Set(calendar.map((e) => e.ticker))]);
  const idOf = new Map(companies.map((c) => [c.ticker, c.id]));
  const rows: EarningsRow[] = calendar.flatMap(({ ticker, ...e }) => {
    const id = idOf.get(ticker);
    return id ? [{ company_id: id, period_end: null, ...e }] : [];
  });
  report.calendarMatched = rows.length;
  report.upserted += await repo.upsertEarnings(rows);

  // 2. Past results, a batch per run.
  const past = Date.now() < options.deadline ? await repo.refreshCandidates("history", options.historyLimit) : [];
  const checked: string[] = [];
  for (const c of past) {
    if (Date.now() >= options.deadline) break;
    const quarters = await finnhub.history(c.ticker);
    checked.push(c.id);
    if (quarters.length === 0) continue;
    report.histories++;
    report.upserted += await repo.upsertEarnings(quarters.map((q) => ({
      company_id: c.id,
      report_date: null,
      hour: null,
      revenue_estimate: null,
      revenue_actual: null,
      ...q,
    })));
  }
  await repo.markEarningsChecked(checked);

  // 3. Logos, once per company.
  report.profiles = await refreshProfiles(deps, options.profileLimit, options.deadline);
  report.finnhubCalls = finnhub.calls;
  return report;
}

/** Logo and industry for companies never looked up, biggest first; returns how many were saved. */
export async function refreshProfiles(
  deps: { finnhub: FinnhubClient; repo: EarningsRepository },
  limit: number,
  deadline: number,
): Promise<number> {
  const candidates = Date.now() < deadline ? await deps.repo.refreshCandidates("profile", limit) : [];
  let saved = 0;
  for (const c of candidates) {
    // Leave room for the spacing before the next call.
    if (Date.now() + 2_000 >= deadline) break;
    const profile = await deps.finnhub.profile(c.ticker);
    // A failed call is retried on a later run; an empty profile is stored as checked.
    if (profile === null) continue;
    await deps.repo.saveProfile(c.id, profile);
    saved++;
  }
  return saved;
}
