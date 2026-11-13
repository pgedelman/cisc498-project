import type { BottomTabBarProps } from "@react-navigation/bottom-tabs";
import { useEffect, useRef, useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import Animated, { useAnimatedStyle, useReducedMotion, useSharedValue, withSpring } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { AppText } from "../components/AppText";
import { tick } from "../lib/haptics";
import { colors, fonts, motion, tabBarHeight, themed } from "../theme";

const DOT = 5;

/**
 * The tab bar: five words under one hairline. The current tab is ink with a
 * brass dot over it, the rest are grey. There is one dot, and it travels:
 * changing tab springs it across to the new word, with a selection tick.
 * With Reduce Motion it is simply over the new tab.
 */
export function TabBar({ state, descriptors, navigation }: BottomTabBarProps) {
  const insets = useSafeAreaInsets();
  const reduceMotion = useReducedMotion();
  const [width, setWidth] = useState(0);
  const x = useSharedValue(0);
  const placed = useRef(false);
  const count = state.routes.length;
  const target = width > 0 ? (width / count) * (state.index + 0.5) - DOT / 2 : null;

  useEffect(() => {
    if (target === null) return;
    if (!placed.current || reduceMotion) {
      placed.current = true;
      x.value = target;
    } else {
      x.value = withSpring(target, motion.dot);
    }
  }, [target, reduceMotion, x]);

  const dot = useAnimatedStyle(() => ({ transform: [{ translateX: x.value }] }));

  return (
    <View
      style={[styles.bar, { paddingBottom: insets.bottom, height: tabBarHeight + insets.bottom }]}
      accessibilityRole="tablist"
      onLayout={(e) => setWidth(e.nativeEvent.layout.width)}
    >
      {width > 0 ? <Animated.View style={[styles.dot, dot]} pointerEvents="none" /> : null}
      {state.routes.map((route, index) => {
        const focused = state.index === index;
        const { options } = descriptors[route.key];
        const label = typeof options.title === "string" ? options.title : route.name;
        const color = focused ? colors.text : colors.tabInactive;

        const onPress = () => {
          const event = navigation.emit({ type: "tabPress", target: route.key, canPreventDefault: true });
          if (!focused && !event.defaultPrevented) {
            tick();
            navigation.navigate(route.name, route.params);
          }
        };

        return (
          <Pressable
            key={route.key}
            onPress={onPress}
            onLongPress={() => navigation.emit({ type: "tabLongPress", target: route.key })}
            style={styles.tab}
            accessibilityRole="tab"
            accessibilityState={{ selected: focused }}
            accessibilityLabel={options.tabBarAccessibilityLabel ?? label}
            testID={options.tabBarButtonTestID}
          >
            <AppText style={[styles.label, { color }]} numberOfLines={1} maxFontSizeMultiplier={1.3}>
              {label}
            </AppText>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = themed(() => StyleSheet.create({
  bar: {
    flexDirection: "row",
    backgroundColor: colors.background,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
  },
  // The label sits where it did when each tab carried its own dot: 5pt of dot and a 9pt gap above it.
  tab: { flex: 1, alignItems: "center", justifyContent: "center", paddingTop: DOT + 9, paddingBottom: 6 },
  dot: { position: "absolute", left: 0, top: (tabBarHeight - 6 - 14 - 9 - DOT) / 2, width: DOT, height: DOT, borderRadius: DOT / 2, backgroundColor: colors.accent },
  label: { ...fonts.medium, fontSize: 11.5, lineHeight: 14 },
}));
