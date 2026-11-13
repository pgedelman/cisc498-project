import { Ionicons } from "@expo/vector-icons";
import { useNavigation } from "@react-navigation/native";
import { useCallback, useState } from "react";
import { RefreshControl, ScrollView, StyleSheet, View } from "react-native";
import Animated, { FadeInDown } from "react-native-reanimated";
import { AppText } from "../components/AppText";
import { BiggestBuys } from "../components/BiggestBuys";
import { EarningsRow } from "../components/EarningsRow";
import { HeaderActions } from "../components/HeaderActions";
import { ReportFeedCard } from "../components/ReportParts";
import { StockRow } from "../components/StockRow";
import { TickerSearchModal } from "../components/TickerSearchModal";
import { Touchable } from "../components/Touchable";
import { changeLabel, ChangeText, RowDivider, ScreenHeader, SectionHeader, SkeletonRows } from "../components/ui";
import { useEarningsCalendar } from "../hooks/useEarnings";
import { useLivePrice } from "../hooks/useLivePrice";
import { useNow } from "../hooks/useNow";
import { useMarketHistory, useSparklines } from "../hooks/usePrices";
import { useReportFeed } from "../hooks/useReports";
import { useWatchlist } from "../hooks/useWatchlist";
import type { BigBuy, WatchlistItem } from "../lib/api";
import { localDay, pickReported, pickUpcoming } from "../lib/earnings";
import { formatPrice } from "../lib/format";
import { dayChange, type Sparkline as SparkData } from "../lib/prices";
import { avatarGap, avatarSize, colors, fonts, gutter, sectionGap, spacing } from "../theme";

const ROWS = 3;
/** Watched companies and upcoming reports shown on Home; the rest are one tap away. */
const WATCHED = 5;
const UPCOMING = 4;

const MARKETS = [
  { symbol: "SPY", name: "S&P" },
  { symbol: "QQQ", name: "Nasdaq" },
  { symbol: "DIA", name: "Dow" },
] as const;

/**
 * One index in the quiet line under the title: its name and today's move.
 * The move is the tracking fund's (SPY, QQQ, DIA), which is what the label
 * means to a reader. Rendered only when there is data.
 */
function Market({ symbol, name, closes }: { symbol: string; name: string; closes: number[] }) {
  const live = useLivePrice(symbol);
  const change = live.changePercent !== null ? live.changePercent / 100 : dayChange(closes);
  const price = live.price ?? (closes.length ? closes[closes.length - 1] : null);
  if (change === null) return null;
  return (
    <AppText
      variant="caption"
      tabular
      numberOfLines={1}
      accessibilityLabel={`${name} ${change >= 0 ? "up" : "down"} ${Math.abs(change * 100).toFixed(2)}% today${
        price !== null ? `. ${symbol} ${formatPrice(price)}` : ""
      }`}
    >
      {name}{" "}
      <AppText variant="caption" tabular color={change >= 0 ? colors.buy : colors.sell} style={styles.medium}>
        {changeLabel(change)}
      </AppText>
    </AppText>
  );
}

/** A watched company: logo, ticker and name, a month of price, the last close and today's move. */
function WatchRow({ item, spark, onPress }: { item: WatchlistItem; spark?: SparkData; onPress: () => void }) {
  const company = item.company;
  if (!company) return null;
  const closes = spark?.closes ?? [];
  const last = closes.length ? closes[closes.length - 1] : null;
  return (
    <StockRow
      ticker={company.ticker}
      name={company.company_name}
      logoUrl={company.logo_url}
      spark={closes.length >= 2 ? closes : undefined}
      right={last !== null ? (
        <>
          <AppText variant="figure" tabular>{formatPrice(last)}</AppText>
          <ChangeText change={dayChange(closes)} />
        </>
      ) : undefined}
      onPress={onPress}
      testID={`home-watch-${company.ticker}`}
    />
  );
}

