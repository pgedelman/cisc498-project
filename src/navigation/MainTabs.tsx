import { createBottomTabNavigator } from "@react-navigation/bottom-tabs";
import { EarningsScreen } from "../screens/EarningsScreen";
import { FilingsScreen } from "../screens/FilingsScreen";
import { HomeScreen } from "../screens/HomeScreen";
import { InsidersScreen } from "../screens/InsidersScreen";
import { WatchlistScreen } from "../screens/WatchlistScreen";
import { colors } from "../theme";
import { TabBar } from "./TabBar";
import type { MainTabParamList } from "./types";

const Tab = createBottomTabNavigator<MainTabParamList>();

/** Five tabs on the ink page: the three pillars (insiders, filings, earnings), plus Home and Watchlist. */
export function MainTabs() {
  return (
    <Tab.Navigator
      tabBar={(props) => <TabBar {...props} />}
      screenOptions={{ headerShown: false, sceneStyle: { backgroundColor: colors.background } }}
    >
      <Tab.Screen name="Home" component={HomeScreen} options={{ title: "Today" }} />
      <Tab.Screen name="Insiders" component={InsidersScreen} options={{ title: "Insiders" }} />
      <Tab.Screen name="Filings" component={FilingsScreen} options={{ title: "Filings" }} />
      <Tab.Screen name="Earnings" component={EarningsScreen} options={{ title: "Earnings" }} />
      <Tab.Screen name="Watchlist" component={WatchlistScreen} options={{ title: "Watchlist" }} />
    </Tab.Navigator>
  );
}
