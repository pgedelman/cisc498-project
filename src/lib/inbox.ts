/**
 * The inbox: notable events at the companies someone watches, in plain words
 * ("CEO Ryan Cohen bought $22.8M of GME"), newest first. Built on the phone
 * from rows the app already reads; nothing is written anywhere. What counts:
 *
 *   buy       an open-market purchase (one Form 4, its buy rows summed), from $10K
 *   sell      an open-market sale of $1M or more in one filing
 *   cluster   three or more insiders bought in the same 10 days (as the push alert counts them)
 *   congress  a member of Congress reported buying or selling the stock
 *   earnings  results came in
 *   report    a 10-K or 10-Q report is ready
 *   stake     someone filed a 5% stake (Schedule 13D or 13G)
 *
 * The account's alert switches decide which kinds show (signed in); a muted
 * company shows nothing. "Unread" is kept on the phone as the time the inbox
 * was last opened, plus the ids of day-only items (results, stakes) seen then,
 * since those carry a day and not a time.
 */

import { amountRange, sumRanges } from "./congress";
import { dayOf } from "./dates";
import { earningsOutcome, formatEps } from "./earnings";
import { formatCompactCurrency } from "./format";
import { insiderName } from "./insider";
import { buyWindows, CLUSTER_DAYS, CLUSTER_PEOPLE_MIN, type Notable, notableCluster, notableTrade } from "./notable";
import { MIN_SIGNAL_VALUE, shortRole } from "./signal";
import { scheduleLabel, stakeHeadline, type StakeSchedule } from "./stakes";

/** How far back the inbox looks. */
export const INBOX_DAYS = 30;
/** A sale is notable from this size (one filing). */
export const NOTABLE_SELL = 1_000_000;
/** A cluster: this many insiders buying one stock within `CLUSTER_DAYS` (the shared rule in notable.ts). */
export const CLUSTER_PEOPLE = CLUSTER_PEOPLE_MIN;
export { CLUSTER_DAYS };

export interface InboxTrade {
  id: string;
  company_id: string;
  accession_number: string;
  filing_date: string;
  transaction_date: string;
  reporting_owner_name: string;
  owner_title: string | null;
  insider_cik: string | null;
  signal_direction: number;
  total_value: number;
}

export interface InboxCongressTrade {
  id: string;
  member_id: string;
  company_id: string | null;
  action: string;
  owner: string;
  amount_min: number;
  amount_max: number | null;
  transaction_date: string;
  filed_date: string;
  member: { full_name: string; chamber: string } | null;
}

export interface InboxEarnings {
  company_id: string;
  fiscal_year: number;
  fiscal_quarter: number;
  report_date: string;
  eps_actual: number | null;
  eps_estimate: number | null;
}

export interface InboxReport {
  id: string;
  company_id: string;
  created_at: string;
}

export interface InboxStake {
  id: string;
  company_id: string | null;
  filer_name: string;
  schedule: StakeSchedule;
  is_amendment: boolean;
  percent_of_class: number | null;
  event_date: string | null;
  filed_date: string;
}

/** What the inbox reads, as it is saved for a return visit: plain rows only. Null: that feature is not switched on. */
export interface InboxData {
  trades: InboxTrade[];
  congress: InboxCongressTrade[] | null;
  earnings: InboxEarnings[];
  reports: InboxReport[];
  stakes: InboxStake[] | null;
}

export interface InboxCompany {
  id: string;
  ticker: string;
  company_name?: string | null;
  logo_url?: string | null;
  muted?: boolean;
}

export type InboxKind = "buy" | "sell" | "cluster" | "congress" | "earnings" | "report" | "stake";

export type InboxTarget =
  | { screen: "company"; companyId: string; ticker: string; highlightAccession?: string; highlight?: "earnings" }
  | { screen: "member"; memberId: string }
  | { screen: "report"; reportId: string; ticker: string }
  | { screen: "stake"; stakeId: string };

export interface InboxItem {
  id: string;
  kind: InboxKind;
  /** When it happened, for order and "unread" (ms). For a day-only item, noon that day. */
  at: number;
  /** The day it is dated (YYYY-MM-DD, the phone's calendar). */
  day: string;
  /** Carries a day and no time (results, stakes): read/unread by id. */
  dayOnly: boolean;
  companyId: string;
  ticker: string;
  logoUrl: string | null;
  text: string;
  tone: "buy" | "sell" | "neutral";
  target: InboxTarget;
  /** A rare event (a $10M+ buy, a cluster buy): the row carries the gold edge and says why. */
  rare?: Notable | null;
}

/** Which kinds show: the account's alert switches when signed in; everything for a guest. */
export interface InboxSwitches {
  buys: boolean;
  clusters: boolean;
  earnings: boolean;
  reports: boolean;
}

export const ALL_SWITCHES: InboxSwitches = { buys: true, clusters: true, earnings: true, reports: true };

