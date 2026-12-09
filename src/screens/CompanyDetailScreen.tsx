import { STALE_AFTER, staleness } from "../lib/freshness";
import { Rise, useEntrance } from "../components/Rise";
import { Ionicons } from "@expo/vector-icons";
import type { NativeStackScreenProps } from "@react-navigation/native-stack";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Alert, Linking, Platform, RefreshControl, ScrollView, type ScrollViewInstance, StyleSheet, useWindowDimensions, View } from "react-native";
import { AppText, HERO, MetaLine } from "../components/AppText";
import { useHeaderSpace } from "../components/Frosted";
import { PriceChart } from "../components/Charts";
import { CompanySummaries } from "../components/CompanySummaries";
import { EarningsMarks } from "../components/EarningsMarks";
import { KeyStats } from "../components/KeyStats";
import { TickingNumber } from "../components/TickingNumber";
import { Disclaimer } from "../components/Disclaimer";
import { SegmentedControl } from "../components/SegmentedControl";
import { identityRow, CompanySkeleton } from "../components/Skeletons";
import { ErrorState } from "../components/StateViews";
import { ShareCardSheet } from "../components/ShareCardSheet";
import { StatusPill } from "../components/StatusPill";
import { Touchable } from "../components/Touchable";
import { Timeline } from "../components/Timeline";
import { MoodGlow } from "../components/MoodGlow";
import { insiderMood } from "../lib/mood";
import { changeLabel, HeroLogo, Skeleton, useBottomSpace } from "../components/ui";
import { blockGap, DetailHeader, sectionGap } from "../components/DetailSection";
import { useCompany, useCompanyRealtime, useCompanyTransactions, useInsiderActivity } from "../hooks/useCompany";
import { useCompanyEarnings } from "../hooks/useEarnings";
import { useOpenInsider } from "../hooks/useInsider";
import { useLivePrice } from "../hooks/useLivePrice";
import { useNow } from "../hooks/useNow";
import { marketState } from "../lib/marketClock";
import { pickLeadTrade, shortCompany } from "../lib/headline";
import { tradeShareCard } from "../lib/shareCard";
import { usePriceHistory } from "../hooks/usePrices";
import { useCompanyReport } from "../hooks/useReports";
import { useSetWatchlistMuted } from "../hooks/useAlerts";
import { useAddToWatchlist, useRemoveFromWatchlist, useWatchlistEntry } from "../hooks/useWatchlist";
import type { InsiderTransaction } from "../lib/api";
import { buyAnchor, sinceBuy, spanReading } from "../lib/chartSpan";
import { errorMessage, OFFLINE_MESSAGE, waitingForConnection } from "../lib/errors";
import { localDay } from "../lib/earnings";
import { reportMarks } from "../lib/earningsInsight";
import { formatCompactCurrency, formatPrice, formatShortDay, prettifyName, secFilingUrl } from "../lib/format";
import { success, tick } from "../lib/haptics";
import { alignAverages, FAST_DAYS, movingAverageSeries } from "../lib/movingAverage";
import { type ChartRange, RANGE_DAYS, rangeChange, tradeCaptions, tradeMarkers } from "../lib/prices";
import { getPushPermission, syncPushToken } from "../lib/notifications";
import { shortRole } from "../lib/signal";
import { buildTimeline, type TimelineEntry } from "../lib/timeline";
import type { CompanySection } from "../navigation/types";
import { useAuthStore } from "../store/authStore";
import type { AppStackParamList } from "../navigation/types";
import { colors, fonts, gutter, spacing, themed } from "../theme";

type Props = NativeStackScreenProps<AppStackParamList, "CompanyDetail">;

const RANGES = (["1W", "1M", "3M", "1Y", "2Y"] as ChartRange[]).map((r) => ({ value: r, label: r }));

/** How far the page scrolls before the price moves up into the navigation bar. */
const COMPACT_AFTER = 178;

