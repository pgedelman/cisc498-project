import { useEffect, useState } from "react";
import { Image, StyleSheet } from "react-native";
import Animated, { Easing, runOnJS, useAnimatedStyle, useReducedMotion, useSharedValue, withDelay, withSequence, withTiming } from "react-native-reanimated";
import { colors, themed } from "../theme";

// eslint-disable-next-line @typescript-eslint/no-require-imports
const mark = require("../../assets/mark.png");

/**
 * The hand-off from the system splash to the app: the mark settles in on
 * black, holds for a beat, then the whole cover fades to reveal the first
 * screen. Skipped with Reduce Motion.
 */
export function Launch() {
  const reduceMotion = useReducedMotion();
  const [done, setDone] = useState(false);
  const logo = useSharedValue(0);
  const cover = useSharedValue(1);

  useEffect(() => {
    if (reduceMotion) {
      setDone(true);
      return;
    }
    logo.value = withTiming(1, { duration: 520, easing: Easing.out(Easing.exp) });
    cover.value = withDelay(
      900,
      withSequence(withTiming(0, { duration: 380, easing: Easing.out(Easing.quad) }, (finished) => {
        if (finished) runOnJS(setDone)(true);
      })),
    );
  }, [reduceMotion, logo, cover]);

  const coverStyle = useAnimatedStyle(() => ({ opacity: cover.value }));
  const logoStyle = useAnimatedStyle(() => ({ opacity: logo.value, transform: [{ scale: 0.82 + logo.value * 0.18 }] }));
  if (done) return null;
  return (
    <Animated.View style={[StyleSheet.absoluteFill, styles.cover, coverStyle]} pointerEvents="none">
      <Animated.View style={logoStyle}>
        <Image source={mark} style={styles.mark} />
      </Animated.View>
    </Animated.View>
  );
}

const styles = themed(() => StyleSheet.create({
  cover: { backgroundColor: colors.background, alignItems: "center", justifyContent: "center", zIndex: 200, elevation: 200 },
  mark: { width: 96, height: 96 },
}));