const noonOf = (day: string) => {
  const [y, m, d] = day.slice(0, 10).split("-").map(Number);
  return new Date(y, m - 1, d, 12).getTime();
};

/** "CEO Ryan Cohen", "Ryan Cohen" (no title), "10% owner Berkshire Hathaway". */
function who(name: string, title: string | null): string {
  const role = shortRole(title);
  const person = insiderName(name);
  return role ? `${role} ${person}` : person;
}

function memberTitle(m: { full_name: string; chamber: string } | null): string {
  if (!m) return "A member of Congress";
  return `${m.chamber === "senate" ? "Sen." : "Rep."} ${m.full_name}`;
}

/** "Rep. Nancy Pelosi", "Rep. Nancy Pelosi's spouse". */
function congressSubject(t: InboxCongressTrade): string {
  const name = memberTitle(t.member);
  const possessive = `${name}${name.endsWith("s") ? "’" : "’s"}`;
  if (t.owner === "spouse") return `${possessive} spouse`;
  if (t.owner === "joint") return `${possessive} joint account`;
  if (t.owner === "dependent") return `${possessive} child`;
  return name;
}

/** Every notable event at the watched companies, newest first. */
export function inboxItems(data: InboxData | undefined, companies: InboxCompany[], switches: InboxSwitches = ALL_SWITCHES, now = Date.now()): InboxItem[] {
  if (!data) return [];
  const byId = new Map(companies.filter((c) => !c.muted).map((c) => [c.id, c]));
  const since = now - INBOX_DAYS * 86_400_000;
  const out: InboxItem[] = [];
  const base = (c: InboxCompany) => ({ companyId: c.id, ticker: c.ticker, logoUrl: c.logo_url ?? null });

  // Insider trades: one item per filing and side.
  const filings = new Map<string, { rows: InboxTrade[]; side: 1 | -1 }>();
  for (const t of data.trades) {
    if (!byId.has(t.company_id) || t.signal_direction === 0 || !(t.total_value > 0)) continue;
    const side = t.signal_direction > 0 ? 1 : -1;
    const key = `${t.accession_number}|${t.company_id}|${side}`;
    const f = filings.get(key) ?? { rows: [], side };
    f.rows.push(t);
    filings.set(key, f);
  }
  for (const [key, f] of filings) {
    const first = f.rows[0];
    const c = byId.get(first.company_id)!;
    const total = f.rows.reduce((s, r) => s + r.total_value, 0);
    const at = Date.parse(first.filing_date);
    if (!(at >= since)) continue;
    if (f.side > 0 && (!switches.buys || total < MIN_SIGNAL_VALUE)) continue;
    if (f.side < 0 && total < NOTABLE_SELL) continue;
    out.push({
      ...base(c),
      id: `trade:${key}`,
      kind: f.side > 0 ? "buy" : "sell",
      at,
      day: dayOf(at),
      dayOnly: false,
      text: `${who(first.reporting_owner_name, first.owner_title)} ${f.side > 0 ? "bought" : "sold"} ${formatCompactCurrency(total)} of ${c.ticker}`,
      tone: f.side > 0 ? "buy" : "sell",
      target: { screen: "company", companyId: c.id, ticker: c.ticker, highlightAccession: first.accession_number },
      rare: notableTrade({ signal_direction: f.side, total_value: total }),
    });
  }

  // Cluster buys: the newest window per company in which three or more people bought.
  if (switches.clusters) {
    for (const w of buyWindows(data.trades.filter((t) => byId.has(t.company_id)))) {
      const c = byId.get(w.companyId)!;
      const at = Math.max(...w.rows.map((r) => Date.parse(r.filing_date)));
      if (!(at >= since)) continue;
      out.push({
        ...base(c),
        id: `cluster:${w.companyId}:${shiftDay(w.end, -(CLUSTER_DAYS - 1))}`,
        kind: "cluster",
        at,
        day: dayOf(at),
        dayOnly: false,
        text: `${w.people} insiders bought ${formatCompactCurrency(w.total)} of ${c.ticker} within ${CLUSTER_DAYS} days`,
        tone: "buy",
        target: { screen: "company", companyId: c.id, ticker: c.ticker },
        rare: notableCluster({ kind: "buy", people: w.people, total: w.total, firstDay: w.start, lastDay: w.end, largest: Math.max(...w.rows.map((r) => r.total_value)) }),
      });
    }
  }

  // Congress: one item per member, stock, side and report (a report often lists the same trade twice, for two lots).
  const reports = new Map<string, InboxCongressTrade[]>();
  for (const t of data.congress ?? []) {
    if (!t.company_id || !byId.has(t.company_id) || (t.action !== "purchase" && t.action !== "sale")) continue;
    const key = `${t.member_id}|${t.company_id}|${t.action}|${t.owner}|${t.filed_date.slice(0, 10)}`;
    reports.set(key, [...(reports.get(key) ?? []), t]);
  }
  for (const [key, rows] of reports) {
    const t = rows[0];
    const c = byId.get(t.company_id as string)!;
    const at = noonOf(t.filed_date);
    if (!(at >= since)) continue;
    const sum = sumRanges(rows)!;
    const range = amountRange(sum.min, sum.max).replace(/–/g, "\u2060–\u2060");
    out.push({
      ...base(c),
      id: `congress:${rows.length === 1 ? t.id : key}`,
      kind: "congress",
      at,
      day: t.filed_date.slice(0, 10),
      dayOnly: true,
      text: `${congressSubject(t)} ${t.action === "purchase" ? "bought" : "sold"} ${range} of ${c.ticker}${rows.length > 1 ? ` in ${rows.length} trades` : ""}`,
      tone: t.action === "purchase" ? "buy" : "sell",
      target: { screen: "member", memberId: t.member_id },
    });
  }

  if (switches.earnings) {
    for (const e of data.earnings) {
      const c = byId.get(e.company_id);
      if (!c || e.eps_actual === null) continue;
      const at = noonOf(e.report_date);
      if (!(at >= since) || at > now + 86_400_000) continue;
      const outcome = earningsOutcome(e);
      const verdict =
        outcome === "beat" ? `beat the ${formatEps(e.eps_estimate)} estimate` : outcome === "miss" ? `missed the ${formatEps(e.eps_estimate)} estimate` : e.eps_estimate === null ? "no estimate to compare" : "in line with estimates";
      out.push({
        ...base(c),
        id: `earnings:${e.company_id}:${e.fiscal_year}-${e.fiscal_quarter}`,
        kind: "earnings",
        at,
        day: e.report_date.slice(0, 10),
        dayOnly: true,
        text: `${c.ticker} reported Q${e.fiscal_quarter} earnings: ${formatEps(e.eps_actual)} a share, ${verdict}`,
        tone: "neutral",
        target: { screen: "company", companyId: c.id, ticker: c.ticker, highlight: "earnings" },
      });
    }
  }

  if (switches.reports) {
    for (const r of data.reports) {
      const c = byId.get(r.company_id);
      const at = Date.parse(r.created_at);
      if (!c || !(at >= since)) continue;
      out.push({
        ...base(c),
        id: `report:${r.id}`,
        kind: "report",
        at,
        day: dayOf(at),
        dayOnly: false,
        text: `A new report on ${c.ticker}'s latest filing is ready`,
        tone: "neutral",
        target: { screen: "report", reportId: r.id, ticker: c.ticker },
      });
    }
  }

  for (const s of data.stakes ?? []) {
    const c = s.company_id ? byId.get(s.company_id) : undefined;
    if (!c) continue;
    const at = noonOf(s.filed_date);
    if (!(at >= since)) continue;
    out.push({
      ...base(c),
      id: `stake:${s.id}`,
      kind: "stake",
      at,
      day: s.filed_date.slice(0, 10),
      dayOnly: true,
      text: `${stakeHeadline({ ...s, company: { id: c.id, ticker: c.ticker, company_name: c.company_name ?? c.ticker, cik: "" }, subject_name: c.ticker })} · ${scheduleLabel(s.schedule)}`,
      tone: "neutral",
      target: { screen: "stake", stakeId: s.id },
    });
  }

  return out.sort((a, b) => b.at - a.at || a.id.localeCompare(b.id));
}

