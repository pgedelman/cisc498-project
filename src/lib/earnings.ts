/**
 * Earnings calendar and results as the backend stores them (cached from
 * Finnhub). The calendar on screen is read live: see earningsLive.ts.
 */

import { toApiError } from "./errors";
import { formatChange, formatPercent, formatShortDay } from "./format";
import { supabase } from "./supabase";

export type EarningsHour = "bmo" | "amc" | "dmh" | null;

export interface EarningsEvent {
  company_id: string;
  ticker: string;
  company_name: string;
  logo_url: string | null;
  market_cap: number | null;
  report_date: string;
  hour: EarningsHour;
  fiscal_year: number;
  fiscal_quarter: number;
  eps_estimate: number | null;
  eps_actual: number | null;
  eps_surprise_pct: number | null;
  revenue_estimate: number | null;
  revenue_actual: number | null;
  insider_buys_30d: number;
  insider_sells_30d: number;
  report_id: string | null;
  report_score: number | null;
}

export interface CompanyEarnings {
  fiscal_year: number;
  fiscal_quarter: number;
  report_date: string | null;
  hour: EarningsHour;
  period_end: string | null;
  eps_estimate: number | null;
  eps_actual: number | null;
  eps_surprise_pct: number | null;
  revenue_estimate: number | null;
  revenue_actual: number | null;
}

const num = (v: unknown): number | null => (v === null || v === undefined || v === "" ? null : Number(v));

/** Local calendar day (YYYY-MM-DD), `offset` days from `now`. */
export function localDay(offset = 0, now: Date = new Date()): string {
  const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() + offset);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

const DAY_SHORT = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const DAY_LONG = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

/** When a report is due, as a word: "Today", "Tomorrow", then the weekday ("Mon"), then the date past a week out. */
export function reportDayLabel(reportDate: string, today: string): { short: string; long: string } {
  const at = (day: string) => Date.UTC(Number(day.slice(0, 4)), Number(day.slice(5, 7)) - 1, Number(day.slice(8, 10)));
  const days = Math.round((at(reportDate) - at(today)) / 86_400_000);
  if (days === 0) return { short: "Today", long: "today" };
  if (days === 1) return { short: "Tomorrow", long: "tomorrow" };
  const weekday = new Date(at(reportDate)).getUTCDay();
  if (days > 1 && days < 7) return { short: DAY_SHORT[weekday], long: `on ${DAY_LONG[weekday]}` };
  return { short: formatShortDay(reportDate), long: `on ${formatShortDay(reportDate)}` };
}

export async function fetchEarningsCalendar(from: string, to: string): Promise<EarningsEvent[]> {
  const { data, error, status } = await supabase.rpc("get_earnings_calendar", { from_date: from, to_date: to });
  if (error) throw toApiError(error, status);
  return (data ?? []).map((r) => ({
    ...r,
    hour: (r.hour ?? null) as EarningsHour,
    market_cap: num(r.market_cap),
    eps_estimate: num(r.eps_estimate),
    eps_actual: num(r.eps_actual),
    eps_surprise_pct: num(r.eps_surprise_pct),
    revenue_estimate: num(r.revenue_estimate),
    revenue_actual: num(r.revenue_actual),
  }));
}

export async function fetchCompanyEarnings(companyId: string): Promise<CompanyEarnings[]> {
  const { data, error, status } = await supabase.rpc("get_company_earnings", { target_company_id: companyId });
  if (error) throw toApiError(error, status);
  return (data ?? []).map((r) => ({
    ...r,
    hour: (r.hour ?? null) as EarningsHour,
    eps_estimate: num(r.eps_estimate),
    eps_actual: num(r.eps_actual),
    eps_surprise_pct: num(r.eps_surprise_pct),
    revenue_estimate: num(r.revenue_estimate),
    revenue_actual: num(r.revenue_actual),
  }));
}

/** "$1.85", "-$0.44", or a dash when unknown. */
export const formatEps = (v: number | null) => (v === null ? "\u2014" : `${v < 0 ? "-" : ""}$${Math.abs(v).toFixed(2)}`);

/** " +9.41%" after Beat / Miss; empty when unknown or meaningless (a near-zero estimate). */
export function formatSurprise(pct: number | null): string {
  return pct === null || Math.abs(pct) > 5 ? "" : ` ${formatPercent(pct * 100)}`;
}

/** The same surprise for a label next to Beat / Miss: one decimal and a true minus (" +9.4%", " −8.2%"). */
export function formatSurpriseShort(pct: number | null): string {
  return pct === null || Math.abs(pct) > 5 ? "" : ` ${formatChange(pct)}`;
}

export const HOUR_LABEL: Record<string, string> = { bmo: "Before open", amc: "After close", dmh: "During market" };

export type Outcome = "beat" | "miss" | "inline" | "pending";

/** Beat / miss on EPS, with a 1% band counted as in line. */
export function earningsOutcome(e: Pick<CompanyEarnings, "eps_actual" | "eps_estimate">): Outcome {
  if (e.eps_actual === null) return "pending";
  if (e.eps_estimate === null) return "inline";
  const diff = e.eps_actual - e.eps_estimate;
  const band = Math.max(Math.abs(e.eps_estimate) * 0.01, 0.005);
  if (diff > band) return "beat";
  if (diff < -band) return "miss";
  return "inline";
}

