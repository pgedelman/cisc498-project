import { Ionicons } from "@expo/vector-icons";
import { useNavigation } from "@react-navigation/native";
import { useCallback, useState } from "react";
import { RefreshControl, ScrollView, StyleSheet, View } from "react-native";
import { AppText } from "../components/AppText";
import { BiggestBuys } from "../components/BiggestBuys";
import { Sparkline } from "../components/Charts";
import { EarningsRow } from "../components/EarningsRow";
import { HeaderActions } from "../components/HeaderActions";
import { ReportFeedCard } from "../components/ReportParts";
import { TickerSearchModal } from "../components/TickerSearchModal";
import { Touchable } from "../components/Touchable";
import { RowDivider, ScreenHeader, SectionHeader, Skeleton, SkeletonRows, TickerAvatar } from "../components/ui";
import { useEarningsCalendar } from "../hooks/useEarnings";
import { useLivePrice } from "../hooks/useLivePrice";
import { useNow } from "../hooks/useNow";
import { useMarketHistory, useSparklines } from "../hooks/usePrices";
import { useReportFeed } from "../hooks/useReports";
import { useWatchlist } from "../hooks/useWatchlist";
import type { BigBuy, WatchlistItem } from "../lib/api";
import { dayHeading, type EarningsEvent, HOUR_LABEL, localDay, pickReported, pickUpcoming } from "../lib/earnings";
import { formatPrice } from "../lib/format";
import { dayChange, type Sparkline as SparkData } from "../lib/prices";
import { colors, display, fonts, gutter, radius, spacing } from "../theme";

const HOME_ROWS = 3;
const TILE_W = 148;
/** Watched companies shown on Home; the rest are one tap away under "See all". */
const HOME_WATCHED = 6;

const MARKETS = [
  { symbol: "SPY", name: "S&P" },
  { symbol: "QQQ", name: "Nasdaq" },
  { symbol: "DIA", name: "Dow" },
] as const;

/** Today's date the way the phone shows it: "Friday, October 31". */
function todayLabel(): string {
  return new Date().toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric" });
}

const signed = (change: number) => `${change >= 0 ? "▲" : "▼"} ${Math.abs(change * 100).toFixed(2)}%`;

/** One index in the market band: name, change today, a 30-day line. Rendered only when there is data. */
function MarketTile({ symbol, name, closes, first }: { symbol: string; name: string; closes: number[]; first: boolean }) {
  const live = useLivePrice(symbol);
  const change = live.changePercent !== null ? live.changePercent / 100 : dayChange(closes);
  const price = live.price ?? (closes.length ? closes[closes.length - 1] : null);
  if (price === null) return null;
  const up = (change ?? 0) >= 0;
  const color = change === null ? colors.textMuted : up ? colors.buy : colors.sell;
  return (
    <View
      style={[styles.market, !first && styles.marketRule]}
      accessibilityLabel={`${name} ${formatPrice(price)}${change !== null ? `, ${up ? "up" : "down"} ${Math.abs(change * 100).toFixed(2)}% today` : ""}`}
    >
      <View style={styles.marketHead}>
        <AppText variant="micro" color={colors.textSecondary} numberOfLines={1} style={styles.flex}>{name}</AppText>
        {closes.length >= 2 ? <Sparkline values={closes} width={34} height={14} color={color} /> : null}
      </View>
      <AppText style={styles.marketPrice} tabular numberOfLines={1} adjustsFontSizeToFit>{formatPrice(price)}</AppText>
      <AppText variant="micro" tabular color={color} style={styles.semibold}>
        {change !== null ? signed(change) : symbol}
      </AppText>
    </View>
  );
}

