import { useQuery } from "@tanstack/react-query";
import { Pressable, ScrollView, StyleSheet, View } from "react-native";
import { useSparklines } from "../hooks/usePrices";
import { type BigBuy, fetchBiggestBuys, queryKeys } from "../lib/api";
import { formatCompactCurrency, prettifyName, timeAgo } from "../lib/format";
import { changeSince, indexOnOrAfter } from "../lib/prices";
import { shortRole } from "../lib/signal";
import { colors, fonts, gutter, radius, spacing } from "../theme";
import { AppText } from "./AppText";
import { Sparkline } from "./Charts";
import { ChangeText, SectionHeader, Skeleton, TickerAvatar } from "./ui";

const DAYS = 7;
const CARD = 232;

/** Horizontal strip of the week's largest insider purchases: logo, amount, 3-month chart with the buy marked. */
export function BiggestBuys({ now, onOpen }: { now: number; onOpen: (item: BigBuy) => void }) {
  const buys = useQuery({
    queryKey: queryKeys.biggestBuys(DAYS),
    queryFn: () => fetchBiggestBuys(DAYS),
    staleTime: 2 * 60_000,
  });
  const sparks = useSparklines((buys.data ?? []).map((b) => b.company_id), 63);

  if (buys.isPending) {
    return (
      <View style={styles.section}>
        <SectionHeader title="Biggest insider buys" />
        <View style={styles.row}>
          <Skeleton width={CARD} height={186} radius={radius.lg} />
          <Skeleton width={CARD} height={186} radius={radius.lg} />
        </View>
      </View>
    );
  }
  if (!buys.data || buys.data.length === 0) return null;

  return (
    <View style={styles.section}>
      <SectionHeader title="Biggest insider buys" />
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.row}>
        {buys.data.map((item) => {
          const role = shortRole(item.owner_title);
          const owner = prettifyName(item.reporting_owner_name);
          const line = sparks.data?.[item.company_id];
          const markerAt = line ? indexOnOrAfter(line.days, item.transaction_date) : -1;
          const since = changeSince(line, item.transaction_date);
          return (
            <Pressable
              key={item.id}
              style={({ pressed }) => [styles.card, pressed && styles.pressed]}
              onPress={() => onOpen(item)}
              accessibilityRole="button"
              accessibilityLabel={`${item.company?.ticker}: ${role ?? "insider"} ${owner} bought ${
                formatCompactCurrency(item.total_value)
              }, filed ${timeAgo(item.filing_date, now)}`}
              testID={`big-buy-${item.company?.ticker}`}
            >
              <View style={styles.top}>
                <TickerAvatar ticker={item.company?.ticker} logoUrl={item.company?.logo_url} size={34} />
                <View style={styles.flex}>
                  <AppText style={styles.ticker} numberOfLines={1}>
                    {item.company?.ticker ?? "—"}
                  </AppText>
                  <AppText variant="micro" numberOfLines={1}>
                    {timeAgo(item.filing_date, now)}
                  </AppText>
                </View>
              </View>
              <AppText style={styles.value} numberOfLines={1}>
                +{formatCompactCurrency(item.total_value)}
              </AppText>
              <AppText variant="caption" numberOfLines={1} color={colors.text}>
                {role ? `${role} · ${owner}` : owner}
              </AppText>
              <View style={styles.chart}>
                {line && line.closes.length >= 2 ? (
                  <Sparkline
                    values={line.closes}
                    width={CARD - spacing.lg * 2}
                    height={44}
                    fill
                    markers={markerAt >= 0 ? [{ index: markerAt, kind: "buy" }] : []}
                  />
                ) : <View style={styles.chartEmpty} />}
              </View>
              {since !== null ? (
                <AppText variant="micro">
                  Since the buy <ChangeText change={since} />
                </AppText>
              ) : null}
            </Pressable>
          );
        })}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  section: { gap: spacing.xs },
  row: { flexDirection: "row", gap: spacing.md, paddingHorizontal: gutter, paddingVertical: 2 },
  card: {
    width: CARD,
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    padding: spacing.lg,
    gap: 4,
  },
  pressed: { backgroundColor: colors.surfaceRaised },
  flex: { flex: 1 },
  top: { flexDirection: "row", alignItems: "center", gap: spacing.sm, marginBottom: spacing.sm },
  ticker: { fontFamily: fonts.bold, fontSize: 16, color: colors.text },
  value: { fontFamily: fonts.bold, fontSize: 26, lineHeight: 32, color: colors.buy, letterSpacing: -0.6 },
  chart: { marginTop: spacing.sm, height: 44 },
  chartEmpty: { height: 44 },
});
