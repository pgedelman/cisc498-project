/**
 * The company page's summary rows: one line for each section that has moved
 * to a view of its own ("Insider trades · 12 · net +$5.2M ›"), and one quiet
 * line for every section with nothing in it ("No Congress trades or fund
 * holdings on record."). Pure: the page hands in what it has loaded.
 */

import type { InsiderTransaction } from "./api";
import { type CompanyEarnings, nextEarnings } from "./earnings";
import { reportsIn, trackRecord } from "./earningsInsight";
import { formatChange, formatCompactCurrency } from "./format";
import { metricChange, type FilingReport } from "./reports";

/** The sections that sit behind a summary row, in the page's order. */
export type CompanySectionKey = "trades" | "earnings" | "filing" | "funds" | "stakes" | "congress";

export const SECTION_TITLE: Record<CompanySectionKey, string> = {
  trades: "Insider trades",
  earnings: "Earnings",
  filing: "Latest filing",
  funds: "Held by funds",
  stakes: "5% holders",
  congress: "Congress trades",
};

/** What a section is called in the quiet line when it is empty. */
const EMPTY_WORDS: Record<CompanySectionKey, string> = {
  trades: "insider trades",
  earnings: "earnings dates",
  filing: "analysed filings",
  funds: "fund holdings",
  stakes: "5% stakes",
  congress: "Congress trades",
};

/**
 * One piece of a summary: words in Geist, a figure in mono, a direction in green or red. A `lead`
 * is the plain word before a coloured figure ("revenue " +15.0%): colour falls on the figure only.
 */
export interface SummaryPart {
  lead?: string;
  text: string;
  mono?: boolean;
  tone?: "buy" | "sell" | "risk";
}

const DAY = 86_400_000;

/**
 * Insider trades: how many open-market buys and sales in the past year and
 * the net of them ("12 · net +$5.2M"). With none in the year it says so;
 * with only routine filings on record, that. Null when there is nothing.
 */
export function tradesSummary(keyTrades: readonly Pick<InsiderTransaction, "transaction_date" | "signal_direction" | "total_value">[], routineFilings: number, today: string): SummaryPart[] | null {
  const from = new Date(Date.parse(today) - 365 * DAY).toISOString().slice(0, 10);
  const year = keyTrades.filter((t) => t.transaction_date >= from && t.signal_direction !== 0);
  if (year.length) {
    const net = year.reduce((sum, t) => sum + Math.sign(t.signal_direction) * (t.total_value || 0), 0);
    return [
      { text: String(year.length), mono: true },
      { text: `net ${net > 0 ? "+" : ""}${formatCompactCurrency(net)}`, mono: true, tone: net > 0 ? "buy" : net < 0 ? "sell" : undefined },
    ];
  }
  if (keyTrades.length) return [{ text: "none in the past year" }];
  if (routineFilings > 0) return [{ text: "routine filings only" }];
  return null;
}

/** Earnings: the record against estimates ("beat 4 of last 4"), or when the next report is. Null when nothing is on record. */
export function earningsSummary(rows: CompanyEarnings[], today: string): SummaryPart[] | null {
  const record = trackRecord(rows);
  const next = nextEarnings(rows, today);
  if (record.measured >= 2) {
    const span = record.measured === record.marks.length ? `last ${record.measured}` : `${record.measured} recent`;
    return [{ text: `beat ${record.beats} of ${span}` }];
  }
  if (next?.report_date) return [{ text: reportsIn(next.report_date, today).replace(/^R/, "r") }];
  if (record.marks.length) return [{ text: `${record.marks.length} report${record.marks.length === 1 ? "" : "s"} on record` }];
  return null;
}

/** The latest filing: its form and the change that matters most ("10-Q · 2 new risks"). Null without one. */
export function filingSummary(report: Pick<FilingReport, "filing" | "counts" | "risk_factors_unchanged" | "metrics"> | null | undefined): SummaryPart[] | null {
  if (!report) return null;
  const parts: SummaryPart[] = [{ text: report.filing.form, mono: true }];
  const revenue = report.metrics.find((m) => m.metric === "revenue");
  const growth = revenue ? metricChange(revenue) : null;
  if (!report.risk_factors_unchanged && report.counts.new_risks > 0) {
    parts.push({ text: `${report.counts.new_risks} new risk${report.counts.new_risks === 1 ? "" : "s"}`, tone: "risk" });
  } else if (growth !== null) {
    parts.push({ lead: "revenue ", text: formatChange(growth), mono: true, tone: growth >= 0 ? "buy" : "sell" });
  } else if (report.risk_factors_unchanged) {
    parts.push({ text: "risks unchanged" });
  }
  return parts;
}

/** A count with its noun: "3 funds", "1 holder". */
export function countSummary(n: number, one: string, many: string): SummaryPart[] | null {
  return n > 0 ? [{ text: `${n} ${n === 1 ? one : many}` }] : null;
}

/** Congress: how many members traded it ("4 members · 9 trades"). */
export function congressSummary(rows: readonly { member_id: string }[]): SummaryPart[] | null {
  if (!rows.length) return null;
  const members = new Set(rows.map((r) => r.member_id)).size;
  return [{ text: `${members} member${members === 1 ? "" : "s"}` }, { text: `${rows.length} trade${rows.length === 1 ? "" : "s"}` }];
}

/** A summary as words, for screen readers: "Insider trades: 12, net +$5.2M." */
export function summarySpoken(key: CompanySectionKey, parts: SummaryPart[]): string {
  return `${SECTION_TITLE[key]}: ${parts.map((p) => `${p.lead ?? ""}${p.text}`).join(", ")}.`;
}

/**
 * The one quiet line for every empty section: "No Congress trades or fund
 * holdings on record." Null when none is empty.
 */
export function emptyLine(keys: readonly CompanySectionKey[]): string | null {
  if (!keys.length) return null;
  const words = keys.map((k) => EMPTY_WORDS[k]);
  const list = words.length === 1 ? words[0] : `${words.slice(0, -1).join(", ")} or ${words[words.length - 1]}`;
  return `No ${list} on record.`;
}
