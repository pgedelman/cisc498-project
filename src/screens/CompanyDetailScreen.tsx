import { STALE_AFTER, staleness } from "../lib/freshness";
import { Rise, useEntrance } from "../components/Rise";
import { Ionicons } from "@expo/vector-icons";
import type { NativeStackScreenProps } from "@react-navigation/native-stack";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Alert, Linking, Platform, RefreshControl, ScrollView, StyleSheet, View } from "react-native";
import { AppText, HERO } from "../components/AppText";
import { BuySellChart, type ChartMetric } from "../components/BuySellChart";
import { PriceChart } from "../components/Charts";
import { CompanyCongressSection } from "../components/CompanyCongress";
import { CompanyFundsSection } from "../components/CompanyFunds";
import { CompanyEarningsSection, CompanyReportSection } from "../components/CompanySections";
import { useSettle } from "../components/CountUp";
import { TickingNumber } from "../components/TickingNumber";
import { Disclaimer } from "../components/Disclaimer";
import { SegmentedControl } from "../components/SegmentedControl";
import { identityRow, ChartSkeleton, CompanySkeleton, PlainRowsSkeleton } from "../components/Skeletons";
import { ErrorState } from "../components/StateViews";
import { ShareCardSheet } from "../components/ShareCardSheet";
import { StatusPill } from "../components/StatusPill";
import { Touchable } from "../components/Touchable";
import { Timeline } from "../components/Timeline";
import { TradeCard } from "../components/TradeCard";
import { HeroLogo, changeLabel, Divider, SectionHeader, Skeleton, useBottomSpace } from "../components/ui";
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
import type { InsiderTransaction, TradeScope } from "../lib/api";
import { buyAnchor, sinceBuy, spanReading } from "../lib/chartSpan";
import { errorMessage, OFFLINE_MESSAGE, waitingForConnection } from "../lib/errors";
import { HOUR_LABEL, localDay, nextEarnings } from "../lib/earnings";
import { formatCompactCurrency, formatDay, formatPrice, formatShortDay, prettifyName, secFilingUrl } from "../lib/format";
import { success, tick } from "../lib/haptics";
import { type ChartRange, RANGE_DAYS, rangeChange, tradeCaptions, tradeMarkers } from "../lib/prices";
import { getPushPermission, syncPushToken } from "../lib/notifications";
import { shortRole } from "../lib/signal";
import { buildTimeline, type TimelineEntry } from "../lib/timeline";
import { routineNote } from "../lib/tradeContext";
import { useAuthStore } from "../store/authStore";
import type { AppStackParamList } from "../navigation/types";
import { card, colors, fonts, gutter, lift, sectionGap, spacing, themed } from "../theme";

type Props = NativeStackScreenProps<AppStackParamList, "CompanyDetail">;

const RANGES = (["1W", "1M", "3M", "1Y", "2Y"] as ChartRange[]).map((r) => ({ value: r, label: r }));

/** How far the page scrolls before the price moves up into the navigation bar. */
const COMPACT_AFTER = 178;

/** One figure in the key-value grid under the chart: a quiet label, the number, an optional note. */
function Stat({ label, value, note, color, loading }: { label: string; value: string; note?: string; color?: string; loading?: boolean }) {
  return (
    <View accessible style={styles.stat} accessibilityLabel={`${label}: ${value}${note ? `, ${note}` : ""}`}>
      <AppText variant="micro" numberOfLines={1}>{label}</AppText>
      {loading ? (
        <Skeleton width={72} height={20} style={styles.statSkeleton} />
      ) : (
        <AppText style={[styles.statValue, color ? { color } : null]} tabular numberOfLines={1} adjustsFontSizeToFit>
          {value}
          {note ? <AppText variant="micro">{`  ${note.toLowerCase()}`}</AppText> : null}
        </AppText>
      )}
    </View>
  );
}

/**
 * The big price. It counts up when the page loads and glides when a stored
 * close gives way to the live quote or a scrubbed chart lets go; after that
 * every live trade is a tick: the digits that changed roll and the number is
 * washed green or red for a moment.
 */
