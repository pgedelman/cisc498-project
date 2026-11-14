/**
 * A price that ticks: which way it moved and which characters changed, so
 * the screen can roll only those and wash the number green or red. Pure, so
 * the rules (never on first sight, never when a row is reused for another
 * symbol) are tested without a screen.
 */

export type TickDirection = "up" | "down";

/** Which way a value moved, or null when it did not (or either side is unknown). */
export function tickDirection(prev: number | null | undefined, next: number | null | undefined): TickDirection | null {
  if (typeof prev !== "number" || typeof next !== "number" || !Number.isFinite(prev) || !Number.isFinite(next)) return null;
  if (next > prev) return "up";
  if (next < prev) return "down";
  return null;
}

/** One character of the number as it is written now, and what stood in its place before. */
export interface TickSlot {
  /** Its place counted from the right, so a number that grows a digit keeps its cents where they were. */
  key: string;
  /** What it replaces ("" when the number grew into this place). */
  from: string;
  to: string;
  changed: boolean;
}

/**
 * The new text, character by character, lined up with the old one from the
 * right: "$99.98" to "$100.02" changes every digit and the "$", and leaves
 * the point alone.
 */
export function tickSlots(from: string, to: string): TickSlot[] {
  const before = [...from];
  const after = [...to];
  return after.map((char, i) => {
    const fromRight = after.length - 1 - i;
    const old = before[before.length - 1 - fromRight] ?? "";
    return { key: `r${fromRight}`, from: old, to: char, changed: old !== char };
  });
}

/** How many characters changed between two writings of a number. */
export function changedCount(from: string, to: string): number {
  return tickSlots(from, to).filter((s) => s.changed).length;
}

/** What a ticking number last showed, and whether a change from it may be animated. */
export interface TickSeen {
  /** Whose number it is. A row reused for another symbol never ticks. */
  symbol: string;
  text: string;
  value: number | null;
  /** False while the number is not a live one (a stored close, a scrubbed chart): changes pass silently. */
  armed: boolean;
}

export interface Tick {
  direction: TickDirection;
  /** The text being replaced. */
  from: string;
}

/**
 * Whether going from what was shown to what is shown now is a tick. Only a
 * real move of the same symbol between two live values counts: the first
 * value, a recycled row, a number that only just became live, an unchanged
 * writing ("192.571" to "192.572" at two decimals) and an unknown value do not.
 */
export function nextTick(seen: TickSeen | null, now: TickSeen): Tick | null {
  if (!seen || seen.symbol !== now.symbol) return null;
  if (!seen.armed || !now.armed) return null;
  if (seen.text === now.text) return null;
  const direction = tickDirection(seen.value, now.value);
  return direction ? { direction, from: seen.text } : null;
}

/**
 * The last trade over the provider's quote for one symbol. A streamed trade
 * newer than the quote replaces its price; the previous close stays, so the
 * day's move is still measured against yesterday.
 */
export function livePrice(
  quote: { current: number; previousClose: number | null } | null | undefined,
  streamed: number | null | undefined,
): { price: number; change: number | null } | null {
  const price = typeof streamed === "number" && streamed > 0 ? streamed : quote && quote.current > 0 ? quote.current : null;
  if (price === null) return null;
  const base = quote?.previousClose && quote.previousClose > 0 ? quote.previousClose : null;
  return { price, change: base ? price / base - 1 : null };
}

/**
 * The width of one character's cell when a number is set with every digit
 * the same width: `size * digitWidth` for a digit, null (its own width) for
 * anything else or when no digit width is asked for. Rounded to a hundredth
 * of a point so a row of cells adds up the same way every time.
 */
export function digitCell(char: string, size: number, digitWidth: number | undefined): number | null {
  if (!digitWidth || !(size > 0) || !/^[0-9]$/.test(char)) return null;
  return Math.round(size * digitWidth * 100) / 100;
}

/**
 * How wide a number set that way is, in points: digits in cells, every other
 * character at its own advance (`advance` gives it as a fraction of the type
 * size) plus the tracking. For checking that a price fits its line.
 */
export function cellWidth(text: string, size: number, digitWidth: number, advance: (char: string) => number, letterSpacing = 0): number {
  return [...text].reduce((sum, char) => sum + (digitCell(char, size, digitWidth) ?? size * advance(char) + letterSpacing), 0);
}
