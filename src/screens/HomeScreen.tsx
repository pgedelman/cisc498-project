import { useNavigation } from "@react-navigation/native";
import * as Haptics from "expo-haptics";
import { useCallback, useState } from "react";
import { Platform, Pressable, RefreshControl, ScrollView, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { AppText } from "../components/AppText";
import { BiggestBuys } from "../components/BiggestBuys";
import { PriceChart } from "../components/Charts";
import { EarningsRow } from "../components/EarningsRow";
import { HeaderActions } from "../components/HeaderActions";
import { ReportFeedCard } from "../components/ReportParts";
import { ChangeChip, Divider, SectionHeader, Skeleton, SkeletonRows, TickerAvatar } from "../components/ui";
import { useEarningsCalendar } from "../hooks/useEarnings";
import { useLivePrice } from "../hooks/useLivePrice";
import { useNow } from "../hooks/useNow";
import { useMarketHistory } from "../hooks/usePrices";
import { useReportFeed } from "../hooks/useReports";
import type { BigBuy } from "../lib/api";
import { dayHeading, type EarningsEvent, HOUR_LABEL, localDay, pickReported, pickUpcoming } from "../lib/earnings";
import { formatPrice } from "../lib/format";
import { dayChange, rangeChange } from "../lib/prices";
import { colors, fonts, gutter, radius, spacing, tileRadius } from "../theme";

const HOME_ROWS = 3;
const MARKET_DAYS = 92;

const MARKETS = [
  { symbol: "SPY", name: "S&P 500" },
  { symbol: "QQQ", name: "Nasdaq 100" },
  { symbol: "DIA", name: "Dow 30" },
] as const;
type MarketSymbol = (typeof MARKETS)[number]["symbol"];

/** Today's date the way the phone shows it: "Friday, October 31". */
function todayLabel(): string {
  return new Date().toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric" });
}

const pct = (v: number) => `${v >= 0 ? "+" : "−"}${Math.abs(v * 100).toFixed(2)}%`;

/**
 * The market at a glance: one index fund's price and three-month line, with
 * the other two a tap away. The funds (SPY, QQQ, DIA) stand in for the indexes.
 */
function MarketHero({ data }: { data: Record<string, number[]> }) {
  const [symbol, setSymbol] = useState<MarketSymbol>("SPY");
  const live = useLivePrice(symbol);
  const closes = data[symbol] ?? [];
  const market = MARKETS.find((m) => m.symbol === symbol)!;
  const price = live.price ?? (closes.length ? closes[closes.length - 1] : null);
  const today = live.changePercent !== null ? live.changePercent / 100 : dayChange(closes);
  const range = rangeChange(closes);
  if (price === null) return null;
  return (
    <View>
      <View
        style={styles.heroText}
        accessibilityLabel={`${market.name} fund ${formatPrice(price)}${today !== null ? `, ${today >= 0 ? "up" : "down"} ${Math.abs(today * 100).toFixed(2)}% today` : ""}`}
      >
        <AppText variant="label" color={colors.textSecondary}>{market.name} · {symbol}</AppText>
        <AppText variant="hero" tabular numberOfLines={1}>{formatPrice(price)}</AppText>
        <View style={styles.heroChange}>
          <ChangeChip change={today} />
          <AppText variant="caption">Today</AppText>
          {range !== null ? (
            <AppText variant="caption" tabular style={styles.heroRange}>
              {pct(range)} in 3 months
            </AppText>
          ) : null}
        </View>
      </View>
      {closes.length >= 2 ? <PriceChart values={closes} height={168} interactive={false} /> : <View style={styles.heroGap} />}
      <View style={styles.marketTabs} accessibilityRole="tablist">
        {MARKETS.map((m) => {
          const c = dayChange(data[m.symbol] ?? []);
          const selected = m.symbol === symbol;
          return (
            <Pressable
              key={m.symbol}
              onPress={() => {
                if (selected) return;
                if (Platform.OS !== "web") Haptics.selectionAsync().catch(() => {});
                setSymbol(m.symbol);
              }}
              style={({ pressed }) => [styles.marketTab, selected && styles.marketTabOn, pressed && styles.pressed]}
              accessibilityRole="tab"
              accessibilityState={{ selected }}
              accessibilityLabel={`${m.name}${c !== null ? `, ${pct(c)} last session` : ""}`}
            >
              <AppText style={[styles.marketName, selected && styles.marketNameOn]} numberOfLines={1}>{m.name}</AppText>
              {c !== null ? (
                <AppText variant="micro" tabular color={c >= 0 ? colors.buy : colors.sell}>{pct(c)}</AppText>
              ) : null}
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

const TILE = 60;

/** A company reporting soon: its logo, ringed in green when insiders bought in the 30 days before. */
function ReportingTile({ event, today, onPress }: { event: EarningsEvent; today: string; onPress: () => void }) {
  const day = dayHeading(event.report_date, today, localDay(1), localDay(-1)).replace(/, .*/, "");
  const hour = event.hour ? HOUR_LABEL[event.hour] : null;
  const insiders = event.insider_buys_30d > 0;
  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [styles.reporting, pressed && styles.pressed]}
      accessibilityRole="button"
      accessibilityLabel={`${event.ticker} reports ${day}${hour ? `, ${hour}` : ""}${insiders ? ". Insiders bought in the 30 days before." : ""}`}
    >
      <View style={[styles.ring, { borderRadius: tileRadius(TILE) + 4 }, insiders && styles.ringOn]}>
        <TickerAvatar ticker={event.ticker} logoUrl={event.logo_url} size={TILE} />
      </View>
      <AppText style={styles.reportingTicker} numberOfLines={1}>{event.ticker}</AppText>
      <AppText variant="micro" numberOfLines={1}>{day}</AppText>
    </Pressable>
  );
}

/** Home: the market, the week's insider buys, who reports next, and new filings. */
export function HomeScreen() {
  const navigation = useNavigation();
  const insets = useSafeAreaInsets();
  const now = useNow();
  const markets = useMarketHistory(MARKET_DAYS);
  const reports = useReportFeed();
  const upcoming = useEarningsCalendar(0, 7);
  const reported = useEarningsCalendar(-4, 0);
  const today = localDay(0);

  const openCompany = useCallback(
    (companyId: string, ticker?: string) => navigation.navigate("CompanyDetail", { companyId, ticker }),
    [navigation],
  );
  const openTrade = useCallback((item: BigBuy) => item.company && openCompany(item.company.id, item.company.ticker), [openCompany]);

  const refreshing = reports.isRefetching || upcoming.isRefetching || reported.isRefetching || markets.isRefetching;
  const nextUp = pickUpcoming(upcoming.data ?? [], today, 14);
  const results = pickReported(reported.data ?? [], HOME_ROWS);
  const hasMarket = MARKETS.some((m) => (markets.data?.[m.symbol]?.length ?? 0) > 0);
  const anyInsiders = nextUp.some((e) => e.insider_buys_30d > 0);

  return (
    <ScrollView
      style={styles.screen}
      contentContainerStyle={styles.content}
      refreshControl={
        <RefreshControl
          refreshing={refreshing}
          onRefresh={() => {
            markets.refetch();
            reports.refetch();
            upcoming.refetch();
            reported.refetch();
          }}
          tintColor={colors.textMuted}
        />
      }
    >
      <View style={[styles.header, { paddingTop: insets.top + spacing.sm }]}>
        <View style={styles.flex}>
          <AppText variant="title" accessibilityRole="header">Today</AppText>
          <AppText variant="caption" color={colors.textSecondary}>{todayLabel()}</AppText>
        </View>
        <HeaderActions />
      </View>

      {markets.isPending ? (
        <View style={styles.heroSkeleton}>
          <Skeleton width={120} height={14} />
          <Skeleton width={190} height={44} />
          <Skeleton width="100%" height={168} radius={radius.md} />
        </View>
      ) : hasMarket ? (
        <MarketHero data={markets.data ?? {}} />
      ) : null}

      <BiggestBuys now={now} onOpen={openTrade} style={styles.section} />

      <View style={styles.section}>
        <SectionHeader
          title="Reporting this week"
          actionLabel="Calendar"
          onAction={() => navigation.navigate("MainTabs", { screen: "Earnings" })}
        />
        {upcoming.isPending ? (
          <View style={styles.reportingRow}>
            {[0, 1, 2, 3, 4].map((i) => <Skeleton key={i} width={TILE + 8} height={TILE + 8} radius={tileRadius(TILE) + 4} />)}
          </View>
        ) : nextUp.length === 0 ? (
          <AppText variant="caption" style={styles.padded}>No earnings scheduled in the next 7 days.</AppText>
        ) : (
          <>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.reportingRow}>
              {nextUp.map((e) => (
                <ReportingTile
                  key={`${e.company_id}-${e.fiscal_quarter}`}
                  event={e}
                  today={today}
                  onPress={() => openCompany(e.company_id, e.ticker)}
                />
              ))}
            </ScrollView>
            {anyInsiders ? (
              <View style={styles.legend}>
                <View style={styles.legendRing} />
                <AppText variant="micro">Insiders bought in the 30 days before</AppText>
              </View>
            ) : null}
          </>
        )}
      </View>

      <View style={styles.section}>
        <SectionHeader
          title="New filings"
          actionLabel="See all"
          onAction={() => navigation.navigate("MainTabs", { screen: "Filings" })}
        />
        {reports.isPending ? (
          <SkeletonRows rows={3} />
        ) : (reports.data ?? []).length === 0 ? (
          <AppText variant="caption" style={styles.padded}>New 10-K and 10-Q reports appear here.</AppText>
        ) : (
          (reports.data ?? []).slice(0, HOME_ROWS).map((row, i) => (
            <View key={row.report_id}>
              {i > 0 ? <Divider inset={gutter + 44 + spacing.md} /> : null}
              <ReportFeedCard
                row={row}
                onPress={() => navigation.navigate("FilingReport", { reportId: row.report_id, ticker: row.ticker })}
              />
            </View>
          ))
        )}
      </View>

      {results.length ? (
        <View style={styles.section}>
          <SectionHeader title="Just reported" />
          {results.map((e, i) => (
            <View key={`${e.company_id}-${e.fiscal_year}-${e.fiscal_quarter}`}>
              {i > 0 ? <Divider inset={gutter + 44 + spacing.md} /> : null}
              <EarningsRow event={e} onPress={() => openCompany(e.company_id, e.ticker)} />
            </View>
          ))}
        </View>
      ) : null}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { backgroundColor: colors.background },
  content: { paddingBottom: spacing.xxl },
  flex: { flex: 1 },
  padded: { paddingHorizontal: gutter },
  pressed: { opacity: 0.7 },
  header: { flexDirection: "row", alignItems: "center", paddingHorizontal: gutter, paddingBottom: spacing.lg, gap: spacing.md },
  section: { paddingTop: 36 },
  heroText: { paddingHorizontal: gutter, gap: 2 },
  heroChange: { flexDirection: "row", alignItems: "center", gap: spacing.sm, marginTop: 6 },
  heroRange: { marginLeft: "auto" },
  heroGap: { height: spacing.lg },
  heroSkeleton: { paddingHorizontal: gutter, gap: spacing.md },
  marketTabs: { flexDirection: "row", gap: spacing.sm, paddingHorizontal: gutter, marginTop: spacing.xs },
  marketTab: { flex: 1, minHeight: 52, borderRadius: radius.md, paddingHorizontal: 12, paddingVertical: 8, justifyContent: "center", gap: 1 },
  marketTabOn: { backgroundColor: colors.surface },
  marketName: { ...fonts.medium, fontSize: 14, color: colors.textMuted, letterSpacing: -0.1 },
  marketNameOn: { ...fonts.semibold, color: colors.text },
  reportingRow: { flexDirection: "row", gap: 14, paddingHorizontal: gutter },
  reporting: { width: TILE + 8, alignItems: "center", gap: 2 },
  ring: { padding: 2, borderWidth: 2, borderColor: "transparent", marginBottom: 4 },
  ringOn: { borderColor: colors.buy },
  reportingTicker: { ...fonts.semibold, fontSize: 13, color: colors.text, letterSpacing: -0.1 },
  legend: { flexDirection: "row", alignItems: "center", gap: 6, paddingHorizontal: gutter, marginTop: spacing.md },
  legendRing: { width: 10, height: 10, borderRadius: 4, borderWidth: 2, borderColor: colors.buy },
});
