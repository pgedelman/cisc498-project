/**
 * Small, non-blocking pill shown while the device has no connection. It floats
 * just above the floating tab bar, so it never covers a screen's title or the
 * bar itself.
 */

import { Ionicons } from "@expo/vector-icons";
import { useEffect, useRef, useState } from "react";
import { StyleSheet, View } from "react-native";
import Animated, { Easing, useAnimatedStyle, useReducedMotion, useSharedValue, withTiming } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useNetworkStatus } from "../hooks/useNetworkStatus";
import { tabBarRoom } from "../lib/chrome";
import { colors, motion, radius, themed, lift } from "../theme";
import { AppText } from "./AppText";

/** A little air between the tab bar's top and the pill. */
const ABOVE_TAB_BAR = 10;
/** How far it rises into place. */
const RISE = 16;

export function OfflineBanner() {
  const { isOnline, isKnown } = useNetworkStatus();
  const insets = useSafeAreaInsets();
  const reduceMotion = useReducedMotion();
  const [mode, setMode] = useState<"hidden" | "offline" | "restored">("hidden");
  const wasOffline = useRef(false);
  const shown = useSharedValue(0);

  useEffect(() => {
    if (!isKnown) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    if (!isOnline) {
      wasOffline.current = true;
      setMode("offline");
    } else if (wasOffline.current) {
      wasOffline.current = false;
      setMode("restored");
      timer = setTimeout(() => setMode("hidden"), 2500);
    }
    return () => clearTimeout(timer);
  }, [isOnline, isKnown]);

  // On the app's one tempo, on the UI thread: it fades up into place, and only fades with Reduce Motion.
  useEffect(() => {
    shown.value = withTiming(mode === "hidden" ? 0 : 1, { duration: motion.fast, easing: Easing.out(Easing.cubic) });
  }, [mode, shown]);
  const place = useAnimatedStyle(() => ({ opacity: shown.value, transform: [{ translateY: reduceMotion ? 0 : (1 - shown.value) * RISE }] }));

  const offline = mode === "offline";
  const hidden = mode === "hidden";
  return (
    <Animated.View
      pointerEvents="none"
      accessibilityLiveRegion="polite"
      // Unseen, it is not there for a screen reader either.
      accessibilityElementsHidden={hidden}
      importantForAccessibility={hidden ? "no-hide-descendants" : "auto"}
      style={[styles.wrap, { bottom: tabBarRoom(insets.bottom) + ABOVE_TAB_BAR }, place]}
      testID="offline-banner"
    >
      <View style={styles.pill}>
        <Ionicons name={offline ? "cloud-offline-outline" : "checkmark"} size={14} color={offline ? colors.textSecondary : colors.accent} />
        <AppText variant="tag" color={colors.text} maxFontSizeMultiplier={1.2}>
          {offline ? "Offline · showing saved data" : "Back online"}
        </AppText>
      </View>
    </Animated.View>
  );
}

const styles = themed(() => StyleSheet.create({
  // Never in the way of a touch (in the style too: an animated view on the web drops the prop).
  wrap: { position: "absolute", left: 0, right: 0, alignItems: "center", zIndex: 100, elevation: 100, pointerEvents: "none" },
  // A raised pill in the page's own colours with a small-caps mono line: a note, not an alarm.
  pill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    height: 34,
    paddingHorizontal: 14,
    borderRadius: radius.pill,
    ...lift("float"),
  },
}));
