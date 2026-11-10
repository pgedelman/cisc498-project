import { Ionicons } from "@expo/vector-icons";
import type { NativeStackScreenProps } from "@react-navigation/native-stack";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Alert, Linking, Platform, RefreshControl, ScrollView, StyleSheet, View } from "react-native";
import { AppText } from "../components/AppText";
import { BuySellChart, type ChartMetric } from "../components/BuySellChart";
import { PriceChart } from "../components/Charts";
import { CompanyEarningsSection, CompanyReportSection } from "../components/CompanySections";
import { Disclaimer } from "../components/Disclaimer";
import { SegmentedControl } from "../components/SegmentedControl";
import { ErrorState, LoadingView } from "../components/StateViews";
import { StatusPill } from "../components/StatusPill";
import { Touchable } from "../components/Touchable";
import { TradeCard } from "../components/TradeCard";
import { Card, Divider, SectionHeader, Skeleton, TickerAvatar } from "../components/ui";
import { useCompany, useCompanyRealtime, useCompanyTransactions, useInsiderActivity } from "../hooks/useCompany";
import { useCompanyEarnings } from "../hooks/useEarnings";
import { useLivePrice } from "../hooks/useLivePrice";
import { useNow } from "../hooks/useNow";
import { usePriceHistory } from "../hooks/usePrices";
import { useCompanyReport } from "../hooks/useReports";
import { useSetWatchlistMuted } from "../hooks/useAlerts";
import { useAddToWatchlist, useRemoveFromWatchlist, useWatchlistEntry } from "../hooks/useWatchlist";
import type { TradeScope } from "../lib/api";
import { errorMessage } from "../lib/errors";
import { HOUR_LABEL, localDay, nextEarnings } from "../lib/earnings";
import { formatCompactCurrency, formatDay, formatPrice, formatShortDay, prettifyName, secFilingUrl } from "../lib/format";
import { success, tick } from "../lib/haptics";
import { type ChartRange, RANGE_DAYS, rangeChange, tradeCaptions, tradeMarkers } from "../lib/prices";
import { getPushPermission, syncPushToken } from "../lib/notifications";
import { shortRole } from "../lib/signal";
import { useAuthStore } from "../store/authStore";
import type { AppStackParamList } from "../navigation/types";
import { colors, display, fonts, gutter, spacing } from "../theme";

type Props = NativeStackScreenProps<AppStackParamList, "CompanyDetail">;

const RANGES = (["1W", "1M", "3M", "1Y", "2Y"] as ChartRange[]).map((r) => ({ value: r, label: r }));

/** How far the page scrolls before the price moves up into the navigation bar. */
const COMPACT_AFTER = 150;

