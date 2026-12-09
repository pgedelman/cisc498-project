import { dayOf, dayWordInline } from "../lib/dates";
import { useMemo, useState } from "react";
import { StyleSheet, useWindowDimensions, View } from "react-native";
import Animated, { runOnJS, type SharedValue, useAnimatedReaction, useAnimatedScrollHandler, useAnimatedStyle, useReducedMotion, useSharedValue } from "react-native-reanimated";
import { useBiggestBuys } from "../hooks/useBiggestBuys";
import { useMarketLine, useSparklines } from "../hooks/usePrices";
import type { BigBuy } from "../lib/api";
import { errorMessage } from "../lib/errors";
import { formatCompactCurrency, formatPrice, prettifyName, timeAgo } from "../lib/format";
import { buyHeadline, shortCompany, shortOwner } from "../lib/headline";
import { stakeContext } from "../lib/lastVisit";
import { decisions, soFarResult } from "../lib/insiderResults";
import { changeSince, indexOnOrAfter, type Sparkline as SparkData } from "../lib/prices";
import { shortRole } from "../lib/signal";
import { colors, fonts, gutter, spacing, themed, typeScale } from "../theme";
import { AppText, MetaLine } from "./AppText";
import { BuyStory } from "./BuyStory";
import { StoryChart } from "./Charts";
import { ErrorState } from "./StateViews";
import { Touchable } from "./Touchable";
import { changeLabel, Skeleton, TickerAvatar } from "./ui";

