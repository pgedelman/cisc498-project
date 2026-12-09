/**
 * What the Earnings tab says about each report, worked out on the phone from
 * rows the app already stores: a company's record against estimates, how far
 * the stock has moved after its reports, the before-open / after-close split,
 * who bought shares before a report, and the words the tab uses for each.
 * Pure functions, tested in earningsInsight.test.ts.
 */

import { type EarningsEvent, type EarningsHour, earningsOutcome, type Outcome } from "./earnings";
import { dayPhrase, daysBetween, dayWord as sharedDayWord, shortDay, weekdayShort } from "./dates";
import { formatCompactCurrency } from "./format";

// ---------------------------------------------------------------------------
// Track record

/** One past quarter, as the history query returns it. */
export interface PastResult {
  company_id: string;
  fiscal_year: number;
  fiscal_quarter: number;
  report_date: string | null;
  hour: EarningsHour;
  eps_estimate: number | null;
  eps_actual: number | null;
  revenue_estimate?: number | null;
  revenue_actual?: number | null;
}

/** How many past quarters the record and the usual move look back over. */
export const HISTORY_QUARTERS = 8;

/** A dot in the record: beat, miss, in line, or "unknown" (no estimate to compare with). */
export type RecordMark = "beat" | "miss" | "inline" | "unknown";

export interface TrackRecord {
  /** Oldest first, at most eight. */
  marks: RecordMark[];
  beats: number;
  /** Quarters with both an estimate and a result. */
  measured: number;
  /** "Beat 7 of 8", or null when fewer than two quarters can be measured. */
  label: string | null;
}

const quarterKey = (r: { fiscal_year: number; fiscal_quarter: number }) => r.fiscal_year * 10 + r.fiscal_quarter;

/** A company's reported quarters, newest first, at most `n`. Rows without a result are left out. */
export function latestResults<T extends { fiscal_year: number; fiscal_quarter: number; eps_actual: number | null }>(rows: T[], n = HISTORY_QUARTERS): T[] {
  return rows.filter((r) => r.eps_actual !== null).sort((a, b) => quarterKey(b) - quarterKey(a)).slice(0, n);
}

/**
 * Beat / miss / in line for each of the last eight reported quarters, using
 * the app's one rule (`earningsOutcome`: within 1% of the estimate, or half a
 * cent, is in line, so a rounding difference is never a beat).
 */
export function trackRecord(rows: Pick<PastResult, "fiscal_year" | "fiscal_quarter" | "eps_actual" | "eps_estimate">[]): TrackRecord {
  const recent = latestResults(rows).reverse();
  const marks: RecordMark[] = recent.map((r) => (r.eps_estimate === null ? "unknown" : (earningsOutcome(r) as Exclude<Outcome, "pending">)));
  const beats = marks.filter((m) => m === "beat").length;
  const measured = marks.filter((m) => m !== "unknown").length;
  return { marks, beats, measured, label: measured >= 2 ? `Beat ${beats} of ${measured}` : null };
}

/** Group history rows by company. */
export function byCompany<T extends { company_id: string }>(rows: T[]): Map<string, T[]> {
  const out = new Map<string, T[]>();
  for (const r of rows) {
    const list = out.get(r.company_id);
    if (list) list.push(r);
    else out.set(r.company_id, [r]);
  }
  return out;
}

// ---------------------------------------------------------------------------
// How the stock reacted

/** Which closes a reaction is measured between. */
export type ReactionWindow = "same-day" | "next-day" | "two-day";

export interface Reaction {
  move: number;
  window: ReactionWindow;
  /** The session the reaction ends on. */
  day: string;
}

/**
 * The stock's move on the report, from daily closes:
 * - before the open (or during market hours): the close before the report day to the report day's close;
 * - after the close: the report day's close to the next session's close;
 * - time not known: the close before the report day to the session after it,
 *   so the reaction is inside the window whichever it was.
 * Null when a close it needs is missing (a report too recent, or older than the closes).
 */