/** The chart's key for a moving average: a short stroke, solid for the 50-day and dashed for the 200-day, as drawn on the line. */
function AverageSwatch({ dashed }: { dashed?: boolean }) {
  return dashed ? (
    <View style={styles.swatch}>
      {[0, 1, 2].map((i) => <View key={i} style={[styles.swatchDash, { backgroundColor: colors.textMuted }]} />)}
    </View>
  ) : (
    <View style={styles.swatch}>
      <View style={[styles.swatchLine, { backgroundColor: colors.textSecondary }]} />
    </View>
  );
}

/**
 * The big price. It rolls in like an odometer when the page loads (each
 * digit's wheel turning up from 0), and the digits that differ roll again
 * when a stored close gives way to the live quote or a scrubbed chart lets
 * go; after that every live trade is a tick: the digits that changed roll and
 * the number is washed green or red for a moment. All on the UI thread;
 * while a finger scrubs, the number simply follows it.
 */
function HeroPrice({ value, ticker, source }: { value: number; ticker: string; source: "scrub" | "live" | "close" }) {
  return (
    <TickingNumber
      value={value}
      text={formatPrice(value)}
      symbol={ticker}
      armed={source === "live"}
      rollIn
      settle={source}
      instant={source === "scrub"}
      variant="hero"
      style={styles.price}
      split
      digitWidth={HERO.digit}
      accessibilityLabel={formatPrice(value)}
      testID="detail-price"
    />
  );
}

