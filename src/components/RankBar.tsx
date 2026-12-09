/**
 * A ranked list's bar (the leaderboard, Funds by size, a fund's holdings by
 * weight): the hairline under a row, drawn heavier for as far as the row's
 * value reaches against the list's largest (`MagnitudeBar`, 2pt, a quiet
 * grey). The rows above and below are the scale, so the list reads as a bar
 * chart, and it costs the row nothing: no third line, no taller row, and the
 * small values that would be stubs inside a row are no more than a slightly
 * heavier start of a rule.
 *
 * Put it last inside the row's pressable; it lays itself along the row's
 * foot, gutter to gutter. Every row of one list is given the same `max`.
 * Decoration: the row's own amount says the figure, and its label speaks it.
 */

import { StyleSheet } from "react-native";
import { gutter, motion, themed } from "../theme";
import { MagnitudeBar } from "./viz";

/** When a row's bar starts growing: with the row's own rise (`Rise` staggers the first rows the same way). */
export function rankDelay(index: number): number {
  return Math.min(Math.max(index, 0), motion.staggerMax) * motion.stagger;
}

export function RankBar({
  value,
  max,
  arrive = false,
  delay = 0,
  testID,
}: {
  /** This row's value: dollars, a weight. Nothing is drawn for zero or a missing number. */
  value: number | null | undefined;
  /** The largest value in the list, the same for every row. */
  max: number | null | undefined;
  /** The row is part of the screen's first showing: its bar grows in with it. A row that mounts while scrolling is simply drawn. */
  arrive?: boolean;
  /** Milliseconds before it starts, to follow the row's own rise. */
  delay?: number;
  testID?: string;
}) {
  return <MagnitudeBar value={value} max={max} height={2} decorative animate={arrive} delay={delay} style={styles.foot} testID={testID} />;
}

const styles = themed(() => StyleSheet.create({
  // Over the hairline that follows the row: one rule, heavier at its start.
  foot: { position: "absolute", left: gutter, right: gutter, bottom: 0 },
}));
