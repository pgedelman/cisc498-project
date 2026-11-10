import { useEffect } from "react";
import { StyleSheet, View } from "react-native";
import Animated, { cancelAnimation, Easing, useAnimatedStyle, useReducedMotion, useSharedValue, withRepeat, withTiming } from "react-native-reanimated";
import { colors, fonts } from "../theme";
import { AppText } from "./AppText";

export type PillTone = "live" | "neutral" | "warning" | "danger";

const toneColor: Record<PillTone, string> = {
  live: colors.buy,
  neutral: colors.textMuted,
  warning: colors.warning,
  danger: colors.sell,
};

/** A quiet status: coloured dot + label. While live, a ring breathes out of the dot. */
export function StatusPill({ label, tone }: { label: string; tone: PillTone }) {
  const color = toneColor[tone];
  const reduceMotion = useReducedMotion();
  const ring = useSharedValue(0);
  const live = tone === "live";
  useEffect(() => {
    if (!live || reduceMotion) {
      ring.value = 0;
      return;
    }
    ring.value = withRepeat(withTiming(1, { duration: 1600, easing: Easing.out(Easing.quad) }), -1, false);
    return () => cancelAnimation(ring);
  }, [live, reduceMotion, ring]);
  const ringStyle = useAnimatedStyle(() => ({ opacity: 0.5 * (1 - ring.value), transform: [{ scale: 1 + ring.value * 1.6 }] }));
  return (
    <View style={styles.wrap} accessibilityLabel={label}>
      <View style={styles.dotBox}>
        {live ? <Animated.View style={[styles.dot, { backgroundColor: color }, ringStyle]} /> : null}
        <View style={[styles.dot, { backgroundColor: color }]} />
      </View>
      <AppText style={[styles.text, { color: live ? colors.text : color }]}>{label}</AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { flexDirection: "row", alignItems: "center", gap: 7 },
  dotBox: { width: 7, height: 7 },
  dot: { position: "absolute", width: 7, height: 7, borderRadius: 3.5 },
  text: { ...fonts.medium, fontSize: 13 },
});