/** One figure in the strip under the chart: a label, the number, a line of context. */
function Stat({ label, value, note, color, loading }: { label: string; value: string; note?: string; color?: string; loading?: boolean }) {
  return (
    <View style={styles.stat} accessibilityLabel={`${label}: ${value}${note ? `, ${note}` : ""}`}>
      <AppText variant="micro" numberOfLines={1}>{label}</AppText>
      {loading ? (
        <Skeleton width={56} height={18} style={styles.statSkeleton} />
      ) : (
        <AppText style={[styles.statValue, color ? { color } : null]} tabular numberOfLines={1} adjustsFontSizeToFit>
          {value}
        </AppText>
      )}
      {note ? <AppText variant="micro" color={colors.textSecondary} numberOfLines={1}>{note}</AppText> : null}
    </View>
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
  const [metric, setMetric] = useState<ChartMetric>("value");
  const [scope, setScope] = useState<TradeScope>("key");
  const [compact, setCompact] = useState(false);

  const company = useCompany(companyId);
  const history = usePriceHistory(companyId, RANGE_DAYS[range]);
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
            <AppText
              style={[styles.headerPrice, liveChange !== null ? { color: liveChange >= 0 ? colors.buy : colors.sell } : null]}
              tabular
            >
              {formatPrice(headerPrice)}
            </AppText>
          ) : null}
        </View>
      ),
      headerRight: () => (
        <View style={styles.headerRight}>
          {watchEntry ? (
            <Touchable
              disabled={setMuted.isPending}
              hitSlop={10}
              scale={0.9}
              haptic="tick"
              onPress={() => setMuted.mutate({ item: watchEntry, muted: !watchEntry.muted })}
              accessibilityRole="button"
              accessibilityLabel={watchEntry.muted ? "Turn alerts on for this company" : "Mute alerts for this company"}
              testID="detail-mute-toggle"
            >
              <Ionicons name={watchEntry.muted ? "notifications-off-outline" : "notifications-outline"} size={22} color={watchEntry.muted ? colors.textFaint : colors.text} />
            </Touchable>
          ) : null}
          <Touchable
            disabled={watchBusy}
            hitSlop={10}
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
            <Ionicons name={watchEntry ? "star" : "star-outline"} size={23} color={colors.text} />
          </Touchable>
        </View>
      ),
    });
  }, [navigation, ticker, compact, headerPrice, liveChange, watchEntry, watchBusy, companyId, addToWatchlist, removeFromWatchlist, setMuted, offerAlerts]);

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

  if (company.isPending) return <LoadingView label="Loading company..." />;
  if (company.isLoadingError) return <ErrorState message={errorMessage(company.error)} onRetry={() => company.refetch()} />;

  const detail = company.data;
  const scrubbed = scrub !== null && closes[scrub] !== undefined;
  const shownPrice = scrubbed ? closes[scrub!] : price.price ?? closes[closes.length - 1] ?? null;
  const change = scrubbed ? rangeChange(closes.slice(0, scrub! + 1)) : price.changePercent !== null ? price.changePercent / 100 : rangeChange(closes);
  const changeLabel = scrubbed ? formatDay(days[scrub!]) : price.changePercent !== null ? "Today" : `Past ${range}`;
  const up = (change ?? 0) >= 0;
  const scrubTrades = scrub !== null ? byIndex.get(scrub) ?? [] : [];
  const isLive = price.status === "live";
  const refreshing = company.isRefetching || transactions.isRefetching || history.isRefetching || report.isRefetching;

  const bought = (activity.data ?? []).reduce((sum, m) => sum + m.buys, 0);
  const sold = (activity.data ?? []).reduce((sum, m) => sum + m.sells, 0);
  const next = nextEarnings(earnings.data ?? [], localDay(0));

  return (
    <ScrollView
      ref={scrollRef}
      style={styles.screen}
      contentContainerStyle={styles.content}
      scrollEnabled={scrub === null}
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
      <View style={styles.hero}>
        <View style={styles.identity}>
          <TickerAvatar ticker={detail.ticker} logoUrl={detail.logo_url} size={48} />
          <View style={styles.flex}>
            <AppText variant="subheading" style={styles.name} numberOfLines={1}>{detail.company_name}</AppText>
            <AppText variant="caption" color={colors.textSecondary} numberOfLines={1}>
              {[detail.industry, detail.market_cap ? formatCompactCurrency(detail.market_cap) : null].filter(Boolean).join(" · ") || detail.ticker}
            </AppText>
          </View>
        </View>
        {shownPrice !== null ? (
          <>
            <AppText variant="hero" tabular style={styles.price}>{formatPrice(shownPrice)}</AppText>
            <View style={styles.changeRow}>
              <AppText variant="bodyStrong" tabular color={change === null ? colors.textMuted : up ? colors.buy : colors.sell}>
                {change !== null ? `${up ? "▲" : "▼"} ${Math.abs(change * 100).toFixed(2)}%` : ""}
              </AppText>
              <AppText variant="caption" color={colors.textMuted}>{changeLabel}</AppText>
              {isLive && !scrubbed ? (
                <View style={styles.live}>
                  <StatusPill label="Live" tone="live" />
                </View>
              ) : null}
            </View>
          </>
        ) : history.isPending || price.status === "loading" ? (
          <>
            <Skeleton width={190} height={46} style={styles.price} />
            <Skeleton width={120} height={16} style={styles.changeSkeleton} />
          </>
        ) : null}
        {scrubTrades.length ? (
          <View style={styles.scrubTrades}>
            {scrubTrades.slice(0, 2).map((t) => (
              <AppText key={t.id} variant="caption" color={t.signal_direction > 0 ? colors.buy : colors.sell} numberOfLines={1}>
                {prettifyName(t.reporting_owner_name)}{shortRole(t.owner_title) ? ` (${shortRole(t.owner_title)})` : ""}{" "}
                {t.signal_direction > 0 ? "bought" : "sold"} {formatCompactCurrency(t.total_value)}
              </AppText>
            ))}
          </View>
        ) : null}
      </View>

      {closes.length >= 2 ? (
        <>
          <PriceChart
            values={closes}
            markers={markers}
            captions={captions}
            onScrub={setScrub}
            scrubLabel={(i) => formatShortDay(days[i])}
            live={isLive}
            height={240}
          />
          <View style={styles.ranges}>
            <SegmentedControl variant="pills" stretch options={RANGES} value={range} onChange={setRange} />
          </View>
          {markers.length ? (
            <View style={styles.markerLegend}>
              <View style={[styles.dot, { backgroundColor: colors.buy }]} />
              <AppText variant="micro">Insider bought</AppText>
              <View style={[styles.dot, styles.dotGap, { backgroundColor: colors.sell }]} />
              <AppText variant="micro">Insider sold</AppText>
              <AppText variant="micro" color={colors.textMuted} style={styles.legendHint}>Drag to read</AppText>
            </View>
          ) : null}
        </>
      ) : history.isPending ? (
        <View style={styles.chartPlaceholder}><Skeleton width="100%" height={220} radius={0} /></View>
      ) : null}

      <Card style={styles.stats} padded={false}>
        <Stat
          label="Insider buys"
          value={formatCompactCurrency(bought)}
          note="12 months"
          color={bought > 0 ? colors.buy : undefined}
          loading={activity.isPending}
        />
        <View style={styles.statRule} />
        <Stat
          label="Insider sells"
          value={formatCompactCurrency(sold)}
          note="12 months"
          color={sold > 0 ? colors.sell : undefined}
          loading={activity.isPending}
        />
        <View style={styles.statRule} />
        {next ? (
          <Stat
            label="Next earnings"
            value={formatShortDay(next.report_date)}
            note={next.hour && HOUR_LABEL[next.hour] ? HOUR_LABEL[next.hour] : "Time not set"}
            loading={earnings.isPending}
          />
        ) : (
          <Stat
            label="Market cap"
            value={detail.market_cap ? formatCompactCurrency(detail.market_cap) : "—"}
            loading={earnings.isPending}
          />
        )}
      </Card>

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
        {transactions.isPending ? <LoadingView /> : transactions.isLoadingError ? (
          <ErrorState message={errorMessage(transactions.error)} onRetry={() => transactions.refetch()} />
        ) : transactions.data.length === 0 ? (
          <AppText variant="caption" style={styles.padded}>
            {scope === "key" ? "No open-market buys or sells yet." : "No filings yet."}
          </AppText>
        ) : (
          transactions.data.map((trade, i) => (
            <View key={trade.id}>
              {i > 0 ? <Divider inset={gutter} /> : null}
              <TradeCard
                trade={trade}
                now={now}
                highlighted={trade.accession_number === highlightAccession}
                onPress={() => Linking.openURL(secFilingUrl(detail.cik, trade.accession_number))}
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
        <View style={styles.padded}>
          {activity.isPending ? <LoadingView /> : activity.isLoadingError ? (
            <ErrorState message={errorMessage(activity.error)} onRetry={() => activity.refetch()} />
          ) : (
            <BuySellChart data={activity.data} metric={metric} />
          )}
        </View>
      </View>

      <View
        style={[styles.section, highlight === "earnings" && styles.sectionHighlighted]}
        onLayout={(e) => { sectionY.current.earnings = e.nativeEvent.layout.y; }}
      >
        <SectionHeader title="Earnings" />
        {earnings.isPending ? <LoadingView /> : earnings.isLoadingError ? (
          <ErrorState message={errorMessage(earnings.error)} onRetry={() => earnings.refetch()} />
        ) : (
          <CompanyEarningsSection rows={earnings.data} />
        )}
      </View>

      <View style={styles.section}>
        <SectionHeader title="Latest filing" />
        {report.isPending ? <LoadingView /> : report.isLoadingError ? (
          <ErrorState message={errorMessage(report.error)} onRetry={() => report.refetch()} />
        ) : (
          <CompanyReportSection
            report={report.data}
            onOpen={(reportId) => navigation.navigate("FilingReport", { reportId, ticker: detail.ticker })}
          />
        )}
      </View>

      <View style={[styles.padded, styles.disclaimer]}>
        <Disclaimer />
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { backgroundColor: colors.background },
  content: { paddingBottom: spacing.xxl },
  flex: { flex: 1, minWidth: 0 },
  padded: { paddingHorizontal: gutter },
  headerTitle: { flexDirection: "row", alignItems: "baseline", gap: spacing.sm },
  headerTicker: { ...fonts.semibold, fontSize: 16, color: colors.text },
  headerPrice: { ...display.semibold, fontSize: 14, color: colors.text, letterSpacing: -0.2 },
  headerRight: { flexDirection: "row", alignItems: "center", gap: spacing.lg, marginRight: Platform.OS === "web" ? gutter - 4 : 0 },
  hero: { paddingHorizontal: gutter, paddingTop: spacing.sm, paddingBottom: spacing.sm, gap: 2 },
  identity: { flexDirection: "row", alignItems: "center", gap: spacing.md },
  name: { fontSize: 18, lineHeight: 23, letterSpacing: -0.3 },
  price: { marginTop: spacing.lg + 2 },
  changeRow: { flexDirection: "row", alignItems: "baseline", gap: spacing.sm },
  changeSkeleton: { marginTop: spacing.sm },
  live: { marginLeft: "auto" },
  scrubTrades: { marginTop: 4 },
  chartPlaceholder: { height: 240, justifyContent: "center" },
  ranges: { paddingHorizontal: gutter, marginTop: spacing.sm },
  markerLegend: { flexDirection: "row", alignItems: "center", gap: 6, paddingHorizontal: gutter, marginTop: spacing.lg },
  dot: { width: 8, height: 8, borderRadius: 4 },
  dotGap: { marginLeft: 8 },
  legendHint: { marginLeft: "auto" },
  stats: { flexDirection: "row", marginHorizontal: gutter, marginTop: spacing.xl, paddingVertical: spacing.lg },
  stat: { flex: 1, paddingHorizontal: 14, gap: 3, minWidth: 0 },
  statValue: { ...display.semibold, fontSize: 17, lineHeight: 23, color: colors.text, letterSpacing: -0.4 },
  statSkeleton: { marginVertical: 2 },
  statRule: { width: StyleSheet.hairlineWidth, backgroundColor: colors.borderStrong },
  section: { paddingTop: 32 },
  sectionHighlighted: { backgroundColor: colors.buyMuted, paddingBottom: spacing.sm },
  disclaimer: { paddingTop: spacing.xl },
});
