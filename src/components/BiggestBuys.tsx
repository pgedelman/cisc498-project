import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { type NativeScrollEvent, type NativeSyntheticEvent, ScrollView, StyleSheet, View } from "react-native";
import { useSparklines } from "../hooks/usePrices";
import { type BigBuy, fetchBiggestBuys, queryKeys } from "../lib/api";
import { formatCompactCurrency, prettifyName, timeAgo } from "../lib/format";
import { changeSince, indexOnOrAfter } from "../lib/prices";
import { shortRole } from "../lib/signal";
import { colors, fonts, gutter, spacing } from "../theme";
import { AppText } from "./AppText";
import { BuyStory } from "./BuyStory";
import { Sparkline } from "./Charts";
import { CountUp } from "./CountUp";
import { Touchable } from "./Touchable";
import { changeLabel, Skeleton, TickerAvatar } from "./ui";

const DAYS = 7;
const WIDE_DAYS = 30;
const CHART_H = 172;

/**
 * Home's hero: the largest insider purchases, one per page, straight on the
 * page with no card. Each page is the amount (the one big number on the
 * screen), who bought, and the stock's last three months with the buy marked
 * and captioned on the line. A quiet week falls back to the month.
 */
export function BiggestBuys({ now, onOpen }: { now: number; onOpen: (item: BigBuy) => void }) {
  const [width, setWidth] = useState(0);
  const [page, setPage] = useState(0);
  const [story, setStory] = useState<number | null>(null);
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
  const period = quiet ? "this month" : "this week";
  const sparks = useSparklines((buys.data ?? []).map((b) => b.company_id), 63);

  if (buys.isPending) {
    return (
      <View key="loading" style={styles.loading} accessibilityLabel="Loading" accessibilityRole="progressbar">
        <Skeleton width={190} height={14} />
        <Skeleton width={230} height={52} radius={12} style={styles.loadingAmount} />
        <Skeleton width={260} height={14} />
        <Skeleton width="100%" height={CHART_H - 40} radius={12} style={styles.loadingChart} />
      </View>
    );
  }
  if (!buys.data || buys.data.length === 0) return null;

  const onScroll = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    if (!width) return;
    const next = Math.round(e.nativeEvent.contentOffset.x / width);
    if (next !== page) setPage(next);
  };

  return (
    // Its own key: the web only starts measuring a view that has `onLayout` when it mounts.
    <View key="pager" onLayout={(e) => setWidth(e.nativeEvent.layout.width)}>
      <ScrollView
        horizontal
        pagingEnabled
        showsHorizontalScrollIndicator={false}
        decelerationRate="fast"
        onScroll={onScroll}
        scrollEventThrottle={32}
      >
        {width
          ? buys.data.map((item, i) => {
              const role = shortRole(item.owner_title);
              const owner = prettifyName(item.reporting_owner_name);
              const line = sparks.data?.[item.company_id];
              // Only the page on screen and its neighbours draw a chart; the rest keep the space.
              const near = Math.abs(i - page) <= 1;
              const hasChart = !!line && line.closes.length >= 2;
              const markerAt = line ? indexOnOrAfter(line.days, item.transaction_date) : -1;
              const since = changeSince(line, item.transaction_date);
              return (
                <Touchable
                  key={item.id}
                  style={{ width }}
                  scale={0.99}
                  onPress={() => setStory(i)}
                  accessibilityHint="Opens the full story of this trade"
                  accessibilityRole="button"
                  accessibilityLabel={`${item.company?.ticker}: ${role ?? "insider"} ${owner} bought ${
                    formatCompactCurrency(item.total_value)
                  }, filed ${timeAgo(item.filing_date, now)}${since !== null ? `, stock ${since >= 0 ? "up" : "down"} ${Math.abs(since * 100).toFixed(1)}% since` : ""}`}
                  testID={`big-buy-${item.company?.ticker}`}
                >
                  <View style={styles.text}>
                    <AppText variant="caption">
                      {i === 0 ? `Biggest insider buy ${period}` : `No. ${i + 1} ${period}`}
                    </AppText>
                    {near ? (
                      <CountUp
                        variant="hero"
                        color={colors.buy}
                        value={item.total_value}
                        format={(v) => `+${formatCompactCurrency(v)}`}
                        numberOfLines={1}
                        adjustsFontSizeToFit
                        style={styles.amount}
                      />
                    ) : (
                      <AppText variant="hero" style={styles.amount}> </AppText>
                    )}
                    <View style={styles.company}>
                      <TickerAvatar ticker={item.company?.ticker} logoUrl={item.company?.logo_url} size={24} />
                      <AppText variant="bodyStrong" numberOfLines={1}>{item.company?.ticker ?? "—"}</AppText>
                      <AppText variant="body" color={colors.textSecondary} numberOfLines={1} style={styles.flex}>
                        {item.company?.company_name}
                      </AppText>
                    </View>
                    <AppText variant="caption" numberOfLines={1}>
                      {role ? `${owner}, ${role}` : owner} · {timeAgo(item.filing_date, now)}
                    </AppText>
                  </View>
                  {hasChart ? (
                    <>
                      <View style={styles.chart}>
                        {near ? (
                          <Sparkline
                            values={line.closes}
                            width={width}
                            height={CHART_H}
                            captionInset={gutter}
                            markers={markerAt >= 0 ? [{ index: markerAt, kind: "buy" }] : []}
                            captions={markerAt >= 0 ? [{ index: markerAt, kind: "buy", label: `${role ?? "Insider"} bought` }] : []}
                          />
                        ) : null}
                      </View>
                      <View style={styles.footer}>
                        <AppText variant="micro">3 months</AppText>
                        {since !== null ? (
                          <AppText variant="micro" tabular>
                            <AppText variant="micro" tabular color={since >= 0 ? colors.buy : colors.sell} style={styles.medium}>
                              {changeLabel(since, 1)}
                            </AppText>{" "}
                            since the buy
                          </AppText>
                        ) : null}
                      </View>
                    </>
                  ) : null}
                </Touchable>
              );
            })
          : null}
      </ScrollView>
      {buys.data.length > 1 ? (
        <View style={styles.dots} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
          {buys.data.map((item, i) => (
            <View key={item.id} style={[styles.dot, i === page && styles.dotOn]} />
          ))}
        </View>
      ) : null}
      <BuyStory
        items={buys.data}
        sparks={sparks.data}
        startIndex={story ?? 0}
        visible={story !== null}
        now={now}
        onClose={() => setStory(null)}
        onOpenCompany={(item) => {
          setStory(null);
          onOpen(item);
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  medium: { ...fonts.medium },
  loading: { paddingHorizontal: gutter, gap: spacing.sm },
  loadingAmount: { marginVertical: 2 },
  loadingChart: { marginTop: spacing.xl },
  text: { paddingHorizontal: gutter },
  amount: { marginTop: 2 },
  company: { flexDirection: "row", alignItems: "center", gap: spacing.sm, marginTop: spacing.sm, marginBottom: 2 },
  chart: { marginTop: spacing.lg, height: CHART_H },
  footer: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", paddingHorizontal: gutter, paddingTop: spacing.sm },
  dots: { flexDirection: "row", justifyContent: "center", gap: 6, paddingTop: spacing.lg },
  dot: { width: 6, height: 6, borderRadius: 3, backgroundColor: colors.borderStrong },
  dotOn: { backgroundColor: colors.text },
});
