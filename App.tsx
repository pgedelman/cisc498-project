import { useFonts } from "expo-font";
import { PersistQueryClientProvider } from "@tanstack/react-query-persist-client";
import * as SplashScreen from "expo-splash-screen";
import { StatusBar } from "expo-status-bar";
import { useEffect } from "react";
import { Appearance, StyleSheet, View } from "react-native";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { Launch } from "./src/components/Launch";
import { HeroFlightLayer, noteTouch } from "./src/components/HeroFlight";
import { OfflineBanner } from "./src/components/OfflineBanner";
import { TickerAvatar } from "./src/components/ui";
import { ErrorBoundary } from "./src/components/StateViews";
import { isConfigured } from "./src/config/env";
import { useFinnhubLifecycle } from "./src/hooks/useAppLifecycle";
import { persistOptions, queryClient, registerQueryClientListeners } from "./src/lib/queryClient";
import { forgetNavigationState, RootNavigator } from "./src/navigation/RootNavigator";
import { ConfigErrorScreen } from "./src/screens/ConfigErrorScreen";
import { useAuthStore } from "./src/store/authStore";
import { useThemeStore } from "./src/store/themeStore";
import { colors, fontFiles, themed } from "./src/theme";

SplashScreen.preventAutoHideAsync().catch(() => {});

export default function App() {
  const [fontsLoaded, fontError] = useFonts(fontFiles);
  const initialize = useAuthStore((s) => s.initialize);
  const authReady = useAuthStore((s) => s.initialized);
  const scheme = useThemeStore((s) => s.scheme);
  const themeReady = useThemeStore((s) => s.initialized);
  const ready = (fontsLoaded || !!fontError) && (authReady || !isConfigured) && themeReady;

  useEffect(() => {
    useThemeStore.getState().initialize();
    const subscription = Appearance.addChangeListener(() => useThemeStore.getState().systemChanged());
    return () => subscription.remove();
  }, []);

  useEffect(() => registerQueryClientListeners(), []);
  useFinnhubLifecycle();

  useEffect(() => {
    if (isConfigured) initialize();
  }, [initialize]);

  useEffect(() => {
    if (ready) SplashScreen.hideAsync().catch(() => {});
  }, [ready]);

  if (!ready) return null;

  return (
    // Keyed on the palette: switching between dark and light repaints every screen.
    <GestureHandlerRootView key={scheme} style={styles.root}>
      <SafeAreaProvider>
        <PersistQueryClientProvider client={queryClient} persistOptions={persistOptions}>
          <StatusBar style={scheme === "dark" ? "light" : "dark"} />
          {/* Every touch is noted, so a company's logo can lift off from the row that was tapped. */}
          <View style={styles.root} onTouchStart={(e) => noteTouch(e.nativeEvent.pageX, e.nativeEvent.pageY)}>
            <ErrorBoundary onReset={forgetNavigationState}>
              {isConfigured ? <RootNavigator /> : <ConfigErrorScreen />}
            </ErrorBoundary>
            <HeroFlightLayer renderLogo={(ticker, logoUrl, size) => <TickerAvatar ticker={ticker} logoUrl={logoUrl} size={size} />} />
            <OfflineBanner />
            <Launch />
          </View>
        </PersistQueryClientProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}

const styles = themed(() => StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.background },
}));
