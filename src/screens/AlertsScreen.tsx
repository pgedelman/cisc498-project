import { useNavigation } from "@react-navigation/native";
import { useEffect, useState } from "react";
import { Linking, ScrollView, StyleSheet, View } from "react-native";
import { AppText } from "../components/AppText";
import { useHeaderSpace } from "../components/Frosted";
import { Button } from "../components/Button";
import { SettingsChoice, SettingsGroup, SettingsRow, SettingsSwitch } from "../components/SettingsRows";
import { EmptyState } from "../components/StateViews";
import { useBottomSpace } from "../components/ui";
import { DEFAULT_ALERT_PREFERENCES, hourLabel, useAlertPreferences, useSendTestAlert, useUpdateAlertPreferences } from "../hooks/useAlerts";
import type { AlertPreferences } from "../lib/api";
import { errorMessage } from "../lib/errors";
import { getPushPermission, type PushPermission, syncPushToken } from "../lib/notifications";
import { useAuthStore } from "../store/authStore";
import { colors, gutter, spacing, themed } from "../theme";

const permissionCopy: Record<PushPermission, string> = {
  granted: "Enabled on this device",
  denied: "Blocked in system settings",
  undetermined: "Not enabled yet",
  unsupported: "Not available on this device",
};

const QUIET_START = [21, 22, 23].map((h) => ({ value: h, label: hourLabel(h) }));
const QUIET_END = [6, 7, 8].map((h) => ({ value: h, label: hourLabel(h) }));
const CAPS = [5, 10, 20].map((n) => ({ value: n, label: String(n) }));

/**
 * Every alert the app can send, in two groups: the ones about companies you
 * watch and the two market-wide ones. Quiet hours and a daily cap apply to all.
 */