function shiftDay(day: string, n: number): string {
  const d = new Date(`${day.slice(0, 10)}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

/** When the inbox was last opened, and the day-only items seen then. Saved as JSON. */
export interface InboxSeen {
  at: number;
  ids: string[];
}

/** Reads what storage holds; anything unexpected is "never opened". */
export function parseSeen(raw: string | null): InboxSeen | null {
  if (!raw) return null;
  try {
    const v = JSON.parse(raw) as Partial<InboxSeen>;
    if (typeof v.at !== "number" || !Number.isFinite(v.at)) return null;
    return { at: v.at, ids: Array.isArray(v.ids) ? v.ids.filter((x): x is string => typeof x === "string") : [] };
  } catch {
    return null;
  }
}

/** Not seen yet: newer than the last open, or a day-only item from that day on that was not on screen then. */
export function isUnread(item: Pick<InboxItem, "id" | "at" | "day" | "dayOnly">, seen: InboxSeen | null): boolean {
  if (!seen) return true;
  if (!item.dayOnly) return item.at > seen.at;
  return !seen.ids.includes(item.id) && item.day >= dayOf(seen.at);
}

/** What to save when the inbox is opened: now, and the day-only items on screen (the newest 200). */
export function seenNow(items: InboxItem[], now = Date.now()): InboxSeen {
  return { at: now, ids: items.filter((i) => i.dayOnly).slice(0, 200).map((i) => i.id) };
}

/** The badge: "9+" past nine; null when nothing is new. */
export function badgeText(unread: number): string | null {
  if (unread <= 0) return null;
  return unread > 9 ? "9+" : String(unread);
}
