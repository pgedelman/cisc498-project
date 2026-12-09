/**
 * The order of the watchlist on this device: which companies are pinned to
 * the top and the order the rest were dragged into. Kept locally (the
 * backend stores only what is watched), so it does not follow the account
 * to another phone.
 */

export interface WatchOrder {
  /** Company ids pinned to the top, in order. */
  pinned: string[];
  /** Company ids in the order they were last arranged. */
  order: string[];
}

export const EMPTY_ORDER: WatchOrder = { pinned: [], order: [] };

/** Anything read from storage, made safe. */
export function parseWatchOrder(raw: string | null | undefined): WatchOrder {
  try {
    const value = JSON.parse(raw ?? "") as Partial<WatchOrder> | null;
    const ids = (list: unknown) => (Array.isArray(list) ? [...new Set(list.filter((id): id is string => typeof id === "string"))] : []);
    return { pinned: ids(value?.pinned), order: ids(value?.order) };
  } catch {
    return EMPTY_ORDER;
  }
}

/**
 * The list as shown: pinned companies first (in pinned order), then the
 * rest. A company never arranged (just added) keeps its place from the
 * server, ahead of the arranged ones, so a new addition shows at the top
 * of the unpinned list.
 */
export function applyWatchOrder<T>(items: T[], idOf: (item: T) => string | null | undefined, prefs: WatchOrder): T[] {
  const rank = (list: string[]) => new Map(list.map((id, i) => [id, i]));
  const pinned = rank(prefs.pinned);
  const order = rank(prefs.order);
  const group = (item: T) => {
    const id = idOf(item) ?? "";
    if (pinned.has(id)) return [0, pinned.get(id)!];
    if (order.has(id)) return [2, order.get(id)!];
    return [1, 0];
  };
  return items
    .map((item, at) => ({ item, at, key: group(item) }))
    .sort((a, b) => a.key[0] - b.key[0] || a.key[1] - b.key[1] || a.at - b.at)
    .map((entry) => entry.item);
}

/** Pins or unpins a company. A newly pinned company goes to the end of the pinned group; an unpinned one to the top of the rest. */
export function togglePinned(prefs: WatchOrder, id: string, shown: string[]): WatchOrder {
  const isPinned = prefs.pinned.includes(id);
  const pinned = isPinned ? prefs.pinned.filter((p) => p !== id) : [...prefs.pinned.filter((p) => shown.includes(p)), id];
  const rest = shown.filter((s) => !pinned.includes(s) && s !== id);
  return { pinned, order: isPinned ? [id, ...rest] : rest };
}

/** Saves a dragged arrangement: `shown` is every company id, top to bottom. */
export function arrange(prefs: WatchOrder, shown: string[]): WatchOrder {
  const pinned = shown.filter((id) => prefs.pinned.includes(id));
  return { pinned, order: shown.filter((id) => !pinned.includes(id)) };
}

/**
 * Where a dragged row may land: it stays inside its own group, so a pinned
 * company never drops below an unpinned one or the other way round.
 */
export function clampToGroup(target: number, isPinned: boolean, pinnedCount: number, total: number): number {
  "worklet";
  const min = isPinned ? 0 : pinnedCount;
  const max = isPinned ? pinnedCount - 1 : total - 1;
  return Math.max(min, Math.min(max, target));
}

/** Moves one id to a new index. */
export function moveId(ids: string[], from: number, to: number): string[] {
  const next = [...ids];
  const [id] = next.splice(from, 1);
  if (id !== undefined) next.splice(to, 0, id);
  return next;
}

/** How a list moved at the last close: how many rose and fell, and the average move. */
export interface DaySummary {
  up: number;
  down: number;
  flat: number;
  /** Mean of the day's moves (0.012 = +1.2%). */
  average: number;
}

export function daySummary(changes: (number | null | undefined)[]): DaySummary | null {
  const known = changes.filter((c): c is number => typeof c === "number" && Number.isFinite(c));
  if (known.length === 0) return null;
  const round = (c: number) => Math.round(c * 10000) / 10000;
  return {
    up: known.filter((c) => round(c) > 0).length,
    down: known.filter((c) => round(c) < 0).length,
    flat: known.filter((c) => round(c) === 0).length,
    average: known.reduce((sum, c) => sum + c, 0) / known.length,
  };
}
