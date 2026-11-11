import { createBottomTabNavigator } from "@react-navigation/bottom-tabs";
import { TopBar } from "../components/PageLayout";
import { EarningsScreen } from "../screens/EarningsScreen";
import { FilingsScreen } from "../screens/FilingsScreen";
import { HomeScreen } from "../screens/HomeScreen";
import { InsidersScreen } from "../screens/InsidersScreen";
import { WatchlistScreen } from "../screens/WatchlistScreen";
import { colors } from "../theme";
import type { MainTabParamList } from "./types";

const Tab = createBottomTabNavigator<MainTabParamList>();

/**
 * Top navigation: brand on the left, the five main options in the middle
 * (the three pillars, insiders, filings and earnings, plus Home and
 * Watchlist), search and the profile circle (Settings) on the right. Each
 * screen draws its own secondary options and panels below it.
 */
export function MainTabs() {
  return (
    <Tab.Navigator
      tabBar={(props) => <TopBar {...props} />}
      screenOptions={{
        headerShown: false,
        tabBarPosition: "top",
        sceneStyle: { backgroundColor: colors.background },
      }}
    >
      <Tab.Screen name="Home" component={HomeScreen} options={{ title: "Home" }} />
      <Tab.Screen name="Insiders" component={InsidersScreen} options={{ title: "Insiders" }} />
      <Tab.Screen name="Filings" component={FilingsScreen} options={{ title: "Filings" }} />
      <Tab.Screen name="Earnings" component={EarningsScreen} options={{ title: "Earnings" }} />
      <Tab.Screen name="Watchlist" component={WatchlistScreen} options={{ title: "Watchlist" }} />
    </Tab.Navigator>
  );
}
