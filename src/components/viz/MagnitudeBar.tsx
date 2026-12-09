import { type DimensionValue, StyleSheet, View, type ViewStyle } from "react-native";
import Animated, { type SharedValue, useAnimatedStyle } from "react-native-reanimated";
import { restColor, spoken, toneColor, useArrival, type VizCommonProps, type VizTone } from "./shared";

export interface MagnitudeBarProps extends VizCommonProps {
  /** This row's value: dollars, a weight, a count. Nothing is drawn for zero, a negative or a missing number. */
  value: number | null | undefined;
  /**
   * The largest value in the list, which fills the whole width (in a ranked
   * list, the first row's). Every row of one list must be given the same
   * `max`. Missing or zero, nothing is drawn.
   */
  max: number | null | undefined;
  /**
   * The bar's colour. `quiet` (the default) is a calm grey: the amount
   * beside it already carries green or red, and a row has one colour. Use
   * `buy` or `sell` only where the row has no coloured amount of its own.
   */
  tone?: VizTone;
  /** Thickness in points: 2 or 3 (the default). */
  height?: number;
  /** Which edge the bar grows from: `left` (the default), or `right` when it sits under right-aligned figures. */
  align?: "left" | "right";
  /** Draw the full width faintly behind the bar. Off by default: in a list, the bars of the rows above and below are the scale. */
  track?: boolean;
}

/** How much of the width a value takes, 0 to 1: nothing for a value that is not a positive number, never more than all of it. */
export function magnitudeShare(value: number | null | undefined, max: number | null | undefined): number {
  if (typeof value !== "number" || !Number.isFinite(value) || value <= 0) return 0;
  if (typeof max !== "number" || !Number.isFinite(max) || max <= 0) return 0;
  return Math.min(1, value / max);
}

/** What a `MagnitudeBar` says to a screen reader: "62% of the largest". */
export function magnitudeBarLabel(value: number | null | undefined, max: number | null | undefined): string {
  const share = magnitudeShare(value, max);
  if (share <= 0) return "Nothing against the largest";
  if (share >= 0.995) return "The largest";
  return share < 0.01 ? "Under 1% of the largest" : `${Math.round(share * 100)}% of the largest`;
}

function GrowingFill({ fill, progress }: { fill: ViewStyle; progress: SharedValue<number> }) {
  const grow = useAnimatedStyle(() => ({ transform: [{ scaleX: Math.max(0.0001, progress.value) }] }));
  return <Animated.View style={[fill, grow]} testID="magnitude-fill" />;
}

/**
 * One value against the list's largest, as a thin bar 2 to 3 points thick,
 * so a ranked list reads as a bar chart without a second thing to read. It
 * fills the width it is given: put it under a row's two lines (or along the
 * row's foot), every row the same width, and the lengths compare.
 *
 * Ranked lists only: Top, Funds by size, a fund's holdings by weight, a
 * member's most traded. Never on a list that is in time order, where a
 * length would mean nothing against its neighbours. For parts of one whole
 * use `SplitBar`.
 *
 * The smallest value still shows as a dot; a value over `max` fills the
 * width and no more. It grows in once from its edge (still with Reduce
 * Motion). In a row it is decoration, because the amount beside it says the
 * same and the row has its own label: pass `decorative`. Alone, it says how
 * it compares ("62% of the largest").
 */
export function MagnitudeBar({
  value,
  max,
  tone = "quiet",
  height = 3,
  align = "left",
  track = false,
  accessibilityLabel,
  decorative,
  animate = true,
  delay = 0,
  style,
  testID,
}: MagnitudeBarProps) {
  const { progress, moving } = useArrival(animate, delay);
  const share = magnitudeShare(value, max);
  const fill: ViewStyle = {
    width: `${share * 100}%` as DimensionValue,
    // The smallest value is still a dot you can see.
    minWidth: height,
    height,
    borderRadius: height / 2,
    backgroundColor: toneColor(tone),
    alignSelf: align === "right" ? "flex-end" : "flex-start",
    transformOrigin: align === "right" ? "right center" : "left center",
  };
  return (
    <View
      style={[styles.root, { height, borderRadius: height / 2 }, track ? { backgroundColor: restColor() } : null, style]}
      {...spoken(accessibilityLabel ?? magnitudeBarLabel(value, max), decorative)}
      testID={testID}
    >
      {share <= 0 ? null : moving ? <GrowingFill fill={fill} progress={progress} /> : <View style={fill} testID="magnitude-fill" />}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { alignSelf: "stretch" },
});
