/**
 * Rare, large events: the few rows in a list that deserve a second look, and
 * why. One shared rule for every screen that shows them (Today, Insiders, a
 * company page, the inbox). The rules are facts read off the filings, never
 * a score, and they are meant to fire seldom:
 *
 * - an insider's single open-market purchase of $10 million or more
 *   ("Rare: $10M+ buy");
 * - three or more insiders of one company buying on the open market within
 *   10 days of each other, $1 million or more between them ("Cluster buy");
 * - a stock trade a member of Congress reported in a range that starts above
 *   $500,000 (the two highest ranges most reports ever use).
 *
 * Measured on the app's records (snapshot of Nov 16, 2026): 135 of the 7,023
 * open-market rows were purchases of $10 million or more (1 in 52); 331 sat in
 * a 10-day window where three or more insiders bought $1 million or more
 * between them (1 in 21). Without the $1 million floor the window would have
 * caught 1,058 rows, one in seven, which is not rare, so the floor stays.
 * Congress: 16 of 3,165 stock trades, about 1 in 200.
 *
 * A sale by an insider never qualifies, routine or not: large sales are
 * common and say little. Awards, exercises, plan trades and rows with an
 * implausible price are not open-market purchases (`signal_direction` is 0
 * for them), so they never qualify either.
 */

import { countWord } from "./headline";

/** An insider's open-market purchase at or above this is rare: about 1 in 50 of the feed's buys and sells. */
export const LARGE_BUY_MIN = 10_000_000;
/** This many different insiders buying within `CLUSTER_DAYS`, with at least `CLUSTER_TOTAL_MIN` between them, is rare. */
export const CLUSTER_PEOPLE_MIN = 3;
export const CLUSTER_TOTAL_MIN = 1_000_000;
/** The window a cluster buy falls in: the first and last purchase at most this many calendar days apart, counting both. */
export const CLUSTER_DAYS = 10;
/** The low end of the Congress range "$500,001 - $1,000,000": about 1 in 200 reported stock trades start here or higher. */
export const CONGRESS_LARGE_MIN = 500_001;

export type NotableKind = "large-buy" | "cluster-buy" | "congress-large";

export interface Notable {
  kind: NotableKind;
  /** The word label on the row, so the gold is never the only cue: "Rare: $10M+ buy". */
  tag: string;
  /** Why, as a sentence a screen reader adds to the row. */
  reason: string;
}

const LARGE_BUY: Notable = { kind: "large-buy", tag: "Rare: $10M+ buy", reason: "Rare: an open-market purchase of $10 million or more" };

/** A single Form 4 row (or one filing's rows summed): rare only as an open-market purchase of $10 million or more. */
export function notableTrade(trade: { signal_direction: number; total_value: number }): Notable | null {
  return trade.signal_direction > 0 && trade.total_value >= LARGE_BUY_MIN ? LARGE_BUY : null;
}

const dayNumber = (day: string) => Math.round(Date.parse(`${day.slice(0, 10)}T12:00:00Z`) / 86_400_000);

/** True when two days (YYYY-MM-DD) fall within `CLUSTER_DAYS` of each other, counting both. */
export function withinClusterDays(a: string, b: string): boolean {
  return Math.abs(dayNumber(a) - dayNumber(b)) <= CLUSTER_DAYS - 1;
}

/**
 * Several insiders trading together (a feed group, an inbox item): rare when
 * one of them bought $10 million or more, or when three or more bought within
 * 10 days with $1 million or more between them. `firstDay` and `lastDay` are
 * the days traded; without them the window is taken as met.
 */
export function notableCluster(cluster: { kind: "buy" | "sell"; people: number; total: number; firstDay?: string; lastDay?: string; largest?: number }): Notable | null {
  if (cluster.kind !== "buy") return null;
  if ((cluster.largest ?? 0) >= LARGE_BUY_MIN) return { ...LARGE_BUY, reason: "Rare: one of them made an open-market purchase of $10 million or more" };
  const inWindow = !cluster.firstDay || !cluster.lastDay || withinClusterDays(cluster.firstDay, cluster.lastDay);
  if (cluster.people >= CLUSTER_PEOPLE_MIN && cluster.total >= CLUSTER_TOTAL_MIN && inWindow) {
    return { kind: "cluster-buy", tag: "Cluster buy", reason: `Rare: ${countWord(cluster.people, true)} insiders bought $1 million or more between them within ${CLUSTER_DAYS} days` };
  }
  return null;
}

