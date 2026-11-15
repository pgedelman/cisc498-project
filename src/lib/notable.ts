/**
 * Rare, large events: the few rows in a list that deserve a second look, and
 * why. The rules are facts read off the filing itself, never a score, and
 * they are meant to fire seldom:
 *
 * - an insider's open-market purchase of $10 million or more;
 * - three or more insiders of one company buying within days of each other,
 *   $1 million or more between them (or any group of buyers whose purchases
 *   together reach $10 million);
 * - a stock trade a member of Congress reported in a range that starts above
 *   $500,000 (the two highest ranges most reports ever use).
 *
 * Measured on the app's own records (Oct 2025 to Nov 2026): 155 of the 5,300
 * rows of the Key trades feed, about 1 in 34 (87 single purchases, 49 groups
 * of three or more, 19 pairs over $10 million); and 16 of 3,165 stock trades
 * reported by members of Congress, about 1 in 200.
 *
 * A sale by an insider never qualifies, routine or not: large sales are
 * common and say little. Awards, exercises, plan trades and rows with an
 * implausible price are not open-market purchases (`signal_direction` is 0
 * for them), so they never qualify either.
 */

import { countWord } from "./headline";

/** An insider's open-market purchase at or above this is rare: about 1 in 50 of the feed's buys and sells. */
export const LARGE_BUY_MIN = 10_000_000;
/** This many different insiders buying together, with at least `CLUSTER_TOTAL_MIN` between them, is rare. */
export const CLUSTER_PEOPLE_MIN = 3;
export const CLUSTER_TOTAL_MIN = 1_000_000;
/** The low end of the Congress range "$500,001 - $1,000,000": about 1 in 200 reported stock trades start here or higher. */
export const CONGRESS_LARGE_MIN = 500_001;

export type NotableKind = "large-buy" | "cluster-buy" | "congress-large";

export interface Notable {
  kind: NotableKind;
  /** The small-caps marker on the row: "LARGE BUY". */
  tag: string;
  /** Why, as a sentence a screen reader adds to the row. */
  reason: string;
}

const LARGE_BUY: Notable = { kind: "large-buy", tag: "Large buy", reason: "Notable: an open-market purchase of $10 million or more" };

/** A single Form 4 row: notable only as an open-market purchase of $10 million or more. */
export function notableTrade(trade: { signal_direction: number; total_value: number }): Notable | null {
  return trade.signal_direction > 0 && trade.total_value >= LARGE_BUY_MIN ? LARGE_BUY : null;
}

/** Several insiders trading together: notable when three or more bought $1 million or more between them, or when the buyers together put in $10 million. */
export function notableCluster(cluster: { kind: "buy" | "sell"; people: number; total: number }): Notable | null {
  if (cluster.kind !== "buy") return null;
  if (cluster.people >= CLUSTER_PEOPLE_MIN && cluster.total >= CLUSTER_TOTAL_MIN) {
    return { kind: "cluster-buy", tag: "Cluster buy", reason: `Notable: ${countWord(cluster.people, true)} insiders bought $1 million or more between them within days of each other` };
  }
  return cluster.total >= LARGE_BUY_MIN ? { ...LARGE_BUY, reason: "Notable: insiders bought $10 million or more between them" } : null;
}

/** A trade reported by a member of Congress: notable when it is a stock purchase or sale in a range starting above $500,000. */
export function notableCongress(trade: { action: string; asset_class: string; amount_min: number | null }): Notable | null {
  if (trade.asset_class !== "stock" || (trade.action !== "purchase" && trade.action !== "sale")) return null;
  if (trade.amount_min === null || trade.amount_min < CONGRESS_LARGE_MIN) return null;
  return { kind: "congress-large", tag: "Large trade", reason: "Notable: reported in one of the highest ranges, above $500,000" };
}
