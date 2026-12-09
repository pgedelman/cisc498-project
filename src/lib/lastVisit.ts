/**
 * "Since you were last here": what is new on the watchlist since the previous
 * visit. The time of the last visit is kept on the phone; the news itself is
 * read from what Today and the Watchlist already load.
 */

import { dayOf } from "./dates";
import { earningsOutcome, type EarningsEvent } from "./earnings";
import { formatCompactCurrency, formatShares } from "./format";
import { insiderSummary } from "./headline";
import { NEW_POSITION_PCT, shortRole, stakeChangePct } from "./signal";

/** Away this long and the next opening is a new visit. */
export const VISIT_GAP_MS = 30 * 60_000;
/** Nothing older than this is "new", however long the app was closed. */
export const VISIT_MAX_AGE_MS = 14 * 86_400_000;

export interface VisitState {
  /** What counts as new is anything after this (ms). Null on the first run. */
  since: number | null;
  /** When the app was last seen in use (ms). */
  seenAt: number;
}

export function parseVisit(raw: string | null | undefined): VisitState | null {
  try {
    const v = JSON.parse(raw ?? "") as Partial<VisitState> | null;
    if (!v || typeof v.seenAt !== "number" || !Number.isFinite(v.seenAt)) return null;
    return { since: typeof v.since === "number" && Number.isFinite(v.since) ? v.since : null, seenAt: v.seenAt };
  } catch {
    return null;
  }
}

/**
 * Opening the app. On the first run there is nothing to compare with. After
 * a real absence the previous visit becomes the baseline; coming back within
 * half an hour keeps the same baseline, so the strip does not vanish because
 * the phone was locked for a minute.
 */
export function openVisit(stored: VisitState | null, now: number): VisitState {
  if (!stored) return { since: null, seenAt: now };
  if (now - stored.seenAt > VISIT_GAP_MS) return { since: Math.max(stored.seenAt, now - VISIT_MAX_AGE_MS), seenAt: now };
  return { since: stored.since, seenAt: now };
}

export interface SinceItem {
  id: string;
  companyId: string;
  ticker: string;
  logoUrl?: string | null;
  kind: "insider" | "earnings" | "filing";
  /** "CEO bought $1.0M", "New report, 2 new risks", "Beat expectations". */
  text: string;
  tone?: "buy" | "sell";
  /** When it happened (ms), for ordering. */
  at: number;
  reportId?: string;
}

interface WatchedCompany {
  id: string;
  ticker: string;
  logo_url?: string | null;
}

/**
 * What changed at the watched companies after `since`: open-market insider
 * trades (netted per company), a new filing report, and earnings results.
 * Newest first. Empty on the first run, or when nothing is new.
 */
export function sinceLastVisit(input: {
  since: number | null;
  companies: WatchedCompany[];
  trades: { company_id: string; filing_date: string; signal_direction: number; total_value: number; reporting_owner_name: string; owner_title: string | null; transaction_date: string }[];
  reports: Record<string, { reportId: string; createdAt: string; newRisks?: number }>;
  /** Recent earnings events (any company); only watched ones with a result count. */
  reported: Pick<EarningsEvent, "company_id" | "report_date" | "eps_actual" | "eps_estimate" | "fiscal_year" | "fiscal_quarter">[];
}): SinceItem[] {
  const since = input.since;
  if (since === null) return [];
  // The day of the last visit on the phone's calendar: in the UTC day a visit on a New York evening is already tomorrow.
  const sinceDay = dayOf(since);
  const out: SinceItem[] = [];
  for (const c of input.companies) {
    const base = { companyId: c.id, ticker: c.ticker, logoUrl: c.logo_url };
    const fresh = input.trades.filter((t) => t.company_id === c.id && Date.parse(t.filing_date) > since);
    const net = insiderSummary(fresh);
    if (net) {
      const who = net.people > 1 ? `${net.people} insiders` : shortRole(net.title) ?? "Insider";
      out.push({
        ...base,
        id: `insider-${c.id}`,
        kind: "insider",
        text: `${who} ${net.kind === "buy" ? "bought" : "sold"} ${formatCompactCurrency(net.total)}`,
        tone: net.kind,
        at: Math.max(...fresh.map((t) => Date.parse(t.filing_date))),
      });
    }
    const report = input.reports[c.id];
    if (report && Date.parse(report.createdAt) > since) {
      const risks = report.newRisks && report.newRisks > 0 ? `, ${report.newRisks} new risk${report.newRisks === 1 ? "" : "s"}` : "";
      out.push({ ...base, id: `filing-${c.id}`, kind: "filing", text: `New report${risks}`, at: Date.parse(report.createdAt), reportId: report.reportId });
    }
    // Results carry a day, not a time: one reported on the day of the last visit may have landed after it.
    const result = input.reported
      .filter((e) => e.company_id === c.id && e.eps_actual !== null && e.report_date >= sinceDay)
      .sort((a, b) => b.report_date.localeCompare(a.report_date))[0];
    if (result) {
      const outcome = earningsOutcome(result);
      out.push({
        ...base,
        id: `earnings-${c.id}`,
        kind: "earnings",
        text: outcome === "beat" ? "Beat expectations" : outcome === "miss" ? "Missed expectations" : "Reported, in line",
        tone: outcome === "beat" ? "buy" : outcome === "miss" ? "sell" : undefined,
        at: Date.parse(`${result.report_date}T12:00:00Z`),
      });
    }
  }
  return out.sort((a, b) => b.at - a.at || a.id.localeCompare(b.id));
}

/** "2 days ago", "yesterday", "3 hours ago", "earlier today": when the last visit was. */
export function visitAgo(since: number, now: number): string {
  const hours = Math.floor((now - since) / 3_600_000);
  const start = (ms: number) => new Date(ms).setHours(0, 0, 0, 0);
  const days = Math.round((start(now) - start(since)) / 86_400_000);
  if (days >= 2) return `${days} days ago`;
  if (days === 1) return "yesterday";
  if (hours >= 1) return `${hours} hour${hours === 1 ? "" : "s"} ago`;
  return "earlier today";
}

/**
 * One factual line on how a purchase compares with what the insider already
 * held, from the filing's own share counts. Null when the filing does not
 * report holdings.
 */
export function stakeContext(t: { transaction_code: string; shares: number; post_transaction_shares?: number | null; stake_change_pct?: number | null }): string | null {
  const post = t.post_transaction_shares;
  if (post === null || post === undefined || !(post > 0) || !(t.shares > 0)) return null;
  const pct = t.stake_change_pct ?? stakeChangePct(t.transaction_code, t.shares, post);
  const holds = `${formatShares(post)} shares`;
  if (pct === null || pct === undefined) return `They now hold ${holds}.`;
  if (pct >= NEW_POSITION_PCT) return `A first stake: they held no shares before and now hold ${holds}.`;
  const before = post - t.shares;
  if (pct >= 100 && before > 0) {
    const times = post / before;
    return `It multiplied their stake ${times >= 10 ? Math.round(times) : times.toFixed(1).replace(/\.0$/, "")} times, to ${holds}.`;
  }
  const shown = pct < 0.1 ? "under 0.1%" : pct < 1 ? `${pct.toFixed(1)}%` : `${Math.round(pct)}%`;
  return `It added ${shown} to their stake, now ${holds}.`;
}
