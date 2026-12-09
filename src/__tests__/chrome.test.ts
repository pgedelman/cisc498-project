import {
  edgeOpacity,
  edgeStops,
  HEADER,
  headerHeight,
  NARROW,
  settleProgress,
  TAB_BAR,
  TAB_LABEL,
  TAB_LABEL_AIR,
  tabBarBottom,
  tabBarFadeHeight,
  tabBarFadeSolid,
  tabBarFrame,
  tabBarRoom,
  tabLabelScale,
  tabWidth,
  titleScale,
} from "../lib/chrome";
import { gutter, TYPE_SIZES } from "../theme";

/**
 * Widths measured with the app's own fonts (Geist Medium 11 with 0.1 tracking for the tab words,
 * Instrument Serif 34 at -0.7 for the titles), in points.
 */
const TAB_WORDS = { Today: 30.81, Insiders: 41.44, Filings: 34.52, Earnings: 45.67, Watchlist: 49.3 };
const TITLES = { Insiders: 85.8, Filings: 71.33, Earnings: 97.88, Watchlist: 97.81 };
/** A screen title may grow this far with the phone's text size (`MAX_SCALE.title` in AppText). */
const TITLE_MAX_SCALE = 1.15;
const WIDTHS = [320, 360, 375, 390, 393, 402, 430, 440];

describe("the floating tab bar", () => {
  it("is a capsule inset from the screen's edges, tighter on a small phone and never wider than a phone's bar", () => {
    expect(tabBarFrame(390, 0)).toEqual({ left: 16, width: 358, bottom: 12, height: 60 });
    expect(tabBarFrame(320, 0)).toEqual({ left: 12, width: 296, bottom: 12, height: 60 });
    // A tablet or a desktop browser: still a capsule, centred.
    const wide = tabBarFrame(1280, 0);
    expect(wide.width).toBe(TAB_BAR.maxWidth);
    expect(wide.left).toBe((1280 - TAB_BAR.maxWidth) / 2);
    for (const w of WIDTHS) {
      const f = tabBarFrame(w, 34);
      expect(f.left).toBeGreaterThanOrEqual(TAB_BAR.sideNarrow);
      expect(f.left + f.width).toBeLessThanOrEqual(w - TAB_BAR.sideNarrow);
      // Fully rounded: its corners are half its height.
      expect(f.height).toBe(TAB_BAR.height);
    }
  });

  it("stands clear of the home indicator, which only takes the lowest 13pt of its inset", () => {
    // No home indicator (an iPhone SE, the web): a small gap from the bottom edge.
    expect(tabBarBottom(0)).toBe(TAB_BAR.rest);
    // A home indicator's 34pt inset: the bar sits a little into it, above the indicator itself.
    expect(tabBarBottom(34)).toBe(26);
    expect(tabBarBottom(34)).toBeGreaterThanOrEqual(13 + 8);
    // A shallow inset (landscape) never brings it closer to the edge than its resting gap.
    expect(tabBarBottom(16)).toBe(TAB_BAR.rest);
  });

  it("tells a list how much room to leave: from the bottom of the screen to the bar's top", () => {
    expect(tabBarRoom(0)).toBe(72);
    expect(tabBarRoom(34)).toBe(86);
    for (const inset of [0, 20, 34]) {
      expect(tabBarRoom(inset)).toBe(tabBarBottom(inset) + TAB_BAR.height);
      // The fade content dissolves into starts above the bar and reaches the bottom of the screen.
      expect(tabBarFadeHeight(inset)).toBeGreaterThan(tabBarRoom(inset));
    }
  });

  it("gives every tab a 44pt target and room for its word at every width", () => {
    for (const w of WIDTHS) {
      const tab = tabWidth(tabBarFrame(w, 0).width, 5);
      expect(tab).toBeGreaterThanOrEqual(44);
      expect(TAB_BAR.height).toBeGreaterThanOrEqual(44);
      for (const word of Object.values(TAB_WORDS)) expect(word).toBeLessThanOrEqual(tab - TAB_LABEL_AIR);
    }
  });

  it("lets the words grow with the phone's text size only as far as the longest still fits, with air around it", () => {
    for (const w of WIDTHS) {
      const tab = tabWidth(tabBarFrame(w, 0).width, 5);
      const scale = tabLabelScale(tab);
      expect(scale).toBeGreaterThanOrEqual(1);
      expect(scale).toBeLessThanOrEqual(1.3);
      // "Watchlist" at its largest is never cut and keeps its air in the tab.
      expect(TAB_WORDS.Watchlist * scale).toBeLessThanOrEqual(tab - TAB_LABEL_AIR);
      // So the two longest neighbours never touch: at least the air is left between them.
      const between = (tab - TAB_WORDS.Earnings * scale) / 2 + (tab - TAB_WORDS.Watchlist * scale) / 2;
      expect(between).toBeGreaterThanOrEqual(TAB_LABEL_AIR / 2);
    }
    // The full 1.3x on a large phone, nearly that at 390pt, hardly any on a 320pt one.
    expect(tabLabelScale(tabWidth(tabBarFrame(430, 0).width, 5))).toBe(1.3);
    expect(tabLabelScale(tabWidth(tabBarFrame(390, 0).width, 5))).toBe(1.27);
    expect(tabLabelScale(tabWidth(tabBarFrame(320, 0).width, 5))).toBe(1.02);
    // The word is on the type scale.
    expect(TYPE_SIZES).toContain(TAB_LABEL.fontSize);
  });
});

