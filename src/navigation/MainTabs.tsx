import { createBottomTabNavigator } from "@react-navigation/bottom-tabs";
import { TopBar } from "../components/PageLayout";
import { FeedScreen } from "../screens/FeedScreen";
import { SettingsScreen } from "../screens/SettingsScreen";
import { SignalsScreen } from "../screens/SignalsScreen";
import { WatchlistScreen } from "../screens/WatchlistScreen";
import { colors } from "../theme";
import type { MainTabParamList } from "./types";

const Tab = createBottomTabNavigator<MainTabParamList>();

/**
 * Top navigation: brand on the left, main options in the middle and the
 * profile circle (Settings) on the right. Each screen draws its own
 * secondary options and panels below it.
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
      <Tab.Screen name="Feed" component={FeedScreen} options={{ title: "Feed" }} />
      <Tab.Screen name="Signals" component={SignalsScreen} options={{ title: "Signals" }} />
      <Tab.Screen name="Watchlist" component={WatchlistScreen} options={{ title: "Watchlist" }} />
      <Tab.Screen name="Settings" component={SettingsScreen} options={{ title: "Settings" }} />
    </Tab.Navigator>
  );
}
