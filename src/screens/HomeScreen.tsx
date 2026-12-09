import { Ionicons } from "@expo/vector-icons";
import { useNavigation } from "@react-navigation/native";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Image, StyleSheet, View } from "react-native";
import Animated, { FadeInDown } from "react-native-reanimated";
import { AppText } from "../components/AppText";
import { useTabBarSpace } from "../components/Frosted";
import { BiggestBuys } from "../components/BiggestBuys";
import { BrandRefreshView, useBrandRefresh } from "../components/BrandRefresh";
import { brandMark } from "../components/BrandMark";
import { EarningsRow } from "../components/EarningsRow";
import { FirstRunSheet } from "../components/FirstRunSheet";
import { HeaderActions } from "../components/HeaderActions";
import { MarketLine } from "../components/MarketLine";
import { MoodGlow } from "../components/MoodGlow";
import { NotableTag, RareEdge } from "../components/Notable";
import { FadeScroll, SnapItem } from "../components/FadeScroll";
import { FilingRow } from "../components/FilingLead";
import { SinceStrip } from "../components/SinceStrip";
import { ReportRowsSkeleton, TileShelfSkeleton } from "../components/Skeletons";
import { ErrorState } from "../components/StateViews";
import { StockRow } from "../components/StockRow";
import { TickerSearchModal } from "../components/TickerSearchModal";
import { LiveFigures } from "../components/LiveFigures";
import { TickerTape, useTapeActive } from "../components/TickerTape";
import { Touchable } from "../components/Touchable";
import { amountText } from "../components/TradeCard";
import { BrandBar, ChangeText, RowDivider, SectionHeader, SkeletonRows, TickerAvatar, UpdatedLine } from "../components/ui";
import { useEarningsCalendar, useWatchlistExtras } from "../hooks/useEarnings";
import { useFirstRunOffered } from "../hooks/useDiscover";
import { useOpenInsider } from "../hooks/useInsider";
import { useInsiderFeed } from "../hooks/useInsiderFeed";
import { useLastVisit } from "../hooks/useLastVisit";
import { useNow } from "../hooks/useNow";
import { useMarketHistory, useSparklines } from "../hooks/usePrices";
import { useReportFeed } from "../hooks/useReports";
import { LivePricesProvider } from "../hooks/useLivePrices";
import { useQuotes } from "../hooks/useQuotes";
import { useTape } from "../hooks/useTape";
import { withQuotes } from "../lib/quoted";
import { useWatchlist, useWatchlistTrades } from "../hooks/useWatchlist";
import type { BigBuy, FeedItem, WatchlistItem } from "../lib/api";
import { shouldOfferFirstRun } from "../lib/discover";
import { type EarningsEvent, formatEps, HOUR_LABEL, localDay, pickReported, pickUpcoming, reportDayLabel } from "../lib/earnings";
import { type SinceItem, sinceLastVisit } from "../lib/lastVisit";
import { marketMood } from "../lib/mood";
import { clusterBuyIds, notableRow } from "../lib/notable";
import { type TapeItem, tapeSummary } from "../lib/tape";
import { applyWatchOrder } from "../lib/watchOrder";
import { useOwnerId } from "../store/authStore";
import { useWatchOrderStore } from "../store/watchOrderStore";
import { useWelcomeStore } from "../store/welcomeStore";
import { errorMessage } from "../lib/errors";
import { formatCompactCurrency, formatPrice, prettifyName } from "../lib/format";
import { shortCompany, shortOwner } from "../lib/headline";
import { describeTrade, shortRole } from "../lib/signal";
import { dayChange, type Sparkline as SparkData } from "../lib/prices";
import { blockGap, card, avatarGap, avatarSize, colors, fonts, gutter, motion, rowPad, sectionGap, spacing, themed, lift, typeScale } from "../theme";

const ROWS = 3;
/** Watched companies and upcoming reports shown on Home; the rest are one tap away. */
const WATCHED = 5;
const UPCOMING = 8;
const NOTABLE = 8;

