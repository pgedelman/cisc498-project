import { CommonActions, StackActions } from "@react-navigation/native";
import { createNativeStackNavigator } from "@react-navigation/native-stack";
import { useEffect } from "react";
import { usePushTokenRefresh } from "../hooks/useAppLifecycle";
import { CompanyDetailScreen } from "../screens/CompanyDetailScreen";
import { CongressMemberScreen } from "../screens/CongressMemberScreen";
import { FilingReportScreen } from "../screens/FilingReportScreen";
import { FundScreen } from "../screens/FundScreen";
import { InsiderProfileScreen } from "../screens/InsiderProfileScreen";
import { AlertsScreen } from "../screens/AlertsScreen";
import { LoginScreen } from "../screens/auth/LoginScreen";
import { RegisterScreen } from "../screens/auth/RegisterScreen";
import { WelcomeScreen } from "../screens/auth/WelcomeScreen";
import { SettingsScreen } from "../screens/SettingsScreen";
import { AppText } from "../components/AppText";
import { useAuthStore } from "../store/authStore";
import { colors, fonts } from "../theme";
import { MainTabs } from "./MainTabs";
import { navigationRef } from "./navigationRef";
import type { AppStackParamList } from "./types";

const Stack = createNativeStackNavigator<AppStackParamList>();

const AUTH_SCREENS = new Set(["Welcome", "Login", "Register"]);

/** Once someone signs in, the sign-in screens close and they are back where they were. */
function useCloseAuthOnSignIn() {
  const signedIn = useAuthStore((s) => !!s.session);
  useEffect(() => {
    if (!signedIn || !navigationRef.isReady()) return;
    const routes = navigationRef.getRootState()?.routes ?? [];
    let open = 0;
    for (let i = routes.length - 1; i >= 0 && AUTH_SCREENS.has(routes[i].name); i--) open += 1;
    if (open === 0) return;
    if (open >= routes.length) navigationRef.dispatch(CommonActions.reset({ index: 0, routes: [{ name: "MainTabs" }] }));
    else navigationRef.dispatch(StackActions.pop(open));
  }, [signedIn]);
}

/**
 * The whole app: bottom tabs, with company, report and settings screens
 * pushed on top. It opens without an account; the welcome, sign-in and
 * register screens are pushed only when someone asks for one.
 */
export function AppStack() {
  usePushTokenRefresh();
  useCloseAuthOnSignIn();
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
        name="CongressMember"
        component={CongressMemberScreen}
        options={{
          title: "Member of Congress",
          // Like the insider page: a small-caps mono label in the bar; the name is on the page.
          headerTitle: () => (
            <AppText accessibilityRole="header" style={{ ...fonts.monoMedium, fontSize: 14, letterSpacing: 1.1, color: colors.text }}>
              CONGRESS
            </AppText>
          ),
          headerBackButtonDisplayMode: "minimal",
        }}
      />
      <Stack.Screen
        name="Fund"
        component={FundScreen}
        options={{
          title: "Fund",
          // Like the insider and member pages: a small-caps mono label in the bar; the name is on the page.
          headerTitle: () => (
            <AppText accessibilityRole="header" style={{ ...fonts.monoMedium, fontSize: 14, letterSpacing: 1.1, color: colors.text }}>
              FUND · 13F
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
      <Stack.Screen name="Welcome" component={WelcomeScreen} options={{ headerShown: false }} />
      <Stack.Screen name="Login" component={LoginScreen} options={{ headerShown: false }} />
      <Stack.Screen name="Register" component={RegisterScreen} options={{ headerShown: false }} />
    </Stack.Navigator>
  );
}
