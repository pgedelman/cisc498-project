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
import { SectionHeader, Skeleton, TickerAvatar } from "./ui";

const DAYS = 7;
const CARD = 248;
const CHART_H = 64;

/**
 * The week's largest insider purchases as cards: who bought how much, and the
 * stock's last three months with the buy marked on the line.
 */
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
          <Skeleton width={CARD} height={196} radius={radius.lg} />
          <Skeleton width={CARD} height={196} radius={radius.lg} />
        </View>
      </View>
    );
  }
  if (!buys.data || buys.data.length === 0) return null;

  return (
    <View style={styles.section}>
      <SectionHeader title="Biggest insider buys" />
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.row} decelerationRate="fast" snapToInterval={CARD + spacing.md} snapToAlignment="start">
        {buys.data.map((item) => {
          const role = shortRole(item.owner_title);
          const owner = prettifyName(item.reporting_owner_name);
          const line = sparks.data?.[item.company_id];
          const hasChart = !!line && line.closes.length >= 2;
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
              }, filed ${timeAgo(item.filing_date, now)}${since !== null ? `, stock ${since >= 0 ? "up" : "down"} ${Math.abs(since * 100).toFixed(1)}% since` : ""}`}
              testID={`big-buy-${item.company?.ticker}`}
            >
              <View style={styles.top}>
                <TickerAvatar ticker={item.company?.ticker} logoUrl={item.company?.logo_url} size={36} />
                <View style={styles.flex}>
                  <AppText style={styles.ticker} numberOfLines={1}>{item.company?.ticker ?? "—"}</AppText>
                  <AppText variant="micro" numberOfLines={1} color={colors.textSecondary}>
                    {item.company?.company_name}
                  </AppText>
                </View>
                <AppText variant="micro">{timeAgo(item.filing_date, now)}</AppText>
              </View>
              <AppText style={styles.value} numberOfLines={1}>
                +{formatCompactCurrency(item.total_value)}
              </AppText>
              <AppText variant="caption" numberOfLines={1} color={colors.textSecondary}>
                {role ? `${role} · ${owner}` : owner}
              </AppText>
              {hasChart ? (
                <View style={styles.chart}>
                  <Sparkline
                    values={line.closes}
                    width={CARD - spacing.lg * 2}
                    height={CHART_H}
                    fill
                    markers={markerAt >= 0 ? [{ index: markerAt, kind: "buy" }] : []}
                  />
                  <View style={styles.chartFooter}>
                    <AppText variant="micro">3 months</AppText>
                    {since !== null ? (
                      <AppText variant="micro" tabular color={since >= 0 ? colors.buy : colors.sell}>
                        {since >= 0 ? "▲" : "▼"} {Math.abs(since * 100).toFixed(1)}% since the buy
                      </AppText>
                    ) : null}
                  </View>
                </View>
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
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.lg,
    gap: 2,
  },
  pressed: { backgroundColor: colors.surfaceRaised },
  flex: { flex: 1, minWidth: 0 },
  top: { flexDirection: "row", alignItems: "center", gap: spacing.sm, marginBottom: spacing.md },
  ticker: { ...fonts.bold, fontSize: 16, color: colors.text, letterSpacing: -0.1 },
  value: { ...fonts.bold, fontSize: 30, lineHeight: 36, color: colors.buy, letterSpacing: -0.9 },
  chart: { marginTop: spacing.md, gap: 4 },
  chartFooter: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
});