/** "CEO · sold", "Director · bought": the tile's last line says the trade in a word, so colour is never the only cue. */
export function tileDid(role: string | null, story: { tone: string; tag: string; routine: boolean }): string {
  const did = story.routine ? story.tag.toLowerCase() : story.tone === "buy" ? "bought" : story.tone === "sell" ? "sold" : story.tag.toLowerCase();
  return role ? `${role} \u00b7 ${did}` : did.charAt(0).toUpperCase() + did.slice(1);
}

/**
 * One of the latest insider trades on Home's shelf, by the row rules: who and
 * what ("PKG", "CEO · sold"), how much (the amount, its one colour), and the
 * person in a small muted line. A rare trade says so in one grey word.
 */
function TradeTile({ item, clusterIds, onPress }: { item: FeedItem; /** Rows in a cluster buy among the feed loaded (`clusterBuyIds`). */ clusterIds: ReadonlySet<string>; onPress: () => void }) {
  const story = describeTrade(item);
  const role = shortRole(item.owner_title);
  const tone = story.routine ? colors.text : story.tone === "buy" ? colors.buy : story.tone === "sell" ? colors.sell : colors.text;
  // The same rule as the Insiders feed: a $10M+ purchase, or one of three insiders buying $1M+ within 10 days.
  const notable = notableRow(item, clusterIds);
  return (
    <Touchable
      haptic="tick"
      onPress={onPress}
      style={styles.tile}
      scale={0.97}
      accessibilityRole="button"
      accessibilityLabel={`${item.company?.ticker}: ${prettifyName(item.reporting_owner_name)}${role ? `, ${role}` : ""}. ${story.headline}${notable ? `. ${notable.reason}` : ""}`}
      testID={`home-trade-${item.company?.ticker}`}
    >
      {notable ? <RareEdge id={`tile-${item.id}`} inset={0} vertical={0} corner={card.radius} /> : null}
      <View style={styles.tileTop}>
        <TickerAvatar ticker={item.company?.ticker} logoUrl={item.company?.logo_url} size={26} />
        <AppText variant="figure" style={styles.tileTicker} numberOfLines={1}>{item.company?.ticker}</AppText>
      </View>
      {notable ? <View style={styles.tileTag}><NotableTag notable={notable} /></View> : null}
      <AppText variant="heading" color={tone} numberOfLines={1} adjustsFontSizeToFit style={styles.tileAmount}>
        {amountText(item, story)}
      </AppText>
      <AppText variant="micro" color={colors.textSecondary} numberOfLines={1}>{tileDid(role, story)}</AppText>
      <AppText variant="micro" numberOfLines={1}>{shortOwner(prettifyName(item.reporting_owner_name))}</AppText>
    </Touchable>
  );
}

/** A company reporting soon on Home's shelf: logo and ticker, the day in the serif, when and how big, the estimate, and insiders who bought before it. */
function ReportingTile({ event, today, onPress }: { event: EarningsEvent; today: string; onPress: () => void }) {
  const day = reportDayLabel(event.report_date, today);
  const hour = event.hour ? HOUR_LABEL[event.hour] : null;
  const buys = event.insider_buys_30d;
  return (
    <Touchable
      haptic="tick"
      onPress={onPress}
      style={[styles.tile, styles.tileWide]}
      scale={0.97}
      accessibilityRole="button"
      accessibilityLabel={`${event.ticker}, ${event.company_name}. Reports ${day.long}${hour ? `, ${hour.toLowerCase()}` : ""}. EPS estimate ${formatEps(event.eps_estimate)}.${
        buys > 0 ? ` Insiders bought ${buys} time${buys === 1 ? "" : "s"} in the 30 days before.` : ""
      }`}
      testID={`home-reporting-${event.ticker}`}
    >
      <View style={styles.tileTop}>
        <TickerAvatar ticker={event.ticker} logoUrl={event.logo_url} size={26} />
        <AppText variant="figure" style={styles.tileTicker} numberOfLines={1}>{event.ticker}</AppText>
      </View>
      <AppText variant="heading" numberOfLines={1} adjustsFontSizeToFit style={styles.tileAmount}>{day.short}</AppText>
      <AppText variant="micro" color={colors.textSecondary} numberOfLines={1}>
        {[hour, event.market_cap ? formatCompactCurrency(event.market_cap) : null].filter(Boolean).join(" \u00b7 ") || shortCompany(event.company_name, event.ticker)}
      </AppText>
      <AppText variant="micro" numberOfLines={1}>EPS est. {formatEps(event.eps_estimate)}</AppText>
      {buys > 0 ? (
        // Green, as it is insiders buying; the words say it, so no dot beside them.
        <AppText style={[styles.insiderText, styles.tileInsiders]} numberOfLines={1}>{buys} insider buy{buys === 1 ? "" : "s"}</AppText>
      ) : null}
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
        <LiveFigures ticker={company.ticker} closes={closes} />
      ) : undefined}
      onPress={onPress}
      testID={`home-watch-${company.ticker}`}
    />
  );
}