export function CompanyDetailScreen({ route, navigation }: Props) {
  // On an iPhone the header is frosted and the page starts under it: what does not scroll starts below it.
  const headerSpace = useHeaderSpace();
  const { companyId, ticker: initialTicker, highlightAccession, highlight } = route.params;
  const now = useNow();
  const userId = useAuthStore((s) => s.user?.id);
  const scrollRef = useRef<ScrollViewInstance>(null);
  /** Where the summary rows start on the page, and where the row an alert points at sits among them. */
  const summariesY = useRef<number | undefined>(undefined);
  const markedY = useRef<number | undefined>(undefined);
  const scrolled = useRef(false);
  const [range, setRange] = useState<ChartRange>("3M");
  const [scrub, setScrub] = useState<number | null>(null);
  /** Two fingers on the chart: the earlier and later point between them. */
  const [span, setSpan] = useState<{ from: number; to: number } | null>(null);
  const [compact, setCompact] = useState(false);

  const company = useCompany(companyId);
  const openInsider = useOpenInsider();
  // No shared-element transition from the row (not dependable on the native stack): the header rises in instead.
  const enter = useEntrance(`company-${companyId}`, !company.isPending);
  const bottomSpace = useBottomSpace();
  // The range before stays on the chart until the new one arrives, so the line bends into it.
  const history = usePriceHistory(companyId, RANGE_DAYS[range], { keepRange: true });
  /** The range the chart is showing (the pill moves at once; the prices follow). */
  const shownRange = useRef(range);
  if (history.data && !history.isPlaceholderData) shownRange.current = range;
  const year = usePriceHistory(companyId, RANGE_DAYS["1Y"]);
  // Two years of closes: the 50- and 200-day averages along the 1Y and 2Y charts need the closes before them.
  const twoYears = usePriceHistory(companyId, RANGE_DAYS["2Y"]);
  const keyTrades = useCompanyTransactions(companyId, "key", 200);
  const activity = useInsiderActivity(companyId, 12);
  const report = useCompanyReport(companyId);
  const earnings = useCompanyEarnings(companyId);
  useCompanyRealtime(companyId);

  const ticker = company.data?.ticker ?? initialTicker;
  const price = useLivePrice(ticker);

  const watchEntry = useWatchlistEntry(companyId);
  const addToWatchlist = useAddToWatchlist();
  const removeFromWatchlist = useRemoveFromWatchlist();
  const setMuted = useSetWatchlistMuted();
  const watchBusy = addToWatchlist.isPending || removeFromWatchlist.isPending;

  /** The first time someone watches a company, offer alerts for it in one line. */
  const offerAlerts = useCallback(async () => {
    if (Platform.OS === "web" || !userId) return;
    if ((await getPushPermission().catch(() => "unsupported")) !== "undetermined") return;
    Alert.alert(
      `Alerts for ${ticker ?? "this company"}?`,
      "One push when an insider buys, the quarter is reported, or a 10-K or 10-Q lands.",
      [
        { text: "Not now", style: "cancel" },
        { text: "Allow", onPress: () => syncPushToken(userId, { prompt: true }).catch(() => {}) },
      ],
    );
  }, [ticker, userId]);

  const points = history.data ?? [];
  const closes = useMemo(() => points.map((p) => p.close), [points]);
  const days = useMemo(() => points.map((p) => p.day), [points]);
  // Past report days on the chart's dates, drawn as small marks under the line.
  const reportDays = useMemo(
    () => reportMarks(days, (earnings.data ?? []).filter((r) => r.eps_actual !== null && r.report_date).map((r) => r.report_date!)),
    [days, earnings.data],
  );
  const { markers, byIndex } = useMemo(() => tradeMarkers(days, keyTrades.data ?? []), [days, keyTrades.data]);
  const captions = useMemo(() => tradeCaptions(byIndex, 2), [byIndex]);

  // Sharing: the header shares the past year's biggest open-market trade; touch and hold a row shares that one.
  const [shared, setShared] = useState<InsiderTransaction | null>(null);
  const leadTrade = useMemo(() => pickLeadTrade(keyTrades.data ?? []), [keyTrades.data]);
  const shareSpec = useMemo(() => {
    if (!shared || !company.data) return null;
    // The three months around today, as on the cards elsewhere.
    const recent = (year.data ?? []).slice(-64);
    return tradeShareCard(shared, company.data, { days: recent.map((p) => p.day), closes: recent.map((p) => p.close) }, now);
  }, [shared, company.data, year.data, now]);

  // Once the big price scrolls away it moves up beside the ticker in the navigation bar.
  const headerPrice = price.price ?? closes[closes.length - 1] ?? null;
  const liveChange = price.changePercent;
  // On a narrow phone with share, bell and star all showing, a ticker and price side by side
  // reach under the share button, so the price sits under the ticker and the buttons close up.
  const { width: windowWidth } = useWindowDimensions();
  const crowded = windowWidth < 360 && Boolean(leadTrade) && Boolean(watchEntry && userId);
  useLayoutEffect(() => {
    navigation.setOptions({
      title: ticker ?? "",
      headerTitle: () => (
        <View style={crowded ? styles.headerTitleStacked : styles.headerTitle} accessibilityRole="header">
          <AppText style={styles.headerTicker}>{ticker ?? ""}</AppText>
          {compact && headerPrice !== null ? (
            <TickingNumber
              value={headerPrice}
              text={formatPrice(headerPrice)}
              symbol={ticker ?? ""}
              armed={price.price !== null}
              color={liveChange !== null ? (liveChange >= 0 ? colors.buy : colors.sell) : undefined}
              style={crowded ? styles.headerPriceStacked : styles.headerPrice}
            />
          ) : null}
        </View>
      ),
      headerRight: () => (
        <View style={[styles.headerRight, crowded && styles.headerRightTight]}>
          {leadTrade ? (
            <Touchable
              hitSlop={12}
              scale={0.9}
              haptic="tick"
              onPress={() => setShared(leadTrade)}
              accessibilityRole="button"
              accessibilityLabel="Share the biggest insider trade of the past year"
              testID="detail-share"
            >
              <Ionicons name="share-outline" size={23} color={colors.text} />
            </Touchable>
          ) : null}
          {watchEntry && userId ? (
            <Touchable
              disabled={setMuted.isPending}
              hitSlop={12}
              scale={0.9}
              haptic="tick"
              onPress={() => setMuted.mutate({ item: watchEntry, muted: !watchEntry.muted })}
              accessibilityRole="button"
              accessibilityLabel={watchEntry.muted ? "Turn alerts on for this company" : "Mute alerts for this company"}
              testID="detail-mute-toggle"
            >
              <Ionicons name={watchEntry.muted ? "notifications-off-outline" : "notifications-outline"} size={24} color={watchEntry.muted ? colors.textFaint : colors.text} />
            </Touchable>
          ) : null}
          <Touchable
            disabled={watchBusy}
            hitSlop={12}
            scale={0.9}
            onPress={() => {
              if (watchEntry) {
                tick();
                removeFromWatchlist.mutate(watchEntry);
              } else {
                success();
                addToWatchlist.mutate(companyId, { onSuccess: () => void offerAlerts() });
              }
            }}
            accessibilityRole="button"
            accessibilityLabel={watchEntry ? "Remove from watchlist" : "Add to watchlist"}
            testID="detail-watch-toggle"
          >
            <Ionicons name={watchEntry ? "star" : "star-outline"} size={23} color={watchEntry ? colors.accent : colors.text} />
          </Touchable>
        </View>
      ),
    });
  }, [navigation, ticker, compact, crowded, headerPrice, price.price, liveChange, watchEntry, watchBusy, companyId, userId, addToWatchlist, removeFromWatchlist, setMuted, offerAlerts, leadTrade]);

  // Opened from an alert: the summary row of the trade's or the report's section is marked, and brought into view once it is drawn.
  const target = highlight === "earnings" ? "earnings" : highlightAccession ? "trades" : null;
  const [targetDrawn, setTargetDrawn] = useState(false);
  useEffect(() => {
    if (!target || !targetDrawn || scrolled.current) return;
    const y = (summariesY.current ?? 0) + (markedY.current ?? 0);
    scrolled.current = true;
    const t = setTimeout(() => scrollRef.current?.scrollTo({ y: Math.max(0, y - 120), animated: true }), 250);
    return () => clearTimeout(t);
  }, [target, targetDrawn]);
  const onMarkedLayout = useCallback((y: number) => {
    markedY.current = y;
    setTargetDrawn(true);
  }, []);
  // Each summary row opens its section on a page of its own; an alert's trade is marked there too.
  const openSection = useCallback(
    (section: CompanySection) => navigation.navigate("CompanySection", { companyId, ticker: ticker ?? undefined, section, highlightAccession: section === "trades" ? highlightAccession : undefined }),
    [navigation, companyId, ticker, highlightAccession],
  );
  const openReport = useCallback((reportId: string) => navigation.navigate("FilingReport", { reportId, ticker: ticker ?? undefined }), [navigation, ticker]);

  // Derived once per load, not on every frame a finger moves over the chart (each moves the scrub index).
  const today = localDay(0, new Date(now));
  const bought = useMemo(() => (activity.data ?? []).reduce((sum, m) => sum + m.buys, 0), [activity.data]);
  const sold = useMemo(() => (activity.data ?? []).reduce((sum, m) => sum + m.sells, 0), [activity.data]);
  const mood = useMemo(() => insiderMood(bought, sold), [bought, sold]);
  // The moving averages, once per load of the closes; drawn on the chart on the 1Y and 2Y views only.
  const averageSeries = useMemo(() => (twoYears.data && twoYears.data.length >= FAST_DAYS ? movingAverageSeries(twoYears.data) : null), [twoYears.data]);
  const longView = shownRange.current === "1Y" || shownRange.current === "2Y";
  const chartAverages = useMemo(() => {
    if (!longView || !averageSeries) return null;
    const aligned = alignAverages(averageSeries, days);
    return aligned.fast.some((v) => v !== null) ? aligned : null;
  }, [longView, averageSeries, days]);
  // The key follows the pill, not the data: it changes the moment 1Y or 2Y is picked, so nothing under it moves later.
  const averagesKey = (range === "1Y" || range === "2Y") && averageSeries ? { slow: averageSeries.slow.some((v) => v !== null) } : null;
  // One list of what happened lately, from what this page has already loaded.
  const timeline = useMemo(() => buildTimeline({ trades: keyTrades.data ?? [], earnings: earnings.data ?? [], report: report.data, today }), [keyTrades.data, earnings.data, report.data, today]);

  if (waitingForConnection(company)) {
    return (
      <View style={[styles.stateScreen, { paddingTop: headerSpace }]}>
        <ErrorState message={OFFLINE_MESSAGE} onRetry={() => company.refetch()} />
      </View>
    );
  }
  // The logo slot is in the same place before and after the page loads, so a logo arriving from a row lands once.
  if (company.isPending) return <CompanySkeleton identity={<HeroLogo ticker={ticker} />} />;
  if (company.isLoadingError) {
    return (
      <View style={[styles.stateScreen, { paddingTop: headerSpace }]}>
        <ErrorState message={errorMessage(company.error)} onRetry={() => company.refetch()} />
      </View>
    );
  }

  const detail = company.data;
  // Two fingers measure the stretch between them. When the earlier point is an insider's purchase,
  // the reading is the gain since that purchase (from the price in the filing) to the later point.
  const reading = span ? spanReading(closes, days, span.from, span.to) : null;
  const anchor = reading ? buyAnchor(byIndex.get(reading.from) ?? [], reading.fromPrice) : null;
  const since = anchor && reading ? sinceBuy(anchor, reading.toPrice) : null;
  const scrubbed = !reading && scrub !== null && closes[scrub] !== undefined;
  /** A finger (or two) is on the chart: the header reads the chart, not the market. */
  const held = scrubbed || !!reading;
  const shownPrice = reading ? reading.toPrice : scrubbed ? closes[scrub!] : price.price ?? closes[closes.length - 1] ?? null;
  const change = reading
    ? since?.percent ?? reading.percent
    : scrubbed ? rangeChange(closes.slice(0, scrub! + 1)) : price.changePercent !== null ? price.changePercent / 100 : rangeChange(closes);
  // End-of-day prices that have stopped arriving say which day they end on.
  const pricesStale = price.changePercent === null ? staleness(days[days.length - 1], now, STALE_AFTER.prices) : null;
  const market = marketState(now);
  const changeNote = reading
    ? `${formatShortDay(reading.fromDay, now)} \u2013 ${formatShortDay(reading.toDay, now)}`
    : scrubbed
    ? formatShortDay(days[scrub!])
    : price.changePercent !== null
      ? market.phase === "open" ? "Today" : "At close"
      : `Past ${shownRange.current}${pricesStale ? ` \u00b7 as of ${formatShortDay(days[days.length - 1], now)}` : ""}`;
  const scrubTrades = !reading && scrub !== null ? byIndex.get(scrub) ?? [] : [];
  const hasBuyDots = markers.some((m) => m.kind === "buy");
  const isLive = price.status === "live";
  const lastClose = closes[closes.length - 1];
  const sinceTrade = scrubbed && scrubTrades.length && closes[scrub!] > 0 && scrub! < closes.length - 1 ? lastClose / closes[scrub!] - 1 : null;
  const moved = change !== null && shownPrice !== null && change > -1 ? shownPrice - shownPrice / (1 + change) : null;
  const refreshing = company.isRefetching || keyTrades.isRefetching || history.isRefetching || report.isRefetching;

  const openTimeline = (entry: TimelineEntry) => {
    const target = entry.target;
    if (target.type === "form4") Linking.openURL(secFilingUrl(detail.cik, target.accession));
    else if (target.type === "report") navigation.navigate("FilingReport", { reportId: target.reportId, ticker: detail.ticker });
    else openSection(target.type);
  };

  return (
    <ScrollView
      contentInsetAdjustmentBehavior="automatic"
      ref={scrollRef}
      style={styles.screen}
      contentContainerStyle={[styles.content, { paddingBottom: bottomSpace }]}
      scrollEnabled={scrub === null && span === null}
      scrollEventThrottle={32}
      onScroll={(e) => {
        // Under a frosted header the page rests at minus the header's height: measure from where it rests.
        const past = e.nativeEvent.contentOffset.y + headerSpace > COMPACT_AFTER;
        if (past !== compact) setCompact(past);
      }}
      refreshControl={
        <RefreshControl
          refreshing={refreshing}
          onRefresh={() => {
            company.refetch();
            history.refetch();
            year.refetch();
            twoYears.refetch();
            keyTrades.refetch();
            activity.refetch();
            report.refetch();
            earnings.refetch();
          }}
          tintColor={colors.textMuted}
        />
      }
    >
      {/* The logo is not part of the entrance: a logo that travelled here from a row has to land on something still. */}
      {/* The cover's light: its tone is the insiders' year (green net buying, red net selling, none when even or unknown); the Key stats ⓘ says what it means. */}
      {activity.data ? <MoodGlow mood={mood} active={false} /> : null}
      <View style={styles.identityRow}>
        <HeroLogo ticker={detail.ticker} logoUrl={detail.logo_url} />
        <Rise enter={enter} index={0} style={styles.flex}>
          <AppText variant="heading" color={colors.text} numberOfLines={2} style={styles.identityName} testID="company-name">
            {shortCompany(detail.company_name, detail.ticker)}
          </AppText>
          <MetaLine
            numberOfLines={2}
            style={styles.identity}
            parts={[{ text: detail.ticker, mono: true }, detail.industry]}
          />
        </Rise>
      </View>
      <Rise enter={enter} index={0} style={styles.hero}>
        {shownPrice !== null ? (
          <>
            <HeroPrice value={shownPrice} ticker={detail.ticker} source={held ? "scrub" : price.price !== null ? "live" : "close"} />
            <View style={styles.changeRow}>
              {change !== null ? (
                <TickingNumber
                  value={change}
                  text={`${moved !== null ? `${moved >= 0 ? "+" : "\u2212"}${formatPrice(Math.abs(moved))}\u00a0\u00a0` : ""}${changeLabel(change)}`}
                  symbol={detail.ticker}
                  armed={!held && price.changePercent !== null}
                  flash={false}
                  color={change >= 0 ? colors.buy : colors.sell}
                  style={styles.change}
                  testID="detail-change"
                />
              ) : null}
              <AppText variant="tag" numberOfLines={1} style={styles.changeNote}>{changeNote}</AppText>
              {isLive && !held ? (
                <View style={styles.live}>
                  <StatusPill label="Live" tone="live" />
                </View>
              ) : market.phase !== "open" && !held && !pricesStale ? (
                <View style={styles.live} accessible accessibilityLabel={market.spoken} testID="market-pill">
                  <StatusPill label={market.short} tone="neutral" hollow={market.phase === "closed"} />
                </View>
              ) : null}
            </View>
          </>
        ) : history.isPending || price.status === "loading" ? (
          <>
            <Skeleton width={236} height={68} radius={14} style={styles.priceSkeleton} />
            <Skeleton width={150} height={16} style={styles.changeSkeleton} />
          </>
        ) : null}
        {/* One sentence on the insiders' year, a step below the price: body size, its figure in mono and in colour. */}
        {!held && !activity.isPending && activity.data ? (
          <AppText variant="body" color={colors.textSecondary} style={styles.story} testID="insider-sentence">
            {bought > 0 || sold > 0 ? (
              <>
                Insiders {bought > 0 ? "bought " : "sold "}
                <AppText variant="body" color={bought > 0 ? colors.buyInk : colors.sellInk} style={styles.storyFigure}>
                  {formatCompactCurrency(bought > 0 ? bought : sold)}
                </AppText>
                {` of ${shortCompany(detail.company_name, detail.ticker)} in the past year and `}
                {bought > 0 && sold > 0 ? (
                  <>
                    sold <AppText variant="body" color={colors.sellInk} style={styles.storyFigure}>{formatCompactCurrency(sold)}</AppText>.
                  </>
                ) : bought > 0 ? "sold nothing." : "bought nothing."}
              </>
            ) : (
              `No insider has bought or sold ${shortCompany(detail.company_name, detail.ticker)} on the open market in the past year.`
            )}
          </AppText>
        ) : null}
        {reading ? (
          <View style={styles.focus} accessibilityLiveRegion="polite" testID="span-reading">
            {anchor ? (
              <>
                <View style={styles.focusRow}>
                  <View style={[styles.dot, { backgroundColor: colors.buy }]} />
                  <AppText variant="body" numberOfLines={1} style={styles.flex} testID="span-anchor">
                    Since {prettifyName(anchor.owner)}{shortRole(anchor.title) ? `, ${shortRole(anchor.title)}` : ""}{anchor.buyers > 1 ? ` and ${anchor.buyers - 1} more` : ""}{" "}
                    <AppText variant="body" color={colors.buy} style={styles.focusAmount}>bought</AppText>
                  </AppText>
                </View>
                <AppText variant="caption">
                  {anchor.basis === "paid" ? "Paid " : "From that day\u2019s close, "}
                  <AppText variant="caption" tabular color={colors.textSecondary} style={styles.focusAmount}>{formatPrice(anchor.price)}</AppText>
                  {anchor.basis === "paid" ? " a share" : ""}
                  {` \u00b7 ${reading.sessions} trading day${reading.sessions === 1 ? "" : "s"} to ${formatShortDay(reading.toDay, now)}`}
                </AppText>
              </>
            ) : (
              <>
                <AppText variant="body" numberOfLines={1}>
                  {`${reading.sessions} trading day${reading.sessions === 1 ? "" : "s"} between`}
                </AppText>
                <AppText variant="caption">
                  {hasBuyDots ? "Start on a green dot to measure from that buy." : `${formatPrice(reading.fromPrice)} to ${formatPrice(reading.toPrice)}`}
                </AppText>
              </>
            )}
          </View>
        ) : null}
        {scrubTrades.length ? (
          <View style={styles.focus} accessibilityLiveRegion="polite">
            {scrubTrades.slice(0, 2).map((t) => (
              <View key={t.id} style={styles.focusRow}>
                <View style={[styles.dot, { backgroundColor: t.signal_direction > 0 ? colors.buy : colors.sell }]} />
                <AppText variant="body" numberOfLines={1} style={styles.flex}>
                  {prettifyName(t.reporting_owner_name)}{shortRole(t.owner_title) ? `, ${shortRole(t.owner_title)}` : ""}{" "}
                  <AppText variant="body" color={t.signal_direction > 0 ? colors.buy : colors.sell} style={styles.focusAmount}>
                    {t.signal_direction > 0 ? "bought" : "sold"} {formatCompactCurrency(t.total_value)}
                  </AppText>
                </AppText>
              </View>
            ))}
            {sinceTrade !== null ? (
              <AppText variant="caption">
                The stock is{" "}
                <AppText variant="caption" tabular color={sinceTrade >= 0 ? colors.buy : colors.sell} style={styles.focusAmount}>
                  {changeLabel(sinceTrade, 1)}
                </AppText>{" "}
                since
              </AppText>
            ) : null}
          </View>
        ) : null}
      </Rise>

      {closes.length >= 2 ? (
        <>
          <PriceChart
            values={closes}
            markers={markers}
            captions={captions}
            onScrub={setScrub}
            scrubLabel={(i) => formatShortDay(days[i])}
            onSpan={setSpan}
            spanLabel={(a, b) => `${formatShortDay(days[a])} \u2013 ${formatShortDay(days[b])}`}
            valueLabel={(i) => `${formatShortDay(days[i])}, ${formatPrice(closes[i])}`}
            averages={chartAverages}
            captionInset={gutter}
            // The end dot sends out a ring only while the market trades and the price is today's quote.
            live={market.phase === "open" && price.price !== null && !pricesStale}
            height={236}
          />
          <EarningsMarks marks={reportDays} />
          <View style={styles.ranges}>
            <SegmentedControl variant="pills" options={RANGES} value={range} onChange={setRange} />
          </View>
          {/* The dots carry their own captions and the chart reads aloud: only the averages need a key, and only while they are drawn. */}
          {averagesKey ? (
            <View style={styles.averageKey} testID="average-key">
              <View style={styles.keyItem}>
                <AverageSwatch />
                <AppText variant="label">50-day average</AppText>
              </View>
              {averagesKey.slow ? (
                <View style={styles.keyItem}>
                  <AverageSwatch dashed />
                  <AppText variant="label">200-day average</AppText>
                </View>
              ) : null}
            </View>
          ) : null}
        </>
      ) : history.isPending ? (
        <View style={styles.chartPlaceholder}><Skeleton width="100%" height={200} radius={0} /></View>
      ) : null}

      <Rise enter={enter} index={3} style={styles.stats}>
        <KeyStats
          companyId={detail.id}
          ticker={detail.ticker}
          marketCap={detail.market_cap}
          price={price.price}
          today={today}
        />
      </Rise>

      {timeline.length ? (
        <View style={styles.section}>
          <DetailHeader title="Timeline" right={<AppText variant="tag">Past year</AppText>} />
          <Timeline
            entries={timeline}
            now={now}
            onOpen={openTimeline}
            onOpenInsider={(ref) => openInsider({ insider_cik: ref.cik, reporting_owner_name: ref.name })}
          />
        </View>
      ) : null}

      {/* Everything else is one row each under the Timeline, opening a page of its own. */}
      <View style={!timeline.length ? styles.section : null} onLayout={(e) => { summariesY.current = e.nativeEvent.layout.y; }}>
        <CompanySummaries
          companyId={detail.id}
          now={now}
          highlight={target}
          onHighlightLayout={target ? onMarkedLayout : undefined}
          onOpen={openSection}
          onOpenReport={openReport}
        />
      </View>

      <View style={[styles.padded, styles.disclaimer]}>
        <Disclaimer />
      </View>
      <ShareCardSheet spec={shareSpec} visible={!!shared} onClose={() => setShared(null)} />
    </ScrollView>
  );
}

