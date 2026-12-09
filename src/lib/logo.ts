/**
 * Logos: when a picture is sharp enough to fill its disc, and what stands in
 * when it is not. Company logos come from Finnhub's profile (1000px squares,
 * sharp at every size the app draws); a firm's logo is its own site's icon,
 * and some sites only publish a 32px favicon (TCI, Elliott, Third Point). No
 * larger version exists at those addresses (checked Nov 2026), so a picture
 * that would be blown up more than the eye forgives is drawn as the app's
 * monogram instead: crisp, and plainly a mark rather than a blurred one.
 */

/**
 * The smallest share of the disc's pixels the picture must have: a 96px
 * picture fills a 48pt disc on a 3x phone (144px), a 32px favicon does not.
 */
export const LOGO_MIN_SHARPNESS = 0.6;

/** True when a picture `natural` pixels wide can fill a disc `size` points across at `scale` pixels a point without visible blur. Unknown sizes pass. */
export function logoFits(natural: number | null | undefined, size: number, scale: number): boolean {
  if (typeof natural !== "number" || !(natural > 0)) return true;
  return natural >= size * scale * LOGO_MIN_SHARPNESS;
}

/** The picture's own width from an image load event, on a phone (`source.width`) or in a browser (the element's `naturalWidth`). */
export function loadedWidth(event: unknown): number | null {
  const native = (event as { nativeEvent?: { source?: { width?: number }; target?: { naturalWidth?: number }; width?: number } } | null)?.nativeEvent;
  const w = native?.source?.width ?? native?.target?.naturalWidth ?? native?.width;
  return typeof w === "number" && w > 0 ? w : null;
}

/** A ticker's letters for its monogram: "KO", "PG", "N" for NVDA (one letter beyond two). */
export function tickerLetters(ticker: string | null | undefined): string {
  const clean = (ticker ?? "").replace(/[^A-Za-z0-9]/g, "");
  return clean.slice(0, clean.length <= 2 ? 2 : 1).toUpperCase() || "?";
}