/** The next report on or after `today` (YYYY-MM-DD), from a company's rows. */
export function nextEarnings(rows: CompanyEarnings[], today: string): CompanyEarnings | null {
  return rows
    .filter((r) => r.report_date !== null && r.report_date >= today && r.eps_actual === null)
    .sort((a, b) => a.report_date!.localeCompare(b.report_date!))[0] ?? null;
}

/** Calendar rows grouped by day, in date order (for a SectionList). */
export function groupByDay<T extends { report_date: string }>(rows: T[], descending = false) {
  const days = new Map<string, T[]>();
  for (const r of rows) {
    if (!days.has(r.report_date)) days.set(r.report_date, []);
    days.get(r.report_date)!.push(r);
  }
  return [...days.entries()]
    .sort(([a], [b]) => (descending ? b.localeCompare(a) : a.localeCompare(b)))
    .map(([day, data]) => ({ day, data }));
}

/** Upcoming reports worth a look: insiders bought first, then the biggest companies. */
export function pickUpcoming(events: EarningsEvent[], today: string, n = 4): EarningsEvent[] {
  return events
    .filter((e) => e.report_date >= today && e.eps_actual === null)
    .sort((a, b) =>
      Number(b.insider_buys_30d > 0) - Number(a.insider_buys_30d > 0) ||
      a.report_date.localeCompare(b.report_date) ||
      (b.market_cap ?? 0) - (a.market_cap ?? 0)
    )
    .slice(0, n);
}

/** Just-reported results with the biggest surprise either way, biggest companies first on ties. */
export function pickReported(events: EarningsEvent[], n = 4): EarningsEvent[] {
  return events
    .filter((e) => earningsOutcome(e) !== "pending" && (e.market_cap ?? 0) > 0)
    .sort((a, b) => (b.market_cap ?? 0) - (a.market_cap ?? 0))
    .slice(0, n * 3)
    .sort((a, b) => Math.abs(b.eps_surprise_pct ?? 0) - Math.abs(a.eps_surprise_pct ?? 0))
    .slice(0, n);
}

/**
 * The report date has passed but no result is stored yet: the company has
 * reported (or was due to) and the numbers have not reached the database.
 */
export function awaitingResults(e: Pick<EarningsEvent, "eps_actual" | "report_date">, today: string): boolean {
  return e.eps_actual === null && e.report_date < today;
}

export type CalendarView = "upcoming" | "reported";

/** "Today", "Tomorrow", or "Thu, Nov 6". */
export function dayHeading(day: string, today: string, tomorrow: string, yesterday: string): string {
  if (day === today) return "Today";
  if (day === tomorrow) return "Tomorrow";
  if (day === yesterday) return "Yesterday";
  const [y, m, d] = day.split("-").map(Number);
  const weekday = new Date(y, m - 1, d).toLocaleDateString("en-US", { weekday: "short" });
  return `${weekday}, ${formatShortDay(day)}`;
}

/**
 * Biggest companies first within each day, so the list stays useful in peak season.
 * With `today`, "Just reported" also keeps companies whose date has passed
 * without a stored result (shown as "Results pending") and "This week" drops
 * them, so a late sync never leaves the tab empty or shows the past as upcoming.
 */
export function prepareCalendar(events: EarningsEvent[], view: CalendarView, insidersOnly: boolean, today?: string) {
  const late = (e: EarningsEvent) => today !== undefined && awaitingResults(e, today);
  const rows = events.filter((e) =>
    (view === "upcoming" ? earningsOutcome(e) === "pending" && !late(e) : earningsOutcome(e) !== "pending" || late(e)) &&
    (!insidersOnly || e.insider_buys_30d > 0)
  );
  return groupByDay(rows, view === "reported").map((s) => ({
    ...s,
    data: [...s.data].sort((a, b) => (b.market_cap ?? 0) - (a.market_cap ?? 0)),
  }));
}

/**
 * The companies drawn large on a calendar day: the biggest by market value,
 * and the runner-up on a busy day when it is at least a quarter of the
 * leader's size. A day of one or two companies has no large tile, and a
 * company whose size is unknown is never large.
 */
export function featuredEarnings<T extends { market_cap: number | null }>(day: T[]): T[] {
  const ranked = day.filter((e) => (e.market_cap ?? 0) > 0).sort((a, b) => b.market_cap! - a.market_cap!);
  if (day.length < 3 || ranked.length === 0) return [];
  const out = [ranked[0]];
  if (day.length >= 8 && ranked[1] && ranked[1].market_cap! >= ranked[0].market_cap! * 0.25) out.push(ranked[1]);
  return out;
}

/** The week's biggest reports across every day, largest company first. A company of unknown size is never one. */
export function headliners<T extends { market_cap: number | null }>(days: { data: T[] }[], n = 6): T[] {
  return days
    .flatMap((d) => d.data)
    .filter((e) => (e.market_cap ?? 0) > 0)
    .sort((a, b) => b.market_cap! - a.market_cap!)
    .slice(0, n);
}

export interface ResultTally {
  beat: number;
  inline: number;
  miss: number;
  pending: number;
}

/** How a set of reports landed against expectations. */
export function resultTally(events: Pick<CompanyEarnings, "eps_actual" | "eps_estimate">[]): ResultTally {
  const t: ResultTally = { beat: 0, inline: 0, miss: 0, pending: 0 };
  for (const e of events) t[earningsOutcome(e)] += 1;
  return t;
}
