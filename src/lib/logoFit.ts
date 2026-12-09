/**
 * Setting a logo in its disc. Company logos arrive as 1000px squares made
 * three ways: a mark on a full colour field (most), a mark on a white field
 * (about a quarter, often small in the middle), and a bare mark on nothing
 * (a few). Drawn straight into a circle, the first kind looks right, the
 * second shows a tiny mark floating in white, and a wide wordmark loses its
 * ends to the curve.
 *
 * So each picture is read once, shrunk to a few dozen pixels: the colour of
 * its field (the plate the disc is filled with) and the box its mark takes.
 * The disc is then filled with that plate and the picture is placed so the
 * mark sits in the middle at one size, with the same room around it in
 * every disc. Pure: the pixels come from `logoPixels.ts`.
 */

/** What a picture holds, read from its pixels. */
export interface LogoFit {
  /** Its field as "#RRGGBB", which fills the disc; null when the picture is transparent around its mark. */
  plate: string | null;
  /** The box the mark takes, as fractions of the picture: left, top, right, bottom. */
  box: [number, number, number, number];
  /** The field runs to the picture's edge unevenly (a photo, a gradient): draw the picture whole, edge to edge. */
  full?: boolean;
  /** Transparent around a light mark (white letters on nothing): it needs a dark plate. */
  lightInk?: boolean;
}

/**
 * How much of the disc's width a square mark takes (a wide wordmark may take
 * up to `WORD_SPAN`, so its letters stay legible), and how much of the
 * diameter any mark's corners may reach, so nothing is cut by the curve.
 */
export const MARK_SPAN = 0.62;
export const WORD_SPAN = 0.86;
export const MARK_REACH = 0.88;
/** A picture is never blown up more than this to make a small mark big: past it the mark simply stays smaller. */
export const MAX_ZOOM = 2.4;

const toHex = (r: number, g: number, b: number) =>
  `#${[r, g, b].map((v) => Math.round(v).toString(16).padStart(2, "0")).join("").toUpperCase()}`;

const median = (values: number[]) => {
  const s = [...values].sort((a, b) => a - b);
  return s[Math.floor(s.length / 2)] ?? 0;
};

/**
 * Reads a picture `w` by `h` pixels (RGBA, not premultiplied) and says what
 * its field is and where its mark sits. Null for something it cannot read.
 */
export function analyseLogo(px: ArrayLike<number>, w: number, h: number): LogoFit | null {
  if (w < 8 || h < 8 || px.length < w * h * 4) return null;
  const at = (x: number, y: number) => (y * w + x) * 4;
  // The field: the outer two pixels all round.
  const edge: number[] = [];
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (x < 2 || y < 2 || x >= w - 2 || y >= h - 2) edge.push(at(x, y));
  const clear = edge.filter((i) => px[i + 3] < 24).length;
  const transparent = clear > edge.length * 0.6;
  let plate: [number, number, number] | null = null;
  if (!transparent) {
    const solid = edge.filter((i) => px[i + 3] >= 24);
    plate = [0, 1, 2].map((c) => median(solid.map((i) => px[i + c]))) as [number, number, number];
    const near = solid.filter((i) => Math.max(...[0, 1, 2].map((c) => Math.abs(px[i + c] - plate![c]))) <= 10).length;
    // An uneven edge (a photo, a gradient, a mark that touches the edge all round): the picture is its own disc.
    if (near < solid.length * 0.9) return { plate: toHex(...plate), box: [0, 0, 1, 1], full: true };
  }
  // The mark: everything that is not the field.
  let x0 = w, y0 = h, x1 = -1, y1 = -1, count = 0, light = 0;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = at(x, y);
      const a = px[i + 3];
      const ink = plate ? a > 40 && Math.max(...[0, 1, 2].map((c) => Math.abs(px[i + c] - plate![c]))) > 40 : a > 40;
      if (!ink) continue;
      count++;
      if ((0.2126 * px[i] + 0.7152 * px[i + 1] + 0.0722 * px[i + 2]) / 255 > 0.75) light++;
      if (x < x0) x0 = x;
      if (x > x1) x1 = x;
      if (y < y0) y0 = y;
      if (y > y1) y1 = y;
    }
  }
  const hex = plate ? toHex(...plate) : null;
  // Next to nothing to place (a blank field): draw it whole.
  if (count < w * h * 0.004) return { plate: hex, box: [0, 0, 1, 1], full: true };
  return {
    plate: hex,
    box: [x0 / w, y0 / h, (x1 + 1) / w, (y1 + 1) / h],
    ...(transparent && light > count * 0.6 ? { lightInk: true } : null),
  };
}

/** Where the picture goes in a disc `size` across: its drawn size and its offset from the disc's top left. */
export interface LogoPlacement {
  image: number;
  left: number;
  top: number;
}

/**
 * Places a picture in a disc so its mark is centred and spans `MARK_SPAN` of
 * the disc (a wide wordmark more, up to `WORD_SPAN`), or less, so its corners
 * stay inside `MARK_REACH` of the diameter. Without a reading, or for a picture that is its own disc, it
 * fills the disc edge to edge, as before. `maxImage` caps the drawn size so
 * a small picture is not blown up past what stays sharp.
 */
export function placeLogo(fit: LogoFit | null | undefined, size: number, maxImage = Infinity): LogoPlacement {
  const whole = { image: size, left: 0, top: 0 };
  if (!fit || fit.full) return whole;
  const [x0, y0, x1, y1] = fit.box;
  const bw = x1 - x0;
  const bh = y1 - y0;
  if (!(bw > 0 && bh > 0)) return whole;
  const span = MARK_SPAN + (WORD_SPAN - MARK_SPAN) * (1 - Math.min(bw, bh) / Math.max(bw, bh));
  let image = Math.min((span * size) / Math.max(bw, bh), (MARK_REACH * size) / Math.hypot(bw, bh), MAX_ZOOM * size);
  image = Math.min(image, Math.max(size, maxImage));
  const cx = (x0 + x1) / 2;
  const cy = (y0 + y1) / 2;
  return { image, left: size / 2 - cx * image, top: size / 2 - cy * image };
}
