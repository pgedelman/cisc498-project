/**
 * The numbers behind pull-to-refresh: how far a pull has to go, how much room
 * the mark keeps while loading, and where the mark sits. Pure functions that
 * also run on the UI thread.
 */

/** How far the page is pulled before letting go refreshes it (points). */
export const PULL_TRIGGER = 76;
/** The room kept open above the page while it loads. */
export const PULL_HOLD = 60;
/** Height of the Keyhole P in the gap. */
export const MARK_HEIGHT = 36;
/** The mark stays at least this long, so a fast answer does not flash. */
export const MIN_SHOWN_MS = 700;
/** If a refresh never starts (offline, nothing to ask for), the mark gives up after this. */
export const NEVER_STARTED_MS = 1200;

/** 0 to 1: how close the pull is to the point where letting go refreshes. */
export function pullProgress(pull: number): number {
  "worklet";
  return Math.min(1, Math.max(0, pull / PULL_TRIGGER));
}

/** How far the page sits below its resting place: the pull itself, or the room held open while loading. */
export function contentShift(pull: number, hold: number): number {
  "worklet";
  return Math.max(Math.max(0, pull), hold * PULL_HOLD);
}

/**
 * How far the list is moved down on top of its own overscroll. While loading
 * it makes up the difference as the pull springs back, so the page settles
 * at the held position without a wobble.
 */
export function holdOffset(pull: number, hold: number): number {
  "worklet";
  return Math.max(0, hold * PULL_HOLD - Math.max(0, pull));
}

/** The mark fades in once the gap is tall enough to hold it. */
export function markOpacity(shift: number): number {
  "worklet";
  return Math.min(1, Math.max(0, (shift - 16) / 24));
}

/** Top of the mark: centred in the gap between the status bar and the page's first line. */
export function markTop(shift: number, topInset: number, padding = 12): number {
  "worklet";
  return topInset + Math.max(2, (shift + padding - MARK_HEIGHT) / 2);
}

/** Size of the green dot: it grows as the page is pulled, swells when letting go will refresh, and beats while loading. */
export function dotScale(progress: number, hold: number, boost: number, beat: number): number {
  "worklet";
  const base = Math.max(progress * progress, Math.min(1, hold));
  return base * (1 + 0.28 * boost) * (0.82 + 0.5 * beat * Math.min(1, hold) + 0.18 * (1 - Math.min(1, hold)));
}

/** How long to wait before the mark may leave, given whether loading was seen to start and how long it has shown. */
export function settleDelay(sawRefreshing: boolean, shownMs: number): number {
  return sawRefreshing ? Math.max(0, MIN_SHOWN_MS - shownMs) : Math.max(0, NEVER_STARTED_MS - shownMs);
}