export function reportReaction(days: string[], closes: number[], reportDate: string, hour: EarningsHour | string | null): Reaction | null {
  // The last session before the report day, and the first on or after it.
  let before = -1;
  for (let i = 0; i < days.length; i++) if (days[i] < reportDate) before = i;
  const onOrAfter = before + 1;
  if (onOrAfter >= days.length) return null;
  const reportedOn = days[onOrAfter] === reportDate;
  let from: number;
  let to: number;
  let window: ReactionWindow;
  if (hour === "amc") {
    // Reported after the close: the report day's close (or the last before it on a holiday), then the next.
    from = reportedOn ? onOrAfter : before;
    to = from + 1;
    window = "next-day";
  } else if (hour === "bmo" || hour === "dmh") {
    from = before;
    to = onOrAfter;
    window = "same-day";
  } else {
    from = before;
    to = reportedOn ? onOrAfter + 1 : onOrAfter;
    window = "two-day";
  }
  if (from < 0 || to >= days.length || !(closes[from] > 0) || !(closes[to] > 0)) return null;
  // A session too far from the report (a gap in the closes) is no reaction to it.
  const gap = (Date.parse(days[to]) - Date.parse(reportDate)) / 86_400_000;
  if (gap > 6 || (Date.parse(reportDate) - Date.parse(days[from])) / 86_400_000 > 6) return null;
  return { move: closes[to] / closes[from] - 1, window, day: days[to] };
}

/** At least this many measured reports before the app says how a stock "usually" moves. */
export const MIN_USUAL_REPORTS = 3;
/** A usual move this large (either way) marks a row and qualifies for "Big movers". */
export const BIG_MOVE = 0.08;

export interface UsualMove {
  /** Average absolute move over the measured reports (0.09 = ±9%). */
  average: number;
  /** How many reports it averages. */
  reports: number;
  /** The most recent measured reaction. */
  last: Reaction & { fiscal_year: number; fiscal_quarter: number };
  /** True when `reports` reaches MIN_USUAL_REPORTS. */
  usual: boolean;
}

/**
 * Average absolute one-session move after each of the last eight reports that
 * have a date and the closes around it. Historical, from daily closes; never
 * an options-implied "expected move".
 */
/** What the usual move reads from a quarter. */
export type DatedResult = Pick<PastResult, "fiscal_year" | "fiscal_quarter" | "report_date" | "hour" | "eps_actual">;

export function usualMove(rows: DatedResult[], days: string[], closes: number[]): UsualMove | null {
  const reactions = latestResults(rows)
    .filter((r) => r.report_date)
    .map((r) => ({ r, x: reportReaction(days, closes, r.report_date!, r.hour) }))
    .filter((p): p is { r: DatedResult; x: Reaction } => p.x !== null);
  if (reactions.length === 0) return null;
  const average = reactions.reduce((s, p) => s + Math.abs(p.x.move), 0) / reactions.length;
  const { r, x } = reactions[0];
  return {
    average,
    reports: reactions.length,
    last: { ...x, fiscal_year: r.fiscal_year, fiscal_quarter: r.fiscal_quarter },
    usual: reactions.length >= MIN_USUAL_REPORTS,
  };
}

/** True when a row earns the "Usually moves ±9%" chip. */
export const isBigMover = (m: UsualMove | null | undefined): boolean => !!m && m.usual && m.average >= BIG_MOVE;

/** "±9%" (whole percent from 10% up, one decimal below). */
export function formatUsualMove(average: number): string {
  const pct = average * 100;
  return `±${pct >= 10 ? Math.round(pct) : pct.toFixed(1).replace(/\.0$/, "")}%`;
}

/** The oldest dated report among rows that could make a usual move, for how far back closes are needed. */
export function oldestDatedReport(rows: DatedResult[]): string | null {
  const dates = latestResults(rows).map((r) => r.report_date).filter((d): d is string => !!d).sort();
  return dates[0] ?? null;
}

/** Companies with enough dated reports to be measured at all (the rest need no closes). */
export function measurableCompanies(history: Map<string, PastResult[]>): string[] {
  return [...history.entries()].filter(([, rows]) => latestResults(rows).filter((r) => r.report_date).length >= MIN_USUAL_REPORTS).map(([id]) => id);
}

/** Trading sessions to ask for so the closes reach back before `oldest` (about 5 sessions a week, plus a margin). */
export function sessionsSince(oldest: string, today: string, max = 520): number {
  const days = Math.max(0, (Date.parse(today) - Date.parse(oldest)) / 86_400_000);
  return Math.min(max, Math.ceil((days * 5) / 7) + 8);
}

