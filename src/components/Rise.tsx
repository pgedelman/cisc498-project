import { type ReactNode, useCallback, useEffect, useRef } from "react";
import type { StyleProp, ViewStyle } from "react-native";
import Animated, { FadeInDown } from "react-native-reanimated";
import { motion } from "../theme";

/** Screens that have already made their entrance in this run of the app. */
const entered = new Set<string>();

/**
 * The entrance of a screen: its lead, sections and first rows rise into
 * place one after another, once. Returns a function that gives each of them
 * its animation by position; after the entrance is over (or when the screen
 * has been shown before) it returns nothing, so rows that mount later while
 * scrolling, paging or refreshing simply appear.
 *
 * `ready` starts the clock: pass false while the screen is still a skeleton,
 * so the real content is what rises. Reanimated skips these with Reduce Motion.
 */
export function useEntrance(screen: string, ready = true) {
  const open = useRef(!entered.has(screen));
  useEffect(() => {
    if (!ready || !open.current) return;
    entered.add(screen);
    const timer = setTimeout(() => {
      open.current = false;
    }, motion.enter + motion.stagger * motion.staggerMax);
    return () => clearTimeout(timer);
  }, [ready, screen]);
  return useCallback((index: number) => {
    if (!open.current) return undefined;
    return FadeInDown.duration(motion.enter)
      .delay(Math.min(Math.max(index, 0), motion.staggerMax) * motion.stagger)
      .withInitialValues({ opacity: 0, transform: [{ translateY: motion.rise }] });
  }, []);
}

export type Entrance = ReturnType<typeof useEntrance>;

/** One thing taking part in a screen's entrance. `index` is its place in the queue. */
export function Rise({ enter, index, style, children }: { enter: Entrance; index: number; style?: StyleProp<ViewStyle>; children: ReactNode }) {
  return (
    <Animated.View entering={enter(index)} style={style}>
      {children}
    </Animated.View>
  );
}

/** For tests: forget which screens have been shown. */
export function resetEntrances() {
  entered.clear();
}
