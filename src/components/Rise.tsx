import { type ReactNode, useCallback, useEffect, useRef, useState } from "react";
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
    // The stock FadeInDown, untouched: on the web a customised one (withInitialValues) is run as a
    // one-off keyframe, and Reanimated pins the view in place (position: absolute) when it cleans up.
    return FadeInDown.duration(motion.enter).delay(Math.min(Math.max(index, 0), motion.staggerMax) * motion.stagger);
  }, []);
}

export type Entrance = ReturnType<typeof useEntrance>;

/** One thing taking part in a screen's entrance. `index` is its place in the queue. */
export function Rise({ enter, index, style, children }: { enter: Entrance; index: number; style?: StyleProp<ViewStyle>; children: ReactNode }) {
  // Decided once, when this view mounts: an entrance only ever plays for a view that is new,
  // and a later render must not hand Reanimated a different animation for a view already in place.
  const [entering] = useState(() => enter(index));
  return (
    <Animated.View entering={entering} style={style}>
      {children}
    </Animated.View>
  );
}

/** For tests: forget which screens have been shown. */
export function resetEntrances() {
  entered.clear();
}
