import { Ionicons } from "@expo/vector-icons";
import { useNavigation } from "@react-navigation/native";
import { useCallback } from "react";
import { Pressable, RefreshControl, ScrollView, StyleSheet, View } from "react-native";
import { AppText } from "../components/AppText";
import { BiggestBuys } from "../components/BiggestBuys";
import { Sparkline } from "../components/Charts";
import { EarningsRow } from "../components/EarningsRow";
import { HeaderActions } from "../components/HeaderActions";
import { ReportFeedCard } from "../components/ReportParts";
import { Divider, ScreenHeader, SectionHeader, Skeleton, SkeletonRows, TickerAvatar } from "../components/ui";
import { useEarningsCalendar } from "../hooks/useEarnings";
import { useLivePrice } from "../hooks/useLivePrice";
import { useNow } from "../hooks/useNow";
import { useMarketHistory } from "../hooks/usePrices";
import { useReportFeed } from "../hooks/useReports";
import type { BigBuy } from "../lib/api";
import { dayHeading, type EarningsEvent, HOUR_LABEL, localDay, pickReported, pickUpcoming } from "../lib/earnings";
import { formatPrice } from "../lib/format";
import { dayChange } from "../lib/prices";
import { colors, fonts, gutter, radius, spacing } from "../theme";

const HOME_ROWS = 3;

const MARKETS = [
  { symbol: "SPY", name: "S&P 500" },
  { symbol: "QQQ", name: "Nasdaq 100" },
  { symbol: "DIA", name: "Dow" },
] as const;

/** One index card: name, live ETF price and day change, 30-day sparkline. */
function MarketCard({ symbol, name, closes }: { symbol: string; name: string; closes: number[] }) {
  const live = useLivePrice(symbol);
  const change = live.changePercent !== null ? live.changePercent / 100 : dayChange(closes);
  const price = live.price ?? (closes.length ? closes[closes.length - 1] : null);
  const up = (change ?? 0) >= 0;
  return (
    <View style={styles.market} accessibilityLabel={`${name}: ${price !== null ? formatPrice(price) : "no price"}`}>
      <AppText variant="caption" color={colors.text} style={styles.marketName}>{name}</AppText>
      {closes.length >= 2 ? <Sparkline values={closes} width={92} height={30} /> : <View style={styles.marketChartEmpty} />}
      <AppText variant="bodyStrong" tabular numberOfLines={1}>{price !== null ? formatPrice(price) : "—"}</AppText>
      <AppText variant="micro" tabular color={change === null ? colors.textMuted : up ? colors.buy : colors.sell}>
        {change !== null ? `${up ? "+" : "−"}${Math.abs(change * 100).toFixed(2)}%` : symbol}
      </AppText>
    </View>
  );
}

/** A company reporting soon, as a small logo card. */
function ReportingCard({ event, today, onPress }: { event: EarningsEvent; today: string; onPress: () => void }) {
  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [styles.reporting, pressed && styles.pressed]}
      accessibilityRole="button"
      accessibilityLabel={`${event.ticker} reports ${dayHeading(event.report_date, today, localDay(1), localDay(-1))}`}
    >
      <TickerAvatar ticker={event.ticker} logoUrl={event.logo_url} size={40} />
      <AppText variant="bodyStrong" numberOfLines={1}>{event.ticker}</AppText>
      <AppText variant="micro" numberOfLines={1}>
        {dayHeading(event.report_date, today, localDay(1), localDay(-1)).replace(/, .*/, "")}
      </AppText>
      <View style={styles.reportingHour}>
        <Ionicons name={event.hour === "bmo" ? "sunny-outline" : event.hour === "amc" ? "moon-outline" : "time-outline"} size={11} color={colors.textMuted} />
        <AppText variant="micro">{event.hour ? HOUR_LABEL[event.hour]?.replace("Before open", "Pre").replace("After close", "Post") : "TBD"}</AppText>
      </View>
      {event.insider_buys_30d > 0 ? <View style={styles.insiderDot} accessibilityLabel="Insiders bought before" /> : null}
    </Pressable>
  );
}

/** The three pillars on one page: the market, what insiders did, filings, and who reports next. */
export function HomeScreen() {
  const navigation = useNavigation();
  const now = useNow();
  const markets = useMarketHistory(30);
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
  const nextUp = pickUpcoming(upcoming.data ?? [], today, 12);
  const results = pickReported(reported.data ?? [], HOME_ROWS);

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
      <ScreenHeader title="Home" right={<HeaderActions />} />

      <View style={styles.markets}>
        {MARKETS.map((m) => <MarketCard key={m.symbol} symbol={m.symbol} name={m.name} closes={markets.data?.[m.symbol] ?? []} />)}
      </View>

      <View style={styles.section}>
        <BiggestBuys now={now} onOpen={openTrade} />
      </View>

      <View style={styles.section}>
        <SectionHeader
          title="Reporting this week"
          actionLabel="Calendar"
          onAction={() => navigation.navigate("MainTabs", { screen: "Earnings" })}
        />
        {upcoming.isPending ? (
          <View style={styles.reportingRow}>
            {[0, 1, 2, 3].map((i) => <Skeleton key={i} width={92} height={128} radius={radius.lg} />)}
          </View>
        ) : nextUp.length === 0 ? (
          <AppText variant="caption" style={styles.padded}>No earnings scheduled in the next 7 days.</AppText>
        ) : (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.reportingRow}>
            {nextUp.map((e) => (
              <ReportingCard
                key={`${e.company_id}-${e.fiscal_quarter}`}
                event={e}
                today={today}
                onPress={() => openCompany(e.company_id, e.ticker)}
              />
            ))}
          </ScrollView>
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
              {i > 0 ? <Divider inset={gutter + 42 + spacing.md} /> : null}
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
              {i > 0 ? <Divider inset={gutter + 42 + spacing.md} /> : null}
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
  padded: { paddingHorizontal: gutter },
  pressed: { opacity: 0.75 },
  section: { paddingTop: spacing.xl },
  markets: { flexDirection: "row", gap: spacing.sm, paddingHorizontal: gutter },
  market: { flex: 1, backgroundColor: colors.surface, borderRadius: radius.lg, padding: spacing.md, gap: 4 },
  marketName: { fontFamily: fonts.semibold },
  marketChartEmpty: { height: 30 },
  reportingRow: { flexDirection: "row", gap: spacing.sm, paddingHorizontal: gutter },
  reporting: {
    width: 92,
    alignItems: "center",
    gap: 3,
    paddingVertical: spacing.md,
    borderRadius: radius.lg,
    backgroundColor: colors.surface,
  },
  reportingHour: { flexDirection: "row", alignItems: "center", gap: 3 },
  insiderDot: { position: "absolute", top: 8, right: 8, width: 8, height: 8, borderRadius: 4, backgroundColor: colors.buy },
});
