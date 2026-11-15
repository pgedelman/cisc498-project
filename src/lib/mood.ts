/**
 * The market's mood, for the quiet glow behind the top of Today. It is read
 * from what the tape already shows (the day's move of the three indexes), so
 * it costs no request and never disagrees with the numbers under it. Pure.
 */

export type MoodTone = "up" | "down" | "neutral";

export interface Mood {
  tone: MoodTone;
  /** How far the day has moved, 0 (barely) to 1 (a big day). Always 0 when neutral. */
  strength: number;
  /** The indexes' average move as a fraction (0.012 = +1.2%), or null when there is nothing to read. */
  change: number | null;
}

/** A day that moved less than this, either way, is neutral: 0.15%. */
export const MOOD_FLAT = 0.0015;
/** A day that moved this much is as strong as the glow gets: 1.5%. */
export const MOOD_FULL = 0.015;

export const NEUTRAL_MOOD: Mood = { tone: "neutral", strength: 0, change: null };

/**
 * The mood of the day from the indexes' moves (fractions). Neutral when
 * there is no move to read, when the prices are from an older session
 * (`stale`), or when the day is flat.
 */
export function marketMood(changes: readonly (number | null | undefined)[], { stale = false }: { stale?: boolean } = {}): Mood {
  const known = changes.filter((c): c is number => typeof c === "number" && Number.isFinite(c));
  if (known.length === 0 || stale) return NEUTRAL_MOOD;
  const change = known.reduce((sum, c) => sum + c, 0) / known.length;
  const size = Math.abs(change);
  if (size < MOOD_FLAT) return { tone: "neutral", strength: 0, change };
  return {
    tone: change > 0 ? "up" : "down",
    strength: Math.min(1, (size - MOOD_FLAT) / (MOOD_FULL - MOOD_FLAT)),
    change,
  };
}

/**
 * How strong the glow is at its brightest point (the top centre), as an
 * alpha. Kept low enough that every text colour still reads at 4.5:1 on the
 * tinted page in both modes (the tests check it against the theme).
 */
export function glowAlpha(mood: Mood, scheme: "dark" | "light"): number {
  const [base, more] = scheme === "dark" ? [0.07, 0.07] : [0.045, 0.045];
  return mood.tone === "neutral" ? base : base + more * mood.strength;
}

/** The strongest the glow ever is in a mode. */
export function maxGlowAlpha(scheme: "dark" | "light"): number {
  return glowAlpha({ tone: "up", strength: 1, change: MOOD_FULL }, scheme);
}
