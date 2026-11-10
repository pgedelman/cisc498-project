import { Ionicons } from "@expo/vector-icons";
import type { BottomTabBarProps } from "@react-navigation/bottom-tabs";
import { type ComponentProps, useEffect, useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import Animated, { useAnimatedStyle, useReducedMotion, useSharedValue, withSpring } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { AppText } from "../components/AppText";
import { tick } from "../lib/haptics";
import { colors, fonts, motion, tabBarHeight } from "../theme";

type IconName = ComponentProps<typeof Ionicons>["name"];

/** Filled when selected, outlined at rest. */
const ICONS: Record<string, [IconName, IconName]> = {
  Home: ["home", "home-outline"],
  Insiders: ["pulse", "pulse-outline"],
  Filings: ["document-text", "document-text-outline"],
  Earnings: ["calendar", "calendar-outline"],
  Watchlist: ["star", "star-outline"],
};

const INDICATOR_W = 28;

/**
 * The tab bar: five labelled tabs on the ink page, with one white marker on
 * the top edge that slides to the selected tab and a selection tick under the
 * finger. Structure and behaviour are the platform's; only the marker is ours.
 */
export function TabBar({ state, descriptors, navigation }: BottomTabBarProps) {
  const insets = useSafeAreaInsets();
  const reduceMotion = useReducedMotion();
  const [width, setWidth] = useState(0);
  const tabWidth = width / state.routes.length;
  const x = useSharedValue(0);

  useEffect(() => {
    if (!tabWidth) return;
    const target = tabWidth * state.index + (tabWidth - INDICATOR_W) / 2;
    x.value = reduceMotion ? target : withSpring(target, motion.spring);
  }, [state.index, tabWidth, reduceMotion, x]);

  const marker = useAnimatedStyle(() => ({ transform: [{ translateX: x.value }] }));

  return (
    <View
      style={[styles.bar, { paddingBottom: insets.bottom, height: tabBarHeight + insets.bottom }]}
      onLayout={(e) => setWidth(e.nativeEvent.layout.width)}
      accessibilityRole="tablist"
    >
      {tabWidth ? <Animated.View style={[styles.marker, marker]} pointerEvents="none" /> : null}
      {state.routes.map((route, index) => {
        const focused = state.index === index;
        const { options } = descriptors[route.key];
        const label = typeof options.title === "string" ? options.title : route.name;
        const icons = ICONS[route.name] ?? ["ellipse", "ellipse-outline"];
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
            <Ionicons name={icons[focused ? 0 : 1]} size={24} color={color} />
            <AppText style={[styles.label, { color }]} numberOfLines={1}>
              {label}
            </AppText>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  bar: {
    flexDirection: "row",
    backgroundColor: colors.background,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.borderStrong,
  },
  marker: {
    position: "absolute",
    top: -StyleSheet.hairlineWidth,
    left: 0,
    width: INDICATOR_W,
    height: 3,
    borderBottomLeftRadius: 3,
    borderBottomRightRadius: 3,
    backgroundColor: colors.primary,
  },
  tab: { flex: 1, alignItems: "center", justifyContent: "center", gap: 3, paddingTop: 6 },
  label: { ...fonts.medium, fontSize: 10.5, lineHeight: 13 },
});
