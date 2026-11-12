import { Ionicons } from "@expo/vector-icons";
import type { BottomTabBarProps } from "@react-navigation/bottom-tabs";
import type { ComponentProps } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { AppText } from "../components/AppText";
import { tick } from "../lib/haptics";
import { colors, fonts, tabBarHeight } from "../theme";

type IconName = ComponentProps<typeof Ionicons>["name"];

/** Filled when selected, outlined at rest. */
const ICONS: Record<string, [IconName, IconName]> = {
  Home: ["home", "home-outline"],
  Insiders: ["pulse", "pulse-outline"],
  Filings: ["document-text", "document-text-outline"],
  Earnings: ["calendar", "calendar-outline"],
  Watchlist: ["star", "star-outline"],
};

/**
 * The tab bar: five labelled tabs on black under one hairline. The current
 * tab is white with a filled icon, the rest are grey outlines, and changing
 * tab gives a selection tick.
 */
export function TabBar({ state, descriptors, navigation }: BottomTabBarProps) {
  const insets = useSafeAreaInsets();
  return (
    <View style={[styles.bar, { paddingBottom: insets.bottom, height: tabBarHeight + insets.bottom }]} accessibilityRole="tablist">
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
    borderTopColor: colors.border,
  },
  tab: { flex: 1, alignItems: "center", justifyContent: "center", gap: 4, paddingTop: 6 },
  label: { ...fonts.medium, fontSize: 10.5, lineHeight: 13 },
});