/** "Stock +7.2% that day" / "next day" / "over two days", for a result row. */
export function reactionLabel(window: ReactionWindow): string {
  return window === "same-day" ? "that day" : window === "next-day" ? "next day" : "over two days";
}

const pctWord = (x: number) => `${(Math.abs(x) * 100).toFixed(1)}%`;

/** "Stock fell 6.2% the next day", "Stock rose 3.1% that day", "Stock rose 1.0% over the two days around it". */
export function reactionWords(r: Reaction): { verb: string; amount: string; when: string } {
  const verb = r.move > 0 ? "Stock rose" : r.move < 0 ? "Stock fell" : "Stock was flat";
  const when = r.window === "same-day" ? "that day" : r.window === "next-day" ? "the next day" : "over the two days around it";
  return { verb, amount: r.move === 0 ? "" : pctWord(r.move), when };
}

/** "Revenue beat by 6.0%", "Revenue missed by 2.1%", "Revenue in line". */
export function revenueWords(rev: { outcome: "beat" | "miss" | "inline"; surprise: number }): { lead: string; amount: string } {
  if (rev.outcome === "inline") return { lead: "Revenue in line", amount: "" };
  return { lead: `Revenue ${rev.outcome === "beat" ? "beat" : "missed"} by`, amount: pctWord(rev.surprise) };
}

// ---------------------------------------------------------------------------
// Results

/** Revenue against its estimate, with the same 1% band as EPS. */
export function revenueOutcome(actual: number | null, estimate: number | null): { outcome: "beat" | "miss" | "inline"; surprise: number } | null {
  if (actual === null || estimate === null || !(Math.abs(estimate) > 0)) return null;
  const surprise = (actual - estimate) / Math.abs(estimate);
  return { outcome: surprise > 0.01 ? "beat" : surprise < -0.01 ? "miss" : "inline", surprise };
}

/** "+143%", "−88%", "+9.4%": the headline number of a result. */
export function formatSurpriseHeadline(surprise: number): string {
  const pct = surprise * 100;
  const sign = pct > 0 ? "+" : pct < 0 ? "−" : "";
  const abs = Math.abs(pct);
  return `${sign}${abs >= 100 ? Math.round(abs) : abs >= 10 ? abs.toFixed(0) : abs.toFixed(1)}%`;
}

// ---------------------------------------------------------------------------
// Before open / after close

export type HourBucket = "before" | "after" | "unknown";

/** The one way the tab says when in the day a company reports. */
export const HOUR_BUCKET_LABEL: Record<HourBucket, string> = {
  before: "Before the open",
  after: "After the close",
  unknown: "Time not announced",
};

export const hourBucket = (hour: EarningsHour | string | null): HourBucket =>
  hour === "bmo" || hour === "dmh" ? "before" : hour === "amc" ? "after" : "unknown";

/** A day's rows split into before the open, after the close, and time not confirmed (in that order, empty ones left out). */
export function splitByHour<T extends { hour: EarningsHour | string | null }>(rows: T[]): { bucket: HourBucket; data: T[] }[] {
  const order: HourBucket[] = ["before", "after", "unknown"];
  return order.map((bucket) => ({ bucket, data: rows.filter((r) => hourBucket(r.hour) === bucket) })).filter((g) => g.data.length > 0);
}

// ---------------------------------------------------------------------------
// Insiders bought before

/** Days before a report that count for "insiders bought before". */
export const INSIDER_WINDOW_DAYS = 90;

export interface InsiderBuy {
  company_id: string;
  transaction_date: string;
  total_value: number;
  reporting_owner_name: string;
}

export interface InsidersBefore {
  /** Different people who bought. */
  buyers: number;
  /** Open-market purchases. */
  buys: number;
  total: number;
  latest: string;
}

const minusDays = (day: string, n: number) => new Date(Date.parse(`${day}T00:00:00Z`) - n * 86_400_000).toISOString().slice(0, 10);

/** Earliest day the purchases query has to reach, for a set of reports. */
export function insiderWindowStart(reports: { report_date: string }[], days = INSIDER_WINDOW_DAYS): string | null {
  const first = reports.map((r) => r.report_date).sort()[0];
  return first ? minusDays(first, days) : null;
}

