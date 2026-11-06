import { Ionicons } from "@expo/vector-icons";
import type { NativeStackScreenProps } from "@react-navigation/native-stack";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Alert, Linking, Platform, Pressable, RefreshControl, ScrollView, StyleSheet, View } from "react-native";
import { AppText } from "../components/AppText";
import { BuySellChart, type ChartMetric } from "../components/BuySellChart";
import { PriceChart } from "../components/Charts";
import { CompanyEarningsSection, CompanyReportSection } from "../components/CompanySections";
import { Disclaimer } from "../components/Disclaimer";
import { SegmentedControl } from "../components/SegmentedControl";
import { ErrorState, LoadingView } from "../components/StateViews";
import { TradeCard } from "../components/TradeCard";
import { Divider, SectionHeader, Skeleton, TickerAvatar } from "../components/ui";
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
import { formatCompactCurrency, formatDay, formatPrice, prettifyName, secFilingUrl } from "../lib/format";
import { type ChartRange, RANGE_DAYS, rangeChange, tradeCaptions, tradeMarkers } from "../lib/prices";
import { getPushPermission, syncPushToken } from "../lib/notifications";
import { shortRole } from "../lib/signal";
import { useAuthStore } from "../store/authStore";
import type { AppStackParamList } from "../navigation/types";
import { colors, fonts, gutter, radius, spacing } from "../theme";

type Props = NativeStackScreenProps<AppStackParamList, "CompanyDetail">;