export function AlertsScreen() {
  // On an iPhone the header is frosted and the page starts under it: what does not scroll starts below it.
  const headerSpace = useHeaderSpace();
  const userId = useAuthStore((s) => s.user?.id) ?? "";
  const prefs = useAlertPreferences();
  const update = useUpdateAlertPreferences();
  const test = useSendTestAlert();
  const [permission, setPermission] = useState<PushPermission | null>(null);
  const [registering, setRegistering] = useState(false);
  const [note, setNote] = useState<string | null>(null);

  useEffect(() => {
    getPushPermission().then(setPermission).catch(() => setPermission("unsupported"));
  }, []);

  const p: AlertPreferences = prefs.data ?? DEFAULT_ALERT_PREFERENCES;
  const busy = prefs.isPending;
  const set = (patch: Partial<AlertPreferences>) => update.mutate(patch);

  async function enablePush() {
    if (!userId) return;
    setRegistering(true);
    setNote(null);
    try {
      const result = await syncPushToken(userId, { prompt: true });
      if (result.status === "granted") setNote("This device will receive alerts.");
      else if (result.status === "denied") setNote("Notifications are blocked. Allow them for InsiderPulse in system settings.");
      else setNote(result.reason);
    } catch (error) {
      setNote(errorMessage(error));
    } finally {
      setRegistering(false);
      setPermission(await getPushPermission().catch(() => "unsupported" as const));
    }
  }

  async function sendTest() {
    setNote(null);
    try {
      const result = await test.mutateAsync();
      setNote(result.sent > 0 ? "Sent. It should arrive in a few seconds." : "No device received it.");
    } catch (error) {
      setNote(errorMessage(error));
    }
  }

  const bottomSpace = useBottomSpace();
  const navigation = useNavigation();

  // Alerts are sent to an account's devices, so there is nothing to set without one.
  if (!userId) {
    return (
      <View style={[styles.screen, styles.guest, { paddingTop: headerSpace }]} testID="alerts-guest">
        <EmptyState
          label="Alerts"
          title="Alerts need an account"
          message="With one, the app tells you when an insider buys at a company you watch, when it reports and when a filing lands."
          actionLabel="Create an account"
          onAction={() => navigation.navigate("Register")}
        />
        <Button title="I already have an account" variant="ghost" onPress={() => navigation.navigate("Login")} style={styles.guestSignIn} testID="alerts-sign-in" />
      </View>
    );
  }

  return (
    <ScrollView contentInsetAdjustmentBehavior="automatic" style={styles.screen} contentContainerStyle={[styles.content, { paddingBottom: bottomSpace }]}>
      <SettingsGroup title="Watched companies" footer="Mute one company from its page with the bell next to the star.">
        <SettingsSwitch
          icon="trending-up"
          title="Insider buys"
          subtitle="An officer or director buys on the open market, any size."
          value={p.watched_buys}
          onChange={(v) => set({ watched_buys: v })}
          disabled={busy}
          testID="alerts-watched-buys"
        />
        <SettingsSwitch
          icon="calendar-outline"
          title="Earnings tomorrow"
          subtitle="The evening before a company reports, with any insider buying in the 30 days before."
          value={p.earnings_tomorrow}
          onChange={(v) => set({ earnings_tomorrow: v })}
          disabled={busy}
        />
        <SettingsSwitch
          icon="stats-chart-outline"
          title="Earnings results"
          subtitle="Beat or miss, as soon as the numbers land."
          value={p.earnings_results}
          onChange={(v) => set({ earnings_results: v })}
          disabled={busy}
        />
        <SettingsSwitch
          icon="document-text-outline"
          title="Filing reports"
          subtitle="A 10-K or 10-Q is in and its report is ready."
          value={p.filing_reports}
          onChange={(v) => set({ filing_reports: v })}
          disabled={busy}
        />
      </SettingsGroup>

      <SettingsGroup title="Market-wide">
        <SettingsSwitch
          icon="cash-outline"
          title="Whale buys"
          subtitle="A CEO or CFO buys $1M or more of their own stock, any company."
          value={p.whale_alerts}
          onChange={(v) => set({ whale_alerts: v })}
          disabled={busy}
        />
        <SettingsSwitch
          icon="people-outline"
          title="Cluster buys"
          subtitle="Three or more insiders buy the same stock within 10 days. Rare, and worth a look."
          value={p.cluster_buys}
          onChange={(v) => set({ cluster_buys: v })}
          disabled={busy}
          testID="alerts-cluster-buys"
        />
      </SettingsGroup>

      <SettingsGroup title="Limits" footer={`At most ${p.daily_cap} alerts a day. Times are ${p.timezone.replace(/_/g, " ")}.`}>
        <SettingsSwitch
          icon="moon-outline"
          title="Quiet hours"
          subtitle={p.quiet_hours ? `Nothing between ${hourLabel(p.quiet_start)} and ${hourLabel(p.quiet_end)}.` : "Alerts can arrive at any hour."}
          value={p.quiet_hours}
          onChange={(v) => set({ quiet_hours: v })}
          disabled={busy}
        />
        {p.quiet_hours ? <SettingsChoice title="From" options={QUIET_START} value={p.quiet_start} onChange={(v) => set({ quiet_start: v })} /> : null}
        {p.quiet_hours ? <SettingsChoice title="Until" options={QUIET_END} value={p.quiet_end} onChange={(v) => set({ quiet_end: v })} /> : null}
        <SettingsChoice title="Daily cap" options={CAPS} value={p.daily_cap} onChange={(v) => set({ daily_cap: v })} />
      </SettingsGroup>

      <SettingsGroup title="This device">
        <SettingsRow icon="phone-portrait-outline" title="Push notifications" subtitle={permission ? permissionCopy[permission] : "Checking…"} />
        {permission === "denied" ? (
          <SettingsRow title="Open system settings" tone="action" onPress={() => Linking.openSettings()} />
        ) : permission === "undetermined" ? (
          <SettingsRow title="Enable push notifications" tone="action" onPress={enablePush} loading={registering} />
        ) : null}
      </SettingsGroup>

      <View style={styles.test}>
        <Button
          title="Send a test alert"
          variant="secondary"
          onPress={sendTest}
          loading={test.isPending}
          disabled={permission !== "granted"}
          accessibilityHint="Sends one push notification to this account's devices"
        />
        {note ? (
          <AppText variant="caption" style={styles.note}>
            {note}
          </AppText>
        ) : null}
        {prefs.isError ? (
          <AppText variant="caption" color={colors.sell} style={styles.note}>
            {errorMessage(prefs.error)}
          </AppText>
        ) : null}
      </View>
    </ScrollView>
  );
}

const styles = themed(() => StyleSheet.create({
  screen: { backgroundColor: colors.background },
  // Set like every other empty state: straight on the page, flush with the gutter, from the top.
  guest: { flex: 1, paddingBottom: spacing.xxl },
  guestSignIn: { alignSelf: "flex-start" },
  content: { paddingTop: spacing.md, paddingBottom: spacing.xxl },
  test: { paddingHorizontal: gutter, gap: spacing.md },
  note: {},
}));
