/**
 * Which small drawing sits above an empty, not-found, offline or failed
 * state, and how it moves. All four are the app's own motif, a line and a
 * dot, so the moment with nothing to show still looks like the product.
 */

export type StateMarkKind =
  /** Nothing here yet: a level line with the logo's green dot at its end, breathing. */
  | "empty"
  /** Looked and found nothing: the line draws itself and ends in a hollow ring. */
  | "nomatch"
  /** No connection: the line is dashes that light one after another, searching; the ring is hollow. */
  | "offline"
  /** It failed: the line draws itself and breaks, the second half a step lower. */
  | "error";

/** The mark for an empty state: "No match" (a search or a filter that found nothing) or simply nothing yet. */
export function emptyMark(label: string): StateMarkKind {
  return /no match/i.test(label) ? "nomatch" : "empty";
}

/** The mark for a state that did not load. */
export function errorMark(offline: boolean): StateMarkKind {
  return offline ? "offline" : "error";
}

/**
 * How each mark moves. A loop is at most 1.2 seconds; the others play once.
 * With Reduce Motion none of them moves: the finished drawing is shown.
 */
export const STATE_MARK_MOTION: Record<StateMarkKind, { duration: number; loops: boolean }> = {
  empty: { duration: 1100, loops: true },
  nomatch: { duration: 700, loops: false },
  offline: { duration: 1200, loops: true },
  error: { duration: 640, loops: false },
};

/** A loop may not run longer than this (milliseconds). */
export const STATE_MARK_MAX_LOOP = 1200;

/** How bright dash `index` of `count` is at `t` (0 to 1) of the offline loop: each lights in turn and fades. */
export function dashGlow(t: number, index: number, count: number): number {
  "worklet";
  const phase = (((t - index / count) % 1) + 1) % 1;
  return 0.28 + 0.72 * (1 - phase) * (1 - phase);
}

/** How far a part that draws between `from` and `to` of a one-shot (0 to 1) has got at `t`. */
export function drawn(t: number, from: number, to: number): number {
  "worklet";
  return Math.max(0, Math.min(1, (t - from) / (to - from)));
}
