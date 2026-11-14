import { createBottomTabNavigator } from "@react-navigation/bottom-tabs";
import { EarningsScreen } from "../screens/EarningsScreen";
import { FilingsScreen } from "../screens/FilingsScreen";
import { HomeScreen } from "../screens/HomeScreen";
import { InsidersScreen } from "../screens/InsidersScreen";
import { WatchlistScreen } from "../screens/WatchlistScreen";
import { Easing } from "react-native";
import { useReducedMotion } from "react-native-reanimated";
import { colors, motion } from "../theme";
import { TabBar } from "./TabBar";
import type { MainTabParamList } from "./types";

const Tab = createBottomTabNavigator<MainTabParamList>();

/** Five tabs on the ink page: the three pillars (insiders, filings, earnings), plus Home and Watchlist. */
export function MainTabs() {
  const reduceMotion = useReducedMotion();
  return (
    <Tab.Navigator
      tabBar={(props) => <TabBar {...props} />}
      screenOptions={{
        headerShown: false,
        sceneStyle: { backgroundColor: colors.background },
        // No cut between tabs: one page dissolves into the next while the dot travels. A plain cross-fade,
        // because a tab's first showing already rises into place and two movements would fight. Nothing with Reduce Motion.
        animation: reduceMotion ? "none" : "fade",
        transitionSpec: { animation: "timing", config: { duration: motion.tab, easing: Easing.out(Easing.cubic) } },
      }}
    >
      <Tab.Screen name="Home" component={HomeScreen} options={{ title: "Today" }} />
      <Tab.Screen name="Insiders" component={InsidersScreen} options={{ title: "Insiders" }} />
      <Tab.Screen name="Filings" component={FilingsScreen} options={{ title: "Filings" }} />
      <Tab.Screen name="Earnings" component={EarningsScreen} options={{ title: "Earnings" }} />
      <Tab.Screen name="Watchlist" component={WatchlistScreen} options={{ title: "Watchlist" }} />
    </Tab.Navigator>
  );
}
