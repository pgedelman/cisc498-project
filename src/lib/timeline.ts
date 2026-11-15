/**
 * A company's recent story in one list: insider trades, earnings and filings
 * merged in date order, newest first. Built from what the company page has
 * already loaded; the words are plain and the entries say where they lead.
 */

import { clusterRoles } from "./clusters";
import { type CompanyEarnings, dayHeading, earningsOutcome, formatEps, localDay } from "./earnings";
import { formatCompactCurrency, prettifyName } from "./format";
import { type InsiderRef, insiderRef } from "./insider";
import { countWord, roleSubject, shortOwner, spelledPercent, stakePhrase } from "./headline";
import type { FilingReport } from "./reports";
import { metricChange } from "./reports";
import { describeTrade, shortRole } from "./signal";
import { rowNote } from "./tradeContext";

export type TimelineTarget =
  /** One Form 4 on SEC EDGAR. */
  | { type: "form4"; accession: string }
  /** The Insider trades section further down the page. */
  | { type: "trades" }
  /** The Earnings section further down the page. */
  | { type: "earnings" }
  | { type: "report"; reportId: string };

export interface TimelineEntry {
  id: string;
  /** YYYY-MM-DD: the day traded, reported or filed. */
  day: string;
  kind: "insider" | "earnings" | "filing";
  /** "Insider", "Earnings", "Filing". */
  tag: string;
  title: string;
  detail: string | null;
  /** "Why this matters" for one insider's trade: one more plain line, or nothing. */
  note?: string | null;
  /** One insider's trade: who, so the entry can open their profile, and the name as the detail line starts with it. */
  insider?: { ref: InsiderRef; label: string };
  /** Money moving: a buy or a beat, a sale or a miss. */
  tone?: "buy" | "sell";
  /** Still to come (the next earnings date). */
  upcoming?: boolean;
  target: TimelineTarget;
}

export interface TimelineTrade {
  id: string;
  accession_number: string;
  transaction_date: string;
  reporting_owner_name: string;
  owner_title: string | null;
  transaction_code: string;
  shares: number;
  price_per_share: number;
  total_value: number;
  signal_direction: number;
  post_transaction_shares?: number | null;
  stake_change_pct?: number | null;
  insider_cik?: string | null;
  is_10b5_1?: boolean | null;
  is_sell_to_cover?: boolean | null;
  is_option_sale?: boolean | null;
  price_suspect?: boolean | null;
  parser_version?: number | null;
}

/** Open-market trades, one entry per day and direction: one person is named by role, several are counted. */
function tradeEntries(trades: TimelineTrade[]): TimelineEntry[] {
  const groups = new Map<string, TimelineTrade[]>();
  for (const t of trades) {
    if (t.signal_direction === 0 || !(t.total_value > 0)) continue;
    const key = `${t.transaction_date}|${t.signal_direction > 0 ? "buy" : "sell"}`;
    groups.set(key, [...(groups.get(key) ?? []), t]);
  }
  return [...groups.entries()].map(([key, list]) => {
    const kind = key.endsWith("buy") ? "buy" : "sell";
    const verb = kind === "buy" ? "bought" : "sold";
    const total = formatCompactCurrency(list.reduce((sum, t) => sum + t.total_value, 0));
    const biggest = [...list].sort((a, b) => b.total_value - a.total_value);
    const people = [...new Map(biggest.map((t) => [t.reporting_owner_name.trim().toLowerCase(), t])).values()];
    const base = { id: `insider-${key}`, day: list[0].transaction_date, kind: "insider" as const, tag: "Insider", tone: kind } as const;
    if (people.length === 1) {
      const t = biggest[0];
      const owner = shortOwner(prettifyName(t.reporting_owner_name));
      return {
        ...base,
        title: `${roleSubject(shortRole(t.owner_title))} ${verb} ${total}`,
        detail: [owner, stakePhrase(describeTrade(t).stakeNote)].filter(Boolean).join(" · "),
        // Worked out from every trade the page holds, so "first" and "largest" mean on record here.
        note: rowNote(t, trades),
        insider: { ref: insiderRef(t), label: owner },
        target: list.length === 1 ? { type: "form4", accession: t.accession_number } : { type: "trades" },
      };
    }
    return {
      ...base,
      title: `${countWord(people.length)} insiders ${verb} ${total}`,
      detail: clusterRoles(people.map((t) => shortRole(t.owner_title))),
      target: { type: "trades" },
    };
  });
}