/**
 * Open-market purchases in the 90 days before each company's report (the
 * report day itself not included), per company. Only the rows passed in are
 * counted: callers pass purchases (signal_direction 1), never awards or sales.
 */
export function insidersBefore(reports: { company_id: string; report_date: string }[], buys: InsiderBuy[], days = INSIDER_WINDOW_DAYS): Map<string, InsidersBefore> {
  const reportDay = new Map(reports.map((r) => [r.company_id, r.report_date]));
  const acc = new Map<string, { people: Set<string>; buys: number; total: number; latest: string }>();
  for (const b of buys) {
    const day = reportDay.get(b.company_id);
    if (!day || b.transaction_date >= day || b.transaction_date < minusDays(day, days)) continue;
    const a = acc.get(b.company_id) ?? { people: new Set<string>(), buys: 0, total: 0, latest: "" };
    a.people.add(b.reporting_owner_name.trim().toUpperCase());
    a.buys += 1;
    a.total += Math.abs(b.total_value || 0);
    if (b.transaction_date > a.latest) a.latest = b.transaction_date;
    acc.set(b.company_id, a);
  }
  return new Map([...acc.entries()].map(([id, a]) => [id, { buyers: a.people.size, buys: a.buys, total: a.total, latest: a.latest }]));
}

// ---------------------------------------------------------------------------
// Filters

export type EarningsFilter = "all" | "movers" | "insiders" | "watchlist";

export interface FilterContext {
  moves: Map<string, UsualMove | null>;
  insiders: Map<string, InsidersBefore>;
  watchlist: Set<string>;
}

/** Whether a row stays under a filter chip. "All" keeps everything. */
export function passesFilter(e: EarningsEvent, filter: EarningsFilter, ctx: FilterContext): boolean {
  switch (filter) {
    case "movers":
      return isBigMover(ctx.moves.get(e.company_id));
    case "insiders":
      return ctx.insiders.has(e.company_id) || e.insider_buys_30d > 0;
    case "watchlist":
      return ctx.watchlist.has(e.company_id);
    default:
      return true;
  }
}

// ---------------------------------------------------------------------------
// The words: one format for when, and one sentence per fact

const daysFrom = (day: string, today: string) => daysBetween(today, day);

/**
 * The app's day word (see `src/lib/dates.ts`): "Today", "Tomorrow", "Yesterday", "Wed" within six
 * days, else "Nov 24". The tab's window reaches a full week, and since today is already "Today" its
 * last day keeps its weekday too, so a day pill never carries a date beside its count.
 */
export function dayWord(day: string, today: string): string {
  return Math.abs(daysBetween(today, day)) === 7 ? weekdayShort(day) : sharedDayWord(day, today);
}

/** "before the open", "after the close", "during market hours", "time not announced". */
export function hourWords(hour: EarningsHour | string | null): string {
  if (hour === "dmh") return "during market hours";
  return HOUR_BUCKET_LABEL[hourBucket(hour)].toLowerCase();
}

/** The tab's one date format: "Today · after the close", "Wed · before the open", "Nov 24 · time not announced". */
export function whenLabel(day: string, hour: EarningsHour | string | null, today: string): string {
  return `${dayWord(day, today)} · ${hourWords(hour)}`;
}

/** "After the close": the hour alone, for a row under a day heading. */
export function hourLabel(hour: EarningsHour | string | null): string {
  const w = hourWords(hour);
  return w.charAt(0).toUpperCase() + w.slice(1);
}

export interface RecordPart {
  text: string;
  tone: "beat" | "inline" | "miss";
}

/**
 * A record against estimates in words, as parts so each can carry its colour:
 * "Beat estimates 3 of last 4", then " · 1 in line" and " · 1 missed" when
 * there are any. Null under two measured quarters. When a quarter had no
 * estimate the count is of "recent" quarters, never a false "last 4".
 */
