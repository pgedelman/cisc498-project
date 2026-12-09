import type { ReactNode } from "react";
import { Pressable, type PressableProps, type StyleProp, StyleSheet, type ViewStyle } from "react-native";
import Animated, { useAnimatedStyle, useReducedMotion, useSharedValue, withSpring, withTiming } from "react-native-reanimated";
import { tap, tick } from "../lib/haptics";
import { colors, motion, themed } from "../theme";

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

export interface TouchableProps extends Omit<PressableProps, "style" | "children"> {
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
  /**
   * How far it shrinks while pressed (1 = not at all). By size, so everything
   * sinks about the same two points: 0.9 for an icon, 0.95 for a chip, 0.97 to
   * 0.98 for a button or a tile, 0.99 for a hero.
   */
  scale?: number;
  /** How much it dims while pressed. More for a bare word that does not sink (a text tab), which has nothing else to show the touch. */
  dim?: number;
  /** Touch feedback on press: a selection tick, or a soft tap for a committed action. */
  haptic?: "tick" | "tap";
}

/**
 * The app's press feedback for anything that is not a full-width row: cards,
 * tiles, chips, buttons and icon buttons sink a little and dim under the
 * finger, then spring back, all on the one press spring. With Reduce Motion
 * they only dim. Disabled, they stay dimmed.
 */
export function Touchable({ children, style, scale = 0.97, dim = 0.14, haptic, onPressIn, onPressOut, onPress, ...rest }: TouchableProps) {
  const pressed = useSharedValue(0);
  const reduceMotion = useReducedMotion();
  // A disabled control is dimmed here: the animated opacity below would override one set in `style`.
  const restOpacity = rest.disabled ? 0.45 : 1;
  const animated = useAnimatedStyle(() => ({
    opacity: restOpacity * (1 - pressed.value * dim),
    transform: [{ scale: reduceMotion ? 1 : 1 - pressed.value * (1 - scale) }],
  }));
  return (
    <AnimatedPressable
      {...rest}
      onPressIn={(e) => {
        pressed.value = withSpring(1, motion.spring);
        onPressIn?.(e);
      }}
      onPressOut={(e) => {
        pressed.value = withSpring(0, motion.spring);
        onPressOut?.(e);
      }}
      onPress={
        onPress
          ? (e) => {
              if (haptic === "tap") tap();
              else if (haptic === "tick") tick();
              onPress(e);
            }
          : undefined
      }
      style={[style, animated]}
    >
      {children}
    </AnimatedPressable>
  );
}

/**
 * The app's press feedback for a full-width list row: the row lights up the
 * moment it is touched and the light fades away on release, instead of
 * snapping off. Every row (trades, stocks, reports, earnings, watched
 * companies, search results, settings) uses this, so they all answer a finger
 * the same way.
 */
export function RowPressable({
  children,
  style,
  bleed = 0,
  onPressIn,
  onPressOut,
  ...rest
}: Omit<PressableProps, "style" | "children"> & {
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
  /** How far the light runs past the row on each side, for rows that sit inside the page gutter. */
  bleed?: number;
}) {
  const lit = useSharedValue(0);
  const light = useAnimatedStyle(() => ({ opacity: lit.value }));
  return (
    <Pressable
      {...rest}
      onPressIn={(e) => {
        lit.value = 1;
        onPressIn?.(e);
      }}
      onPressOut={(e) => {
        lit.value = withTiming(0, { duration: motion.fast });
        onPressOut?.(e);
      }}
      style={style}
    >
      <Animated.View style={[rowStyles.light, bleed ? { left: -bleed, right: -bleed } : null, light]} pointerEvents="none" />
      {children}
    </Pressable>
  );
}

const rowStyles = themed(() => StyleSheet.create({
  light: { position: "absolute", left: 0, right: 0, top: 0, bottom: 0, backgroundColor: colors.surface },
}));
