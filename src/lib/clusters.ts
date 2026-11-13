/**
 * Cluster trades: when several insiders of one company buy (or sell) within a
 * few days of each other, the feed tells it once ("Three Accenture insiders
 * buy") and keeps every trade one tap away. Built from loaded rows only.
 */

import { countWord } from "./headline";

/** Trades join a cluster when they were filed within this many days of its newest one. */
export const CLUSTER_WINDOW_DAYS = 4;

export interface ClusterInput {
  id: string;
  company_id: string;
  filing_date: string;
  transaction_date: string;
  reporting_owner_name: string;
  owner_title: string | null;
  signal_direction: number;
  total_value: number;
}

export interface TradeCluster<T> {
  type: "cluster";
  /** Stable while the cluster keeps its newest trade. */
  id: string;
  kind: "buy" | "sell";
  /** Every trade in the cluster, newest first, as the feed gave them. */
  items: T[];
  /** Distinct insiders. */
  people: number;
  /** Dollars on the cluster's side. */
  total: number;
  /** The newest member's filing time: where the cluster sits in the feed. */
  filing_date: string;
  /** Earliest and latest day traded (YYYY-MM-DD). */
  firstDay: string;
  lastDay: string;
}

export type FeedRow<T> = { type: "trade"; id: string; filing_date: string; item: T } | TradeCluster<T>;

const person = (name: string) => name.trim().toLowerCase();

/**
 * Folds a newest-first feed into rows. Open-market trades (signal_direction
 * not 0) of the same company in the same direction, filed within
 * `CLUSTER_WINDOW_DAYS` of the newest of them, become one cluster when at
 * least two different people are involved. A cluster sits where its newest
 * trade was. Everything else stays a single row, in order.
 */
export function clusterFeed<T extends ClusterInput>(items: T[], windowDays = CLUSTER_WINDOW_DAYS): FeedRow<T>[] {
  const windowMs = windowDays * 86_400_000;
  /** Groups in feed order; a group of one, or of one person, is flattened back to single rows. */
  const groups: { anchor: number; items: T[] }[] = [];
  const open = new Map<string, { anchor: number; items: T[] }>();
  for (const item of items) {
    const key = item.signal_direction !== 0 && item.total_value > 0 ? `${item.company_id}|${item.signal_direction > 0 ? 1 : -1}` : null;
    const filed = Date.parse(item.filing_date);
    const current = key ? open.get(key) : undefined;
    if (current && Number.isFinite(filed) && Math.abs(current.anchor - filed) <= windowMs) {
      current.items.push(item);
      continue;
    }
    const group = { anchor: filed, items: [item] };
    if (key && Number.isFinite(filed)) open.set(key, group);
    groups.push(group);
  }

  // A group by one person is not a cluster: its trades go back to where they were in the feed.
  const position = new Map(items.map((item, i) => [item.id, i]));
  const rows: { at: number; row: FeedRow<T> }[] = [];
  for (const group of groups) {
    const people = new Set(group.items.map((t) => person(t.reporting_owner_name))).size;
    if (group.items.length < 2 || people < 2) {
      for (const item of group.items) rows.push({ at: position.get(item.id) ?? 0, row: { type: "trade", id: item.id, filing_date: item.filing_date, item } });
      continue;
    }
    const first = group.items[0];
    const days = group.items.map((t) => t.transaction_date).sort();
    rows.push({
      at: position.get(first.id) ?? 0,
      row: {
        type: "cluster",
        id: `cluster-${first.id}`,
        kind: first.signal_direction > 0 ? "buy" : "sell",
        items: group.items,
        people,
        total: group.items.reduce((sum, t) => sum + t.total_value, 0),
        filing_date: first.filing_date,
        firstDay: days[0],
        lastDay: days[days.length - 1],
      },
    });
  }
  return rows.sort((a, b) => a.at - b.at).map((r) => r.row);
}

/** "Three Accenture insiders buy" / "Two Pfizer insiders sell": a cluster as a row headline. */
export function clusterHeadline(input: { company: string; people: number; kind: "buy" | "sell" }): string {
  return `${countWord(input.people)} ${input.company} insiders ${input.kind === "buy" ? "buy" : "sell"}`;
}

/**
 * Who is in a cluster, by role, biggest trade first: "CEO, CFO and a director",
 * "CEO, director and 2 others". Roles repeat as a count ("2 directors").
 */
export function clusterRoles(roles: (string | null)[], max = 2): string {
  const counts = new Map<string, number>();
  for (const role of roles) {
    const key = role ?? "insider";
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  const lower = (role: string) => (/^[A-Z0-9%]{2,4}$/.test(role) || /^\d/.test(role) ? role : role.charAt(0).toLowerCase() + role.slice(1));
  const parts = [...counts.entries()].map(([role, n]) => (n > 1 ? `${n} ${lower(role)}s` : lower(role)));
  const shown = parts.slice(0, max);
  const rest = [...counts.values()].slice(max).reduce((a, b) => a + b, 0);
  if (rest > 0) shown.push(`${rest} other${rest === 1 ? "" : "s"}`);
  const text = shown.length > 1 ? `${shown.slice(0, -1).join(", ")} and ${shown[shown.length - 1]}` : shown[0] ?? "";
  return text.charAt(0).toUpperCase() + text.slice(1);
}
