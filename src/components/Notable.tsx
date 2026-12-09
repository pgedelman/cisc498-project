import { useEffect, useState } from "react";
import { StyleSheet, useWindowDimensions, View } from "react-native";
import Animated, { Easing, runOnJS, useAnimatedStyle, useReducedMotion, useSharedValue, withDelay, withTiming } from "react-native-reanimated";
import { alphaHex } from "../lib/chartMorph";
import type { Notable } from "../lib/notable";
import { colors, getScheme, motion, radius, themed, typeScale } from "../theme";
import { AppText } from "./AppText";
import { BandFill } from "./GradientFill";

/**
 * The word label on a rare event (see `src/lib/notable.ts`): a plain muted
 * word, never a colour. On a row's second line it is the one word "Rare",
 * ahead of the facts (the amount on the first line already says how big);
 * above a headline or on a tile it is the label in full ("Rare: $10M+ buy",
 * "Cluster buy"). Screen readers get the reason from the row's own label,
 * so the marker itself is skipped.
 */
export function NotableTag({ notable, inline = false }: { notable: Notable; /** On a row's second line, before the facts, instead of above the headline. */ inline?: boolean }) {
  return (
    <View style={[styles.tag, inline && styles.tagInline]} accessibilityElementsHidden importantForAccessibility="no-hide-descendants" testID={`notable-${notable.kind}`}>
      <AppText style={styles.tagText} numberOfLines={1} maxFontSizeMultiplier={1.3}>{inline ? "Rare" : notable.tag}</AppText>
      {inline ? <AppText style={styles.tagDot} maxFontSizeMultiplier={1.3}>{"·"}</AppText> : null}
    </View>
  );
}

/** The diamond alone, where there is no room for words. */
export function NotableDiamond() {
  return <View style={styles.diamond} accessibilityElementsHidden importantForAccessibility="no-hide-descendants" testID="notable-diamond" />;
}

/**
 * The gold treatment of a rare event: a fine brass hairline edge with the
 * faintest warmth inside it, drawn behind a row or around a card, and one
 * slow pass of brass light along it the first time it is shown (see
 * `NotableSheen`). Still with Reduce Motion. Put it first inside the row or
 * card: it is absolutely positioned and takes no touches.
 *
 * `inset` keeps the edge off the screen's edge for a full-width row (the
 * content stays on the gutter); a card passes 0 and its own corner radius.
 */
export function RareEdge({ id, inset = 10, corner = radius.md, vertical = 4 }: { id: string; inset?: number; corner?: number; vertical?: number }) {
  const frame = { left: inset, right: inset, top: vertical, bottom: vertical, borderRadius: corner };
  return (
    <View style={[styles.edge, frame]} pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants" testID="rare-edge">
      <NotableSheen id={id} />
      <View style={[styles.edgeLine, { borderRadius: corner }]} />
    </View>
  );
}

/** Rows that have already had their moment in this run of the app. */
const shown = new Set<string>();
/** For tests: forget which rows have been shown. */
export function resetNotableSheen() {
  shown.clear();
}

const BAND = 140;
/** Slow on purpose: a glint along the edge, not a flash. */
const SWEEP = 1700;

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
  const peak = getScheme() === "dark" ? 0.18 : 0.2;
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
  tag: { flexDirection: "row", alignItems: "center", marginBottom: 2 },
  tagInline: { marginBottom: 0, flexShrink: 0 },
  diamond: { width: 6, height: 6, backgroundColor: colors.accent, transform: [{ rotate: "45deg" }], borderRadius: 1 },
  tagText: { ...typeScale.small, color: colors.textMuted },
  tagDot: { ...typeScale.small, color: colors.textMuted, marginHorizontal: 4 },
  // The edge: a hairline of brass (never text, so no contrast rule) over the faintest brass warmth.
  edge: { position: "absolute", overflow: "hidden", backgroundColor: `${colors.accent}${getScheme() === "dark" ? "0C" : "0F"}` },
  edgeLine: { position: "absolute", left: 0, right: 0, top: 0, bottom: 0, borderWidth: 1, borderColor: `${colors.accent}${getScheme() === "dark" ? "70" : "66"}` },
  sheenClip: { position: "absolute", left: 0, right: 0, top: 0, bottom: 0, overflow: "hidden" },
  band: { position: "absolute", left: 0, top: -8, bottom: -8, width: BAND },
}));
