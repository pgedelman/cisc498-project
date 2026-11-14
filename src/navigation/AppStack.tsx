import { createNativeStackNavigator } from "@react-navigation/native-stack";
import { usePushTokenRefresh } from "../hooks/useAppLifecycle";
import { CompanyDetailScreen } from "../screens/CompanyDetailScreen";
import { FilingReportScreen } from "../screens/FilingReportScreen";
import { InsiderProfileScreen } from "../screens/InsiderProfileScreen";
import { AlertsScreen } from "../screens/AlertsScreen";
import { SettingsScreen } from "../screens/SettingsScreen";
import { AppText } from "../components/AppText";
import { colors, fonts } from "../theme";
import { MainTabs } from "./MainTabs";
import type { AppStackParamList } from "./types";

const Stack = createNativeStackNavigator<AppStackParamList>();

/** Signed-in app: bottom tabs, with company, report and settings screens pushed on top. */
export function AppStack() {
  usePushTokenRefresh();
  return (
    <Stack.Navigator
      screenOptions={{
        headerStyle: { backgroundColor: colors.background },
        headerTintColor: colors.text,
        headerTitleStyle: { ...fonts.semibold, fontSize: 16, color: colors.text },
        headerTitleAlign: "center",
        headerShadowVisible: false,
        contentStyle: { backgroundColor: colors.background },
      }}
    >
      <Stack.Screen name="MainTabs" component={MainTabs} options={{ headerShown: false }} />
      <Stack.Screen
        name="CompanyDetail"
        component={CompanyDetailScreen}
        options={({ route }) => ({ title: route.params.ticker ?? "", headerBackButtonDisplayMode: "minimal" })}
      />
      <Stack.Screen
        name="FilingReport"
        component={FilingReportScreen}
        options={({ route }) => ({ title: route.params.ticker ?? "Report", headerBackButtonDisplayMode: "minimal" })}
      />
      <Stack.Screen
        name="InsiderProfile"
        component={InsiderProfileScreen}
        options={{
          title: "Insider",
          // Set like the ticker in a company's bar: a small-caps mono label. The name is on the page.
          headerTitle: () => (
            <AppText accessibilityRole="header" style={{ ...fonts.monoMedium, fontSize: 14, letterSpacing: 1.1, color: colors.text }}>
              INSIDER
            </AppText>
          ),
          headerBackButtonDisplayMode: "minimal",
        }}
      />
      <Stack.Screen
        name="Settings"
        component={SettingsScreen}
        options={{ title: "Settings", headerBackButtonDisplayMode: "minimal" }}
      />
      <Stack.Screen
        name="Alerts"
        component={AlertsScreen}
        options={{ title: "Alerts", headerBackButtonDisplayMode: "minimal" }}
      />
    </Stack.Navigator>
  );
}