const RANGES: ChartRange[] = ["1W", "1M", "3M", "1Y", "2Y"];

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

  useLayoutEffect(() => {
    navigation.setOptions({
      title: ticker ?? "",
      headerRight: () => (
        <View style={styles.headerRight}>
          {watchEntry ? (
            <Pressable
              disabled={setMuted.isPending}
              hitSlop={10}
              onPress={() => setMuted.mutate({ item: watchEntry, muted: !watchEntry.muted })}
              accessibilityRole="button"
              accessibilityLabel={watchEntry.muted ? "Turn alerts on for this company" : "Mute alerts for this company"}
              testID="detail-mute-toggle"
            >
              <Ionicons name={watchEntry.muted ? "notifications-off-outline" : "notifications-outline"} size={22} color={watchEntry.muted ? colors.textFaint : colors.text} />
            </Pressable>
          ) : null}
          <Pressable
            disabled={watchBusy}
            hitSlop={10}
            onPress={() =>
              watchEntry
                ? removeFromWatchlist.mutate(watchEntry)
                : addToWatchlist.mutate(companyId, { onSuccess: () => void offerAlerts() })}
            accessibilityRole="button"
            accessibilityLabel={watchEntry ? "Remove from watchlist" : "Add to watchlist"}
            testID="detail-watch-toggle"
          >
            <Ionicons name={watchEntry ? "star" : "star-outline"} size={23} color={colors.text} />
          </Pressable>
        </View>
      ),
    });
  }, [navigation, ticker, watchEntry, watchBusy, companyId, addToWatchlist, removeFromWatchlist, setMuted, offerAlerts]);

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

  const points = history.data ?? [];
  const closes = useMemo(() => points.map((p) => p.close), [points]);
  const days = useMemo(() => points.map((p) => p.day), [points]);
  const { markers, byIndex } = useMemo(() => tradeMarkers(days, keyTrades.data ?? []), [days, keyTrades.data]);
  const captions = useMemo(() => tradeCaptions(byIndex, 2), [byIndex]);

  if (company.isPending) return <LoadingView label="Loading company..." />;
  if (company.isLoadingError) return <ErrorState message={errorMessage(company.error)} onRetry={() => company.refetch()} />;

  const detail = company.data;
  const scrubbed = scrub !== null && closes[scrub] !== undefined;
  const shownPrice = scrubbed ? closes[scrub!] : price.price ?? closes[closes.length - 1] ?? null;
  const change = scrubbed ? rangeChange(closes.slice(0, scrub! + 1)) : price.changePercent !== null ? price.changePercent / 100 : rangeChange(closes);
  const changeLabel = scrubbed ? formatDay(days[scrub!]) : price.changePercent !== null ? "Today" : `Past ${range}`;
  const up = (change ?? 0) >= 0;
  const scrubTrades = scrub !== null ? byIndex.get(scrub) ?? [] : [];
  const refreshing = company.isRefetching || transactions.isRefetching || history.isRefetching || report.isRefetching;

  return (
    <ScrollView
      ref={scrollRef}
      style={styles.screen}
      contentContainerStyle={styles.content}
      scrollEnabled={scrub === null}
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
            <AppText variant="bodyStrong" tabular color={change === null ? colors.textMuted : up ? colors.buy : colors.sell}>
              {change !== null ? `${up ? "▲" : "▼"} ${Math.abs(change * 100).toFixed(2)}%  ` : ""}
              <AppText variant="caption" color={colors.textMuted}>{changeLabel}</AppText>
            </AppText>
          </>
        ) : history.isPending || price.status === "loading" ? (
          <Skeleton width={160} height={44} style={styles.price} />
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
          <PriceChart values={closes} markers={markers} captions={captions} onScrub={setScrub} height={236} />
          <View style={styles.ranges}>
            {RANGES.map((r) => (
              <Pressable
                key={r}
                onPress={() => setRange(r)}
                style={[styles.range, r === range && styles.rangeOn]}
                accessibilityRole="button"
                accessibilityState={{ selected: r === range }}
              >
                <AppText style={[styles.rangeText, r === range && styles.rangeTextOn]}>{r}</AppText>
              </Pressable>
            ))}
          </View>
          {markers.length ? (
            <View style={styles.markerLegend}>
              <View style={[styles.dot, { backgroundColor: colors.buy }]} />
              <AppText variant="micro">Insider bought</AppText>
              <View style={[styles.dot, { backgroundColor: colors.sell }]} />
              <AppText variant="micro">Insider sold</AppText>
              <AppText variant="micro" color={colors.textMuted} style={styles.legendHint}>Drag to read</AppText>
            </View>
          ) : null}
        </>
      ) : history.isPending ? (
        <View style={styles.chartPlaceholder}><Skeleton width="100%" height={200} radius={0} /></View>
      ) : null}

      <Divider style={styles.divider} />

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

      <View style={styles.section} onLayout={(e) => { sectionY.current.trades = e.nativeEvent.layout.y; }}>
        <View style={styles.tradesHeader}>
          <AppText variant="heading" accessibilityRole="header">Insider trades</AppText>
          <SegmentedControl
            variant="segmented"
            options={[
              { value: "key", label: "Buys & sells" },
              { value: "all", label: "All filings" },
            ]}
            value={scope}
            onChange={setScope}
          />
        </View>
        {transactions.isPending ? <LoadingView /> : transactions.isLoadingError ? (
          <ErrorState message={errorMessage(transactions.error)} onRetry={() => transactions.refetch()} />
        ) : transactions.data.length === 0 ? (
          <AppText variant="caption" style={[styles.padded, styles.empty]}>
            {scope === "key" ? "No open-market buys or sells yet." : "No filings yet."}
          </AppText>
        ) : (
          <View style={styles.rows}>
            {transactions.data.map((trade, i) => (
              <View key={trade.id}>
                {i > 0 ? <Divider inset={gutter} /> : null}
                <TradeCard
                  trade={trade}
                  now={now}
                  highlighted={trade.accession_number === highlightAccession}
                  onPress={() => Linking.openURL(secFilingUrl(detail.cik, trade.accession_number))}
                />
              </View>
            ))}
          </View>
        )}
      </View>

      <View style={styles.section}>
        <SectionHeader title="Buying vs. selling, 12 months" />
        <View style={[styles.padded, styles.controls]}>
          <SegmentedControl
            variant="segmented"
            options={[
              { value: "value", label: "$ Value" },
              { value: "count", label: "Trades" },
            ]}
            value={metric}
            onChange={setMetric}
          />
        </View>
        <View style={styles.padded}>
          {activity.isPending ? <LoadingView /> : activity.isLoadingError ? (
            <ErrorState message={errorMessage(activity.error)} onRetry={() => activity.refetch()} />
          ) : (
            <BuySellChart data={activity.data} metric={metric} />
          )}
        </View>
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
  flex: { flex: 1 },
  padded: { paddingHorizontal: gutter },
  hero: { paddingHorizontal: gutter, paddingTop: spacing.md, paddingBottom: spacing.lg, gap: 2 },
  name: { fontSize: 18, lineHeight: 23, letterSpacing: -0.2 },
  identity: { flexDirection: "row", alignItems: "center", gap: spacing.md },
  price: { marginTop: spacing.lg },
  scrubTrades: { marginTop: 4 },
  chartPlaceholder: { height: 200 },
  ranges: { flexDirection: "row", justifyContent: "space-between", paddingHorizontal: gutter, marginTop: spacing.md },
  range: { minWidth: 56, minHeight: 34, borderRadius: radius.pill, alignItems: "center", justifyContent: "center" },
  rangeOn: { backgroundColor: colors.primary },
  rangeText: { ...fonts.semibold, fontSize: 13, color: colors.textMuted },
  rangeTextOn: { color: colors.onPrimary },
  markerLegend: { flexDirection: "row", alignItems: "center", gap: 6, paddingHorizontal: gutter, marginTop: spacing.md },
  legendHint: { marginLeft: 6 },
  tradesHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: spacing.md,
    paddingHorizontal: gutter,
    marginBottom: spacing.xs,
  },
  dot: { width: 8, height: 8, borderRadius: 4 },
  divider: { marginTop: spacing.lg },
  section: { paddingTop: spacing.xl },
  sectionHighlighted: { backgroundColor: colors.buyMuted, paddingBottom: spacing.sm },
  headerRight: { flexDirection: "row", alignItems: "center", gap: spacing.lg },
  controls: { marginBottom: spacing.lg },
  rows: { marginTop: spacing.sm },
  empty: { marginTop: spacing.md },
  disclaimer: { paddingTop: spacing.xl },
});
