import { Ionicons } from "@expo/vector-icons";
import { createBottomTabNavigator } from "@react-navigation/bottom-tabs";
import type { ComponentProps } from "react";
import { StyleSheet } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { EarningsScreen } from "../screens/EarningsScreen";
import { FilingsScreen } from "../screens/FilingsScreen";
import { HomeScreen } from "../screens/HomeScreen";
import { InsidersScreen } from "../screens/InsidersScreen";
import { WatchlistScreen } from "../screens/WatchlistScreen";
import { colors, fonts } from "../theme";
import type { MainTabParamList } from "./types";

const Tab = createBottomTabNavigator<MainTabParamList>();

type IconName = ComponentProps<typeof Ionicons>["name"];
const icons: Record<keyof MainTabParamList, [IconName, IconName]> = {
  Home: ["home", "home-outline"],
  Insiders: ["pulse", "pulse-outline"],
  Filings: ["document-text", "document-text-outline"],
  Earnings: ["calendar", "calendar-outline"],
  Watchlist: ["star", "star-outline"],
};

/** Five tabs on true black: the three pillars (insiders, filings, earnings), plus Home and Watchlist. */
export function MainTabs() {
  const insets = useSafeAreaInsets();
  // Without a home indicator (web, older phones) give the bar room so labels never clip.
  const flatBar = insets.bottom === 0;
  return (
    <Tab.Navigator
      screenOptions={({ route }) => ({
        headerShown: false,
        tabBarLabelStyle: styles.label,
        tabBarStyle: {
          backgroundColor: colors.background,
          borderTopColor: colors.border,
          borderTopWidth: StyleSheet.hairlineWidth,
          ...(flatBar ? { height: 64, paddingBottom: 8, paddingTop: 6 } : null),
        },
        tabBarActiveTintColor: colors.text,
        tabBarInactiveTintColor: colors.textFaint,
        tabBarIcon: ({ focused, color }) => (
          <Ionicons name={icons[route.name][focused ? 0 : 1]} size={24} color={color} />
        ),
        sceneStyle: { backgroundColor: colors.background },
      })}
    >
      <Tab.Screen name="Home" component={HomeScreen} options={{ title: "Home" }} />
      <Tab.Screen name="Insiders" component={InsidersScreen} options={{ title: "Insiders" }} />
      <Tab.Screen name="Filings" component={FilingsScreen} options={{ title: "Filings" }} />
      <Tab.Screen name="Earnings" component={EarningsScreen} options={{ title: "Earnings" }} />
      <Tab.Screen name="Watchlist" component={WatchlistScreen} options={{ title: "Watchlist" }} />
    </Tab.Navigator>
  );
}

const styles = StyleSheet.create({
  label: { fontFamily: fonts.medium, fontSize: 11, lineHeight: 14 },
});