export function recordWords(record: TrackRecord | null | undefined): { parts: RecordPart[]; sentence: string } | null {
  if (!record || record.measured < 2) return null;
  const inline = record.marks.filter((m) => m === "inline").length;
  const miss = record.marks.filter((m) => m === "miss").length;
  const span = record.measured === record.marks.length ? `last ${record.measured}` : `${record.measured} recent`;
  const parts: RecordPart[] = [{ text: `Beat estimates ${record.beats} of ${span}`, tone: "beat" }];
  // The separator stays with what follows, so a wrapped line never ends in "·".
  if (inline) parts.push({ text: ` ·\u00A0${inline}\u00A0in\u00A0line`, tone: "inline" });
  if (miss) parts.push({ text: ` ·\u00A0${miss}\u00A0missed`, tone: "miss" });
  const said = [`${record.beats} beat`, inline ? `${inline} in line` : "", miss ? `${miss} missed` : ""].filter(Boolean).join(", ");
  return { parts, sentence: `Against estimates over the ${span} quarters: ${said}.` };
}

/** "7 insiders bought $5.6M in the last 90 days" (or, before the 90-day purchases load, the 30-day count). */
export function insiderWords(before: InsidersBefore | null | undefined, buys30d = 0): string | null {
  if (before && before.buyers > 0) {
    // "in the last 90 days" holds together, so a wrap falls before it, not inside it.
    return `${before.buyers} ${before.buyers === 1 ? "insider" : "insiders"} bought ${formatCompactCurrency(before.total)} in\u00A0the\u00A0last\u00A0${INSIDER_WINDOW_DAYS}\u00A0days`;
  }
  if (before === undefined && buys30d > 0) return `Insiders bought ${buys30d} ${buys30d === 1 ? "time" : "times"} in\u00A0the\u00A0last\u00A030\u00A0days`;
  return null;
}

export interface SummaryPart {
  text: string;
  tone?: "beat" | "miss";
}

/**
 * The tab's one summary line, two lines at most:
 * "63 reports in the next 7 days. Biggest: Nvidia, today after the close." or
 * "39 reported in the past 7 days: 18 beat, 6 in line, 8 missed, 7 not in yet."
 * A result that has not arrived is never counted as a miss.
 */
export function earningsSummary(
  days: { data: EarningsEvent[] }[],
  view: "upcoming" | "reported",
  today: string,
  shortName: (e: EarningsEvent) => string,
): SummaryPart[] | null {
  const all = days.flatMap((d) => d.data);
  if (!all.length) return null;
  if (view === "reported") {
    const t = { beat: 0, inline: 0, miss: 0, pending: 0 };
    for (const e of all) t[earningsOutcome(e)] += 1;
    const head = `${all.length} reported in the past 7 days`;
    if (t.pending === all.length) return [{ text: `${head}. Their results are not in yet.` }];
    // A count and its word stay on one line.
    const nb = (x: string) => x.replace(/ /g, "\u00A0");
    const parts: SummaryPart[] = [{ text: `${head}: ` }, { text: nb(`${t.beat} beat`), tone: "beat" }];
    if (t.inline) parts.push({ text: `, ${nb(`${t.inline} in line`)}` });
    parts.push({ text: ", " }, { text: nb(`${t.miss} missed`), tone: "miss" });
    if (t.pending) parts.push({ text: `, ${nb(`${t.pending} not in yet`)}` });
    parts.push({ text: "." });
    return parts;
  }
  const head = `${all.length} ${all.length === 1 ? "report" : "reports"} in the next 7 days.`;
  const big = all.filter((e) => (e.market_cap ?? 0) > 0).sort((a, b) => b.market_cap! - a.market_cap!)[0];
  if (!big) return [{ text: head }];
  const hour = hourBucket(big.hour) === "unknown" ? "" : ` ${hourWords(big.hour)}`;
  return [{ text: `${head} Biggest: ${shortName(big)}, ${dayPhrase(big.report_date, today)}${hour}.` }];
}

/**
 * The day the list opens on. This week: today when anyone reports today, else
 * the next day with reports. Just reported: the latest day with a result in.
 * Null (the whole week) when there is no such day.
 */
export function defaultDay(days: { day: string; data: EarningsEvent[] }[], view: "upcoming" | "reported", today: string): string | null {
  if (view === "upcoming") return [...days].sort((a, b) => a.day.localeCompare(b.day)).find((d) => d.day >= today && d.data.length > 0)?.day ?? null;
  return [...days].sort((a, b) => b.day.localeCompare(a.day)).find((d) => d.data.some((e) => earningsOutcome(e) !== "pending"))?.day ?? null;
}

