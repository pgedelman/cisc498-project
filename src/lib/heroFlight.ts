/**
 * The logo that travels from the row that was tapped to the top of the
 * company page. Pure geometry and rules, so what flies, from where and
 * whether it should fly at all is tested without a screen.
 */

export interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface Touch {
  x: number;
  y: number;
  /** When the finger went down (ms). */
  at: number;
}

/** A touch older than this did not open the page that is appearing. */
export const TOUCH_WINDOW_MS = 1500;
/** A logo further than this from the finger, up or down, is not in the row that was tapped. */
export const ROW_REACH = 140;

const centre = (r: Rect) => ({ x: r.x + r.width / 2, y: r.y + r.height / 2 });

/** True when the rect has a size and lies inside the window. */
export function onScreen(rect: Rect | null | undefined, window: { width: number; height: number }): rect is Rect {
  if (!rect || !(rect.width > 0) || !(rect.height > 0)) return false;
  if (![rect.x, rect.y, rect.width, rect.height].every(Number.isFinite)) return false;
  return rect.x + rect.width > 0 && rect.y + rect.height > 0 && rect.x < window.width && rect.y < window.height;
}

/**
 * Which of a ticker's logos on screen is the one that was tapped: the one
 * nearest the finger, as long as the touch is recent and the logo is in
 * reach of it (the same row or tile). Null when none qualifies, and the page
 * then opens the ordinary way.
 */
export function pickSource(
  candidates: (Rect | null)[],
  touch: Touch | null,
  now: number,
  window: { width: number; height: number },
): number | null {
  if (!touch || now - touch.at > TOUCH_WINDOW_MS || now < touch.at) return null;
  let best: number | null = null;
  let bestDistance = Infinity;
  candidates.forEach((rect, i) => {
    if (!onScreen(rect, window)) return;
    const c = centre(rect);
    if (Math.abs(c.y - touch.y) > ROW_REACH) return;
    const distance = Math.hypot(c.x - touch.x, c.y - touch.y);
    if (distance < bestDistance) {
      bestDistance = distance;
      best = i;
    }
  });
  return best;
}

/** How long the flight lasts: a little longer for a long way, always short. */
export function flightDuration(from: Rect, to: Rect): number {
  const a = centre(from);
  const b = centre(to);
  const distance = Math.hypot(a.x - b.x, a.y - b.y);
  return Math.round(Math.max(260, Math.min(340, 240 + distance * 0.14)));
}

/**
 * The logo's centre and size at `p` of the way (0 to 1, already eased). It
 * moves in a straight line and changes size evenly, so it lands exactly on
 * the target.
 */
export function flightAt(from: Rect, to: Rect, p: number): { cx: number; cy: number; size: number } {
  "worklet";
  const t = Math.max(0, Math.min(1, p));
  const ax = from.x + from.width / 2;
  const ay = from.y + from.height / 2;
  const bx = to.x + to.width / 2;
  const by = to.y + to.height / 2;
  return { cx: ax + (bx - ax) * t, cy: ay + (by - ay) * t, size: from.width + (to.width - from.width) * t };
}

interface RouteLike {
  key: string;
  name: string;
  params?: object;
}

/**
 * What should fly to a page that has just been pushed: a company page's
 * ticker, a member's page ("MEMBER:<id>") or a fund's ("FUND:<id>"). Null for
 * any other page, and for anything that is not a push (going back, switching
 * tabs, restoring state, replacing params).
 */
export function pushedHero(
  previous: { routes: RouteLike[] } | undefined,
  next: { routes: RouteLike[]; index?: number } | undefined,
): string | null {
  const company = pushedCompany(previous, next);
  if (company) return company;
  if (!previous || !next) return null;
  const top = next.routes[next.index ?? next.routes.length - 1];
  if (!top || next.routes.length <= previous.routes.length || previous.routes.some((r) => r.key === top.key)) return null;
  const params = (top.params ?? {}) as { memberId?: unknown; fundId?: unknown };
  if (top.name === "CongressMember" && typeof params.memberId === "string" && params.memberId) return `MEMBER:${params.memberId}`.toUpperCase();
  if (top.name === "Fund" && typeof params.fundId === "string" && params.fundId) return `FUND:${params.fundId}`.toUpperCase();
  return null;
}

/**
 * The ticker of a company page that has just been pushed: the top route is a
 * company page that was not there before. Going back, switching tabs,
 * restoring state and replacing params are not a push.
 */
export function pushedCompany(
  previous: { routes: RouteLike[] } | undefined,
  next: { routes: RouteLike[]; index?: number } | undefined,
): string | null {
  if (!previous || !next) return null;
  const top = next.routes[next.index ?? next.routes.length - 1];
  if (!top || top.name !== "CompanyDetail") return null;
  if (next.routes.length <= previous.routes.length) return null;
  if (previous.routes.some((r) => r.key === top.key)) return null;
  const ticker = (top.params as { ticker?: unknown } | undefined)?.ticker;
  return typeof ticker === "string" && ticker ? ticker.toUpperCase() : null;
}
