import { act, fireEvent, render, screen } from "@testing-library/react-native";
import { FundLogo, resetFundLogos } from "../components/FundLogo";
import { TickerAvatar } from "../components/ui";
import { loadedWidth, logoFits, tickerLetters } from "../lib/logo";

describe("when a logo is sharp enough for its disc", () => {
  it("a 1000px company logo fills any disc; a 32px favicon does not fill a 48pt disc on a 3x phone", () => {
    expect(logoFits(1000, 48, 3)).toBe(true);
    expect(logoFits(96, 48, 3)).toBe(true); // 96 of 144 pixels
    expect(logoFits(32, 48, 3)).toBe(false);
    expect(logoFits(32, 42, 2)).toBe(false);
    expect(logoFits(32, 22, 1)).toBe(true);
    // Not known yet: draw it.
    expect(logoFits(null, 48, 3)).toBe(true);
  });

  it("reads the picture's width from a phone's load event and from a browser's", () => {
    expect(loadedWidth({ nativeEvent: { source: { width: 1000, height: 1000 } } })).toBe(1000);
    expect(loadedWidth({ nativeEvent: { target: { naturalWidth: 32 } } })).toBe(32);
    expect(loadedWidth({ nativeEvent: {} })).toBeNull();
    expect(loadedWidth(null)).toBeNull();
  });

  it("writes a ticker's letters for its monogram", () => {
    expect(tickerLetters("KO")).toBe("KO");
    expect(tickerLetters("NVDA")).toBe("N");
    expect(tickerLetters("BRK.B")).toBe("B");
    expect(tickerLetters(null)).toBe("?");
  });
});

describe("the monogram stands in", () => {
  beforeEach(() => resetFundLogos());

  it("for a firm with no logo: its initials in the serif", async () => {
    await render(<FundLogo name="Elliott Investment Management" size={48} />);
    expect(screen.getByTestId("monogram-firm", { includeHiddenElements: true })).toBeTruthy();
    expect(screen.getByText("EI", { includeHiddenElements: true })).toBeTruthy();
  });

  it("for a firm whose site icon turns out too small to draw sharply, instead of a blurred picture", async () => {
    await render(<FundLogo name="TCI Fund Management" logoUrl="https://www.tcifund.com/Images/favicon/favicon-32x32.png" size={48} />);
    const image = screen.getByTestId("logo-image", { includeHiddenElements: true });
    await act(async () => fireEvent(image, "load", { nativeEvent: { source: { width: 32, height: 32 } } }));
    expect(screen.getByTestId("monogram-firm", { includeHiddenElements: true })).toBeTruthy();
    expect(screen.queryByTestId("fund-logo", { includeHiddenElements: true })).toBeNull();
  });

  it("for a company without a logo: the ticker's letters, in the plain sans, not the firm's brass serif", async () => {
    await render(<TickerAvatar ticker="KO" size={42} />);
    expect(screen.getByTestId("monogram-company", { includeHiddenElements: true })).toBeTruthy();
    expect(screen.getByText("KO", { includeHiddenElements: true })).toBeTruthy();
  });
});

describe("setting a logo in its disc", () => {
  const { analyseLogo, placeLogo, MARK_SPAN } = require("../lib/logoFit") as typeof import("../lib/logoFit");
  /** A 40px picture: a field of `bg` (or nothing) with a `mark` box of `ink`. */
  const picture = (bg: [number, number, number, number], ink: [number, number, number, number], mark: [number, number, number, number]) => {
    const n = 40;
    const px = new Uint8Array(n * n * 4);
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
      const inside = x >= mark[0] && x < mark[2] && y >= mark[1] && y < mark[3];
      px.set(inside ? ink : bg, (y * n + x) * 4);
    }
    return px;
  };

  it("finds a small mark floating in a white field, and fills the disc with that white", () => {
    const fit = analyseLogo(picture([255, 255, 255, 255], [200, 20, 30, 255], [16, 16, 24, 24]), 40, 40)!;
    expect(fit.plate).toBe("#FFFFFF");
    expect(fit.box).toEqual([0.4, 0.4, 0.6, 0.6]);
    // Blown up so the mark spans the set share of the disc, centred, but never past the zoom limit.
    const place = placeLogo(fit, 42);
    expect(place.image).toBeCloseTo(42 * 2.4);
    expect(place.left + 0.5 * place.image).toBeCloseTo(21);
  });

  it("keeps a wide wordmark whole: its corners stay inside the circle", () => {
    const fit = analyseLogo(picture([20, 60, 160, 255], [255, 255, 255, 255], [2, 14, 38, 26]), 40, 40)!;
    expect(fit.plate).toBe("#143CA0");
    const place = placeLogo(fit, 40);
    const [x0, y0, x1, y1] = fit.box;
    const w = (x1 - x0) * place.image;
    const h = (y1 - y0) * place.image;
    // Wider than a square mark, so the letters stay legible, and never cut by the curve.
    expect(w).toBeGreaterThan(MARK_SPAN * 40);
    expect(Math.hypot(w, h)).toBeLessThanOrEqual(0.88 * 40 + 0.01);
  });

  it("reads a transparent picture: no field of its own, and a light mark asks for a dark plate", () => {
    const dark = analyseLogo(picture([0, 0, 0, 0], [30, 30, 30, 255], [10, 10, 30, 30]), 40, 40)!;
    expect(dark.plate).toBeNull();
    expect(dark.lightInk).toBeUndefined();
    const light = analyseLogo(picture([0, 0, 0, 0], [250, 250, 250, 255], [10, 10, 30, 30]), 40, 40)!;
    expect(light.lightInk).toBe(true);
  });

  it("draws a picture whose edge is not one flat colour (a photo) edge to edge, as before", () => {
    const px = picture([255, 255, 255, 255], [0, 0, 0, 255], [10, 10, 30, 30]);
    for (let i = 0; i < 40; i++) px.set([i * 6, 0, 0, 255], i * 4);
    for (let i = 0; i < 40; i++) px.set([0, i * 6, 0, 255], (39 * 40 + i) * 4);
    const fit = analyseLogo(px, 40, 40)!;
    expect(fit.full).toBe(true);
    expect(placeLogo(fit, 42)).toEqual({ image: 42, left: 0, top: 0 });
    expect(placeLogo(null, 42)).toEqual({ image: 42, left: 0, top: 0 });
  });

  it("never blows a small picture up past what stays sharp", () => {
    const fit = analyseLogo(picture([255, 255, 255, 255], [0, 0, 0, 255], [18, 18, 22, 22]), 40, 40)!;
    expect(placeLogo(fit, 42, 60).image).toBe(60);
    expect(placeLogo(fit, 42, 30).image).toBe(42);
  });
});
