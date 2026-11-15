import { useEffect } from "react";
import { StyleSheet, View } from "react-native";
import Animated, { cancelAnimation, Easing, useAnimatedStyle, useReducedMotion, useSharedValue, withRepeat, withTiming } from "react-native-reanimated";
import { colors, fonts, themed } from "../theme";
import { AppText } from "./AppText";

export type PillTone = "live" | "neutral" | "warning" | "danger";

const toneKey = { live: "buy", neutral: "textMuted", warning: "warning", danger: "sell" } as const;

/** A quiet status: coloured dot + label. While live, a ring breathes out of the dot. */
export function StatusPill({ label, tone, hollow = false }: { label: string; tone: PillTone; /** A ring instead of a dot: something that is not running (the market while closed). */ hollow?: boolean }) {
  const color = colors[toneKey[tone]];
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
    <View accessible style={styles.wrap} accessibilityLabel={label}>
      <View style={styles.dotBox}>
        {live ? <Animated.View style={[styles.dot, { backgroundColor: color }, ringStyle]} /> : null}
        <View style={[styles.dot, hollow ? [styles.ring, { borderColor: color }] : { backgroundColor: color }]} />
      </View>
      <AppText style={[styles.text, { color: live ? colors.text : color }]}>{label}</AppText>
    </View>
  );
}

const styles = themed(() => StyleSheet.create({
  wrap: { flexDirection: "row", alignItems: "center", gap: 7 },
  dotBox: { width: 7, height: 7 },
  dot: { position: "absolute", width: 7, height: 7, borderRadius: 3.5 },
  ring: { borderWidth: 1.5 },
  text: { ...fonts.monoMedium, fontSize: 11, letterSpacing: 0.7, textTransform: "uppercase" },
}));
