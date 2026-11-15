import { useEffect, useState } from "react";
import { StyleSheet, useWindowDimensions, View } from "react-native";
import Animated, { Easing, runOnJS, useAnimatedStyle, useReducedMotion, useSharedValue, withDelay, withTiming } from "react-native-reanimated";
import { alphaHex } from "../lib/chartMorph";
import type { Notable } from "../lib/notable";
import { colors, fonts, getScheme, motion, themed } from "../theme";
import { AppText } from "./AppText";
import { BandFill } from "./GradientFill";

/**
 * The marker on a rare, large event (see `src/lib/notable.ts`): a small brass
 * diamond and two words in the small-caps label face, above the row's
 * headline. Brass because it is a label, not money. Screen readers get the
 * reason from the row's own label, so the marker itself is skipped.
 */
export function NotableTag({ notable }: { notable: Notable }) {
  return (
    <View style={styles.tag} accessibilityElementsHidden importantForAccessibility="no-hide-descendants" testID={`notable-${notable.kind}`}>
      <View style={styles.diamond} />
      <AppText style={styles.tagText} numberOfLines={1} maxFontSizeMultiplier={1.3}>{notable.tag}</AppText>
    </View>
  );
}

/** The diamond alone, where there is no room for words (a tile on Today). */
export function NotableDiamond() {
  return <View style={styles.diamond} accessibilityElementsHidden importantForAccessibility="no-hide-descendants" testID="notable-diamond" />;
}

/** Rows that have already had their moment in this run of the app. */
const shown = new Set<string>();
/** For tests: forget which rows have been shown. */
export function resetNotableSheen() {
  shown.clear();
}

const BAND = 120;
const SWEEP = 900;

/**
 * One pass of soft brass light across a notable row, the first time it is
 * shown in a run of the app: its entrance. It waits for the row to have
 * risen into place, crosses once and is gone (the view is removed), so a
 * list of rows never carries idle animations. Scrolling back, refreshing or
 * re-filtering does not replay it. Nothing at all with Reduce Motion.
 *
 * Fill the row with it: it is absolutely positioned, clipped to the row and
 * takes no touches.
 */
export function NotableSheen({ id }: { id: string }) {
  const reduceMotion = useReducedMotion();
  const { width } = useWindowDimensions();
  // Decided once, when the row mounts.
  const [playing, setPlaying] = useState(() => {
    if (reduceMotion || shown.has(id)) return false;
    shown.add(id);
    return true;
  });
  const x = useSharedValue(0);
  useEffect(() => {
    if (!playing) return;
    x.value = withDelay(
      motion.enter,
      withTiming(1, { duration: SWEEP, easing: Easing.inOut(Easing.cubic) }, (finished) => {
        if (finished) runOnJS(setPlaying)(false);
      }),
    );
  }, [playing, x]);
  const style = useAnimatedStyle(() => ({
    // In at the left edge, out at the right, fading at both ends.
    opacity: Math.min(1, x.value * 5, (1 - x.value) * 5),
    transform: [{ translateX: -BAND + x.value * (width + BAND) }, { skewX: "-18deg" }],
  }));
  if (!playing) return null;
  const peak = getScheme() === "dark" ? 0.16 : 0.2;
  const stops = [`${colors.accent}00`, `${colors.accent}${alphaHex(peak)}`, `${colors.accent}00`];
  return (
    <View style={styles.sheenClip} pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants" testID="notable-sheen">
      <Animated.View style={[styles.band, style]}>
        <BandFill width={BAND} colors={stops} />
      </Animated.View>
    </View>
  );
}

const styles = themed(() => StyleSheet.create({
  tag: { flexDirection: "row", alignItems: "center", gap: 7, marginBottom: 1 },
  diamond: { width: 6, height: 6, backgroundColor: colors.accent, transform: [{ rotate: "45deg" }], borderRadius: 1 },
  tagText: { ...fonts.monoMedium, fontSize: 11, lineHeight: 15, letterSpacing: 0.9, textTransform: "uppercase", color: colors.accent },
  sheenClip: { position: "absolute", left: 0, right: 0, top: 0, bottom: 0, overflow: "hidden" },
  band: { position: "absolute", left: 0, top: -8, bottom: -8, width: BAND },
}));
