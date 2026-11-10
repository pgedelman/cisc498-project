import type { ReactNode } from "react";
import { Pressable, type PressableProps, type StyleProp, type ViewStyle } from "react-native";
import Animated, { useAnimatedStyle, useReducedMotion, useSharedValue, withSpring } from "react-native-reanimated";
import { tap, tick } from "../lib/haptics";
import { motion } from "../theme";

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

export interface TouchableProps extends Omit<PressableProps, "style" | "children"> {
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
  /** How far it shrinks while pressed (1 = not at all). */
  scale?: number;
  /** Touch feedback on press: a selection tick, or a soft tap for a committed action. */
  haptic?: "tick" | "tap";
}

/**
 * The app's press feedback for anything that is not a full-width row: cards,
 * tiles, chips, buttons and icon buttons sink a little and dim under the
 * finger, then spring back. With Reduce Motion they only dim.
 */
export function Touchable({ children, style, scale = 0.97, haptic, onPressIn, onPressOut, onPress, ...rest }: TouchableProps) {
  const pressed = useSharedValue(0);
  const reduceMotion = useReducedMotion();
  const animated = useAnimatedStyle(() => ({
    opacity: 1 - pressed.value * 0.14,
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