/** Home: the story of the day, a shelf of notable trades, then your watchlist, who reports next, and new filings. */
export function HomeScreen() {
  // On an iPhone the tab bar is frosted and the list runs on under it: its end clears the bar.
  const barSpace = useTabBarSpace();
  const navigation = useNavigation();
  const now = useNow();
  const [addOpen, setAddOpen] = useState(false);
  const markets = useMarketHistory(30);
  const reports = useReportFeed();
  const upcoming = useEarningsCalendar(0, 7);
  const reported = useEarningsCalendar(-4, 0);
  const watchlist = useWatchlist();
  const feed = useInsiderFeed("key");
  // The list in the order arranged on this phone (pins first), as on the Watchlist tab.
  const userId = useOwnerId();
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
  // The mood behind the top of the page: the day's move of the indexes the tape already carries.
  // Closes from an older session ("Close of Oct 28") say nothing about today, so they read as neutral.
  const mood = useMemo(
    () => marketMood(tape.items.filter((i) => i.kind === "index").map((i) => i.change), { stale: !!tape.tag?.startsWith("Close of") }),
    [tape.items, tape.tag],
  );
  const tapeLabel = useMemo(() => tapeSummary(tape.items, watchedCompanies.map((c) => c.id)), [tape.items, watchedCompanies]);

  // First run with nothing followed: offer three companies, once. Never shown to someone who already follows any.
  const { offered, markOffered } = useFirstRunOffered();
  const watchingCount = watchlist.data?.length ?? 0;
  const [firstRunOpen, setFirstRunOpen] = useState(false);
  // It waits its turn: not while the welcome covers the app, and not while another screen (a sign-up form) is in front.
  const welcomeOpen = useWelcomeStore((st) => st.visible);
  const inFront = tapeActive && !welcomeOpen;
  useEffect(() => {
    if (shouldOfferFirstRun({ watchlistLoaded: watchlist.isSuccess, watching: watchingCount, offered })) {
      if (inFront) setFirstRunOpen(true);
    } else if (watchlist.isSuccess && watchingCount > 0 && offered === false && !firstRunOpen) markOffered();
  }, [watchlist.isSuccess, watchingCount, offered, markOffered, firstRunOpen, inFront]);

  // What is new at the watched companies since the last visit (the same reads the Watchlist tab makes).
  const since = useLastVisit();
  const watchedIds = allWatched.map((w) => w.company!.id);
  const watchTrades = useWatchlistTrades(since !== null ? watchedIds : []);
  const watchExtras = useWatchlistExtras(since !== null ? watchedIds : []);
  const storedWatchSparks = useSparklines(watched.map((w) => w.company!.id));
  const watchQuotes = useQuotes(watched.map((w) => w.company!.ticker));
  const watchSparks = useMemo(
    () => ({ data: withQuotes(storedWatchSparks.data, watched.map((w) => w.company!), watchQuotes, Date.now()) }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [storedWatchSparks.data, watchQuotes, watched.map((w) => w.company!.id).join(",")],
  );
  const today = localDay(0);

  const openCompany = useCallback(
    (companyId: string, ticker?: string) => navigation.navigate("CompanyDetail", { companyId, ticker }),
    [navigation],
  );
  const openInsider = useOpenInsider();
  const openTrade = useCallback((item: BigBuy) => item.company && openCompany(item.company.id, item.company.ticker), [openCompany]);

  const refreshing = reports.isRefetching || upcoming.isRefetching || reported.isRefetching || markets.isRefetching;
  const nextUp = pickUpcoming(upcoming.data ?? [], today, UPCOMING);
  const results = pickReported(reported.data ?? [], ROWS);
  const notable = feed.items.filter((t) => t.company).slice(0, NOTABLE);
  const clusterIds = useMemo(() => clusterBuyIds(feed.items), [feed.items]);
  const dateline = new Date(now).toLocaleDateString("en-US", { weekday: "short", day: "numeric", month: "short" }).replace(",", "");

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

  const pull = useBrandRefresh(refreshing, refreshAll);

  return (
    <BrandRefreshView refresh={pull}>
    <Animated.ScrollView style={styles.screen} contentContainerStyle={[styles.content, barSpace ? { paddingBottom: spacing.xxl + barSpace } : null]}
      scrollIndicatorInsets={barSpace ? { bottom: barSpace } : undefined} {...pull.scroll}>
      <MoodGlow mood={mood} active={tapeActive} />
      <BrandBar right={<HeaderActions />} />
      <View style={styles.header}>
        <View style={styles.dateline}>
          <AppText variant="eyebrow" numberOfLines={1} accessibilityRole="header">{dateline}</AppText>
          <MarketLine />
        </View>
      </View>
      <TickerTape
        items={tape.items}
        tag={tape.tag}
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
        <BiggestBuys now={now} onOpen={openTrade} onOpenInsider={openInsider} />
        <UpdatedLine latest={feed.items[0]?.filing_date} kind="insiders" what="Insider trades" now={now} style={styles.updated} />
      </Animated.View>

      {feed.isPending ? (
        <View style={styles.section}>
          <SectionHeader rule={false} title="Latest insider trades" />
          <TileShelfSkeleton />
        </View>
      ) : notable.length ? (
        <Animated.View style={styles.section} entering={FadeInDown.duration(motion.enter).delay(50)}>
          <SectionHeader rule={false} title="Latest insider trades" actionLabel="See all" onAction={() => navigation.navigate("MainTabs", { screen: "Insiders" })} />
          <FadeScroll inset={gutter} contentContainerStyle={styles.shelf}>
            {notable.map((item) => (
              <SnapItem key={item.id} id={item.id}>
                <TradeTile item={item} clusterIds={clusterIds} onPress={() => item.company && openCompany(item.company.id, item.company.ticker)} />
              </SnapItem>
            ))}
          </FadeScroll>
        </Animated.View>
      ) : null}

      <Animated.View style={styles.section} entering={FadeInDown.duration(motion.enter).delay(70)}>
        <SectionHeader rule={false}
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
          <LivePricesProvider tickers={watched.map((w) => w.company!.ticker)} active={tapeActive}>
            {watched.map((item, i) => (
              <View key={item.id}>
                {i > 0 ? <RowDivider /> : null}
                <WatchRow
                  item={item}
                  spark={watchSparks.data?.[item.company!.id]}
                  onPress={() => openCompany(item.company!.id, item.company!.ticker)}
                />
              </View>
            ))}
          </LivePricesProvider>
        )}
      </Animated.View>

      <Animated.View style={styles.section} entering={FadeInDown.duration(motion.enter).delay(140)}>
        <SectionHeader rule={false}
          title="Reporting this week"
          actionLabel="See all"
          onAction={() => navigation.navigate("MainTabs", { screen: "Earnings" })}
        />
        {upcoming.isPending ? (
          <TileShelfSkeleton />
        ) : upcoming.isError && nextUp.length === 0 ? (
          <ErrorState compact message={errorMessage(upcoming.error)} onRetry={() => upcoming.refetch()} />
        ) : nextUp.length === 0 ? (
          <AppText variant="caption" style={styles.padded}>No earnings scheduled in the next 7 days.</AppText>
        ) : (
          <FadeScroll inset={gutter} contentContainerStyle={styles.shelf}>
            {nextUp.map((e) => (
              <SnapItem key={`${e.company_id}-${e.fiscal_quarter}`} id={`${e.company_id}-${e.fiscal_quarter}`}>
                <ReportingTile event={e} today={today} onPress={() => openCompany(e.company_id, e.ticker)} />
              </SnapItem>
            ))}
          </FadeScroll>
        )}
      </Animated.View>

      <Animated.View style={styles.section} entering={FadeInDown.duration(motion.enter).delay(210)}>
        <SectionHeader rule={false}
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
              <FilingRow
                row={row}
                onPress={() => navigation.navigate("FilingReport", { reportId: row.report_id, ticker: row.ticker })}
              />
            </View>
          ))
        )}
      </Animated.View>

      {results.length ? (
        <Animated.View style={styles.section} entering={FadeInDown.duration(motion.enter).delay(280)}>
          <SectionHeader rule={false} title="Just reported" />
          {results.map((e, i) => (
            <View key={`${e.company_id}-${e.fiscal_year}-${e.fiscal_quarter}`}>
              {i > 0 ? <RowDivider /> : null}
              <EarningsRow event={e} onPress={() => openCompany(e.company_id, e.ticker)} />
            </View>
          ))}
        </Animated.View>
      ) : null}

      <View style={styles.foot}>
        <View style={styles.footBrand}>
          <Image source={brandMark()} style={styles.footMark} accessibilityElementsHidden importantForAccessibility="no" />
          <AppText variant="eyebrow" color={colors.textSecondary}>InsiderPulse</AppText>
        </View>
        <AppText variant="micro">From SEC filings and market data. For education and analysis, not investment advice.</AppText>
      </View>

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
    </Animated.ScrollView>
    </BrandRefreshView>
  );
}

