import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Ionicons } from "@expo/vector-icons";
import { useNavigation } from "@react-navigation/native";
import Constants from "expo-constants";
import { Children, type ReactNode, useEffect, useState } from "react";
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, View } from "react-native";
import { AppText } from "../components/AppText";
import { Disclaimer } from "../components/Disclaimer";
import { Divider } from "../components/ui";
import { fetchProfile, queryKeys } from "../lib/api";
import { getPushPermission, type PushPermission } from "../lib/notifications";
import { clearQueryCache } from "../lib/queryClient";
import { useAuthStore } from "../store/authStore";
import { colors, gutter, radius, spacing } from "../theme";

const permissionCopy: Record<PushPermission, string> = {
  granted: "Enabled on this device",
  denied: "Blocked in system settings",
  undetermined: "Not enabled yet",
  unsupported: "Not available on this device",
};

function Group({ title, children }: { title: string; children: ReactNode }) {
  const items = Children.toArray(children).filter(Boolean);
  return (
    <View style={styles.group}>
      <AppText variant="label" style={styles.groupTitle}>
        {title}
      </AppText>
      <View style={styles.groupBody}>
        {items.map((child, i) => (
          <View key={i}>
            {i > 0 ? <Divider inset={spacing.lg} /> : null}
            {child}
          </View>
        ))}
      </View>
    </View>
  );
}

function Row({
  title,
  subtitle,
  right,
  onPress,
  tone,
  loading,
  testID,
}: {
  title: string;
  subtitle?: string;
  right?: ReactNode;
  onPress?: () => void;
  tone?: "danger" | "action";
  loading?: boolean;
  testID?: string;
}) {
  const color = tone === "danger" ? colors.sell : tone === "action" ? colors.primary : colors.text;
  return (
    <Pressable
      onPress={onPress}
      disabled={!onPress || loading}
      style={({ pressed }) => [styles.row, pressed && onPress ? styles.rowPressed : null]}
      accessibilityRole={onPress ? "button" : undefined}
      accessibilityLabel={onPress ? title : undefined}
      testID={testID}
    >
      <View style={styles.rowText}>
        <AppText variant="bodyStrong" color={color}>
          {title}
        </AppText>
        {subtitle ? <AppText variant="caption">{subtitle}</AppText> : null}
      </View>
      {loading ? <ActivityIndicator color={colors.textMuted} /> : right}
    </Pressable>
  );
}

export function SettingsScreen() {
  const navigation = useNavigation();
  const user = useAuthStore((s) => s.user);
  const signOut = useAuthStore((s) => s.signOut);
  const queryClient = useQueryClient();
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

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content}>

      <Group title="Account">
        <Row title={user?.email ?? "Signed in"} subtitle="Signed in with email and password" />
        <Row title="Sign out" tone="danger" onPress={handleSignOut} loading={signingOut} testID="settings-sign-out" />
      </Group>

      <Group title="Notifications">
        <Row
          title="Alerts"
          subtitle={
            deviceRegistered
              ? "Insider buys, earnings, filings, whales. Quiet hours and a daily cap."
              : permission
              ? permissionCopy[permission]
              : "Checking…"
          }
          onPress={() => navigation.navigate("Alerts")}
          right={<Ionicons name="chevron-forward" size={18} color={colors.textFaint} />}
          testID="settings-alerts"
        />
      </Group>

      <Group title="Offline data">
        <Row
          title="Clear offline cache"
          tone="action"
          subtitle="Recently viewed feeds, companies and charts are saved on this device so they load instantly and work offline."
          onPress={clearCache}
        />
      </Group>
      {cacheMessage ? (
        <AppText variant="caption" style={styles.note}>
          {cacheMessage}
        </AppText>
      ) : null}

      <Group title="About">
        <Row
          title="Data sources"
          subtitle="Companies in the S&P 1500 and Nasdaq-100. Insider trades and 10-K / 10-Q filings: SEC EDGAR. Live prices, earnings and logos: Finnhub. Daily price history: Massive."
        />
        <Row
          title="Version"
          right={<AppText variant="body" color={colors.textMuted}>{Constants.expoConfig?.version ?? "1.0.0"}</AppText>}
        />
      </Group>

      <View style={styles.disclaimer}>
        <Disclaimer />
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { backgroundColor: colors.background },
  content: { paddingTop: spacing.md, paddingBottom: spacing.xxl },
  group: { marginBottom: spacing.xl },
  groupTitle: { paddingHorizontal: gutter + 4, marginBottom: spacing.sm },
  groupBody: { marginHorizontal: gutter, backgroundColor: colors.surface, borderRadius: radius.lg, overflow: "hidden" },
  row: { flexDirection: "row", alignItems: "center", gap: spacing.md, paddingHorizontal: spacing.lg, paddingVertical: 14 },
  rowPressed: { backgroundColor: colors.surfaceRaised },
  rowText: { flex: 1, gap: 2 },
  note: { paddingHorizontal: gutter + 4, marginTop: -spacing.md, marginBottom: spacing.lg },
  disclaimer: { paddingHorizontal: gutter + 4 },
});
