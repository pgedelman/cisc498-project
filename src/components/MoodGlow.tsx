import { Canvas, Group, RadialGradient, Rect, vec } from "@shopify/react-native-skia";
import { useEffect, useState } from "react";
import { Platform, StyleSheet, useWindowDimensions, View } from "react-native";
import Animated, { cancelAnimation, Easing, runOnJS, useAnimatedStyle, useReducedMotion, useSharedValue, withRepeat, withSequence, withTiming } from "react-native-reanimated";
import { alphaHex } from "../lib/chartMorph";
import { glowAlpha, type Mood } from "../lib/mood";
import { colors, getScheme } from "../theme";

/** How far the glow reaches down the page, and how far above its top (seen only while the page is pulled down). */
const REACH = 360;
const ABOVE = 240;
/** The light falls away from the top centre: most of it is gone 40% of the way out. */
const STOPS = [0, 0.4, 0.75, 1];
const FALL = [1, 0.45, 0.12, 0];
/** One slow breath, in and out. */
const BREATH = 5200;

/**
 * The market's mood as a very quiet light behind the top of Today: green on
 * a day the indexes rose, the app's red-orange on a day they fell, brass
 * when the day is flat or there is nothing to read. It sits under the
 * content, takes no touches, and is hidden from screen readers (the tape
 * says the same thing in words).
 *
 * It fades in once, breathes slowly while `active`, and cross-fades when the
 * mood changes tone. With Reduce Motion it is simply there, still.
 */
export function MoodGlow({ mood, active = true }: { mood: Mood; /** Today is in front and the app is open: the glow may breathe. */ active?: boolean }) {
  const { width } = useWindowDimensions();
  const reduceMotion = useReducedMotion();
  const scheme = getScheme();
  /** What is drawn: follows `mood`, a beat late when the tone changes so the old light can leave first. */
  const [shown, setShown] = useState(mood);
  const presence = useSharedValue(reduceMotion ? 1 : 0);
  const breath = useSharedValue(1);

  useEffect(() => {
    if (reduceMotion) {
      setShown(mood);
      presence.value = 1;
      return;
    }
    if (mood.tone === shown.tone) {
      // Same tone, a little stronger or fainter: no ceremony.
      setShown(mood);
      presence.value = withTiming(1, { duration: 900, easing: Easing.out(Easing.quad) });
      return;
    }
    presence.value = withSequence(
      withTiming(0, { duration: 320, easing: Easing.in(Easing.quad) }, (finished) => {
        if (finished) runOnJS(setShown)(mood);
      }),
      withTiming(1, { duration: 900, easing: Easing.out(Easing.quad) }),
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mood.tone, mood.strength, reduceMotion]);

  useEffect(() => {
    if (reduceMotion || !active) {
      cancelAnimation(breath);
      breath.value = 1;
      return;
    }
    breath.value = withRepeat(withTiming(0.72, { duration: BREATH, easing: Easing.inOut(Easing.sin) }), -1, true);
    return () => cancelAnimation(breath);
  }, [active, reduceMotion, breath]);

  const style = useAnimatedStyle(() => ({ opacity: presence.value * breath.value }));

  const tint = shown.tone === "up" ? colors.buy : shown.tone === "down" ? colors.sell : colors.accent;
  const peak = glowAlpha(shown, scheme);
  const stops = FALL.map((f) => `${tint}${alphaHex(peak * f)}`);
  const reachX = Math.max(width, 320) * 0.85;

  return (
    <Animated.View
      style={[styles.glow, style]}
      pointerEvents="none"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      testID="mood-glow"
    >
      {Platform.OS === "web" ? (
        // The browser draws it: one more WebGL canvas on a page of charts is one too many.
        <View
          style={[
            StyleSheet.absoluteFill,
            { backgroundImage: `radial-gradient(ellipse ${reachX}px ${REACH}px at 50% ${ABOVE}px, ${stops.map((c, i) => `${c} ${STOPS[i] * 100}%`).join(", ")})` } as object,
          ]}
        />
      ) : width > 0 ? (
        <Canvas style={StyleSheet.absoluteFill}>
          {/* A round light, flattened into an ellipse around the page's top centre. */}
          <Group transform={[{ translateY: ABOVE }, { scaleY: REACH / reachX }, { translateY: -ABOVE }]}>
            <Rect x={0} y={ABOVE - reachX} width={width} height={reachX * 2}>
              <RadialGradient c={vec(width / 2, ABOVE)} r={reachX} colors={stops} positions={STOPS} />
            </Rect>
          </Group>
        </Canvas>
      ) : null}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  glow: { position: "absolute", left: 0, right: 0, top: -ABOVE, height: ABOVE + REACH },
});