export interface ClusterTrade {
  id: string;
  company_id: string;
  transaction_date: string;
  reporting_owner_name: string;
  insider_cik?: string | null;
  signal_direction: number;
  total_value: number;
}

export interface BuyWindow<T> {
  companyId: string;
  /** First and last day traded in the window. */
  start: string;
  end: string;
  /** Different people (by SEC number, else by filed name). */
  people: number;
  total: number;
  rows: T[];
}

const personOf = (t: ClusterTrade) => t.insider_cik || t.reporting_owner_name.trim().toLowerCase();

/**
 * Every company's newest window of `CLUSTER_DAYS` in which three or more
 * different insiders bought on the open market, among the rows given. The
 * inbox lists these at any size (as the push alert counts them); whether one
 * is rare is `notableCluster`'s call.
 */
export function buyWindows<T extends ClusterTrade>(trades: readonly T[]): BuyWindow<T>[] {
  const byCompany = new Map<string, T[]>();
  for (const t of trades) {
    if (!(t.signal_direction > 0) || !(t.total_value > 0)) continue;
    const list = byCompany.get(t.company_id);
    if (list) list.push(t);
    else byCompany.set(t.company_id, [t]);
  }
  const out: BuyWindow<T>[] = [];
  for (const [companyId, rows] of byCompany) {
    const sorted = [...rows].sort((a, b) => b.transaction_date.localeCompare(a.transaction_date));
    for (const anchor of sorted) {
      const end = anchor.transaction_date.slice(0, 10);
      const inWindow = sorted.filter((r) => r.transaction_date.slice(0, 10) <= end && withinClusterDays(r.transaction_date, end));
      const people = new Set(inWindow.map(personOf));
      if (people.size < CLUSTER_PEOPLE_MIN) continue;
      const start = inWindow.reduce((m, r) => (r.transaction_date < m ? r.transaction_date : m), end).slice(0, 10);
      out.push({ companyId, start, end, people: people.size, total: inWindow.reduce((s, r) => s + r.total_value, 0), rows: inWindow });
      break;
    }
  }
  return out;
}

/**
 * The ids of rows that are part of a cluster buy (three or more insiders of
 * one company within 10 days, $1 million or more between them), among the
 * rows loaded. Any such window counts, not only the newest. Worked out once
 * per list, so each row only looks itself up.
 */
export function clusterBuyIds(trades: readonly ClusterTrade[]): Set<string> {
  const ids = new Set<string>();
  const byCompany = new Map<string, ClusterTrade[]>();
  for (const t of trades) {
    if (!(t.signal_direction > 0) || !(t.total_value > 0)) continue;
    const list = byCompany.get(t.company_id);
    if (list) list.push(t);
    else byCompany.set(t.company_id, [t]);
  }
  for (const rows of byCompany.values()) {
    if (rows.length < CLUSTER_PEOPLE_MIN) continue;
    for (const anchor of rows) {
      const end = anchor.transaction_date.slice(0, 10);
      const inWindow = rows.filter((r) => r.transaction_date.slice(0, 10) <= end && withinClusterDays(r.transaction_date, end));
      if (new Set(inWindow.map(personOf)).size < CLUSTER_PEOPLE_MIN) continue;
      if (inWindow.reduce((s, r) => s + r.total_value, 0) < CLUSTER_TOTAL_MIN) continue;
      for (const r of inWindow) ids.add(r.id);
    }
  }
  return ids;
}

const CLUSTER_ROW: Notable = { kind: "cluster-buy", tag: "Cluster buy", reason: `Rare: one of three or more insiders who bought $1 million or more between them within ${CLUSTER_DAYS} days` };

/** One row of a list: a $10M+ purchase first, else part of a cluster buy (`clusterBuyIds` of the list). */
export function notableRow(trade: { id: string; signal_direction: number; total_value: number }, clusterIds: ReadonlySet<string> | null | undefined): Notable | null {
  return notableTrade(trade) ?? (trade.signal_direction > 0 && clusterIds?.has(trade.id) ? CLUSTER_ROW : null);
}

/** A trade reported by a member of Congress: rare when it is a stock purchase or sale in a range starting above $500,000. */
export function notableCongress(trade: { action: string; asset_class: string; amount_min: number | null }): Notable | null {
  if (trade.asset_class !== "stock" || (trade.action !== "purchase" && trade.action !== "sale")) return null;
  if (trade.amount_min === null || trade.amount_min < CONGRESS_LARGE_MIN) return null;
  return { kind: "congress-large", tag: "Rare: $500K+ trade", reason: "Rare: reported in one of the highest ranges, above $500,000" };
}