function earningsEntries(rows: CompanyEarnings[], today: string): TimelineEntry[] {
  const out: TimelineEntry[] = [];
  let upcoming = false;
  for (const r of [...rows].sort((a, b) => (a.report_date ?? "").localeCompare(b.report_date ?? ""))) {
    if (!r.report_date) continue;
    const quarter = `Q${r.fiscal_quarter} ${r.fiscal_year}`;
    const base = { id: `earnings-${r.fiscal_year}-${r.fiscal_quarter}`, day: r.report_date, kind: "earnings" as const, tag: "Earnings", target: { type: "earnings" } as const };
    const outcome = earningsOutcome(r);
    if (outcome === "pending") {
      if (r.report_date < today) {
        out.push({ ...base, title: `Reported ${quarter}`, detail: "Results pending" });
      } else if (!upcoming) {
        // Only the next date: later ones are placeholders.
        upcoming = true;
        const when = dayHeading(r.report_date, today, localDay(1, dayOf(today)), localDay(-1, dayOf(today)));
        const session = r.hour === "bmo" ? ", before the open" : r.hour === "amc" ? ", after the close" : "";
        out.push({
          ...base,
          upcoming: true,
          title: `Reports ${/^(Today|Tomorrow)$/.test(when) ? when.toLowerCase() : when}${session}`,
          detail: [quarter, r.eps_estimate !== null ? `EPS ${formatEps(r.eps_estimate)} expected` : null].filter(Boolean).join(" · "),
        });
      }
      continue;
    }
    const surprise = r.eps_surprise_pct !== null && Math.abs(r.eps_surprise_pct) <= 5 ? ` by ${spelledPercent(r.eps_surprise_pct)}` : "";
    out.push({
      ...base,
      tone: outcome === "beat" ? "buy" : outcome === "miss" ? "sell" : undefined,
      title: outcome === "beat" ? `Earnings beat expectations${surprise}` : outcome === "miss" ? `Earnings missed expectations${surprise}` : "Earnings in line with expectations",
      detail: `${quarter} · EPS ${formatEps(r.eps_actual)}${r.eps_estimate !== null ? ` against ${formatEps(r.eps_estimate)} expected` : ""}`,
    });
  }
  return out;
}

const dayOf = (day: string) => {
  const [y, m, d] = day.split("-").map(Number);
  return new Date(y, m - 1, d);
};

function filingEntry(report: FilingReport | null | undefined): TimelineEntry[] {
  if (!report) return [];
  const added = report.risk_factors_unchanged ? 0 : report.counts.new_risks;
  const revenue = report.metrics.find((m) => m.metric === "revenue");
  const change = revenue ? metricChange(revenue) : null;
  const period = [report.filing.fiscal_period, report.filing.fiscal_year].filter(Boolean).join(" ");
  return [{
    id: `filing-${report.id}`,
    day: report.filing.filed_at.slice(0, 10),
    kind: "filing",
    tag: "Filing",
    title: added > 0 ? `${report.filing.form} filed with ${added} new risk${added === 1 ? "" : "s"}` : `${report.filing.form} filed`,
    detail: [period, change !== null && change !== 0 ? `revenue ${change > 0 ? "grew" : "fell"} ${spelledPercent(change)}` : null].filter(Boolean).join(" · ") || null,
    target: { type: "report", reportId: report.id },
  }];
}

/**
 * Everything in date order, newest first; the next earnings date (if any)
 * leads. On the same day: filing, then earnings, then trades.
 */
export function buildTimeline(input: {
  trades: TimelineTrade[];
  earnings: CompanyEarnings[];
  report: FilingReport | null | undefined;
  /** Local YYYY-MM-DD. */
  today: string;
  /** Nothing older than this many days. */
  days?: number;
}): TimelineEntry[] {
  const from = localDay(-(input.days ?? 365), dayOf(input.today));
  const order = { filing: 0, earnings: 1, insider: 2 } as const;
  return [...tradeEntries(input.trades), ...earningsEntries(input.earnings, input.today), ...filingEntry(input.report)]
    .filter((e) => e.day >= from)
    .sort((a, b) => b.day.localeCompare(a.day) || order[a.kind] - order[b.kind] || a.id.localeCompare(b.id));
}
