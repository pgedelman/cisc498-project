import { Ionicons } from "@expo/vector-icons";
import { useNavigation } from "@react-navigation/native";
import { useCallback } from "react";
import { Pressable, RefreshControl, ScrollView, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { AppText } from "../components/AppText";
import { BiggestBuys } from "../components/BiggestBuys";
import { Sparkline } from "../components/Charts";
import { EarningsRow } from "../components/EarningsRow";
import { HeaderActions } from "../components/HeaderActions";
import { ReportFeedCard } from "../components/ReportParts";
import { Divider, SectionHeader, Skeleton, SkeletonRows, TickerAvatar } from "../components/ui";
import { useEarningsCalendar } from "../hooks/useEarnings";
import { useLivePrice } from "../hooks/useLivePrice";
import { useNow } from "../hooks/useNow";
import { useMarketHistory } from "../hooks/usePrices";
import { useReportFeed } from "../hooks/useReports";
import type { BigBuy } from "../lib/api";
import { dayHeading, type EarningsEvent, HOUR_LABEL, localDay, pickReported, pickUpcoming } from "../lib/earnings";
import { formatPrice } from "../lib/format";
import { dayChange } from "../lib/prices";
import { colors, display, fonts, gutter, radius, spacing } from "../theme";

const HOME_ROWS = 3;
const REPORTING_W = 150;

const MARKETS = [
  { symbol: "SPY", name: "S&P" },
  { symbol: "QQQ", name: "Nasdaq" },
  { symbol: "DIA", name: "Dow" },
] as const;

/** Today's date the way the phone shows it: "Friday, October 31". */
function todayLabel(): string {
  return new Date().toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric" });
}

/** One index in the market strip: name, change today, a 30-day line. Rendered only when there is data. */
function MarketTile({ symbol, name, closes, first }: { symbol: string; name: string; closes: number[]; first: boolean }) {
  const live = useLivePrice(symbol);
  const change = live.changePercent !== null ? live.changePercent / 100 : dayChange(closes);
  const price = live.price ?? (closes.length ? closes[closes.length - 1] : null);
  if (price === null) return null;
  const up = (change ?? 0) >= 0;
  const color = change === null ? colors.textMuted : up ? colors.buy : colors.sell;
  return (
    <View
      style={[styles.tile, !first && styles.tileRule]}
      accessibilityLabel={`${name} ${formatPrice(price)}${change !== null ? `, ${up ? "up" : "down"} ${Math.abs(change * 100).toFixed(2)}% today` : ""}`}
    >
      <View style={styles.tileHead}>
        <AppText variant="micro" color={colors.textSecondary} numberOfLines={1} style={styles.flex}>{name}</AppText>
        {closes.length >= 2 ? <Sparkline values={closes} width={34} height={14} color={color} /> : null}
      </View>
      <AppText style={styles.tilePrice} tabular numberOfLines={1} adjustsFontSizeToFit>{formatPrice(price)}</AppText>
      <AppText variant="micro" tabular color={color} style={styles.tileChange}>
        {change !== null ? `${up ? "▲" : "▼"} ${Math.abs(change * 100).toFixed(2)}%` : symbol}
      </AppText>
    </View>
  );
}

/** A company reporting soon, as a small logo card. */
function ReportingCard({ event, today, onPress }: { event: EarningsEvent; today: string; onPress: () => void }) {
  const day = dayHeading(event.report_date, today, localDay(1), localDay(-1)).replace(/, .*/, "");
  const hour = event.hour ? HOUR_LABEL[event.hour]?.replace("Before open", "Pre-market").replace("After close", "After close") : null;
  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [styles.reporting, pressed && styles.pressed]}
      accessibilityRole="button"
      accessibilityLabel={`${event.ticker} reports ${day}${hour ? `, ${hour}` : ""}${event.insider_buys_30d > 0 ? ". Insiders bought in the 30 days before." : ""}`}
    >
      <View style={styles.reportingHead}>
        <TickerAvatar ticker={event.ticker} logoUrl={event.logo_url} size={28} />
        <AppText variant="bodyStrong" numberOfLines={1} style={styles.flex}>{event.ticker}</AppText>
      </View>
      <AppText style={styles.reportingDay} numberOfLines={1}>{day}</AppText>
      <AppText variant="micro" numberOfLines={1} color={colors.textSecondary}>{hour ?? "Time not set"}</AppText>
      {event.insider_buys_30d > 0 ? (
        <View style={styles.insiderRow}>
          <View style={styles.insiderDot} />
          <AppText style={styles.insiderText} numberOfLines={1}>Insiders bought</AppText>
        </View>
      ) : null}
    </Pressable>
  );
}

/** Home: the market, the week's insider buys, who reports next, and new filings. */
export function HomeScreen() {
  const navigation = useNavigation();
  const insets = useSafeAreaInsets();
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
  const hasMarket = MARKETS.some((m) => (markets.data?.[m.symbol]?.length ?? 0) > 0);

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

      {hasMarket ? (
        <View style={styles.markets}>
          {MARKETS.map((m, i) => <MarketTile key={m.symbol} first={i === 0} symbol={m.symbol} name={m.name} closes={markets.data?.[m.symbol] ?? []} />)}
        </View>
      ) : null}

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
            {[0, 1, 2].map((i) => <Skeleton key={i} width={REPORTING_W} height={118} radius={radius.md + 4} />)}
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
              {i > 0 ? <Divider inset={gutter + 40 + spacing.md} /> : null}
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
              {i > 0 ? <Divider inset={gutter + 40 + spacing.md} /> : null}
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
  pressed: { opacity: 0.75 },
  header: { flexDirection: "row", alignItems: "center", paddingHorizontal: gutter, paddingBottom: spacing.md, gap: spacing.md },
  section: { paddingTop: spacing.xl },
  markets: {
    flexDirection: "row",
    marginHorizontal: gutter,
    marginTop: spacing.sm,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderColor: colors.borderStrong,
  },
  tile: { flex: 1, paddingVertical: 10, paddingRight: 10, gap: 1, minWidth: 0 },
  tileRule: { paddingLeft: 10, borderLeftWidth: StyleSheet.hairlineWidth, borderLeftColor: colors.borderStrong },
  tilePrice: { ...display.bold, fontSize: 15, lineHeight: 20, color: colors.text, letterSpacing: -0.3 },
  tileChange: { ...fonts.semibold },
  tileHead: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 4 },
  reportingRow: { flexDirection: "row", gap: spacing.sm, paddingHorizontal: gutter },
  reporting: {
    width: REPORTING_W,
    gap: 2,
    padding: spacing.md,
    borderRadius: radius.md + 4,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  insiderRow: { flexDirection: "row", alignItems: "center", gap: 4, marginTop: 4 },
  insiderDot: { width: 6, height: 6, borderRadius: 3, backgroundColor: colors.buy },
  insiderText: { ...fonts.semibold, fontSize: 11.5, color: colors.buy },
  reportingHead: { flexDirection: "row", alignItems: "center", gap: spacing.sm },
  reportingDay: { ...display.heavy, fontSize: 17, lineHeight: 22, color: colors.text, marginTop: spacing.sm },
});
