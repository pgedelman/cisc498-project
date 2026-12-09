import { type ReactNode, useEffect, useState } from "react";
import { StyleSheet, View } from "react-native";
import Animated, { Easing, useAnimatedStyle, useReducedMotion, useSharedValue, withTiming } from "react-native-reanimated";
import { motion } from "../theme";

/**
 * Content that opens in place: its height grows from nothing to its natural
 * size and the rows below move down with it. The content is not mounted
 * until it is first opened. With Reduce Motion it simply appears.
 */
export function Collapsible({ open, children }: { open: boolean; children: ReactNode }) {
  const reduceMotion = useReducedMotion();
  const [mounted, setMounted] = useState(open);
  const height = useSharedValue(0);
  const progress = useSharedValue(open ? 1 : 0);
  if (open && !mounted) setMounted(true);
  useEffect(() => {
    progress.value = reduceMotion ? (open ? 1 : 0) : withTiming(open ? 1 : 0, { duration: motion.expand, easing: Easing.out(Easing.cubic) });
  }, [open, reduceMotion, progress]);
  const style = useAnimatedStyle(() => ({ height: height.value * progress.value, opacity: Math.min(1, progress.value * 1.6) }));
  if (!mounted) return null;
  return (
    <Animated.View style={[styles.clip, style]} pointerEvents={open ? "auto" : "none"} accessibilityElementsHidden={!open} importantForAccessibility={open ? "auto" : "no-hide-descendants"}>
      <View
        style={styles.content}
        onLayout={(e) => {
          height.value = e.nativeEvent.layout.height;
        }}
      >
        {children}
      </View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  clip: { overflow: "hidden" },
  content: { position: "absolute", left: 0, right: 0, top: 0 },
});