const styles = themed(() => StyleSheet.create({
  screen: { backgroundColor: colors.background },
  content: { paddingBottom: spacing.xxl },
  flex: { flex: 1, minWidth: 0, gap: 2 },
  padded: { paddingHorizontal: gutter },
  medium: { ...fonts.medium },
  header: { flexDirection: "row", alignItems: "center", paddingHorizontal: gutter, paddingTop: spacing.md, paddingBottom: spacing.xs },
  dateline: { flex: 1, gap: 3, minWidth: 0 },
  hero: { paddingTop: blockGap },
  updated: { paddingTop: blockGap },
  // Room under the tiles for their shadow (light mode), taken back so the page's rhythm is unchanged.
  shelf: { gap: card.gap, paddingBottom: 28, marginBottom: -28 },
  // Every tile in a shelf is as tall as the tallest (a rare one carries a label line): it fills its slot.
  tile: { width: 154, flexGrow: 1, ...lift("card"), borderRadius: card.radius, padding: card.padding },
  tileTag: { marginTop: 10, marginBottom: -4 },
  tileWide: { width: 176 },
  tileTop: { flexDirection: "row", alignItems: "center", gap: 8 },
  tileTicker: { letterSpacing: 0.3, flex: 1 },
  tileAmount: { ...typeScale.headline, marginTop: 12, marginBottom: 2 },
  tileInsiders: { marginTop: 6 },
  insiderText: { ...typeScale.labelStrong, color: colors.buy },
  section: { paddingTop: sectionGap },
  // The page ends on space, as every section is told from the next: no rule above the foot.
  foot: { marginHorizontal: gutter, marginTop: sectionGap, gap: 6 },
  footBrand: { flexDirection: "row", alignItems: "center", gap: 8 },
  footMark: { width: 18, height: 18 },
  prompt: { flexDirection: "row", alignItems: "center", gap: avatarGap, paddingHorizontal: gutter, paddingVertical: rowPad },
  promptDisc: {
    width: avatarSize,
    height: avatarSize,
    borderRadius: avatarSize / 2,
    backgroundColor: colors.primary,
    alignItems: "center",
    justifyContent: "center",
  },
}));
