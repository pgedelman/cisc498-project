/**
 * The maths behind reading the company chart with two fingers: which close a
 * finger is on, how a finger is drawn to an insider trade, what happened
 * between two points, and the "since an insider bought" reading when the
 * earlier point is a purchase. Pure, so it is tested without a chart.
 */

/** The close nearest to `x` on a line `width` wide with `count` closes. */
export function indexAt(x: number, width: number, count: number): number {
  if (count < 2 || !(width > 0)) return 0;
  const last = count - 1;
  return Math.max(0, Math.min(last, Math.round((x / width) * last)));
}

/**
 * Where a finger at `x` lands: the nearest close, unless a trade's dot is
 * within `reach` points, in which case it is drawn to the closest such dot.
 * `snapped` says it landed on a trade.
 */
export function snapIndex(x: number, width: number, count: number, markers: readonly number[], reach: number): { index: number; snapped: boolean } {
  let index = indexAt(x, width, count);
  if (count < 2 || !(width > 0)) return { index, snapped: false };
  const last = count - 1;
  let snapped = false;
  let best = reach;
  for (const m of markers) {
    if (m < 0 || m > last) continue;
    const d = Math.abs((m / last) * width - x);
    if (d < best) {
      best = d;
      index = m;
      snapped = true;
    }
  }
  return { index, snapped };
}

export interface SpanReading {
  /** The earlier and the later point, whichever finger is on which. */
  from: number;
  to: number;
  fromDay: string;
  toDay: string;
  fromPrice: number;
  toPrice: number;
  /** Dollars between the two closes (negative for a fall). */
  change: number;
  /** The same as a fraction (0.12 = +12%); null when the earlier close is not a positive number. */
  percent: number | null;
  /** Trading days from one point to the other. */
  sessions: number;
}

/** What the stock did between two points on the chart, in either order. Null when a point is off the line. */
export function spanReading(closes: readonly number[], days: readonly string[], a: number, b: number): SpanReading | null {
  const from = Math.min(a, b);
  const to = Math.max(a, b);
  if (!Number.isInteger(from) || !Number.isInteger(to) || from < 0 || to >= closes.length || to >= days.length) return null;
  const fromPrice = closes[from];
  const toPrice = closes[to];
  if (!Number.isFinite(fromPrice) || !Number.isFinite(toPrice)) return null;
  return {
    from,
    to,
    fromDay: days[from],
    toDay: days[to],
    fromPrice,
    toPrice,
    change: toPrice - fromPrice,
    percent: fromPrice > 0 ? toPrice / fromPrice - 1 : null,
    sessions: to - from,
  };
}

/** What the anchor needs of a Form 4 row. */
export interface AnchorTrade {
  reporting_owner_name: string;
  owner_title: string | null;
  signal_direction: number;
  shares: number;
  price_per_share: number;
  total_value: number;
}

export interface BuyAnchor {
  /** The buyer as filed; with several buyers on the day, the one who put in the most. */
  owner: string;
  title: string | null;
  /** Different people who bought that day. */
  buyers: number;
  /** Dollars bought that day, everyone together. */
  total: number;
  /** The price the gain is measured from. */
  price: number;
  /**
   * "paid": the price in the filing (share-weighted across the day's buys).
   * "close": that day's close, used when the filing has no usable price or
   * its price is far from the close (a stock that has since split is stored
   * split-adjusted, a filing is not).
   */
  basis: "paid" | "close";
}

/** A filed price further than this from the day's close is not comparable with the line (a split since, a typing slip). */
export const PAID_PRICE_TOLERANCE = 0.25;

/**
 * The open-market purchase a span is anchored to: who bought on that day and
 * the price to measure from. Null when nobody bought there (sales never anchor).
 */
export function buyAnchor(trades: readonly AnchorTrade[], close: number): BuyAnchor | null {
  const buys = trades.filter((t) => t.signal_direction > 0);
  if (buys.length === 0 || !(close > 0)) return null;
  const lead = buys.reduce((best, t) => (t.total_value > best.total_value ? t : best), buys[0]);
  const priced = buys.filter((t) => t.shares > 0 && t.price_per_share > 0);
  const shares = priced.reduce((sum, t) => sum + t.shares, 0);
  const paid = shares > 0 ? priced.reduce((sum, t) => sum + t.shares * t.price_per_share, 0) / shares : null;
  const usable = paid !== null && Math.abs(paid / close - 1) <= PAID_PRICE_TOLERANCE;
  return {
    owner: lead.reporting_owner_name,
    title: lead.owner_title,
    buyers: new Set(buys.map((t) => t.reporting_owner_name.trim().toLowerCase())).size,
    total: buys.reduce((sum, t) => sum + (t.total_value > 0 ? t.total_value : 0), 0),
    price: usable ? paid : close,
    basis: usable ? "paid" : "close",
  };
}

export interface SinceBuy {
  /** Dollars a share gained (or lost) since the purchase. */
  change: number;
  /** The same as a fraction of the purchase price. */
  percent: number;
}

/** The gain since an anchored purchase, up to `price` (the second finger's close, or the latest). */
export function sinceBuy(anchor: BuyAnchor, price: number): SinceBuy | null {
  if (!(anchor.price > 0) || !Number.isFinite(price)) return null;
  return { change: price - anchor.price, percent: price / anchor.price - 1 };
}
