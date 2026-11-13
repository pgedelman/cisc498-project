import { Ionicons } from "@expo/vector-icons";
import { useNavigation } from "@react-navigation/native";
import { useCallback, useEffect, useMemo, useState } from "react";
import { RefreshControl, ScrollView, StyleSheet, View } from "react-native";
import Animated, { FadeInDown } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { AppText } from "../components/AppText";
import { BiggestBuys } from "../components/BiggestBuys";
import { EarningsRow } from "../components/EarningsRow";
import { FirstRunSheet } from "../components/FirstRunSheet";
import { HeaderActions } from "../components/HeaderActions";
import { ReportFeedCard } from "../components/ReportParts";
import { SinceStrip } from "../components/SinceStrip";
import { ReportRowsSkeleton, TileShelfSkeleton } from "../components/Skeletons";
import { ErrorState } from "../components/StateViews";
import { StockRow } from "../components/StockRow";
import { TickerSearchModal } from "../components/TickerSearchModal";
import { TickerTape, useTapeActive } from "../components/TickerTape";
import { Touchable } from "../components/Touchable";
import { amountText } from "../components/TradeCard";
import { changeLabel, ChangeText, RowDivider, SectionHeader, SkeletonRows, TickerAvatar, UpdatedLine } from "../components/ui";
import { useEarningsCalendar, useWatchlistExtras } from "../hooks/useEarnings";
import { useFirstRunOffered } from "../hooks/useDiscover";
import { useInsiderFeed } from "../hooks/useInsiderFeed";
import { useLastVisit } from "../hooks/useLastVisit";
import { useLivePrice } from "../hooks/useLivePrice";
import { useNow } from "../hooks/useNow";
import { useMarketHistory, useSparklines } from "../hooks/usePrices";
import { useReportFeed } from "../hooks/useReports";
import { useTape } from "../hooks/useTape";
import { useWatchlist, useWatchlistTrades } from "../hooks/useWatchlist";
import type { BigBuy, FeedItem, WatchlistItem } from "../lib/api";
import { shouldOfferFirstRun } from "../lib/discover";
import { localDay, pickReported, pickUpcoming } from "../lib/earnings";
import { type SinceItem, sinceLastVisit } from "../lib/lastVisit";
import { TAPE_INDEXES, type TapeItem, tapeSummary } from "../lib/tape";
import { applyWatchOrder } from "../lib/watchOrder";
import { useAuthStore } from "../store/authStore";
import { useWatchOrderStore } from "../store/watchOrderStore";
import { errorMessage } from "../lib/errors";
import { formatPrice, prettifyName } from "../lib/format";
import { shortOwner } from "../lib/headline";
import { describeTrade, shortRole } from "../lib/signal";
import { dayChange, type Sparkline as SparkData } from "../lib/prices";
import { avatarGap, avatarSize, colors, fonts, gutter, motion, sectionGap, spacing, themed } from "../theme";

const ROWS = 3;
/** Watched companies and upcoming reports shown on Home; the rest are one tap away. */
const WATCHED = 5;
const UPCOMING = 4;
const NOTABLE = 8;

/** Today's move of one index, read from its tracking fund (SPY, QQQ, DIA). Null until there is data. */
function useMarketMove(symbol: string, closes: number[]) {
  const live = useLivePrice(symbol);
  const change = live.changePercent !== null ? live.changePercent / 100 : dayChange(closes);
  const price = live.price ?? (closes.length ? closes[closes.length - 1] : null);
  return { change, price };
}

/** One index and its move, in the small-caps mono line: "S&P −0.54%". */
function Market({ symbol, name, closes }: { symbol: string; name: string; closes: number[] }) {
  const { change, price } = useMarketMove(symbol, closes);
  if (change === null) return null;
  return (
    <AppText
      variant="eyebrow"
      tabular
      numberOfLines={1}
      accessibilityLabel={`${name} ${change >= 0 ? "up" : "down"} ${Math.abs(change * 100).toFixed(2)}% today${
        price !== null ? `. ${symbol} ${formatPrice(price)}` : ""
      }`}
    >
      {name}{" "}
      <AppText variant="eyebrow" tabular color={change >= 0 ? colors.buy : colors.sell}>
        {changeLabel(change)}
      </AppText>
    </AppText>
  );
}

