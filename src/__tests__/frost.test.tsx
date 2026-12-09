import { render, screen } from "@testing-library/react-native";
import { quietText } from "../lib/accessibilitySettings";
import { TAB_BAR, tabBarRoom } from "../lib/chrome";
import { contrast, luminance } from "../lib/contrast";
import { FROST_ALPHA, frostedOver, worstUnderBar } from "../lib/frost";
import { colors, getScheme, type Scheme, setScheme } from "../theme";

function inScheme<T>(scheme: Scheme, read: () => T): T {
  const before = getScheme();
  setScheme(scheme);
  try {
    return read();
  } finally {
    setScheme(before);
  }
}

describe("the frosted bars keep their labels AA", () => {
  for (const scheme of ["dark", "light"] as Scheme[]) {
    it(`in ${scheme} mode, whatever scrolls beneath`, () => {
      inScheme(scheme, () => {
        const under = [colors.background, colors.surface, colors.surfaceRaised, worstUnderBar(colors.background, scheme)];
        for (const patch of under) {
          const bar = frostedOver(colors.frost, patch);
          // Tab labels at rest, the current tab and the header's title and buttons.
          expect(contrast(colors.tabInactive, bar)).toBeGreaterThanOrEqual(4.5);
          expect(contrast(colors.text, bar)).toBeGreaterThanOrEqual(7);
          expect(contrast(colors.textMuted, bar)).toBeGreaterThanOrEqual(4.5);
          // The live price beside the ticker in the company page's header.
          expect(contrast(colors.buy, bar)).toBeGreaterThanOrEqual(4.5);
          expect(contrast(colors.sell, bar)).toBeGreaterThanOrEqual(4.5);
        }
      });
    });
  }

  it("lets only a hint of the page through", () => {
    expect(FROST_ALPHA).toBeGreaterThanOrEqual(0.85);
  });
});

describe("the floating tab bar keeps its words AA", () => {
  // The capsule is a step above the page: the card colour at the same 90% over the blur. Its words at rest are
  // the muted grey (the theme's tab grey was tuned for a bar in the page colour and falls short on the card).
  for (const scheme of ["dark", "light"] as Scheme[]) {
    it(`in ${scheme} mode, whatever scrolls beneath`, () => {
      inScheme(scheme, () => {
        const under = [colors.background, colors.surface, colors.surfaceRaised, worstUnderBar(colors.background, scheme)];
        for (const patch of under) {
          const bar = frostedOver(colors.surface, patch);
          expect(contrast(colors.textMuted, bar)).toBeGreaterThanOrEqual(4.5);
          expect(contrast(colors.text, bar)).toBeGreaterThanOrEqual(7);
          // The brass dot and the glyphs are marks, not text: 3:1.
          expect(contrast(colors.accent, bar)).toBeGreaterThanOrEqual(3);
        }
        // Solid (Android, Reduce Transparency): the card colour itself.
        expect(contrast(colors.textMuted, colors.surface)).toBeGreaterThanOrEqual(4.5);
        // With Increase Contrast the words at rest reach 7:1 on it.
        expect(contrast(quietText(true), colors.surface)).toBeGreaterThanOrEqual(7);
      });
    });
  }

  it("is a step above the page in dark mode, and the lightest thing on paper", () => {
    inScheme("dark", () => expect(luminance(colors.surface)).toBeGreaterThan(luminance(colors.background)));
    inScheme("light", () => expect(luminance(colors.surface)).toBeGreaterThan(luminance(colors.background)));
  });
});

describe("on every platform", () => {
  it("the tab bar is laid over the page, and a tab's list runs on under it by the room the bar takes", async () => {
    const { useTabBarSpace } = require("../components/Frosted");
    const { tabBarHeight } = require("../theme");
    const { Text } = require("react-native");
    function Probe() {
      return <Text testID="space">{String(useTabBarSpace())}</Text>;
    }
    await render(<Probe />);
    const space = Number(screen.getByTestId("space").props.children);
    // The safe-area mock has no home indicator here: the capsule's height and its gap from the bottom edge.
    expect(space).toBe(tabBarRoom(0));
    expect(space).toBe(TAB_BAR.rest + TAB_BAR.height);
    // Never less than the theme's own figure for the bar, so nothing padded by that is hidden either.
    expect(space).toBeGreaterThanOrEqual(tabBarHeight);
  });
});