const CHART_H = 204;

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
  // The story runs the full width of the page: start from the window's, so the first frame with data
  // already lays the pages out (waiting for onLayout drew nothing for a frame, then the whole story).
  const { width: windowWidth } = useWindowDimensions();
  const [measured, setWidth] = useState(0);
  const width = measured || windowWidth;
  const [page, setPage] = useState(0);
  const [story, setStory] = useState<number | null>(null);
  // A quiet week (holidays, blackout periods before earnings) falls back to the month.
  const { buys, quiet, period } = useBiggestBuys();
  const sparks = useSparklines((buys.data ?? []).map((b) => b.company_id), 63);
  // The S&P 500 over the same days, for the result so far (one request, shared with insider pages).
  const spy = useMarketLine();

  if (buys.isPending) {
    return (
      // Laid out like a story (kicker, the sentence, byline, chart, footer, dots) and about as tall,
      // so the page below does not jump when the story arrives.
      <View accessible key="loading" style={styles.loading} accessibilityLabel="Loading" accessibilityRole="progressbar">
        <View style={styles.kicker}>
          <Skeleton width={26} height={26} radius={13} />
          <Skeleton width={190} height={12} />
        </View>
        <Skeleton width="72%" height={36} radius={10} style={styles.loadingHeadline} />
        <Skeleton width="88%" height={88} radius={12} style={styles.loadingCover} />
        <Skeleton width="80%" height={36} radius={10} style={styles.loadingAfter} />
        <Skeleton width={240} height={14} style={styles.loadingByline} />
        <Skeleton width={180} height={12} style={styles.loadingContext} />
        <Skeleton width="100%" height={CHART_H} radius={12} style={styles.loadingChart} />
        <Skeleton width={120} height={12} style={styles.loadingFooter} />
        <Skeleton width={90} height={12} style={styles.loadingFooterLine} />
      </View>
    );
  }
  if (buys.isError && !buys.data) {
    return <ErrorState compact message={errorMessage(buys.error)} onRetry={() => buys.refetch()} />;
  }
  if (!buys.data || buys.data.length === 0) return null;

  return (
    // Its own key: the web only starts measuring a view that has `onLayout` when it mounts.
    <View key="pager" onLayout={(e) => setWidth(e.nativeEvent.layout.width)}>
      <Pager width={width} onPage={setPage}>
        {(scrollX) =>
          width
            ? buys.data.map((item, i) => (
                <StoryPage
                  key={item.id}
                  item={item}
                  index={i}
                  width={width}
                  near={Math.abs(i - page) <= 1}
                  line={sparks.data?.[item.company_id]}
                  lineLoading={sparks.isPending}
                  market={spy.data}
                  quiet={quiet}
                  period={period}
                  now={now}
                  scrollX={scrollX}
                  onPress={() => setStory(i)}
                  onOpenCompany={() => onOpen(item)}
                />
              ))
            : null
        }
      </Pager>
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

/** The horizontal pager, with the scroll position on the UI thread for the pages' transitions. */
function Pager({ width, onPage, children }: { width: number; onPage: (page: number) => void; children: (scrollX: SharedValue<number>) => React.ReactNode }) {
  const scrollX = useSharedValue(0);
  const handler = useAnimatedScrollHandler((e) => {
    scrollX.value = e.contentOffset.x;
  });
  useAnimatedReaction(
    () => (width > 0 ? Math.round(scrollX.value / width) : 0),
    (next, prev) => {
      if (next !== prev) runOnJS(onPage)(next);
    },
    [width],
  );
  return (
    <Animated.ScrollView
      horizontal
      pagingEnabled
      showsHorizontalScrollIndicator={false}
      decelerationRate="fast"
      onScroll={handler}
      scrollEventThrottle={16}
    >
      {children(scrollX)}
    </Animated.ScrollView>
  );
}

/**
 * "$14.7 million" set as a cover line: the figure at cover size, the word
 * beside it at the headline's size on the same baseline, so the sentence
 * still reads straight through. The figure's size is worked out from the
 * width so the line never wraps.
 */
function CoverAmount({ amount, width }: { amount: string; width: number }) {
  const m = /^(\$[\d.,]+)(?:\u00A0| )?(million|billion)?$/.exec(amount);
  const figure = m ? m[1] : amount;
  const unit = m?.[2] ?? null;
  const avail = width - gutter * 2;
  const unitW = unit ? unit.length * 0.43 * 40 + 14 : 0;
  // Instrument Serif's digits are about 0.46em wide; the point and comma less.
  const ems = [...figure].reduce((sum, ch) => sum + (/[.,]/.test(ch) ? 0.24 : ch === "$" ? 0.5 : 0.47), 0);
  const size = Math.max(44, Math.min(108, Math.floor((avail - unitW) / ems)));
  return (
    <AppText variant="headline" numberOfLines={1} style={[styles.cover, { lineHeight: Math.round(size * 0.98) }]} testID="story-amount">
      <AppText variant="headline" color={colors.buyInk} style={[styles.coverFigure, { fontSize: size, lineHeight: Math.round(size * 0.98), letterSpacing: -size * 0.025 }]}>
        {figure}
      </AppText>
      {unit ? <AppText variant="headline" color={colors.buyInk}>{`\u2002${unit}`}</AppText> : null}
    </AppText>
  );
}

/** One story: the cover sentence, who bought, the chart with the buy as its turn, and the result so far. */
function StoryPage({
  item,
  index,
  width,
  near,
  line,
  lineLoading,
  market,
  quiet,
  period,
  now,
  scrollX,
  onPress,
  onOpenCompany,
}: {
  item: BigBuy;
  index: number;
  width: number;
  near: boolean;
  line?: SparkData;
  /** The closes are on their way: their room is kept, so the story does not grow when they land. */
  lineLoading?: boolean;
  market?: SparkData;
  quiet: boolean;
  period: string;
  now: number;
  scrollX: SharedValue<number>;
  onPress: () => void;
  /** The logo is its own way in: it opens the company, and travels to the top of its page. */
  onOpenCompany: () => void;
}) {
  const reduceMotion = useReducedMotion();
  const role = shortRole(item.owner_title);
  const owner = prettifyName(item.reporting_owner_name);
  const hasChart = !!line && line.closes.length >= 2;
  const markerAt = line ? indexOnOrAfter(line.days, item.transaction_date) : -1;
  // The result so far, by the same rule as an insider's track record: from the price paid, against the S&P 500.
  const result = useMemo(() => {
    const [decision] = decisions([item]);
    return decision ? soFarResult(decision, line, market) : null;
  }, [item, line, market]);
  const since = result?.stock ?? changeSince(line, item.transaction_date);
  const context = stakeContext(item);
  const [before, amount, after] = buyHeadline({
    role,
    value: item.total_value,
    company: shortCompany(item.company?.company_name, item.company?.ticker),
    recent: !quiet,
  });
  // Moving between stories: the words travel a little ahead of the page and fade, so the chart carries the turn.
  const words = useAnimatedStyle(() => {
    if (reduceMotion) return {};
    const offset = (scrollX.value - index * width) / width;
    const a = Math.min(1, Math.abs(offset) * 1.7);
    return { opacity: 1 - a, transform: [{ translateX: -offset * width * 0.18 }] };
  });
  return (
    <Touchable
      haptic="tick"
      style={{ width }}
      scale={0.99}
      onPress={onPress}
      accessibilityHint="Opens the full story of this trade"
      accessibilityRole="button"
      accessibilityActions={[{ name: "company", label: `Open ${item.company?.ticker ?? "the company"}` }]}
      onAccessibilityAction={(e) => {
        if (e.nativeEvent.actionName === "company") onOpenCompany();
      }}
      accessibilityLabel={`${item.company?.ticker}: ${role ?? "insider"} ${owner} bought ${formatCompactCurrency(item.total_value)}, filed ${timeAgo(item.filing_date, now)}${
        context ? `. ${context}` : ""
      }${since !== null ? `. Stock ${since >= 0 ? "up" : "down"} ${Math.abs(since * 100).toFixed(1)}% since the buy` : ""}${
        result?.market != null ? `; S&P 500 ${result.market >= 0 ? "up" : "down"} ${Math.abs(result.market * 100).toFixed(1)}%` : ""
      }`}
      testID={`big-buy-${item.company?.ticker}`}
    >
      <Animated.View style={[styles.text, words]}>
        <View style={styles.kicker}>
          {/* The logo opens the company (its own target, the story's tap stays the story's); it flies to the page's top. */}
          <Touchable
            onPress={(e) => {
              e?.stopPropagation?.();
              onOpenCompany();
            }}
            haptic="tick"
            scale={0.92}
            hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
            accessibilityElementsHidden
            importantForAccessibility="no-hide-descendants"
            testID={`big-buy-logo-${item.company?.ticker}`}
          >
            <TickerAvatar ticker={item.company?.ticker} logoUrl={item.company?.logo_url} size={26} />
          </Touchable>
          <AppText variant="tag" color={colors.accent} numberOfLines={1} style={styles.kickerText}>
            {index === 0 ? `Biggest insider buy ${period}` : `No. ${index + 1} ${period}`}
          </AppText>
        </View>
        <AppText variant="headline" style={styles.headline}>{before.trim()}</AppText>
        <CoverAmount amount={amount} width={width} />
        <AppText variant="headline">{after.trim()}</AppText>
        {/* Two lines at most: on a small phone the price paid moves to the second line instead of being cut. */}
        <AppText variant="body" color={colors.textSecondary} numberOfLines={2} bind style={styles.byline}>
          {shortOwner(owner)} · bought {dayWordInline(item.transaction_date, dayOf(now))}
          {item.price_per_share > 0 ? ` at ${formatPrice(item.price_per_share)}` : ""}
        </AppText>
        {context ? (
          <AppText variant="caption" numberOfLines={2} style={styles.context} testID="story-context">{context}</AppText>
        ) : null}
      </Animated.View>
      {hasChart || lineLoading ? (
        <>
          <View style={styles.chart}>
            {near && hasChart && line && markerAt >= 0 ? (
              <StoryChart values={line.closes} width={width} height={CHART_H} split={markerAt} caption="Bought here" captionInset={gutter} drawIn />
            ) : null}
          </View>
          {/* Tickers and moves in the mono face (data); the words in Geist. */}
          <View style={styles.footer}>
            <MetaLine parts={[{ text: item.company?.ticker ?? "", mono: true }, "3 months"]} style={styles.footText} />
            {since !== null ? (
              <View style={styles.result}>
                <AppText variant="micro" style={styles.footText}>
                  <AppText variant="figure" tabular style={styles.footFigure} color={since >= 0 ? colors.buy : colors.sell}>
                    {changeLabel(since, 1)}
                  </AppText>{" "}
                  since the buy
                </AppText>
                {result?.market != null ? (
                  <AppText variant="micro" style={styles.footText} testID="story-market">
                    {"S&P 500 "}
                    <AppText variant="figure" tabular style={styles.footFigure} color={colors.textMuted}>{changeLabel(result.market, 1)}</AppText>
                  </AppText>
                ) : null}
              </View>
            ) : null}
          </View>
        </>
      ) : null}
    </Touchable>
  );
}


const styles = themed(() => StyleSheet.create({
  medium: { ...fonts.medium },
  loading: { paddingHorizontal: gutter, paddingBottom: 22 },
  loadingHeadline: { marginTop: 16 },
  loadingCover: { marginTop: 14 },
  loadingAfter: { marginTop: 10 },
  loadingByline: { marginTop: 14 },
  loadingContext: { marginTop: 9 },
  loadingChart: { marginTop: 18 },
  loadingFooter: { marginTop: 14 },
  loadingFooterLine: { marginTop: 6, alignSelf: "flex-end" },
  text: { paddingHorizontal: gutter },
  headline: { marginTop: 12 },
  kicker: { flexDirection: "row", alignItems: "center", gap: 10 },
  kickerText: { flex: 1, minWidth: 0 },
  byline: { marginTop: 10 },
  context: { marginTop: 3 },
  chart: { marginTop: spacing.sm, height: CHART_H },
  footer: { flexDirection: "row", justifyContent: "space-between", alignItems: "flex-start", paddingHorizontal: gutter, paddingTop: 8 },
  result: { alignItems: "flex-end", gap: 3 },
  // One 16pt line each, as the small caps they replaced, so the story keeps its height.
  footText: { lineHeight: 16 },
  footFigure: { fontSize: typeScale.small.fontSize, lineHeight: typeScale.small.lineHeight },
  cover: { marginTop: 2, marginBottom: 2 },
  coverFigure: { ...fonts.serif },
  dots: { flexDirection: "row", justifyContent: "center", gap: 6, paddingTop: spacing.lg },
  dot: { width: 6, height: 6, borderRadius: 3, backgroundColor: colors.borderStrong },
  dotOn: { backgroundColor: colors.text },
}));
