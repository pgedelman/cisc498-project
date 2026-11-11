import { useQuery } from "@tanstack/react-query";
import { Pressable, ScrollView, StyleSheet, View, type ViewStyle } from "react-native";
import { useSparklines } from "../hooks/usePrices";
import { type BigBuy, fetchBiggestBuys, queryKeys } from "../lib/api";
import { formatCompactCurrency, prettifyName, timeAgo } from "../lib/format";
import { changeSince, indexOnOrAfter } from "../lib/prices";
import { shortRole } from "../lib/signal";
import { colors, fonts, gutter, radius, spacing } from "../theme";
import { AppText } from "./AppText";
import { Sparkline } from "./Charts";
import { ChangeChip, SectionHeader, Skeleton, TickerAvatar } from "./ui";

const DAYS = 7;
const WIDE_DAYS = 30;
const CARD = 272;
const CHART_H = 76;
const CARD_H = 262;

/**
 * The week's largest insider purchases as cards: who bought how much, and the
 * stock's last three months running along the bottom with the buy marked.
 */
export function BiggestBuys({ now, onOpen, style }: { now: number; onOpen: (item: BigBuy) => void; style?: ViewStyle }) {
  const week = useQuery({
    queryKey: queryKeys.biggestBuys(DAYS),
    queryFn: () => fetchBiggestBuys(DAYS),
    staleTime: 2 * 60_000,
  });
  // A quiet week (holidays, blackout periods before earnings) falls back to the month.
  const quiet = week.isSuccess && week.data.length === 0;
  const month = useQuery({
    queryKey: queryKeys.biggestBuys(WIDE_DAYS),
    queryFn: () => fetchBiggestBuys(WIDE_DAYS),
    staleTime: 2 * 60_000,
    enabled: quiet,
  });
  const buys = quiet ? month : week;
  const title = quiet ? "Biggest insider buys, 30 days" : "Biggest insider buys";
  const sparks = useSparklines((buys.data ?? []).map((b) => b.company_id), 63);

  if (buys.isPending) {
    return (
      <View style={style}>
        <SectionHeader title="Biggest insider buys" />
        <View style={styles.row}>
          <Skeleton width={CARD} height={CARD_H} radius={radius.lg} />
          <Skeleton width={CARD} height={CARD_H} radius={radius.lg} />
        </View>
      </View>
    );
  }
  if (!buys.data || buys.data.length === 0) return null;
  // One height for the row: cards with a chart set it, the rest match.
  const anyChart = buys.data.some((b) => (sparks.data?.[b.company_id]?.closes.length ?? 0) >= 2);

  return (
    <View style={style}>
      <SectionHeader title={title} />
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
              style={({ pressed }) => [styles.card, anyChart && styles.cardTall, pressed && styles.pressed]}
              onPress={() => onOpen(item)}
              accessibilityRole="button"
              accessibilityLabel={`${item.company?.ticker}: ${role ?? "insider"} ${owner} bought ${
                formatCompactCurrency(item.total_value)
              }, filed ${timeAgo(item.filing_date, now)}${since !== null ? `, stock ${since >= 0 ? "up" : "down"} ${Math.abs(since * 100).toFixed(1)}% since` : ""}`}
              testID={`big-buy-${item.company?.ticker}`}
            >
              <View style={styles.text}>
                <View style={styles.top}>
                  <TickerAvatar ticker={item.company?.ticker} logoUrl={item.company?.logo_url} size={40} />
                  <View style={styles.flex}>
                    <AppText variant="bodyStrong" numberOfLines={1}>{item.company?.ticker ?? "—"}</AppText>
                    <AppText variant="caption" numberOfLines={1} color={colors.textSecondary}>
                      {item.company?.company_name}
                    </AppText>
                  </View>
                  <AppText variant="micro">{timeAgo(item.filing_date, now)}</AppText>
                </View>
                <AppText style={styles.value} tabular numberOfLines={1}>
                  +{formatCompactCurrency(item.total_value)}
                </AppText>
                <AppText variant="caption" numberOfLines={1} color={colors.textSecondary}>
                  {role ? `${role} · ${owner}` : owner}
                </AppText>
                {since !== null ? (
                  <View style={styles.since}>
                    <ChangeChip change={since} digits={1} suffix="since the buy" />
                  </View>
                ) : null}
              </View>
              {hasChart ? (
                <View style={styles.chart}>
                  <Sparkline
                    values={line.closes}
                    width={CARD}
                    height={CHART_H}
                    fill
                    markers={markerAt >= 0 ? [{ index: markerAt, kind: "buy" }] : []}
                  />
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
  row: { flexDirection: "row", gap: spacing.md, paddingHorizontal: gutter },
  card: { width: CARD, backgroundColor: colors.surface, borderRadius: radius.lg, overflow: "hidden" },
  cardTall: { height: CARD_H },
  pressed: { backgroundColor: colors.surfaceRaised },
  flex: { flex: 1, minWidth: 0 },
  text: { padding: spacing.lg, paddingBottom: spacing.md, gap: 2 },
  top: { flexDirection: "row", alignItems: "center", gap: spacing.md, marginBottom: spacing.md },
  value: { ...fonts.bold, fontSize: 34, lineHeight: 40, color: colors.buy, letterSpacing: -1.1 },
  chart: { marginTop: "auto" },
  since: { marginTop: spacing.sm },
});