/** Below this many matches on the chosen day, turning a filter on shows the whole week instead. */
export const FILTER_DAY_MIN = 3;

/** "Thu, Nov 19": a day with its date, for a line that stands alone. */
export function longDay(day: string): string {
  return `${weekdayShort(day)}, ${shortDay(day)}`;
}

/**
 * "Reports in 3 days", "Reports today", "Reports tomorrow": the company page's countdown.
 */
export function reportsIn(reportDate: string, today: string): string {
  const n = daysFrom(reportDate, today);
  if (n <= 0) return "Reports today";
  if (n === 1) return "Reports tomorrow";
  return `Reports in ${n} days`;
}

// ---------------------------------------------------------------------------
// The company page

export interface EpsColumn {
  key: string;
  /** "Q3 26". */
  label: string;
  fiscal_year: number;
  fiscal_quarter: number;
  mark: RecordMark | "next";
  estimate: number | null;
  actual: number | null;
  /** 0 (bottom) to 1 (top) on the chart, or null when there is no value. */
  estimateY: number | null;
  actualY: number | null;
}

export interface EpsChart {
  columns: EpsColumn[];
  /** Where zero sits (0 to 1) when the values cross it, else null. */
  zeroY: number | null;
}

/**
 * Estimate against actual for the last eight reported quarters, oldest first,
 * then the next quarter's estimate on its own: positions for a dot chart
 * (estimate a hollow mark, actual a filled dot coloured by the outcome).
 */
export function epsChart(
  rows: { fiscal_year: number; fiscal_quarter: number; eps_estimate: number | null; eps_actual: number | null }[],
  next: { fiscal_year: number; fiscal_quarter: number; eps_estimate: number | null } | null,
): EpsChart {
  const past = latestResults(rows).reverse();
  const cols = past.map((r) => ({ ...r, mark: (r.eps_estimate === null ? "unknown" : earningsOutcome(r)) as RecordMark | "next" }));
  const all: { fiscal_year: number; fiscal_quarter: number; eps_estimate: number | null; eps_actual: number | null; mark: RecordMark | "next" }[] = [...cols];
  if (next && next.eps_estimate !== null && !past.some((p) => p.fiscal_year === next.fiscal_year && p.fiscal_quarter === next.fiscal_quarter)) {
    all.push({ fiscal_year: next.fiscal_year, fiscal_quarter: next.fiscal_quarter, eps_estimate: next.eps_estimate, eps_actual: null, mark: "next" });
  }
  const values = all.flatMap((c) => [c.eps_estimate, c.eps_actual]).filter((v): v is number => v !== null);
  if (values.length === 0) return { columns: [], zeroY: null };
  let lo = Math.min(...values);
  let hi = Math.max(...values);
  if (hi - lo < 1e-9) {
    lo -= Math.max(0.01, Math.abs(lo) * 0.1);
    hi += Math.max(0.01, Math.abs(hi) * 0.1);
  }
  const y = (v: number | null) => (v === null ? null : (v - lo) / (hi - lo));
  return {
    columns: all.map((c) => ({
      key: `${c.fiscal_year}-${c.fiscal_quarter}`,
      label: `Q${c.fiscal_quarter} ${String(c.fiscal_year).slice(2)}`,
      fiscal_year: c.fiscal_year,
      fiscal_quarter: c.fiscal_quarter,
      mark: c.mark,
      estimate: c.eps_estimate,
      actual: c.eps_actual,
      estimateY: y(c.eps_estimate),
      actualY: y(c.eps_actual),
    })),
    zeroY: lo < 0 && hi > 0 ? y(0) : null,
  };
}

/** Where past reports fall on a price chart's line (0 to 1 across), for small marks under it. */
export function reportMarks(days: string[], reportDates: string[]): { day: string; p: number }[] {
  if (days.length < 2) return [];
  const out: { day: string; p: number }[] = [];
  for (const d of [...new Set(reportDates)].sort()) {
    if (d < days[0] || d > days[days.length - 1]) continue;
    const i = days.findIndex((x) => x >= d);
    if (i >= 0) out.push({ day: d, p: i / (days.length - 1) });
  }
  return out;
}