describe("a tab's header", () => {
  it("is one 44pt line under the status bar", () => {
    expect(HEADER.row).toBeGreaterThanOrEqual(44);
    expect(headerHeight(0)).toBe(HEADER.top + HEADER.row + HEADER.bottom);
    expect(headerHeight(59)).toBe(59 + HEADER.top + HEADER.row + HEADER.bottom);
    // Today's masthead has no space under its line.
    expect(headerHeight(59, 0)).toBe(59 + HEADER.top + HEADER.row);
  });

  it("fits its title, the screen's own control and the three actions on one line at every width, at the largest text size", () => {
    // The account disc is 34pt in a 44pt target and ends on the gutter.
    const rightPad = gutter - (HEADER.action - 34) / 2;
    for (const w of WIDTHS) {
      const pitch = w < NARROW ? HEADER.actionNarrow : HEADER.action;
      // The first of the four keeps its full 44; the rest follow at the pitch.
      const cluster = HEADER.action + pitch * 3;
      for (const title of Object.values(TITLES)) {
        const needed = gutter + title * TITLE_MAX_SCALE + cluster + rightPad;
        // With a little air between the title and the first control, even on the smallest phone.
        expect({ w, title, fits: needed + 6 <= w }).toEqual({ w, title, fits: true });
      }
    }
  });

  it("settles its title from Display to Headline, both on the type scale, as the page scrolls under it", () => {
    expect(TYPE_SIZES).toContain(HEADER.titleRest);
    expect(TYPE_SIZES).toContain(HEADER.titleSettled);
    expect(settleProgress(0)).toBe(0);
    expect(settleProgress(-40)).toBe(0);
    expect(settleProgress(HEADER.settleOver)).toBe(1);
    expect(settleProgress(4000)).toBe(1);
    expect(titleScale(0)).toBe(1);
    expect(titleScale(1) * HEADER.titleRest).toBeCloseTo(HEADER.titleSettled);
    // It only ever shrinks as the page goes on, never back and forth.
    let last = 1;
    for (let y = 0; y <= HEADER.settleOver; y += 2) {
      const scale = titleScale(settleProgress(y));
      expect(scale).toBeLessThanOrEqual(last);
      last = scale;
    }
  });

  it("shows no edge at the top of the page, and all of it once anything has scrolled under", () => {
    expect(edgeOpacity(0)).toBe(0);
    expect(edgeOpacity(-30)).toBe(0);
    expect(edgeOpacity(HEADER.edgeOver / 2)).toBe(0.5);
    expect(edgeOpacity(HEADER.edgeOver)).toBe(1);
    expect(edgeOpacity(900)).toBe(1);
  });
});

describe("a soft edge", () => {
  it("is the page colour over its solid part, then eases away to nothing", () => {
    const stops = edgeStops(100, 40);
    expect(stops[0]).toEqual([1, 0]);
    expect(stops[1]).toEqual([1, 40]);
    expect(stops[stops.length - 1]).toEqual([0, 100]);
    for (let i = 1; i < stops.length; i++) {
      expect(stops[i][0]).toBeLessThanOrEqual(stops[i - 1][0]);
      expect(stops[i][1]).toBeGreaterThanOrEqual(stops[i - 1][1]);
    }
    // Eased: more than half the colour is gone by the middle of the fade.
    const mid = stops.find(([, at]) => at === 70);
    expect(mid?.[0]).toBeLessThanOrEqual(0.5);
  });

  it("copes with no solid part, an all-solid edge and no height", () => {
    expect(edgeStops(22, 0)[1]).toEqual([1, 0]);
    expect(edgeStops(50, 80)[1]).toEqual([1, 100]);
    expect(edgeStops(0, 0)).toEqual([[0, 0], [0, 100]]);
  });

  it("under the tab bar the words stand on the page colour, whatever scrolls beneath", () => {
    // The fade is solid from the bottom of the screen to nearly a third of the way up the capsule, where the words are.
    for (const inset of [0, 34]) {
      const height = tabBarFadeHeight(inset);
      const solid = tabBarFadeSolid(inset);
      expect(solid).toBeGreaterThan(tabBarBottom(inset));
      expect(solid).toBeLessThan(tabBarBottom(inset) + TAB_BAR.height / 2);
      const stops = edgeStops(height, solid);
      const alphaAt = (fromBottom: number) => {
        const at = (fromBottom / height) * 100;
        const i = stops.findIndex(([, p]) => p >= at);
        if (i <= 0) return stops[0][0];
        const [a0, p0] = stops[i - 1];
        const [a1, p1] = stops[i];
        return a0 + ((a1 - a0) * (at - p0)) / Math.max(p1 - p0, 0.0001);
      };
      // The word's line sits 8 to 21pt above the capsule's bottom edge.
      expect(alphaAt(tabBarBottom(inset) + 8)).toBe(1);
      expect(alphaAt(tabBarBottom(inset) + 21)).toBeGreaterThanOrEqual(0.9);
      // And content is still there to see at the capsule's top edge: it scrolls under, it is not cut off.
      expect(alphaAt(tabBarRoom(inset))).toBeLessThan(0.5);
      expect(alphaAt(tabBarRoom(inset))).toBeGreaterThan(0.3);
    }
  });
});