function HeroPrice({ value, ticker, source }: { value: number; ticker: string; source: "scrub" | "live" | "close" }) {
  const { shown, settling } = useSettle(value, { source, instant: source === "scrub" });
  return (
    <TickingNumber
      value={shown}
      text={formatPrice(shown)}
      symbol={ticker}
      armed={source === "live" && !settling}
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
  const { companyId, ticker: initialTicker, highlightAccession, highlight } = route.params;
  const now = useNow();
  const userId = useAuthStore((s) => s.user?.id);
  const scrollRef = useRef<ScrollView>(null);
  const sectionY = useRef<{ trades?: number; earnings?: number }>({});
  const scrolled = useRef(false);
  const [range, setRange] = useState<ChartRange>("3M");
  const [scrub, setScrub] = useState<number | null>(null);
  /** Two fingers on the chart: the earlier and later point between them. */
  const [span, setSpan] = useState<{ from: number; to: number } | null>(null);
  const [metric, setMetric] = useState<ChartMetric>("value");
  const [scope, setScope] = useState<TradeScope>("key");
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
  const keyTrades = useCompanyTransactions(companyId, "key", 200);
  const transactions = useCompanyTransactions(companyId, scope, 15);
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
  useLayoutEffect(() => {
    navigation.setOptions({
      title: ticker ?? "",
      headerTitle: () => (
        <View style={styles.headerTitle} accessibilityRole="header">
          <AppText style={styles.headerTicker}>{ticker ?? ""}</AppText>
          {compact && headerPrice !== null ? (
            <TickingNumber
              value={headerPrice}
              text={formatPrice(headerPrice)}
              symbol={ticker ?? ""}
              armed={price.price !== null}
              color={liveChange !== null ? (liveChange >= 0 ? colors.buy : colors.sell) : undefined}
              style={styles.headerPrice}
            />
          ) : null}
        </View>
      ),
      headerRight: () => (
        <View style={styles.headerRight}>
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
  }, [navigation, ticker, compact, headerPrice, price.price, liveChange, watchEntry, watchBusy, companyId, userId, addToWatchlist, removeFromWatchlist, setMuted, offerAlerts, leadTrade]);

  // Opened from an alert: bring the trade or the earnings section into view once it has loaded.
  const target = highlight === "earnings" ? "earnings" : highlightAccession ? "trades" : null;
  const targetReady = target === "earnings" ? !!earnings.data : target === "trades" ? !!transactions.data : false;
  useEffect(() => {
    if (!target || !targetReady || scrolled.current) return;
    const y = sectionY.current[target];
    if (y === undefined) return;
    scrolled.current = true;
    const t = setTimeout(() => scrollRef.current?.scrollTo({ y: Math.max(0, y - 12), animated: true }), 250);
    return () => clearTimeout(t);
  }, [target, targetReady]);

  if (waitingForConnection(company)) {
    return (
      <View style={styles.stateScreen}>
        <ErrorState message={OFFLINE_MESSAGE} onRetry={() => company.refetch()} />
      </View>
    );
  }
  // The logo slot is in the same place before and after the page loads, so a logo arriving from a row lands once.
  if (company.isPending) return <CompanySkeleton identity={<HeroLogo ticker={ticker} />} />;
  if (company.isLoadingError) {
    return (
      <View style={styles.stateScreen}>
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
    ? formatDay(days[scrub!])
    : price.changePercent !== null
      ? market.phase === "open" ? "Today" : "At close"
      : `Past ${shownRange.current}${pricesStale ? ` \u00b7 as of ${formatShortDay(days[days.length - 1], now)}` : ""}`;
  const scrubTrades = !reading && scrub !== null ? byIndex.get(scrub) ?? [] : [];
  const hasBuyDots = markers.some((m) => m.kind === "buy");
  const isLive = price.status === "live";
  const lastClose = closes[closes.length - 1];
  const sinceTrade = scrubbed && scrubTrades.length && closes[scrub!] > 0 && scrub! < closes.length - 1 ? lastClose / closes[scrub!] - 1 : null;
  const moved = change !== null && shownPrice !== null && change > -1 ? shownPrice - shownPrice / (1 + change) : null;
  const refreshing = company.isRefetching || transactions.isRefetching || history.isRefetching || report.isRefetching;

  const bought = (activity.data ?? []).reduce((sum, m) => sum + m.buys, 0);
  const sold = (activity.data ?? []).reduce((sum, m) => sum + m.sells, 0);
  const next = nextEarnings(earnings.data ?? [], localDay(0));
  const yearCloses = (year.data ?? []).map((p) => p.close);
  // One list of what happened lately, from what this page has already loaded.
  const timeline = buildTimeline({ trades: keyTrades.data ?? [], earnings: earnings.data ?? [], report: report.data, today: localDay(0) });
  const openTimeline = (entry: TimelineEntry) => {
    const target = entry.target;
    if (target.type === "form4") Linking.openURL(secFilingUrl(detail.cik, target.accession));
    else if (target.type === "report") navigation.navigate("FilingReport", { reportId: target.reportId, ticker: detail.ticker });
    else {
      const y = target.type === "trades" ? sectionY.current.trades : sectionY.current.earnings;
      if (y !== undefined) scrollRef.current?.scrollTo({ y: Math.max(0, y - 12), animated: true });
    }
  };

  return (
    <ScrollView
      ref={scrollRef}
      style={styles.screen}
      contentContainerStyle={[styles.content, { paddingBottom: bottomSpace }]}
      scrollEnabled={scrub === null && span === null}
      scrollEventThrottle={32}
      onScroll={(e) => {
        const past = e.nativeEvent.contentOffset.y > COMPACT_AFTER;
        if (past !== compact) setCompact(past);
      }}
      refreshControl={
        <RefreshControl
          refreshing={refreshing}
          onRefresh={() => {
            company.refetch();
            history.refetch();
            year.refetch();
            keyTrades.refetch();
            transactions.refetch();
            activity.refetch();
            report.refetch();
            earnings.refetch();
          }}
          tintColor={colors.textMuted}
        />
      }
    >
      {/* The logo is not part of the entrance: a logo that travelled here from a row has to land on something still. */}
      <View style={styles.identityRow}>
        <HeroLogo ticker={detail.ticker} logoUrl={detail.logo_url} />
        <Rise enter={enter} index={0} style={styles.flex}>
          <AppText variant="body" color={colors.textSecondary} numberOfLines={1} style={styles.identity}>
            {detail.company_name}{detail.industry ? ` · ${detail.industry}` : ""}
          </AppText>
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
              <AppText variant="eyebrow" numberOfLines={1} style={styles.changeNote}>{changeNote}</AppText>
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
        {!held && !activity.isPending && activity.data ? (
          <AppText variant="story" style={styles.story} testID="insider-sentence">
            {bought > 0 || sold > 0 ? (
              <>
                Insiders {bought > 0 ? "bought " : "sold "}
                <AppText variant="story" color={bought > 0 ? colors.buyInk : colors.sell} style={bought > 0 ? styles.marked : null}>
                  {formatCompactCurrency(bought > 0 ? bought : sold)}
                </AppText>
                {` of ${shortCompany(detail.company_name, detail.ticker)} in the past year and `}
                {bought > 0 && sold > 0 ? (
                  <>
                    sold <AppText variant="story" color={colors.sell}>{formatCompactCurrency(sold)}</AppText>.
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
            captionInset={gutter}
            // The end dot sends out a ring only while the market trades and the price is today's quote.
            live={market.phase === "open" && price.price !== null && !pricesStale}
            height={236}
          />
          <View style={styles.ranges}>
            <SegmentedControl variant="pills" options={RANGES} value={range} onChange={setRange} />
          </View>
          {markers.length ? (
            <View style={styles.legend}>
              <View style={[styles.dot, { backgroundColor: colors.buy }]} />
              <AppText variant="micro">Insider bought</AppText>
              <View style={[styles.dot, styles.dotGap, { backgroundColor: colors.sell }]} />
              <AppText variant="micro">Insider sold</AppText>
              <AppText variant="micro" style={styles.legendHint}>
                {Platform.OS === "web" ? "Drag to read, Shift-drag to measure" : "Drag to read, two fingers to measure"}
              </AppText>
            </View>
          ) : null}
        </>
      ) : history.isPending ? (
        <View style={styles.chartPlaceholder}><Skeleton width="100%" height={200} radius={0} /></View>
      ) : null}

      <Rise enter={enter} index={3} style={styles.stats}>
        {next ? (
          <Stat
            label="Next earnings"
            value={formatShortDay(next.report_date)}
            note={next.hour && HOUR_LABEL[next.hour] ? HOUR_LABEL[next.hour] : undefined}
            loading={earnings.isPending}
          />
        ) : null}
        {detail.market_cap ? <Stat label="Market cap" value={formatCompactCurrency(detail.market_cap)} /> : null}
        {yearCloses.length >= 2 ? <Stat label="52-week high" value={formatPrice(Math.max(...yearCloses))} /> : null}
        {yearCloses.length >= 2 ? <Stat label="52-week low" value={formatPrice(Math.min(...yearCloses))} /> : null}
      </Rise>

      {timeline.length ? (
        <View style={styles.section}>
          <SectionHeader title="Timeline" right={<AppText variant="eyebrow">Past year</AppText>} />
          <Timeline
            entries={timeline}
            now={now}
            onOpen={openTimeline}
            onOpenInsider={(ref) => openInsider({ insider_cik: ref.cik, reporting_owner_name: ref.name })}
          />
        </View>
      ) : null}

      <View style={styles.section} onLayout={(e) => { sectionY.current.trades = e.nativeEvent.layout.y; }}>
        <SectionHeader
          title="Insider trades"
          right={
            <SegmentedControl
              options={[
                { value: "key", label: "Buys & sells" },
                { value: "all", label: "All filings" },
              ]}
              value={scope}
              onChange={setScope}
            />
          }
        />
        {transactions.isPending ? <PlainRowsSkeleton /> : transactions.isLoadingError ? (
          <ErrorState compact message={errorMessage(transactions.error)} onRetry={() => transactions.refetch()} />
        ) : transactions.data.length === 0 ? (
          <AppText variant="caption" style={styles.padded}>
            {scope === "key" ? "No open-market buys or sells yet." : "No filings yet."}
          </AppText>
        ) : (
          transactions.data.map((trade, i) => (
            <View key={trade.id}>
              {i > 0 ? <Divider style={styles.rule} /> : null}
              <TradeCard
                trade={trade}
                now={now}
                highlighted={trade.accession_number === highlightAccession}
                onPress={() => Linking.openURL(secFilingUrl(detail.cik, trade.accession_number))}
                onShare={() => setShared(trade)}
                onOpenInsider={() => openInsider(trade)}
                // The Timeline above says why an open-market trade matters; here only routine filings are explained.
                note={routineNote(trade)}
              />
            </View>
          ))
        )}
      </View>

      <View style={styles.section}>
        <SectionHeader
          title="Buying vs. selling"
          right={
            <SegmentedControl
              options={[
                { value: "value", label: "$ Value" },
                { value: "count", label: "Trades" },
              ]}
              value={metric}
              onChange={setMetric}
            />
          }
        />
        {activity.isPending ? <ChartSkeleton height={180} inset /> : activity.isLoadingError ? (
          <ErrorState compact message={errorMessage(activity.error)} onRetry={() => activity.refetch()} />
        ) : (
          <View style={styles.padded}>
            <BuySellChart data={activity.data} metric={metric} />
          </View>
        )}
      </View>

      <View
        style={[styles.section, highlight === "earnings" && styles.sectionHighlighted]}
        onLayout={(e) => { sectionY.current.earnings = e.nativeEvent.layout.y; }}
      >
        <SectionHeader title="Earnings" />
        {earnings.isPending ? <ChartSkeleton height={150} inset /> : earnings.isLoadingError ? (
          <ErrorState compact message={errorMessage(earnings.error)} onRetry={() => earnings.refetch()} />
        ) : (
          <CompanyEarningsSection rows={earnings.data} />
        )}
      </View>

      <View style={styles.section}>
        <SectionHeader title="Latest filing" />
        {report.isPending ? <PlainRowsSkeleton rows={1} /> : report.isLoadingError ? (
          <ErrorState compact message={errorMessage(report.error)} onRetry={() => report.refetch()} />
        ) : (
          <CompanyReportSection
            report={report.data}
            onOpen={(reportId) => navigation.navigate("FilingReport", { reportId, ticker: detail.ticker })}
          />
        )}
      </View>

      <CompanyFundsSection companyId={detail.id} now={now} />

      <CompanyCongressSection companyId={detail.id} now={now} />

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
  rule: { marginHorizontal: gutter },
  headerTitle: { flexDirection: "row", alignItems: "baseline", gap: spacing.sm },
  headerTicker: { ...fonts.monoMedium, fontSize: 14, letterSpacing: 1.1, color: colors.text },
  headerPrice: { ...fonts.monoMedium, fontSize: 13, color: colors.textSecondary },
  headerRight: { flexDirection: "row", alignItems: "center", gap: 20, marginRight: Platform.OS === "web" ? gutter - 4 : 0 },
  identityRow: identityRow,
  hero: { paddingHorizontal: gutter, paddingTop: spacing.sm },
  identity: { fontSize: 15, lineHeight: 21 },
  price: { marginTop: 0 },
  priceSkeleton: { marginTop: 18, marginBottom: 14 },
  // On a narrow phone the note and the pill move to a second line whole; nothing is cut.
  changeRow: { flexDirection: "row", alignItems: "center", flexWrap: "wrap", columnGap: 10, rowGap: 4, marginTop: 2, minHeight: 22 },
  change: { ...fonts.monoMedium, fontSize: 15, lineHeight: 22, letterSpacing: -0.2 },
  story: { marginTop: 18 },
  marked:
    Platform.OS === "web" && colors.buyHighlight !== "transparent"
      ? ({ backgroundImage: `linear-gradient(transparent 58%, ${colors.buyHighlight} 58%)` } as object)
      : { backgroundColor: colors.buyHighlight },
  changeSkeleton: { marginTop: 5 },
  live: { marginLeft: "auto" },
  changeNote: { flexShrink: 0 },
  focus: { marginTop: 18, gap: 4, minHeight: 56 },
  focusRow: { flexDirection: "row", alignItems: "center", gap: spacing.sm },
  focusAmount: { ...fonts.medium },
  chartPlaceholder: { height: 236, justifyContent: "center" },
  ranges: { paddingHorizontal: gutter - 4, marginTop: spacing.xs },
  legend: { flexDirection: "row", alignItems: "center", flexWrap: "wrap", rowGap: 4, gap: 6, paddingHorizontal: gutter, marginTop: spacing.xl },
  dot: { width: 8, height: 8, borderRadius: 4 },
  dotGap: { marginLeft: 10 },
  legendHint: { marginLeft: "auto" },
  stats: {
    flexDirection: "row",
    flexWrap: "wrap",
    rowGap: 16,
    marginHorizontal: gutter,
    marginTop: 26,
    // A panel on the card step: its tint sets it apart, where a hairline used to.
    ...lift("card"),
    borderRadius: card.radius,
    paddingVertical: 18,
    paddingLeft: 18,
    paddingRight: 6,
  },
  stat: { width: "50%", gap: 3, paddingRight: spacing.md },
  statValue: { ...fonts.monoMedium, fontSize: 15, lineHeight: 20, color: colors.text },
  statSkeleton: { marginVertical: 3 },
  section: { paddingTop: sectionGap },
  sectionHighlighted: { backgroundColor: colors.buyMuted, paddingBottom: spacing.sm },
  disclaimer: { paddingTop: spacing.xxl },
}));
