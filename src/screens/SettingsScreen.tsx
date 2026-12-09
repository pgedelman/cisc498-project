import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Ionicons } from "@expo/vector-icons";
import { useNavigation } from "@react-navigation/native";
import Constants from "expo-constants";
import { useEffect, useState } from "react";
import { ScrollView, StyleSheet, View } from "react-native";
import { AppText } from "../components/AppText";
import { useHeaderSpace } from "../components/Frosted";
import { Disclaimer } from "../components/Disclaimer";
import { SettingsChoice, SettingsGroup, SettingsRow } from "../components/SettingsRows";
import { useBottomSpace, UserAvatar } from "../components/ui";
import { fetchProfile, queryKeys } from "../lib/api";
import { getPushPermission, type PushPermission } from "../lib/notifications";
import { clearQueryCache } from "../lib/queryClient";
import { Button } from "../components/Button";
import { useAuthStore } from "../store/authStore";
import { useThemeStore } from "../store/themeStore";
import { useWelcomeStore } from "../store/welcomeStore";
import { colors, gutter, sectionGap, spacing, themed } from "../theme";

const permissionCopy: Record<PushPermission, string> = {
  granted: "Enabled on this device",
  denied: "Blocked in system settings",
  undetermined: "Not enabled yet",
  unsupported: "Not available on this device",
};

export function SettingsScreen() {
  // On an iPhone the header is frosted and the page starts under it: what does not scroll starts below it.
  const headerSpace = useHeaderSpace();
  const navigation = useNavigation();
  const openWelcome = useWelcomeStore((s) => s.open);
  const user = useAuthStore((s) => s.user);
  const signOut = useAuthStore((s) => s.signOut);
  const queryClient = useQueryClient();
  const appearance = useThemeStore((s) => s.preference);
  const setAppearance = useThemeStore((s) => s.setPreference);
  const userId = user?.id ?? "";

  const profile = useQuery({
    queryKey: queryKeys.profile(userId),
    queryFn: () => fetchProfile(userId),
    enabled: !!userId,
  });

  const [permission, setPermission] = useState<PushPermission | null>(null);
  const [signingOut, setSigningOut] = useState(false);
  const [cacheMessage, setCacheMessage] = useState<string | null>(null);

  useEffect(() => {
    getPushPermission().then(setPermission).catch(() => setPermission("unsupported"));
  }, []);

  async function clearCache() {
    await clearQueryCache();
    await queryClient.invalidateQueries();
    setCacheMessage("Offline cache cleared. Fresh data will load as you browse.");
  }

  async function handleSignOut() {
    setSigningOut(true);
    try {
      await signOut();
    } finally {
      setSigningOut(false);
    }
  }

  const deviceRegistered = !!profile.data?.expo_push_token && permission === "granted";

  const bottomSpace = useBottomSpace();

  return (
    <ScrollView contentInsetAdjustmentBehavior="automatic" style={styles.screen} contentContainerStyle={[styles.content, { paddingBottom: bottomSpace }]}>

      {user ? (
        <View style={styles.profile}>
          <UserAvatar email={user.email} size={56} />
          <View style={styles.flex}>
            <AppText variant="subheading" numberOfLines={1}>{user.email ?? "Signed in"}</AppText>
            <AppText variant="caption">Signed in with email and password</AppText>
          </View>
        </View>
      ) : (
        <View style={styles.guest} testID="settings-guest">
          <View style={styles.guestHead}>
            <UserAvatar size={56} />
            <View style={styles.flex}>
              <AppText variant="subheading">No account yet</AppText>
              <AppText variant="caption">Your watchlist is saved on this phone only.</AppText>
            </View>
          </View>
          <AppText variant="body" color={colors.textSecondary}>
            An account keeps your watchlist on every device and lets the app alert you when an insider buys.
          </AppText>
          <Button title="Create an account" onPress={() => navigation.navigate("Register")} testID="settings-create-account" />
          <Button title="I already have an account" variant="ghost" onPress={() => navigation.navigate("Login")} testID="settings-sign-in" />
          {/* The welcome the app opened on the first time, with both ways in. */}
          <Button title="Sign up or log in" variant="ghost" onPress={openWelcome} accessibilityHint="Opens the welcome screen again" testID="settings-welcome" />
        </View>
      )}

      <SettingsGroup title="Appearance">
        <SettingsChoice
          title="Theme"
          options={[
            { value: "system", label: "Auto" },
            { value: "dark", label: "Dark" },
            { value: "light", label: "Light" },
          ]}
          value={appearance}
          onChange={setAppearance}
        />
      </SettingsGroup>

      <SettingsGroup title="Notifications">
        <SettingsRow
          icon="notifications-outline"
          title="Alerts"
          subtitle={
            !user
              ? "Needs an account. Insider buys, earnings, filings, whales."
              : deviceRegistered
              ? "Insider buys, earnings, filings, whales. Quiet hours and a daily cap."
              : permission
              ? permissionCopy[permission]
              : "Checking…"
          }
          onPress={() => navigation.navigate("Alerts")}
          right={<Ionicons name="chevron-forward" size={20} color={colors.textFaint} />}
          testID="settings-alerts"
        />
      </SettingsGroup>

      <SettingsGroup title="Offline data" footer={cacheMessage ?? undefined}>
        <SettingsRow
          icon="cloud-download-outline"
          title="Clear offline cache"
          tone="action"
          subtitle="Recently viewed feeds, companies and charts are saved on this device so they load instantly and work offline."
          onPress={clearCache}
          right={<AppText variant="label" color={colors.text}>Clear</AppText>}
        />
      </SettingsGroup>

      <SettingsGroup title="About">
        <SettingsRow
          icon="server-outline"
          title="Data sources"
          subtitle="Companies in the S&P 1500 and Nasdaq-100. Insider trades and 10-K / 10-Q filings: SEC EDGAR. Live prices, earnings and logos: Finnhub. Daily price history: Massive."
        />
        <SettingsRow
          icon="information-circle-outline"
          title="Version"
          right={<AppText variant="body" color={colors.textMuted} tabular>{Constants.expoConfig?.version ?? "1.0.0"}</AppText>}
        />
      </SettingsGroup>

      {user ? (
      <SettingsGroup>
        <SettingsRow
          icon="log-out-outline"
          title="Sign out"
          tone="danger"
          onPress={handleSignOut}
          loading={signingOut}
          testID="settings-sign-out"
        />
      </SettingsGroup>
      ) : null}

      <View style={styles.disclaimer}>
        <Disclaimer />
      </View>
    </ScrollView>
  );
}

const styles = themed(() => StyleSheet.create({
  screen: { backgroundColor: colors.background },
  content: { paddingTop: spacing.md, paddingBottom: spacing.xxl },
  flex: { flex: 1, minWidth: 0, gap: 2 },
  guest: { gap: spacing.md, paddingHorizontal: gutter, marginBottom: sectionGap },
  guestHead: { flexDirection: "row", alignItems: "center", gap: spacing.lg },
  profile: { flexDirection: "row", alignItems: "center", gap: spacing.lg, paddingHorizontal: gutter, marginBottom: sectionGap },
  disclaimer: { paddingHorizontal: gutter },
}));