/** A notable trade on Home's shelf: ticker, the amount in the serif, who. */
function TradeTile({ item, onPress }: { item: FeedItem; onPress: () => void }) {
  const story = describeTrade(item);
  const role = shortRole(item.owner_title);
  const tone = story.routine ? colors.text : story.tone === "buy" ? colors.buy : story.tone === "sell" ? colors.sell : colors.text;
  return (
    <Touchable
      onPress={onPress}
      style={styles.tile}
      scale={0.97}
      accessibilityRole="button"
      accessibilityLabel={`${item.company?.ticker}: ${prettifyName(item.reporting_owner_name)}${role ? `, ${role}` : ""}. ${story.headline}`}
      testID={`home-trade-${item.company?.ticker}`}
    >
      <View style={styles.tileTop}>
        <TickerAvatar ticker={item.company?.ticker} logoUrl={item.company?.logo_url} size={26} />
        <AppText variant="figure" style={styles.tileTicker} numberOfLines={1}>{item.company?.ticker}</AppText>
      </View>
      <AppText variant="heading" color={tone} numberOfLines={1} adjustsFontSizeToFit style={styles.tileAmount}>
        {amountText(item, story)}
      </AppText>
      <AppText variant="micro" color={colors.textSecondary} numberOfLines={1}>{shortOwner(prettifyName(item.reporting_owner_name))}</AppText>
      <AppText variant="micro" numberOfLines={1}>{role ?? story.action}</AppText>
    </Touchable>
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

/** Home: the story of the day, a shelf of notable trades, then your watchlist, who reports next, and new filings. */
export function HomeScreen() {
  const navigation = useNavigation();
  const now = useNow();
  const [addOpen, setAddOpen] = useState(false);
  const markets = useMarketHistory(30);
  const reports = useReportFeed();
  const upcoming = useEarningsCalendar(0, 7);
  const reported = useEarningsCalendar(-4, 0);
  const watchlist = useWatchlist();
  const feed = useInsiderFeed("key");
  const insets = useSafeAreaInsets();
  // The list in the order arranged on this phone (pins first), as on the Watchlist tab.
  const userId = useAuthStore((st) => st.user?.id);
  const order = useWatchOrderStore((st) => st.prefs);
  const loadOrder = useWatchOrderStore((st) => st.load);
  useEffect(() => {
    if (userId) loadOrder(userId);
  }, [userId, loadOrder]);
  const allWatched = useMemo(
    () => applyWatchOrder((watchlist.data ?? []).filter((w) => w.company), (w) => w.company?.id, order),
    [watchlist.data, order],
  );
  const watched = allWatched.slice(0, WATCHED);
  const watchedCompanies = useMemo(() => allWatched.map((w) => w.company!), [allWatched]);
  const tapeActive = useTapeActive();
  const tape = useTape({ watched: watchedCompanies, watchedPending: watchlist.isPending && watchlist.fetchStatus !== "paused", active: tapeActive, now });
  const tapeLabel = useMemo(() => tapeSummary(tape.items, watchedCompanies.map((c) => c.id)), [tape.items, watchedCompanies]);

  // First run with nothing followed: offer three companies, once. Never shown to someone who already follows any.
  const { offered, markOffered } = useFirstRunOffered();
  const watchingCount = watchlist.data?.length ?? 0;
  const [firstRunOpen, setFirstRunOpen] = useState(false);
  useEffect(() => {
    if (shouldOfferFirstRun({ watchlistLoaded: watchlist.isSuccess, watching: watchingCount, offered })) setFirstRunOpen(true);
    else if (watchlist.isSuccess && watchingCount > 0 && offered === false && !firstRunOpen) markOffered();
  }, [watchlist.isSuccess, watchingCount, offered, markOffered, firstRunOpen]);

  // What is new at the watched companies since the last visit (the same reads the Watchlist tab makes).
  const since = useLastVisit();
  const watchedIds = allWatched.map((w) => w.company!.id);
  const watchTrades = useWatchlistTrades(since !== null ? watchedIds : []);
  const watchExtras = useWatchlistExtras(since !== null ? watchedIds : []);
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
  const notable = feed.items.filter((t) => t.company).slice(0, NOTABLE);
  const dateline = new Date(now).toLocaleDateString("en-US", { weekday: "short", day: "numeric", month: "short" }).replace(",", "");
  const spy = markets.data?.[TAPE_INDEXES[0].symbol]?.closes ?? [];

  const news = useMemo(
    () => sinceLastVisit({
      since,
      companies: allWatched.map((w) => w.company!),
      trades: watchTrades.data ?? [],
      reports: watchExtras.data?.reports ?? {},
      reported: reported.data ?? [],
    }),
    [since, allWatched, watchTrades.data, watchExtras.data, reported.data],
  );
  const openNews = (item: SinceItem) => {
    if (item.kind === "filing" && item.reportId) navigation.navigate("FilingReport", { reportId: item.reportId, ticker: item.ticker });
    else navigation.navigate("CompanyDetail", { companyId: item.companyId, ticker: item.ticker, highlight: item.kind === "earnings" ? "earnings" : undefined });
  };

  const refreshAll = () => {
    markets.refetch();
    reports.refetch();
    upcoming.refetch();
    reported.refetch();
    watchlist.refetch();
    if (feed.isError) feed.refetch();
  };
  const nothingLoaded = upcoming.isError && reports.isError && feed.isError && !upcoming.data && !reports.data && feed.items.length === 0;

  return (
    <ScrollView
      style={styles.screen}
      contentContainerStyle={styles.content}
      refreshControl={
        <RefreshControl
          refreshing={refreshing}
          onRefresh={refreshAll}
          tintColor={colors.textMuted}
        />
      }
    >
      <View style={[styles.header, { paddingTop: insets.top + spacing.md }]}>
        <View style={styles.dateline} accessibilityRole="header">
          <AppText variant="eyebrow" numberOfLines={1}>{dateline}</AppText>
          {spy.length ? (
            <>
              <AppText variant="eyebrow" color={colors.textFaint}>·</AppText>
              <Market symbol={TAPE_INDEXES[0].symbol} name={TAPE_INDEXES[0].name} closes={spy} />
            </>
          ) : null}
        </View>
        <HeaderActions />
      </View>
      <TickerTape
        items={tape.items}
        loading={tape.loading}
        summary={tapeLabel}
        active={tapeActive}
        onOpen={(item: TapeItem) => item.companyId && openCompany(item.companyId, item.label)}
      />

      {nothingLoaded ? (
        // Nothing reached the phone and nothing is saved: say it once, not once per section.
        <ErrorState message={errorMessage(upcoming.error ?? reports.error ?? feed.error)} onRetry={refreshAll} />
      ) : (
      <>
      <SinceStrip items={news} since={since} now={now} onOpen={openNews} />
      <Animated.View style={styles.hero} entering={FadeInDown.duration(motion.enter).delay(0)}>
        <BiggestBuys now={now} onOpen={openTrade} />
        <UpdatedLine latest={feed.items[0]?.filing_date} kind="insiders" what="Insider trades" now={now} style={styles.updated} />
      </Animated.View>

      {feed.isPending ? (
        <View style={styles.section}>
          <SectionHeader title="Notable trades" />
          <TileShelfSkeleton />
        </View>
      ) : notable.length ? (
        <Animated.View style={styles.section} entering={FadeInDown.duration(motion.enter).delay(50)}>
          <SectionHeader title="Notable trades" actionLabel="See all" onAction={() => navigation.navigate("MainTabs", { screen: "Insiders" })} />
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.shelf}>
            {notable.map((item) => (
              <TradeTile key={item.id} item={item} onPress={() => item.company && openCompany(item.company.id, item.company.ticker)} />
            ))}
          </ScrollView>
        </Animated.View>
      ) : null}

      <Animated.View style={styles.section} entering={FadeInDown.duration(motion.enter).delay(70)}>
        <SectionHeader
          title="Watchlist"
          actionLabel={watched.length ? "See all" : undefined}
          onAction={watched.length ? () => navigation.navigate("MainTabs", { screen: "Watchlist" }) : undefined}
        />
        {watchlist.isPending ? (
          <SkeletonRows rows={2} />
        ) : watchlist.isError && watched.length === 0 ? (
          <ErrorState compact message={errorMessage(watchlist.error)} onRetry={() => watchlist.refetch()} />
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

      <Animated.View style={styles.section} entering={FadeInDown.duration(motion.enter).delay(140)}>
        <SectionHeader
          title="Reporting this week"
          actionLabel="Calendar"
          onAction={() => navigation.navigate("MainTabs", { screen: "Earnings" })}
        />
        {upcoming.isPending ? (
          <SkeletonRows rows={3} />
        ) : upcoming.isError && nextUp.length === 0 ? (
          <ErrorState compact message={errorMessage(upcoming.error)} onRetry={() => upcoming.refetch()} />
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

      <Animated.View style={styles.section} entering={FadeInDown.duration(motion.enter).delay(210)}>
        <SectionHeader
          title="New filings"
          actionLabel="See all"
          onAction={() => navigation.navigate("MainTabs", { screen: "Filings" })}
        />
        {reports.isPending ? (
          <ReportRowsSkeleton rows={2} />
        ) : reports.isError && (reports.data ?? []).length === 0 ? (
          <ErrorState compact message={errorMessage(reports.error)} onRetry={() => reports.refetch()} />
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
        <Animated.View style={styles.section} entering={FadeInDown.duration(motion.enter).delay(280)}>
          <SectionHeader title="Just reported" />
          {results.map((e, i) => (
            <View key={`${e.company_id}-${e.fiscal_year}-${e.fiscal_quarter}`}>
              {i > 0 ? <RowDivider /> : null}
              <EarningsRow event={e} onPress={() => openCompany(e.company_id, e.ticker)} />
            </View>
          ))}
        </Animated.View>
      ) : null}

      </>
      )}

      <TickerSearchModal visible={addOpen} onClose={() => setAddOpen(false)} />
      <FirstRunSheet
        visible={firstRunOpen}
        onDone={() => {
          setFirstRunOpen(false);
          markOffered();
        }}
      />
    </ScrollView>
  );
}

const styles = themed(() => StyleSheet.create({
  screen: { backgroundColor: colors.background },
  content: { paddingBottom: spacing.xxl },
  flex: { flex: 1, minWidth: 0, gap: 2 },
  padded: { paddingHorizontal: gutter },
  medium: { ...fonts.medium },
  header: { flexDirection: "row", alignItems: "center", paddingLeft: gutter, paddingRight: gutter - 10, minHeight: 44 },
  dateline: { flex: 1, flexDirection: "row", alignItems: "center", gap: 8, minWidth: 0 },
  hero: { paddingTop: 14 },
  updated: { paddingTop: spacing.lg },
  shelf: { paddingHorizontal: gutter, gap: 10 },
  tile: { width: 150, backgroundColor: colors.surface, borderRadius: 18, padding: 14 },
  tileTop: { flexDirection: "row", alignItems: "center", gap: 8 },
  tileTicker: { fontSize: 13, letterSpacing: 0.5, flex: 1 },
  tileAmount: { fontSize: 30, lineHeight: 36, marginTop: 12, marginBottom: 2 },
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
}));
