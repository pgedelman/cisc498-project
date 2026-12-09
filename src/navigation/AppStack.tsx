import { CommonActions, StackActions } from "@react-navigation/native";
import { FrostedFill, FROSTED } from "../components/Frosted";
import { createNativeStackNavigator } from "@react-navigation/native-stack";
import { type ReactElement, useEffect } from "react";
import { Platform, StyleSheet } from "react-native";
import Animated, { Easing, useAnimatedStyle, useReducedMotion, useSharedValue, withTiming } from "react-native-reanimated";
import { usePushTokenRefresh } from "../hooks/useAppLifecycle";
import { barTitle } from "../components/BarTitle";
import { useAuthStore } from "../store/authStore";
import { colors, fonts, motion } from "../theme";
import { MainTabs } from "./MainTabs";
import { navigationRef } from "./navigationRef";
import type { AppStackParamList } from "./types";

const Stack = createNativeStackNavigator<AppStackParamList>();

/**
 * On a phone a pushed page slides in and the back swipe pulls it away: the
 * system's own push, left alone. The web stack has no transition at all (one
 * page is hidden and the next shown), which read as a cut. There a page
 * dissolves in over the page colour in the time one tab dissolves into
 * another, and so does the page underneath when coming back. Only opacity, so
 * nothing on the page moves (a logo in flight lands where it was told);
 * nothing at all with Reduce Motion.
 */
function WebPage({ children, navigation, root }: { children: ReactElement; navigation: { addListener: (event: "focus" | "blur", listener: () => void) => () => void; isFocused: () => boolean }; /** The tabs: already there when the app opens. */ root: boolean }) {
  const reduceMotion = useReducedMotion();
  const shown = useSharedValue(root ? 1 : 0);
  useEffect(() => {
    const show = () => {
      shown.value = reduceMotion ? 1 : withTiming(1, { duration: motion.tab, easing: Easing.out(Easing.cubic) });
    };
    // Hidden while another page is in front, so it is clear before it is shown again.
    const hide = () => {
      shown.value = reduceMotion ? 1 : 0;
    };
    const offFocus = navigation.addListener("focus", show);
    const offBlur = navigation.addListener("blur", hide);
    // Whatever happens to the events, a page in front is never left unseen.
    if (navigation.isFocused()) show();
    return () => {
      offFocus();
      offBlur();
    };
  }, [navigation, reduceMotion, shown]);
  const style = useAnimatedStyle(() => ({ opacity: shown.value }));
  return <Animated.View style={[webPage.fill, style]} testID="stack-page">{children}</Animated.View>;
}
const webPage = StyleSheet.create({ fill: { flex: 1 } });

// The pushed screens load when first opened (`getComponent`), not at launch: their code (and the
// company page's chart library) is not run before the first screen can show.
/* eslint-disable @typescript-eslint/no-require-imports */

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
      // The web's stack cuts from page to page; there each page dissolves in (see `WebPage`).
      screenLayout={Platform.OS === "web" ? ({ children, navigation, route }) => <WebPage navigation={navigation} root={route.name === "MainTabs"}>{children}</WebPage> : undefined}
      screenOptions={{
        headerStyle: { backgroundColor: colors.background },
        headerTintColor: colors.text,
        headerTitleStyle: { ...fonts.semibold, fontSize: 15, color: colors.text },
        headerTitleAlign: "center",
        headerShadowVisible: false,
        contentStyle: { backgroundColor: colors.background },
        // On an iPhone the header is frosted: the page scrolls on under it and shows through a blur behind a 90% tint
        // (its title and buttons hold AA whatever passes). Each pushed page starts below it (`useHeaderSpace`).
        ...(FROSTED ? { headerTransparent: true, headerBackground: () => <FrostedFill edge="bottom" /> } : null),
      }}
    >
      <Stack.Screen name="MainTabs" component={MainTabs} options={{ headerShown: false }} />
      <Stack.Screen
        name="CompanyDetail"
        getComponent={() => require("../screens/CompanyDetailScreen").CompanyDetailScreen}
        options={({ route }) => ({ title: route.params.ticker ?? "", headerBackButtonDisplayMode: "minimal" })}
      />
      <Stack.Screen
        name="CompanySection"
        getComponent={() => require("../screens/CompanySectionScreen").CompanySectionScreen}
        options={({ route }) => ({ title: route.params.ticker ?? "", headerTitle: barTitle(route.params.ticker ?? ""), headerBackButtonDisplayMode: "minimal" })}
      />
      <Stack.Screen
        name="FilingReport"
        getComponent={() => require("../screens/FilingReportScreen").FilingReportScreen}
        options={({ route }) => ({ title: route.params.ticker ?? "Report", headerTitle: barTitle(route.params.ticker ?? "Report"), headerBackButtonDisplayMode: "minimal" })}
      />
      <Stack.Screen
        name="InsiderProfile"
        getComponent={() => require("../screens/InsiderProfileScreen").InsiderProfileScreen}
        options={{
          title: "Insider",
          // Set like the ticker in a company's bar: a small-caps mono label. The name is on the page.
          headerTitle: barTitle("INSIDER"),
          headerBackButtonDisplayMode: "minimal",
        }}
      />
      <Stack.Screen
        name="CongressMember"
        getComponent={() => require("../screens/CongressMemberScreen").CongressMemberScreen}
        options={{
          title: "Member of Congress",
          // Like the insider page: a small-caps mono label in the bar; the name is on the page.
          headerTitle: barTitle("CONGRESS"),
          headerBackButtonDisplayMode: "minimal",
        }}
      />
      <Stack.Screen
        name="Fund"
        getComponent={() => require("../screens/FundScreen").FundScreen}
        options={{
          title: "Fund",
          // Like the insider and member pages: a small-caps mono label in the bar; the name is on the page.
          headerTitle: barTitle("FUND · 13F"),
          headerBackButtonDisplayMode: "minimal",
        }}
      />
      <Stack.Screen
        name="Settings"
        getComponent={() => require("../screens/SettingsScreen").SettingsScreen}
        options={{ title: "Settings", headerTitle: barTitle("Settings"), headerBackButtonDisplayMode: "minimal" }}
      />
      <Stack.Screen
        name="Stake"
        getComponent={() => require("../screens/StakeScreen").StakeScreen}
        options={{
          title: "5% stake",
          // Like the fund and insider pages: a small-caps mono label in the bar; the sentence is on the page.
          headerTitle: barTitle("5% STAKE"),
          headerBackButtonDisplayMode: "minimal",
        }}
      />
      <Stack.Screen name="Inbox" getComponent={() => require("../screens/InboxScreen").InboxScreen} options={{ title: "Inbox", headerTitle: barTitle("Inbox"), headerBackButtonDisplayMode: "minimal" }} />
      <Stack.Screen
        name="Alerts"
        getComponent={() => require("../screens/AlertsScreen").AlertsScreen}
        options={{ title: "Alerts", headerTitle: barTitle("Alerts"), headerBackButtonDisplayMode: "minimal" }}
      />
      <Stack.Screen name="Welcome" getComponent={() => require("../screens/auth/WelcomeScreen").WelcomeScreen} options={{ headerShown: false }} />
      <Stack.Screen name="Login" getComponent={() => require("../screens/auth/LoginScreen").LoginScreen} options={{ headerShown: false }} />
      <Stack.Screen name="Register" getComponent={() => require("../screens/auth/RegisterScreen").RegisterScreen} options={{ headerShown: false }} />
    </Stack.Navigator>
  );
}
