/**
 * The geometry behind the company chart changing range: the old line bends
 * into the new one instead of being swapped for it.
 *
 * Two ranges rarely have the same number of closes (a week is 5 points, two
 * years about 500), so both lines are re-cut at every position either of
 * them has a point. A straight line cut in more places is the same line, so
 * the first frame is exactly the old chart and the last exactly the new one:
 * nothing is smoothed, nothing snaps.
 */

/** A line across the chart: `ps` runs 0 to 1 left to right, `ys` are heights in points. */
export interface Polyline {
  ps: number[];
  ys: number[];
}

/** Two lines cut at the same positions, ready to blend. */
export interface MorphPair {
  ps: number[];
  from: number[];
  to: number[];
}

/** The chart's line for a series of closes, as drawn: highest close at `pad`, lowest at `height - pad`. */
export function polyline(values: number[], height: number, pad: number): Polyline {
  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = max - min || 1;
  const last = values.length - 1;
  return {
    ps: values.map((_, i) => (last <= 0 ? 0.5 : i / last)),
    ys: values.map((v) => pad + (1 - (v - min) / span) * (height - pad * 2)),
  };
}

/** The line's height at position `p` (clamped to its ends). */
export function heightAt(line: Polyline, p: number): number {
  const { ps, ys } = line;
  const n = ps.length;
  if (n === 0) return 0;
  if (p <= ps[0]) return ys[0];
  if (p >= ps[n - 1]) return ys[n - 1];
  let lo = 0;
  let hi = n - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (ps[mid] <= p) lo = mid;
    else hi = mid;
  }
  const w = ps[hi] - ps[lo];
  return w > 0 ? ys[lo] + ((ys[hi] - ys[lo]) * (p - ps[lo])) / w : ys[lo];
}

const EPSILON = 1e-6;

/** Every position either line has a point at, in order, without near-duplicates. */
export function sharedPositions(a: number[], b: number[]): number[] {
  const out: number[] = [];
  let i = 0;
  let j = 0;
  while (i < a.length || j < b.length) {
    const next = j >= b.length || (i < a.length && a[i] <= b[j]) ? a[i++] : b[j++];
    if (out.length === 0 || next - out[out.length - 1] > EPSILON) out.push(next);
  }
  return out;
}

/** Both lines cut at the same positions. */
export function morphPair(from: Polyline, to: Polyline): MorphPair {
  const ps = sharedPositions(from.ps, to.ps);
  return { ps, from: ps.map((p) => heightAt(from, p)), to: ps.map((p) => heightAt(to, p)) };
}

/** The line `t` of the way from one to the other (0 = the old line, 1 = the new). */
export function blend(pair: MorphPair, t: number): Polyline {
  const k = Math.max(0, Math.min(1, t));
  return { ps: pair.ps, ys: pair.from.map((y, i) => y + (pair.to[i] - y) * k) };
}

/** "#RRGGBB" as red, green, blue from 0 to 1 (grey if it is not a six-digit hex colour). */
export function rgb(hex: string): [number, number, number] {
  const m = /^#([0-9a-f]{6})$/i.exec(hex);
  if (!m) return [0.5, 0.5, 0.5];
  const n = parseInt(m[1], 16);
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
}

/**
 * The wash under a line: strongest where it meets the line's highest point,
 * most of it gone a third of the way down, nothing at the bottom edge. Each
 * stop is how far down (0 to 1) and how much of the line's colour is left.
 */
export const FADE_STOPS: readonly { at: number; alpha: number }[] = [
  { at: 0, alpha: 1 },
  { at: 0.34, alpha: 0.42 },
  { at: 0.7, alpha: 0.1 },
  { at: 1, alpha: 0 },
];

/** A two-digit hex alpha for `#RRGGBB` + alpha colours. */
export function alphaHex(alpha: number): string {
  return Math.round(Math.max(0, Math.min(1, alpha)) * 255)
    .toString(16)
    .padStart(2, "0");
}