/** A watched company as a small card: logo and ticker, a month of price, the last close and today's move. */
function WatchTile({ item, spark, onPress }: { item: WatchlistItem; spark?: SparkData; onPress: () => void }) {
  const company = item.company;
  if (!company) return null;
  const closes = spark?.closes ?? [];
  const last = closes.length ? closes[closes.length - 1] : null;
  const change = dayChange(closes);
  const color = change === null ? colors.textMuted : change >= 0 ? colors.buy : colors.sell;
  return (
    <Touchable
      onPress={onPress}
      style={styles.tile}
      accessibilityRole="button"
      accessibilityLabel={`${company.ticker}${last !== null ? `, ${formatPrice(last)}` : ""}${
        change !== null ? `, ${change >= 0 ? "up" : "down"} ${Math.abs(change * 100).toFixed(2)}% today` : ""
      }`}
      testID={`home-watch-${company.ticker}`}
    >
      <View style={styles.tileHead}>
        <TickerAvatar ticker={company.ticker} logoUrl={company.logo_url} size={28} />
        <AppText variant="bodyStrong" numberOfLines={1} style={styles.flex}>{company.ticker}</AppText>
      </View>
      {closes.length >= 2 ? (
        <Sparkline values={closes} width={TILE_W - spacing.md * 2} height={34} fill />
      ) : (
        <View style={styles.tileNoChart} />
      )}
      <View style={styles.tileFoot}>
        <AppText variant="figure" tabular numberOfLines={1}>{last !== null ? formatPrice(last) : "—"}</AppText>
        {change !== null ? (
          <AppText variant="micro" tabular color={color} style={styles.semibold}>
            {change >= 0 ? "+" : "−"}{Math.abs(change * 100).toFixed(2)}%
          </AppText>
        ) : null}
      </View>
    </Touchable>
  );
}

/** A company reporting soon, as a small card. */
function ReportingTile({ event, today, onPress }: { event: EarningsEvent; today: string; onPress: () => void }) {
  const day = dayHeading(event.report_date, today, localDay(1), localDay(-1)).replace(/, .*/, "");
  const hour = event.hour ? HOUR_LABEL[event.hour]?.replace("Before open", "Pre-market") : null;
  return (
    <Touchable
      onPress={onPress}
      style={styles.tile}
      accessibilityRole="button"
      accessibilityLabel={`${event.ticker} reports ${day}${hour ? `, ${hour}` : ""}${event.insider_buys_30d > 0 ? ". Insiders bought in the 30 days before." : ""}`}
    >
      <View style={styles.tileHead}>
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
    </Touchable>
  );
}

