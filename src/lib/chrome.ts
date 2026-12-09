/**
 * The frame of the app, as numbers: the floating tab bar, the one-line header
 * of a tab and how its title settles as the page scrolls, and the soft edges
 * content dissolves into. Pure functions (the scroll ones also run on the UI
 * thread), so the frame is tested without a screen.
 */

/**
 * The floating tab bar: a capsule inset from the screen's edges, standing
 * clear of the home indicator. Content scrolls on under it.
 */
export const TAB_BAR = {
  /** The capsule's height: a 44pt target with the brass dot above the glyph and the word under it. */
  height: 60,
  /** From the screen's side edges. */
  side: 16,
  /** On a small phone, so five labelled tabs keep their room. */
  sideNarrow: 12,
  /** Inside the capsule, before the first tab and after the last: keeps their words clear of the rounded ends. */
  pad: 6,
  /** Never wider than this (a tablet, a desktop browser): it stays a capsule, centred. */
  maxWidth: 520,
  /** From the bottom edge on a phone with no home indicator, and on the web. */
  rest: 12,
  /**
   * On a phone with a home indicator the capsule sits a little way into the
   * indicator's inset, as the system's own floating bar does: the indicator
   * itself only takes the lowest 13pt of it.
   */
  intoInset: 8,
  /** How far above the capsule content starts to dissolve into the page. */
  fade: 32,
  /** How much of the capsule's height, from its bottom edge, stands on the page colour outright: where its words are. */
  ground: 0.3,
} as const;

/** A phone this narrow (an iPhone SE, Display Zoom) gets the tighter frame. */
export const NARROW = 360;

/** How far the capsule's bottom edge sits above the bottom of the screen. */
export function tabBarBottom(bottomInset: number): number {
  return Math.max(TAB_BAR.rest, bottomInset - TAB_BAR.intoInset);
}

/** Where the capsule sits in a window `width` wide: centred, inset from the sides, never wider than `maxWidth`. */
export function tabBarFrame(width: number, bottomInset: number): { left: number; width: number; bottom: number; height: number } {
  const side = width < NARROW ? TAB_BAR.sideNarrow : TAB_BAR.side;
  const w = Math.max(0, Math.min(TAB_BAR.maxWidth, width - side * 2));
  return { left: (width - w) / 2, width: w, bottom: tabBarBottom(bottomInset), height: TAB_BAR.height };
}

/**
 * The room a tab's list must leave at its end so its last row can scroll
 * clear of the capsule: from the bottom of the screen to the capsule's top.
 */
export function tabBarRoom(bottomInset: number): number {
  return tabBarBottom(bottomInset) + TAB_BAR.height;
}

/** The height of the page-coloured fade content dissolves into under the capsule. */
export function tabBarFadeHeight(bottomInset: number): number {
  return tabBarRoom(bottomInset) + TAB_BAR.fade;
}

/**
 * How much of that fade, from the bottom of the screen, is the page colour
 * outright: the gap under the capsule and the part of it its words stand in.
 * Above that the page shows more and more, so a row is seen going under the
 * capsule's top and is gone by the time it reaches the words.
 */
export function tabBarFadeSolid(bottomInset: number): number {
  return tabBarBottom(bottomInset) + TAB_BAR.height * TAB_BAR.ground;
}

/** One tab's width inside a capsule `barWidth` wide. */
export function tabWidth(barWidth: number, count: number): number {
  return count > 0 ? Math.max(0, barWidth - TAB_BAR.pad * 2) / count : 0;
}

/** A tab's word: Geist Medium 11/13, the smallest size on the type scale. */
export const TAB_LABEL = { fontSize: 11, lineHeight: 13, letterSpacing: 0.1 } as const;
/** The widest tab word, "Watchlist", in ems of that face with its tracking (measured: 49.3pt at 11pt). */
const WIDEST_LABEL_EM = 4.49;
/** The most a tab's word may grow with the phone's text size. */
const LABEL_MAX_SCALE = 1.3;
/** The air a word keeps inside its tab, so two long neighbours ("Earnings", "Watchlist") never touch. */
export const TAB_LABEL_AIR = 6;

/**
 * How far the tab words may grow with the phone's text size in a tab this
 * wide, so the longest is never cut and never touches its neighbour: 1.3x
 * where there is room (a large phone), a little less at 390pt, hardly at all
 * on a small one. Every word takes the same cap, so the five stay one size.
 */
export function tabLabelScale(tab: number): number {
  const fits = (tab - TAB_LABEL_AIR) / (WIDEST_LABEL_EM * TAB_LABEL.fontSize);
  return Math.floor(Math.max(1, Math.min(LABEL_MAX_SCALE, fits)) * 100) / 100;
}

/**
 * The top of a tab: one line, the serif title on the left and the screen's
 * actions on the right. It stays at the top of the page; as the page scrolls
 * under it the title settles from Display (34) to Headline (24).
 */
export const HEADER = {
  /** Above the line, under the status bar. */
  top: 8,
  /** The line itself: a 44pt target. */
  row: 44,
  /** Under the line, before the page's first block. */
  bottom: 8,
  /** The title's size at rest and settled: both on the type scale. */
  titleRest: 34,
  titleSettled: 24,
  /** The scroll over which the title settles. */
  settleOver: 44,
  /** The scroll over which the soft edge behind the header appears. */
  edgeOver: 16,
  /** How far below the header content dissolves into the page. */
  tail: 22,
  /** The pitch of the actions: 44pt targets, drawn 6pt closer on a small phone (they still take 44). */
  action: 44,
  actionNarrow: 38,
} as const;

/** The room a tab's header takes at the top of its page. */
export function headerHeight(topInset: number, bottom: number = HEADER.bottom): number {
  return topInset + HEADER.top + HEADER.row + bottom;
}

/** 0 at the top of the page, 1 once the title has settled; eased so it starts at once and lands gently. */
export function settleProgress(scrollY: number): number {
  "worklet";
  const t = Math.min(1, Math.max(0, scrollY / HEADER.settleOver));
  return 1 - (1 - t) * (1 - t);
}

/** The title's scale at `progress` of the way from rest to settled. */
export function titleScale(progress: number): number {
  "worklet";
  const p = Math.min(1, Math.max(0, progress));
  return 1 - p * (1 - HEADER.titleSettled / HEADER.titleRest);
}

/** How much of the soft edge behind the header shows: nothing at the top of the page, all of it once anything has scrolled under. */
export function edgeOpacity(scrollY: number): number {
  "worklet";
  return Math.min(1, Math.max(0, scrollY / HEADER.edgeOver));
}

/**
 * The stops of a soft edge `height` tall whose first `solid` points are the
 * page colour: opaque over the part that must hide what passes (the status
 * bar, a header's line), then easing away to nothing so content dissolves
 * instead of being cut. Each stop is [alpha, percent from the edge].
 */
export function edgeStops(height: number, solid: number): [number, number][] {
  if (!(height > 0)) return [[0, 0], [0, 100]];
  const from = Math.min(100, Math.max(0, (solid / height) * 100));
  const at = (t: number) => Math.round((from + (100 - from) * t) * 10) / 10;
  // Eased, not linear: most of the colour is gone a third of the way down, as on every edge in the app.
  return [[1, 0], [1, at(0)], [0.82, at(0.22)], [0.5, at(0.5)], [0.16, at(0.8)], [0, 100]];
}
