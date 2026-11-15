import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { type NativeScrollEvent, type NativeSyntheticEvent, Platform, ScrollView, StyleSheet, View } from "react-native";
import { useSparklines } from "../hooks/usePrices";
import { type BigBuy, fetchBiggestBuys, queryKeys } from "../lib/api";
import { errorMessage } from "../lib/errors";
import { formatCompactCurrency, formatPrice, formatShortDay, prettifyName, timeAgo } from "../lib/format";
import { buyHeadline, shortCompany, shortOwner } from "../lib/headline";
import { stakeContext } from "../lib/lastVisit";
import { changeSince, indexOnOrAfter } from "../lib/prices";
import { shortRole } from "../lib/signal";
import { colors, fonts, gutter, spacing, themed } from "../theme";
import { AppText } from "./AppText";
import { BuyStory } from "./BuyStory";
import { Sparkline } from "./Charts";
import { ErrorState } from "./StateViews";
import { Touchable } from "./Touchable";
import { changeLabel, Skeleton, TickerAvatar } from "./ui";

const DAYS = 7;
const WIDE_DAYS = 30;
const CHART_H = 172;

/**
 * Home's story of the day: the largest insider purchases, one per page,
 * straight on the page with no card. Each page is a sentence ("A 10% owner
 * just put $48.2 million into Coca-Cola."), who bought and at what price, and
 * the stock's last three months with the buy marked on the line. A quiet week
 * falls back to the month.
 */
export function BiggestBuys({
  now,
  onOpen,
  onOpenInsider,
}: {
  now: number;
  onOpen: (item: BigBuy) => void;
  /** From the full story: the buyer's profile. */
  onOpenInsider?: (item: BigBuy) => void;
}) {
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
      <View accessible key="loading" style={styles.loading} accessibilityLabel="Loading" accessibilityRole="progressbar">
        <Skeleton width={210} height={12} />
        <Skeleton width="92%" height={36} radius={10} style={styles.loadingAmount} />
        <Skeleton width="70%" height={36} radius={10} />
        <Skeleton width={240} height={14} style={styles.loadingAmount} />
        <Skeleton width="100%" height={CHART_H - 40} radius={12} style={styles.loadingChart} />
      </View>
    );
  }
  if (buys.isError && !buys.data) {
    return <ErrorState compact message={errorMessage(buys.error)} onRetry={() => buys.refetch()} />;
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
              // How the purchase compares with what they already held, from the filing's own counts.
              const context = stakeContext(item);
              const [before, amount, after] = buyHeadline({
                role,
                value: item.total_value,
                company: shortCompany(item.company?.company_name, item.company?.ticker),
                recent: !quiet,
              });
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
                  }, filed ${timeAgo(item.filing_date, now)}${context ? `. ${context}` : ""}${since !== null ? `, stock ${since >= 0 ? "up" : "down"} ${Math.abs(since * 100).toFixed(1)}% since` : ""}`}
                  testID={`big-buy-${item.company?.ticker}`}
                >
                  <View style={styles.text}>
                    <View style={styles.kicker}>
                      <TickerAvatar ticker={item.company?.ticker} logoUrl={item.company?.logo_url} size={26} />
                      <AppText variant="eyebrow" color={colors.accent} numberOfLines={1} style={styles.kickerText}>
                        {i === 0 ? `Biggest insider buy ${period}` : `No. ${i + 1} ${period}`}
                      </AppText>
                    </View>
                    <AppText variant="headline" style={styles.headline}>
                      {before}
                      <AppText variant="headline" color={colors.buyInk} style={styles.marked}>{amount}</AppText>
                      {after}
                    </AppText>
                    <AppText variant="body" color={colors.textSecondary} numberOfLines={1} style={styles.byline}>
                      {shortOwner(owner)} · bought {formatShortDay(item.transaction_date, now)}
                      {item.price_per_share > 0 ? ` at ${formatPrice(item.price_per_share)}` : ""}
                    </AppText>
                    {context ? (
                      <AppText variant="caption" numberOfLines={2} style={styles.context} testID="story-context">{context}</AppText>
                    ) : null}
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
                            captions={markerAt >= 0 ? [{ index: markerAt, kind: "buy", label: "Bought here" }] : []}
                            drawIn
                          />
                        ) : null}
                      </View>
                      <View style={styles.footer}>
                        <AppText variant="eyebrow">{item.company?.ticker} · 3 months</AppText>
                        {since !== null ? (
                          <AppText variant="eyebrow" tabular>
                            <AppText variant="eyebrow" tabular color={since >= 0 ? colors.buy : colors.sell}>
                              {changeLabel(since, 1)}
                            </AppText>{" "}
                            since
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
        onOpenInsider={
          onOpenInsider
            ? (item) => {
                setStory(null);
                onOpenInsider(item);
              }
            : undefined
        }
      />
    </View>
  );
}

/**
 * The key number in the headline. Dark mode colours it green; light mode
 * keeps it ink and runs a highlighter under it (a half-height stroke on the
 * web, a full tint on phones, where text cannot carry a gradient).
 */
const marker = () =>
  Platform.OS === "web" && colors.buyHighlight !== "transparent"
    ? ({ backgroundImage: `linear-gradient(transparent 58%, ${colors.buyHighlight} 58%)` } as object)
    : { backgroundColor: colors.buyHighlight };

const styles = themed(() => StyleSheet.create({
  medium: { ...fonts.medium },
  loading: { paddingHorizontal: gutter, gap: spacing.sm },
  loadingAmount: { marginTop: 6 },
  loadingChart: { marginTop: spacing.xl },
  text: { paddingHorizontal: gutter },
  headline: { marginTop: 12 },
  marked: marker(),
  kicker: { flexDirection: "row", alignItems: "center", gap: 10 },
  kickerText: { flex: 1, minWidth: 0 },
  byline: { marginTop: 10, fontSize: 15, lineHeight: 21 },
  context: { marginTop: 3 },
  chart: { marginTop: spacing.sm, height: CHART_H },
  footer: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", paddingHorizontal: gutter, paddingTop: 6 },
  dots: { flexDirection: "row", justifyContent: "center", gap: 6, paddingTop: spacing.lg },
  dot: { width: 6, height: 6, borderRadius: 3, backgroundColor: colors.borderStrong },
  dotOn: { backgroundColor: colors.text },
}));