/** Home: the market, the week's insider buys, your watchlist, who reports next, and new filings. */
export function HomeScreen() {
  const navigation = useNavigation();
  const now = useNow();
  const [addOpen, setAddOpen] = useState(false);
  const markets = useMarketHistory(30);
  const reports = useReportFeed();
  const upcoming = useEarningsCalendar(0, 7);
  const reported = useEarningsCalendar(-4, 0);
  const watchlist = useWatchlist();
  const watched = (watchlist.data ?? []).filter((w) => w.company);
  const watchSparks = useSparklines(watched.slice(0, HOME_WATCHED).map((w) => w.company!.id));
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
            watchlist.refetch();
          }}
          tintColor={colors.textMuted}
        />
      }
    >
      <ScreenHeader title="Today" subtitle={todayLabel()} right={<HeaderActions />} />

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
          title="Your watchlist"
          actionLabel={watched.length ? "See all" : undefined}
          onAction={watched.length ? () => navigation.navigate("MainTabs", { screen: "Watchlist" }) : undefined}
        />
        {watchlist.isPending ? (
          <View style={styles.tileRow}>
            {[0, 1, 2].map((i) => <Skeleton key={i} width={TILE_W} height={124} radius={20} />)}
          </View>
        ) : watched.length === 0 ? (
          <Touchable
            onPress={() => setAddOpen(true)}
            style={styles.prompt}
            haptic="tick"
            accessibilityRole="button"
            accessibilityLabel="Start your watchlist. Add a stock to follow its insiders, earnings and filings."
            testID="home-watch-start"
          >
            <View style={styles.promptDisc}>
              <Ionicons name="add" size={22} color={colors.onPrimary} />
            </View>
            <View style={styles.flex}>
              <AppText variant="bodyStrong">Start your watchlist</AppText>
              <AppText variant="caption" color={colors.textSecondary}>
                Follow a stock to see its insiders, earnings and filings here.
              </AppText>
            </View>
          </Touchable>
        ) : (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.tileRow}>
            {watched.slice(0, HOME_WATCHED).map((item) => (
              <WatchTile
                key={item.id}
                item={item}
                spark={watchSparks.data?.[item.company!.id]}
                onPress={() => openCompany(item.company!.id, item.company!.ticker)}
              />
            ))}
          </ScrollView>
        )}
      </View>

      <View style={styles.section}>
        <SectionHeader
          title="Reporting this week"
          actionLabel="Calendar"
          onAction={() => navigation.navigate("MainTabs", { screen: "Earnings" })}
        />
        {upcoming.isPending ? (
          <View style={styles.tileRow}>
            {[0, 1, 2].map((i) => <Skeleton key={i} width={TILE_W} height={124} radius={20} />)}
          </View>
        ) : nextUp.length === 0 ? (
          <AppText variant="caption" style={styles.padded}>No earnings scheduled in the next 7 days.</AppText>
        ) : (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.tileRow}>
            {nextUp.map((e) => (
              <ReportingTile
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
              {i > 0 ? <RowDivider /> : null}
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
              {i > 0 ? <RowDivider /> : null}
              <EarningsRow event={e} onPress={() => openCompany(e.company_id, e.ticker)} />
            </View>
          ))}
        </View>
      ) : null}

      <TickerSearchModal visible={addOpen} onClose={() => setAddOpen(false)} />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { backgroundColor: colors.background },
  content: { paddingBottom: spacing.xxl },
  flex: { flex: 1, minWidth: 0 },
  padded: { paddingHorizontal: gutter },
  semibold: { ...fonts.semibold },
  section: { paddingTop: 28 },
  markets: {
    flexDirection: "row",
    marginHorizontal: gutter,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderColor: colors.borderStrong,
  },
  market: { flex: 1, paddingVertical: 12, paddingRight: 10, gap: 1, minWidth: 0 },
  marketRule: { paddingLeft: 12, borderLeftWidth: StyleSheet.hairlineWidth, borderLeftColor: colors.borderStrong },
  marketHead: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 4 },
  marketPrice: { ...display.semibold, fontSize: 15, lineHeight: 21, color: colors.text, letterSpacing: -0.3 },
  tileRow: { flexDirection: "row", gap: 10, paddingHorizontal: gutter },
  tile: { width: TILE_W, gap: 2, padding: spacing.md, borderRadius: 20, backgroundColor: colors.surface },
  tileHead: { flexDirection: "row", alignItems: "center", gap: spacing.sm, marginBottom: spacing.sm },
  tileNoChart: { height: 34 },
  tileFoot: { flexDirection: "row", alignItems: "baseline", justifyContent: "space-between", gap: 4, marginTop: spacing.sm },
  reportingDay: { ...display.heavy, fontSize: 17, lineHeight: 23, color: colors.text },
  insiderRow: { flexDirection: "row", alignItems: "center", gap: 5, marginTop: 6 },
  insiderDot: { width: 6, height: 6, borderRadius: 3, backgroundColor: colors.buy },
  insiderText: { ...fonts.semibold, fontSize: 11.5, color: colors.buy },
  prompt: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
    marginHorizontal: gutter,
    padding: spacing.lg,
    borderRadius: radius.lg,
    backgroundColor: colors.surface,
  },
  promptDisc: { width: 40, height: 40, borderRadius: 20, backgroundColor: colors.primary, alignItems: "center", justifyContent: "center" },
});
