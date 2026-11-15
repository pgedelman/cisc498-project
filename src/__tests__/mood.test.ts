import { glowAlpha, marketMood, maxGlowAlpha, MOOD_FLAT, MOOD_FULL, NEUTRAL_MOOD } from "../lib/mood";
import { colors, elevation, getScheme, type Scheme, setScheme } from "../theme";
import { contrast, over } from "../lib/contrast";

describe("marketMood", () => {
  it("is neutral when there is nothing to read", () => {
    expect(marketMood([])).toEqual(NEUTRAL_MOOD);
    expect(marketMood([null, undefined, NaN])).toEqual(NEUTRAL_MOOD);
  });

  it("is neutral when the prices are from an older session", () => {
    expect(marketMood([0.02, 0.018, 0.021], { stale: true })).toEqual(NEUTRAL_MOOD);
  });

  it("is neutral on a flat day, and still says how far it moved", () => {
    expect(marketMood([0.001, -0.0005, 0.0004])).toEqual({ tone: "neutral", strength: 0, change: expect.closeTo(0.0003, 6) });
  });

  it("averages the indexes that have a move", () => {
    const mood = marketMood([0.01, null, 0.006]);
    expect(mood.tone).toBe("up");
    expect(mood.change).toBeCloseTo(0.008);
  });

  it("is down when the indexes fell", () => {
    expect(marketMood([-0.009, -0.012, -0.004]).tone).toBe("down");
  });

  it("grows with the size of the move and stops at a big day", () => {
    const small = marketMood([0.003]);
    const big = marketMood([0.012]);
    expect(small.strength).toBeGreaterThan(0);
    expect(big.strength).toBeGreaterThan(small.strength);
    expect(marketMood([MOOD_FULL]).strength).toBe(1);
    expect(marketMood([0.06]).strength).toBe(1);
    expect(marketMood([-0.06]).strength).toBe(1);
    expect(marketMood([MOOD_FLAT]).strength).toBe(0);
  });

  it("indexes pulling apart can cancel to neutral", () => {
    expect(marketMood([0.01, -0.01]).tone).toBe("neutral");
  });
});

describe("glowAlpha", () => {
  it("is quiet: never more than 14% in dark or 9% on paper, and fainter when neutral", () => {
    expect(maxGlowAlpha("dark")).toBeLessThanOrEqual(0.14);
    expect(maxGlowAlpha("light")).toBeLessThanOrEqual(0.09);
    for (const scheme of ["dark", "light"] as const) {
      expect(glowAlpha(NEUTRAL_MOOD, scheme)).toBeLessThan(glowAlpha(marketMood([0.004]), scheme));
      expect(glowAlpha(marketMood([0.004]), scheme)).toBeLessThan(glowAlpha(marketMood([0.02]), scheme));
    }
  });

  const inScheme = (scheme: Scheme, read: () => void) => {
    const before = getScheme();
    setScheme(scheme);
    try {
      read();
    } finally {
      setScheme(before);
    }
  };

  it.each(["dark", "light"] as const)("never takes text under 4.5:1, even at its brightest point on its strongest day (%s)", (scheme) => {
    inScheme(scheme, () => {
      const inks = { text: colors.text, textSecondary: colors.textSecondary, textMuted: colors.textMuted, accent: colors.accent, buy: colors.buy, sell: colors.sell };
      for (const glow of [colors.buy, colors.sell, colors.accent]) {
        const page = over(glow, maxGlowAlpha(scheme), elevation.canvas);
        for (const [name, ink] of Object.entries(inks)) {
          const ratio = contrast(ink, page);
          if (ratio < 4.5) throw new Error(`${scheme}: ${name} on a ${glow} glow is ${ratio.toFixed(2)}:1`);
        }
      }
    });
  });
});
