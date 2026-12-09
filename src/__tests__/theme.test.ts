import { colors, elevation, getScheme, lift, type Scheme, setScheme } from "../theme";

/** WCAG relative luminance of "#RRGGBB". */
export function luminance(hex: string): number {
  const n = parseInt(hex.slice(1), 16);
  const channel = (v: number) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * channel((n >> 16) & 255) + 0.7152 * channel((n >> 8) & 255) + 0.0722 * channel(n & 255);
}

export function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

function inScheme<T>(scheme: Scheme, read: () => T): T {
  const before = getScheme();
  setScheme(scheme);
  try {
    return read();
  } finally {
    setScheme(before);
  }
}

describe("elevation steps", () => {
  it("in dark mode each step up is lighter and lit along its top edge, and only what floats casts a shadow", () => {
    inScheme("dark", () => {
      const steps = [elevation.recessed, elevation.canvas, elevation.card, elevation.raised].map(luminance);
      for (let i = 1; i < steps.length; i++) expect(steps[i]).toBeGreaterThan(steps[i - 1]);
      for (const step of ["card", "raised", "bar"] as const) expect(String(lift(step).boxShadow)).toMatch(/^inset 0px 1px 0px rgba\([^)]*\)$/);
      expect(String(lift("float").boxShadow)).toMatch(/^inset .*, 0px 8px 24px/);
      expect(lift("card").backgroundColor).toBe(elevation.card);
      expect(lift("float").backgroundColor).toBe(elevation.raised);
    });
  });

  it("the dark canvas is a tinted near-black, not pure black", () => {
    inScheme("dark", () => {
      expect(colors.background).not.toBe("#000000");
      const n = parseInt(colors.background.slice(1), 16);
      // Warm: more red than blue.
      expect((n >> 16) & 255).toBeGreaterThan(n & 255);
    });
  });

  it("on paper a card is the lightest step, a well is darker than the page, and cards cast a shadow", () => {
    inScheme("light", () => {
      expect(luminance(elevation.card)).toBeGreaterThan(luminance(elevation.canvas));
      expect(luminance(elevation.recessed)).toBeLessThan(luminance(elevation.canvas));
      expect(luminance(elevation.raised)).toBeLessThan(luminance(elevation.recessed));
      for (const step of ["card", "bar", "float"] as const) expect(typeof lift(step).boxShadow).toBe("string");
    });
  });

  it("text stays readable on every step, in both modes", () => {
    for (const scheme of ["dark", "light"] as const) {
      inScheme(scheme, () => {
        for (const step of [elevation.recessed, elevation.canvas, elevation.card, elevation.raised]) {
          expect(contrast(colors.text, step)).toBeGreaterThanOrEqual(7);
          expect(contrast(colors.textSecondary, step)).toBeGreaterThanOrEqual(4.5);
        }
        for (const step of [elevation.canvas, elevation.card]) expect(contrast(colors.textMuted, step)).toBeGreaterThanOrEqual(4.5);
      });
    }
  });
});

describe("the loss colour", () => {
  const over = (fg: string, alpha: number, bg: string) => {
    const f = parseInt(fg.slice(1), 16);
    const b = parseInt(bg.slice(1), 16);
    const ch = (s: number) => Math.round(((f >> s) & 255) * alpha + ((b >> s) & 255) * (1 - alpha));
    return `#${[16, 8, 0].map((s) => ch(s).toString(16).padStart(2, "0")).join("")}`;
  };
  const alphaOf = (rgba: string) => Number(/,\s*([\d.]+)\)$/.exec(rgba)?.[1]);

  it.each(["dark", "light"] as const)("reads at 4.5:1 or better as text on the page and on a card (%s)", (scheme) => {
    inScheme(scheme, () => {
      expect(contrast(colors.sell, elevation.canvas)).toBeGreaterThanOrEqual(4.5);
      expect(contrast(colors.sell, elevation.card)).toBeGreaterThanOrEqual(4.5);
      // On its own tint over a card (a missed quarter in the calendar, an error toast).
      expect(contrast(colors.sell, over(colors.sell, alphaOf(colors.sellMuted), elevation.card))).toBeGreaterThanOrEqual(4.5);
    });
  });

  it("in dark mode also holds on raised fills", () => {
    inScheme("dark", () => expect(contrast(colors.sell, elevation.raised)).toBeGreaterThanOrEqual(4.5));
  });

  it("is a red-orange, not a pure red: clearly more green than blue in it", () => {
    for (const scheme of ["dark", "light"] as const) {
      inScheme(scheme, () => {
        const n = parseInt(colors.sell.slice(1), 16);
        const [r, g, b] = [(n >> 16) & 255, (n >> 8) & 255, n & 255];
        expect(r).toBeGreaterThan(g);
        expect(g).toBeGreaterThan(b + 20);
      });
    }
  });

  it("the neutral tone for routine sales is readable too", () => {
    for (const scheme of ["dark", "light"] as const) {
      inScheme(scheme, () => {
        expect(contrast(colors.textSecondary, elevation.canvas)).toBeGreaterThanOrEqual(4.5);
        expect(contrast(colors.textSecondary, elevation.card)).toBeGreaterThanOrEqual(4.5);
      });
    }
  });
});