const styles = themed(() => StyleSheet.create({
  screen: { backgroundColor: colors.background },
  stateScreen: { flex: 1, backgroundColor: colors.background },
  content: { paddingBottom: spacing.xxl },
  flex: { flex: 1, minWidth: 0 },
  padded: { paddingHorizontal: gutter },
  headerTitle: { flexDirection: "row", alignItems: "baseline", gap: spacing.sm },
  headerTicker: { ...fonts.monoMedium, fontSize: 15, letterSpacing: 1.1, color: colors.text },
  headerPrice: { ...fonts.monoMedium, fontSize: 13, color: colors.textSecondary },
  headerTitleStacked: { alignItems: "center" },
  headerPriceStacked: { ...fonts.monoMedium, fontSize: 12, lineHeight: 14, color: colors.textSecondary },
  headerRight: { flexDirection: "row", alignItems: "center", gap: 20, marginRight: Platform.OS === "web" ? gutter - 4 : 0 },
  headerRightTight: { gap: 16 },
  identityRow: identityRow,
  hero: { paddingHorizontal: gutter, paddingTop: spacing.sm },
  identityName: { fontSize: 24, lineHeight: 28 },
  identity: { marginTop: 4 },
  price: { marginTop: 0 },
  priceSkeleton: { marginTop: 18, marginBottom: 14 },
  // On a narrow phone the note and the pill move to a second line whole; nothing is cut.
  changeRow: { flexDirection: "row", alignItems: "center", flexWrap: "wrap", columnGap: 10, rowGap: 4, marginTop: 2, minHeight: 22 },
  change: { ...fonts.monoMedium, fontSize: 15, lineHeight: 22, letterSpacing: -0.2 },
  story: { marginTop: blockGap },
  storyFigure: { ...fonts.monoMedium },
  changeSkeleton: { marginTop: 5 },
  live: { marginLeft: "auto" },
  changeNote: { flexShrink: 0 },
  focus: { marginTop: 18, gap: 4, minHeight: 56 },
  focusRow: { flexDirection: "row", alignItems: "center", gap: spacing.sm },
  focusAmount: { ...fonts.medium },
  chartPlaceholder: { height: 236, justifyContent: "center" },
  ranges: { paddingHorizontal: gutter - 4, marginTop: spacing.xs },
  dot: { width: 8, height: 8, borderRadius: 4 },
  averageKey: { flexDirection: "row", flexWrap: "wrap", columnGap: 16, rowGap: 4, paddingHorizontal: gutter, marginTop: spacing.lg },
  keyItem: { flexDirection: "row", alignItems: "center", gap: 6 },
  swatch: { width: 16, height: 8, flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  swatchLine: { flex: 1, height: 1.5, borderRadius: 1 },
  swatchDash: { width: 4, height: 1.5, borderRadius: 1 },
  stats: { marginHorizontal: gutter, marginTop: sectionGap },
  section: { paddingTop: sectionGap },
  disclaimer: { paddingTop: spacing.xxl },
}));