/** Home: the week's biggest insider buy, then your watchlist, who reports next, and new filings. */
export function HomeScreen() {
  const navigation = useNavigation();
  const now = useNow();
  const [addOpen, setAddOpen] = useState(false);
  const markets = useMarketHistory(30);
  const reports = useReportFeed();
  const upcoming = useEarningsCalendar(0, 7);
  const reported = useEarningsCalendar(-4, 0);
  const watchlist = useWatchlist();
  const watched = (watchlist.data ?? []).filter((w) => w.company).slice(0, WATCHED);
  const watchSparks = useSparklines(watched.map((w) => w.company!.id));
  const today = localDay(0);

  const openCompany = useCallback(
    (companyId: string, ticker?: string) => navigation.navigate("CompanyDetail", { companyId, ticker }),
    [navigation],
  );
  const openTrade = useCallback((item: BigBuy) => item.company && openCompany(item.company.id, item.company.ticker), [openCompany]);

  const refreshing = reports.isRefetching || upcoming.isRefetching || reported.isRefetching || markets.isRefetching;
  const nextUp = pickUpcoming(upcoming.data ?? [], today, UPCOMING);
  const results = pickReported(reported.data ?? [], ROWS);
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
      <ScreenHeader title="Today" right={<HeaderActions />} />

      {hasMarket ? (
        <View style={styles.markets}>
          {MARKETS.map((m) => <Market key={m.symbol} symbol={m.symbol} name={m.name} closes={markets.data?.[m.symbol] ?? []} />)}
        </View>
      ) : null}

      <Animated.View style={styles.hero} entering={FadeInDown.duration(480).delay(0)}>
        <BiggestBuys now={now} onOpen={openTrade} />
      </Animated.View>

      <Animated.View style={styles.section} entering={FadeInDown.duration(480).delay(70)}>
        <SectionHeader
          title="Watchlist"
          actionLabel={watched.length ? "See all" : undefined}
          onAction={watched.length ? () => navigation.navigate("MainTabs", { screen: "Watchlist" }) : undefined}
        />
        {watchlist.isPending ? (
          <SkeletonRows rows={2} />
        ) : watched.length === 0 ? (
          <Touchable
            onPress={() => setAddOpen(true)}
            style={styles.prompt}
            scale={0.99}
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
              <AppText variant="caption">Follow a stock to see its insiders, earnings and filings here.</AppText>
            </View>
          </Touchable>
        ) : (
          watched.map((item, i) => (
            <View key={item.id}>
              {i > 0 ? <RowDivider /> : null}
              <WatchRow
                item={item}
                spark={watchSparks.data?.[item.company!.id]}
                onPress={() => openCompany(item.company!.id, item.company!.ticker)}
              />
            </View>
          ))
        )}
      </Animated.View>

      <Animated.View style={styles.section} entering={FadeInDown.duration(480).delay(140)}>
        <SectionHeader
          title="Reporting this week"
          actionLabel="Calendar"
          onAction={() => navigation.navigate("MainTabs", { screen: "Earnings" })}
        />
        {upcoming.isPending ? (
          <SkeletonRows rows={3} />
        ) : nextUp.length === 0 ? (
          <AppText variant="caption" style={styles.padded}>No earnings scheduled in the next 7 days.</AppText>
        ) : (
          nextUp.map((e, i) => (
            <View key={`${e.company_id}-${e.fiscal_quarter}`}>
              {i > 0 ? <RowDivider /> : null}
              <EarningsRow event={e} onPress={() => openCompany(e.company_id, e.ticker)} />
            </View>
          ))
        )}
      </Animated.View>

      <Animated.View style={styles.section} entering={FadeInDown.duration(480).delay(210)}>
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
          (reports.data ?? []).slice(0, ROWS).map((row, i) => (
            <View key={row.report_id}>
              {i > 0 ? <RowDivider /> : null}
              <ReportFeedCard
                row={row}
                onPress={() => navigation.navigate("FilingReport", { reportId: row.report_id, ticker: row.ticker })}
              />
            </View>
          ))
        )}
      </Animated.View>

      {results.length ? (
        <Animated.View style={styles.section} entering={FadeInDown.duration(480).delay(280)}>
          <SectionHeader title="Just reported" />
          {results.map((e, i) => (
            <View key={`${e.company_id}-${e.fiscal_year}-${e.fiscal_quarter}`}>
              {i > 0 ? <RowDivider /> : null}
              <EarningsRow event={e} onPress={() => openCompany(e.company_id, e.ticker)} />
            </View>
          ))}
        </Animated.View>
      ) : null}

      <TickerSearchModal visible={addOpen} onClose={() => setAddOpen(false)} />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { backgroundColor: colors.background },
  content: { paddingBottom: spacing.xxl },
  flex: { flex: 1, minWidth: 0, gap: 2 },
  padded: { paddingHorizontal: gutter },
  medium: { ...fonts.medium },
  markets: { flexDirection: "row", flexWrap: "wrap", columnGap: 18, rowGap: 2, paddingHorizontal: gutter },
  hero: { paddingTop: 36 },
  section: { paddingTop: sectionGap },
  prompt: { flexDirection: "row", alignItems: "center", gap: avatarGap, paddingHorizontal: gutter, paddingVertical: 14 },
  promptDisc: {
    width: avatarSize,
    height: avatarSize,
    borderRadius: avatarSize / 2,
    backgroundColor: colors.primary,
    alignItems: "center",
    justifyContent: "center",
  },
});