describe("text contrast (WCAG AA)", () => {
  /** A translucent tint ("rgba(r,g,b,a)") laid over a solid step, as a solid colour. */
  const tintOver = (rgba: string, bg: string) => {
    const m = /rgba\((\d+),\s*(\d+),\s*(\d+),\s*([\d.]+)\)/.exec(rgba);
    if (!m) throw new Error(`not an rgba colour: ${rgba}`);
    const b = parseInt(bg.slice(1), 16);
    const a = Number(m[4]);
    const mix = (c: number, s: number) => Math.round(c * a + ((b >> s) & 255) * (1 - a));
    return `#${[mix(Number(m[1]), 16), mix(Number(m[2]), 8), mix(Number(m[3]), 0)].map((v) => v.toString(16).padStart(2, "0")).join("")}`;
  };
  const AA = 4.5;

  it.each(["dark", "light"] as const)("every colour used for text reads at 4.5:1 on every elevation step (%s)", (scheme) => {
    inScheme(scheme, () => {
      const steps = { recessed: elevation.recessed, canvas: elevation.canvas, card: elevation.card, raised: elevation.raised };
      const inks = { text: colors.text, textSecondary: colors.textSecondary, textMuted: colors.textMuted, placeholder: colors.placeholder, accent: colors.accent, buy: colors.buy, sell: colors.sell, warning: colors.warning, neutral: colors.neutral };
      for (const [ink, fg] of Object.entries(inks)) {
        for (const [step, bg] of Object.entries(steps)) {
          const ratio = contrast(fg, bg);
          if (ratio < AA) throw new Error(`${scheme}: ${ink} on ${step} is ${ratio.toFixed(2)}:1`);
        }
      }
    });
  });

  it.each(["dark", "light"] as const)("tab labels at rest read on the bar, and ink reads on its own fill (%s)", (scheme) => {
    inScheme(scheme, () => {
      expect(contrast(colors.tabInactive, lift("bar").backgroundColor as string)).toBeGreaterThanOrEqual(AA);
      expect(contrast(colors.onPrimary, colors.primary)).toBeGreaterThanOrEqual(7);
      expect(contrast(colors.onBuy, colors.buy)).toBeGreaterThanOrEqual(AA);
      expect(contrast(colors.onSell, colors.sell)).toBeGreaterThanOrEqual(AA);
      expect(contrast(colors.text, colors.neutralFill)).toBeGreaterThanOrEqual(7);
    });
  });

  it.each(["dark", "light"] as const)("money colours read on their own tints, and captions on a highlighted row (%s)", (scheme) => {
    inScheme(scheme, () => {
      for (const bg of [elevation.canvas, elevation.card]) {
        expect(contrast(colors.buy, tintOver(colors.buyMuted, bg))).toBeGreaterThanOrEqual(AA);
        expect(contrast(colors.sell, tintOver(colors.sellMuted, bg))).toBeGreaterThanOrEqual(AA);
        expect(contrast(colors.warning, tintOver(colors.warningMuted, bg))).toBeGreaterThanOrEqual(AA);
      }
      // A row that has just arrived (green tint) or is selected (ink tint) still carries grey captions.
      expect(contrast(colors.textMuted, tintOver(colors.buyMuted, elevation.canvas))).toBeGreaterThanOrEqual(AA);
      expect(contrast(colors.textMuted, tintOver(colors.primaryMuted, elevation.canvas))).toBeGreaterThanOrEqual(AA);
    });
  });

  it("the faint tone stays under 4.5:1 on purpose: it is for marks, never for text", () => {
    for (const scheme of ["dark", "light"] as const) inScheme(scheme, () => expect(contrast(colors.textFaint, elevation.canvas)).toBeLessThan(AA));
  });
});
