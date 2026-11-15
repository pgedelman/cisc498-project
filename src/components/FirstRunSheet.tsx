import { Ionicons } from "@expo/vector-icons";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { Platform, ScrollView, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useAddToWatchlist } from "../hooks/useWatchlist";
import { fetchLeaderboard, queryKeys } from "../lib/api";
import { FIRST_RUN_PICKS, firstRunAction } from "../lib/discover";
import { errorMessage } from "../lib/errors";
import { formatCompactCurrency } from "../lib/format";
import { success, tick } from "../lib/haptics";
import { avatarGap, colors, gutter, spacing, themed } from "../theme";
import { AppText } from "./AppText";
import { Button } from "./Button";
import { Sheet } from "./Sheet";
import { RowPressable } from "./Touchable";
import { Divider, SkeletonRows, TickerAvatar } from "./ui";

/** How many companies are offered. */
const OFFERED = 8;

/**
 * The first-run step: pick up to three companies to follow so Today is
 * about them from the first day. The choices are the companies insiders
 * bought most in the last 90 days. It can be skipped, is offered once, and
 * is never shown to someone who already follows a company.
 */
export function FirstRunSheet({ visible, onDone }: { visible: boolean; /** Followed or skipped: do not offer again. */ onDone: () => void }) {
  const insets = useSafeAreaInsets();
  const leaders = useQuery({ queryKey: queryKeys.leaderboard("buying"), queryFn: () => fetchLeaderboard("buying"), enabled: visible });
  const add = useAddToWatchlist();
  const [picked, setPicked] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const rows = (leaders.data ?? []).slice(0, OFFERED);

  const toggle = (id: string) => {
    tick();
    setPicked((list) => (list.includes(id) ? list.filter((p) => p !== id) : list.length >= FIRST_RUN_PICKS ? list : [...list, id]));
  };
  const follow = async () => {
    setSaving(true);
    setError(null);
    try {
      for (const id of picked) await add.mutateAsync(id);
      success();
      onDone();
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Sheet
      visible={visible}
      onClose={onDone}
      testID="first-run"
      header={
        <View style={[styles.header, Platform.OS === "ios" && styles.headerNative]}>
          <AppText variant="eyebrow" color={colors.accent}>Make Today yours</AppText>
          <AppText variant="lead" style={styles.title} accessibilityRole="header">Follow three companies to start.</AppText>
          <AppText variant="body" color={colors.textSecondary} style={styles.body}>
            Today will tell you when their insiders trade, when they report and what changes in their filings. You can add or remove companies any time.
          </AppText>
        </View>
      }
    >
      <View style={styles.container}>
        <ScrollView contentContainerStyle={styles.list}>
          <AppText variant="eyebrow" style={styles.label}>Insiders bought these most, last 90 days</AppText>
          {leaders.isPending ? (
            <View style={styles.bleed}><SkeletonRows rows={5} /></View>
          ) : rows.length === 0 ? (
            <AppText variant="caption" style={styles.none}>
              Suggestions could not be loaded. You can add companies from the Watchlist tab.
            </AppText>
          ) : (
            rows.map((row, i) => {
              const on = picked.includes(row.company_id);
              const full = !on && picked.length >= FIRST_RUN_PICKS;
              return (
                <View key={row.company_id}>
                  {i > 0 ? <Divider inset={42 + avatarGap} /> : null}
                  <RowPressable
                    bleed={gutter}
                    style={[styles.row, full && styles.rowFull]}
                    onPress={() => toggle(row.company_id)}
                    disabled={full}
                    accessibilityRole="checkbox"
                    accessibilityState={{ checked: on, disabled: full }}
                    accessibilityLabel={`${row.ticker}, ${row.company_name}. Insiders bought ${formatCompactCurrency(row.buy_value)}.`}
                    testID={`first-run-${row.ticker}`}
                  >
                    <TickerAvatar ticker={row.ticker} logoUrl={row.logo_url} />
                    <View style={styles.rowText}>
                      <AppText variant="bodyStrong">{row.ticker}</AppText>
                      <AppText variant="caption" numberOfLines={1}>{row.company_name}</AppText>
                    </View>
                    <AppText variant="mono" tabular color={colors.buy} style={styles.amount}>{`+${formatCompactCurrency(row.buy_value)}`}</AppText>
                    <Ionicons name={on ? "checkmark-circle" : "ellipse-outline"} size={26} color={on ? colors.primary : colors.textFaint} />
                  </RowPressable>
                </View>
              );
            })
          )}
        </ScrollView>
        <View style={[styles.actions, { paddingBottom: insets.bottom + spacing.lg }]}>
          {error ? <AppText variant="caption" color={colors.sell}>{error}</AppText> : null}
          <Button title={firstRunAction(picked.length)} variant={picked.length ? "primary" : "secondary"} onPress={follow} disabled={picked.length === 0} loading={saving} testID="first-run-follow" />
          <Button title="Skip for now" variant="ghost" onPress={onDone} testID="first-run-skip" />
        </View>
      </View>
    </Sheet>
  );
}

const styles = themed(() => StyleSheet.create({
  header: { paddingHorizontal: gutter, paddingTop: spacing.sm, paddingBottom: spacing.md },
  headerNative: { paddingTop: spacing.xl },
  title: { marginTop: 10 },
  body: { marginTop: 10, fontSize: 15, lineHeight: 22 },
  container: { flex: 1, backgroundColor: colors.background },
  list: { paddingHorizontal: gutter, paddingBottom: spacing.lg },
  label: { paddingTop: spacing.md, paddingBottom: spacing.xs },
  bleed: { marginHorizontal: -gutter },
  none: { paddingVertical: spacing.xl },
  row: { flexDirection: "row", alignItems: "center", gap: avatarGap, minHeight: 68, paddingVertical: 12 },
  rowFull: { opacity: 0.45 },
  rowText: { flex: 1, minWidth: 0, gap: 2 },
  amount: { fontSize: 13 },
  actions: { paddingHorizontal: gutter, paddingTop: spacing.md, gap: spacing.xs, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
}));
