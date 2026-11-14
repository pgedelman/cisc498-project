import { useEffect } from "react";
import { StyleSheet, View } from "react-native";
import Animated, { cancelAnimation, Easing, useAnimatedStyle, useReducedMotion, useSharedValue, withDelay, withRepeat, withTiming } from "react-native-reanimated";
import { dashGlow, drawn, STATE_MARK_MOTION, type StateMarkKind } from "../lib/stateMark";
import { colors, logoGreen, themed } from "../theme";

const LINE = 2;
const DOT = 8;
const DASHES = [0, 1, 2];

/**
 * The small drawing above an empty, not-found, offline or failed state: a
 * line and a dot, the app's own motif (`src/lib/stateMark.ts` says which is
 * which). The empty and offline marks loop gently (1.1s and 1.2s); the
 * other two draw themselves once. Everything runs on the UI thread, and
 * with Reduce Motion the finished drawing is simply shown. Decoration only:
 * hidden from screen readers, and the words under it say everything.
 */
export function StateMark({ kind, small = false }: { kind: StateMarkKind; /** Inside a section: a size down. */ small?: boolean }) {
  const reduceMotion = useReducedMotion();
  const { duration, loops } = STATE_MARK_MOTION[kind];
  const t = useSharedValue(reduceMotion ? 1 : 0);
  useEffect(() => {
    if (reduceMotion) {
      t.value = 1;
      return;
    }
    t.value = 0;
    t.value = loops
      ? withRepeat(withTiming(1, { duration, easing: Easing.linear }), -1, false)
      : withDelay(160, withTiming(1, { duration, easing: Easing.out(Easing.cubic) }));
    return () => cancelAnimation(t);
  }, [reduceMotion, loops, duration, t]);

  // Empty: the dot swells a little and lets go of a ring, once a loop.
  const beat = useAnimatedStyle(() => ({ transform: [{ scale: reduceMotion ? 1 : 1 + 0.16 * Math.sin(Math.PI * t.value) }] }));
  const ring = useAnimatedStyle(() => ({
    opacity: reduceMotion ? 0 : 0.42 * (1 - t.value),
    transform: [{ scale: 1 + 1.9 * t.value }],
  }));
  // No match and error: the line's parts draw from their left ends.
  const first = useAnimatedStyle(() => ({ transform: [{ scaleX: drawn(t.value, 0, kind === "error" ? 0.5 : 0.72) }] }));
  const second = useAnimatedStyle(() => ({ transform: [{ scaleX: drawn(t.value, 0.5, 1) }] }));
  const end = useAnimatedStyle(() => {
    const p = drawn(t.value, 0.72, 1);
    return { opacity: p, transform: [{ scale: 0.6 + 0.4 * p }] };
  });
  // Offline: three dashes light one after another.
  const dash0 = useAnimatedStyle(() => ({ opacity: reduceMotion ? 0.7 : dashGlow(t.value, 0, 3) }));
  const dash1 = useAnimatedStyle(() => ({ opacity: reduceMotion ? 0.7 : dashGlow(t.value, 1, 3) }));
  const dash2 = useAnimatedStyle(() => ({ opacity: reduceMotion ? 0.7 : dashGlow(t.value, 2, 3) }));
  const dashes = [dash0, dash1, dash2];

  return (
    <View
      style={[styles.box, small && styles.small]}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      pointerEvents="none"
      testID={`state-mark-${kind}`}
    >
      {kind === "empty" ? (
        <>
          <View style={[styles.line, styles.rest]} />
          <View style={styles.dotSlot}>
            <Animated.View style={[styles.dot, styles.halo, ring]} />
            <Animated.View style={[styles.dot, beat]} />
          </View>
        </>
      ) : kind === "nomatch" ? (
        <>
          <Animated.View style={[styles.line, styles.rest, styles.fromLeft, first]} />
          <Animated.View style={[styles.hollow, end]} />
        </>
      ) : kind === "offline" ? (
        <>
          {DASHES.map((i) => <Animated.View key={i} style={[styles.line, styles.dash, dashes[i]]} />)}
          <View style={styles.hollow} />
        </>
      ) : (
        <>
          <Animated.View style={[styles.line, styles.half, styles.fromLeft, first]} />
          <Animated.View style={[styles.line, styles.half, styles.dropped, styles.fromLeft, second]} />
        </>
      )}
    </View>
  );
}

const styles = themed(() => StyleSheet.create({
  box: { flexDirection: "row", alignItems: "center", height: 18, marginBottom: 14 },
  small: { height: 12, marginBottom: 6, transform: [{ scale: 0.8 }], transformOrigin: "left center" },
  line: { height: LINE, borderRadius: LINE / 2, backgroundColor: colors.textMuted },
  rest: { width: 30, marginRight: 3 },
  fromLeft: { transformOrigin: "left center" },
  dash: { width: 8, marginRight: 4 },
  half: { width: 17 },
  // The break: the second half starts a step lower, after a gap.
  dropped: { marginLeft: 5, marginTop: 9 },
  dotSlot: { width: DOT, height: DOT },
  dot: { position: "absolute", left: 0, top: 0, width: DOT, height: DOT, borderRadius: DOT / 2, backgroundColor: logoGreen },
  halo: {},
  hollow: { width: DOT, height: DOT, borderRadius: DOT / 2, borderWidth: 1.5, borderColor: colors.textMuted },
}));
