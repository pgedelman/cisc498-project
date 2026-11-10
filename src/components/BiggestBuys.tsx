import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { type NativeScrollEvent, type NativeSyntheticEvent, ScrollView, StyleSheet, useWindowDimensions, View } from "react-native";
import { useSparklines } from "../hooks/usePrices";
import { type BigBuy, fetchBiggestBuys, queryKeys } from "../lib/api";
import { formatCompactCurrency, prettifyName, timeAgo } from "../lib/format";
import { changeSince, indexOnOrAfter } from "../lib/prices";
import { shortRole } from "../lib/signal";
import { colors, display, fonts, gutter, radius, spacing } from "../theme";
import { AppText } from "./AppText";
import { Sparkline } from "./Charts";
import { Touchable } from "./Touchable";
import { SectionHeader, Skeleton, TickerAvatar } from "./ui";

const DAYS = 7;
const GAP = spacing.md;
const CHART_H = 108;

const window = <AppText variant="caption">Past {DAYS} days</AppText>;

/**
 * The week's largest insider purchases, one full-width card at a time: who
 * bought how much, then the stock's last three months with the buy captioned
 * on the line, and page dots under the row.
 */
export function BiggestBuys({ now, onOpen }: { now: number; onOpen: (item: BigBuy) => void }) {
  const { width: screen } = useWindowDimensions();
  const card = Math.min(screen, 560) - gutter * 2;
  const [page, setPage] = useState(0);
  const buys = useQuery({
    queryKey: queryKeys.biggestBuys(DAYS),
    queryFn: () => fetchBiggestBuys(DAYS),
    staleTime: 2 * 60_000,
  });
  const sparks = useSparklines((buys.data ?? []).map((b) => b.company_id), 63);

  if (buys.isPending) {
    return (
      <View style={styles.section}>
        <SectionHeader title="Biggest insider buys" right={window} />
        <View style={styles.padded}>
          <Skeleton width={card} height={276} radius={radius.lg} />
        </View>
      </View>
    );
  }
  if (!buys.data || buys.data.length === 0) return null;

  const onScroll = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    const next = Math.round(e.nativeEvent.contentOffset.x / (card + GAP));
    if (next !== page) setPage(next);
  };

  return (
    <View style={styles.section}>
      <SectionHeader title="Biggest insider buys" right={window} />
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.row}
        decelerationRate="fast"
        snapToInterval={card + GAP}
        snapToAlignment="start"
        onScroll={onScroll}
        scrollEventThrottle={32}
      >
        {buys.data.map((item, i) => {
          const role = shortRole(item.owner_title);
          const owner = prettifyName(item.reporting_owner_name);
          const line = sparks.data?.[item.company_id];
          // Only the card on screen and its neighbours draw a chart; the rest keep the space.
          const near = Math.abs(i - page) <= 1;
          const hasChart = !!line && line.closes.length >= 2;
          const markerAt = line ? indexOnOrAfter(line.days, item.transaction_date) : -1;
          const since = changeSince(line, item.transaction_date);
          return (
            <Touchable
              key={item.id}
              style={[styles.card, { width: card }]}
              scale={0.985}
              onPress={() => onOpen(item)}
              accessibilityRole="button"
              accessibilityLabel={`${item.company?.ticker}: ${role ?? "insider"} ${owner} bought ${
                formatCompactCurrency(item.total_value)
              }, filed ${timeAgo(item.filing_date, now)}${since !== null ? `, stock ${since >= 0 ? "up" : "down"} ${Math.abs(since * 100).toFixed(1)}% since` : ""}`}
              testID={`big-buy-${item.company?.ticker}`}
            >
              <View style={styles.top}>
                <TickerAvatar ticker={item.company?.ticker} logoUrl={item.company?.logo_url} size={40} />
                <View style={styles.flex}>
                  <AppText style={styles.ticker} numberOfLines={1}>{item.company?.ticker ?? "—"}</AppText>
                  <AppText variant="micro" numberOfLines={1} color={colors.textSecondary}>
                    {item.company?.company_name}
                  </AppText>
                </View>
                <AppText variant="micro">{timeAgo(item.filing_date, now)}</AppText>
              </View>
              <View style={styles.body}>
                <AppText style={styles.value} numberOfLines={1} adjustsFontSizeToFit>
                  +{formatCompactCurrency(item.total_value)}
                </AppText>
                <AppText variant="caption" numberOfLines={1} color={colors.textSecondary}>
                  {role ? `${owner}, ${role}` : owner}
                </AppText>
              </View>
              {hasChart ? (
                <>
                  <View style={styles.chart}>
                    {near ? (
                    <Sparkline
                      values={line.closes}
                      width={card}
                      height={CHART_H}
                      fill
                      markers={markerAt >= 0 ? [{ index: markerAt, kind: "buy" }] : []}
                      captions={markerAt >= 0 ? [{ index: markerAt, kind: "buy", label: `${role ?? "Insider"} bought` }] : []}
                    />
                    ) : null}
                  </View>
                  <View style={styles.chartFooter}>
                    <AppText variant="micro">3 months</AppText>
                    {since !== null ? (
                      <AppText variant="micro" tabular color={since >= 0 ? colors.buy : colors.sell}>
                        {since >= 0 ? "▲" : "▼"} {Math.abs(since * 100).toFixed(1)}% since the buy
                      </AppText>
                    ) : null}
                  </View>
                </>
              ) : (
                <View style={styles.noChart} />
              )}
            </Touchable>
          );
        })}
      </ScrollView>
      {buys.data.length > 1 ? (
        <View style={styles.dots} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
          {buys.data.map((item, i) => (
            <View key={item.id} style={[styles.dot, i === page && styles.dotOn]} />
          ))}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  section: {},
  padded: { paddingHorizontal: gutter },
  row: { flexDirection: "row", gap: GAP, paddingHorizontal: gutter, paddingVertical: 2 },
  card: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    overflow: "hidden",
  },
  flex: { flex: 1, minWidth: 0 },
  top: { flexDirection: "row", alignItems: "center", gap: spacing.md, paddingHorizontal: spacing.lg, paddingTop: spacing.lg },
  ticker: { ...fonts.bold, fontSize: 16, color: colors.text, letterSpacing: -0.1 },
  body: { paddingHorizontal: spacing.lg, paddingTop: spacing.md, gap: 2 },
  value: { ...display.heavy, fontSize: 42, lineHeight: 48, color: colors.buy, letterSpacing: -1.4, fontVariant: ["tabular-nums"] },
  chart: { marginTop: spacing.md, height: CHART_H },
  chartFooter: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingHorizontal: spacing.lg,
    paddingTop: 10,
    paddingBottom: 14,
  },
  noChart: { height: spacing.lg },
  dots: { flexDirection: "row", justifyContent: "center", gap: 6, paddingTop: 14 },
  dot: { width: 6, height: 6, borderRadius: 3, backgroundColor: colors.neutralFill },
  dotOn: { width: 18, backgroundColor: colors.text },
});
