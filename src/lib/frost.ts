/**
 * The frosted bars (the tab bar and a pushed screen's header, on an iPhone):
 * what scrolls under them shows through a blur, behind a tint of the page.
 * The tint has to be strong enough that every label on the bar still reads
 * at 4.5:1 whatever passes beneath it. Pure, so the tests can hold the bars
 * to that against the worst case.
 */

import { over } from "./contrast";

/** How much of the bar is its own colour: the blur shows through the rest. */
export const FROST_ALPHA = 0.9;
/** How hard the content under a bar is blurred (expo-blur's 1 to 100). */
export const FROST_BLUR = 60;

/**
 * The worst a blurred patch under a bar can be: half of it the brightest
 * thing the page holds against the page (a white logo on the dark page, ink on
 * paper), blurred together. Real content (text, charts, logos in rows) is far
 * less, so a label that holds 4.5:1 on this holds it always.
 */
export function worstUnderBar(page: string, scheme: "dark" | "light"): string {
  return over(scheme === "dark" ? "#FFFFFF" : "#000000", 0.5, page);
}

/** The bar's colour as seen over a blurred patch: its tint at `FROST_ALPHA` over it. */
export function frostedOver(tint: string, under: string): string {
  return over(tint, FROST_ALPHA, under);
}
