import { Ionicons } from "@expo/vector-icons";
import { dayOf, dayWordInline } from "../lib/dates";
import { useNavigation } from "@react-navigation/native";
import { useQuery } from "@tanstack/react-query";
import { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Alert, Platform, Pressable, StyleSheet, View } from "react-native";
import Animated from "react-native-reanimated";
import ReanimatedSwipeable from "react-native-gesture-handler/ReanimatedSwipeable";
import { AppText } from "../components/AppText";
import { useTabBarSpace } from "../components/Frosted";
import { WatchlistExample } from "../components/Examples";
import { BrandRefreshView, useBrandRefresh } from "../components/BrandRefresh";
import { Button } from "../components/Button";
import { HeaderActions } from "../components/HeaderActions";
import { LeadSkeleton, LeadText } from "../components/Lead";
import { ReorderList } from "../components/ReorderList";
import { type Entrance, Rise, useEntrance } from "../components/Rise";
import { ErrorState } from "../components/StateViews";
import { StockRow } from "../components/StockRow";
import { Touchable } from "../components/Touchable";
import { TickerSearchModal } from "../components/TickerSearchModal";
import { useTapeActive } from "../components/TickerTape";
import { AmountText, changeLabel, IconButton, RowDivider, ScreenHeader, SkeletonRows, UpdatedLine } from "../components/ui";
import { DetailHeader, sectionGap } from "../components/DetailSection";
import { WatchPanel, WatchPanelSkeleton } from "../components/WatchPanel";
import { useBound } from "../hooks/useBound";
import { useWatchlistExtras } from "../hooks/useEarnings";
import { useSparklines } from "../hooks/usePrices";
import { LivePricesProvider } from "../hooks/useLivePrices";
import { useQuotes } from "../hooks/useQuotes";
import { withQuotes } from "../lib/quoted";
import { useAddToWatchlist, useRemoveFromWatchlist, useWatchlist, useWatchlistTrades } from "../hooks/useWatchlist";
import {
  earningsSoon,
  fetchLeaderboard,
  type InsiderTransaction,
  type LeaderboardEntry,
  newFiling,
  queryKeys,
  type WatchlistExtras,
  type WatchlistItem,
} from "../lib/api";
import { dayHeading, localDay } from "../lib/earnings";
import { errorMessage, OFFLINE_MESSAGE, waitingForConnection } from "../lib/errors";
import { formatCompactCurrency } from "../lib/format";
import { newest } from "../lib/freshness";
import {
  earningsNote,
  filingNote,
  insiderNote,
  insiderSummary,
  shortCompany,
  watchlistByline,
  watchlistLead,
  type WatchNote,
} from "../lib/headline";
import { dayChange, type Sparkline, tradeMarkers } from "../lib/prices";
import { shortRole } from "../lib/signal";
import { applyWatchOrder, daySummary } from "../lib/watchOrder";
import { useAuthStore, useOwnerId } from "../store/authStore";
import { useWatchOrderStore } from "../store/watchOrderStore";
import { card, colors, fonts, gutter, radius, spacing, themed } from "../theme";

const ACTION_WIDTH = 96;
/** Two months of trading days on each watched company's chart. */
const CHART_POINTS = 42;
/** A filing or an insider trade is news for this long. */
const NEWS_DAYS = 30;

/** What changed for one watched company: its insiders, its next earnings date, its newest report. */
function watchNotes(companyId: string, trades: InsiderTransaction[], extras: WatchlistExtras | undefined, now: number): WatchNote[] {
  const notes: WatchNote[] = [];
  const cutoff = now - NEWS_DAYS * 86_400_000;
  const insiders = insiderSummary(trades.filter((t) => Date.parse(t.filing_date) >= cutoff));
  if (insiders) {
    notes.push(insiderNote({
      kind: insiders.kind,
      people: insiders.people,
      role: shortRole(insiders.title),
      amount: formatCompactCurrency(insiders.total),
      when: dayWordInline(insiders.lastDay, dayOf(now)),
    }));
  }
  const next = extras?.earnings[companyId];
  if (next) {
    const day = dayHeading(next.date, localDay(0), localDay(1), localDay(-1));
    notes.push(earningsNote({ day: /^(Today|Tomorrow|Yesterday)$/.test(day) ? day.toLowerCase() : day, hour: next.hour }));
  }
  const report = extras?.reports[companyId];
  if (report && Date.parse(report.createdAt) >= cutoff) {
    notes.push(filingNote({ when: dayWordInline(report.createdAt.slice(0, 10), dayOf(now)), newRisks: report.newRisks }));
  }
  return notes;
}

/** Long-press alternative to swiping (accessibility, mouse users on web). */
function confirmRemoval(ticker: string, onConfirm: () => void) {
  const message = `Remove ${ticker} from your watchlist?`;
  if (Platform.OS === "web") {
    const confirm = (globalThis as { confirm?: (text: string) => boolean }).confirm;
    if (!confirm || confirm(message)) onConfirm();
    return;
  }
  Alert.alert("Remove stock", message, [
    { text: "Cancel", style: "cancel" },
    { text: "Remove", style: "destructive", onPress: onConfirm },
  ]);
}

function WatchlistRow({
  item,
  extras,
  spark,
  trades,
  pinned,
  onOpen,
  onRemove,
  onTogglePin,
}: {
  pinned: boolean;
  onTogglePin: () => void;
  item: WatchlistItem;
  extras?: WatchlistExtras;
  spark?: Sparkline;
  trades: InsiderTransaction[];
  onOpen: () => void;
  onRemove: () => void;
}) {
  const company = item.company;
  const closes = spark?.closes ?? [];
  const markers = useMemo(() => (spark ? tradeMarkers(spark.days, trades).markers : []), [spark, trades]);
  const notes = company ? watchNotes(company.id, trades, extras, Date.now()) : [];
  return (
    <ReanimatedSwipeable
      friction={2}
      rightThreshold={ACTION_WIDTH / 2}
      overshootRight={false}
      overshootLeft={false}
      leftThreshold={ACTION_WIDTH / 2}
      renderLeftActions={(_progress, _translation, methods) => (
        <Pressable
          style={styles.pinAction}
          onPress={() => {
            methods.close();
            onTogglePin();
          }}
          accessibilityRole="button"
          accessibilityLabel={pinned ? `Unpin ${company?.ticker ?? "stock"}` : `Pin ${company?.ticker ?? "stock"} to the top`}
          testID={`watchlist-pin-${company?.ticker}`}
        >
          <Ionicons name={pinned ? "star-outline" : "star"} size={20} color={colors.onPrimary} />
          <AppText style={styles.deleteText}>{pinned ? "Unpin" : "Pin"}</AppText>
        </Pressable>
      )}
      renderRightActions={(_progress, _translation, methods) => (
        <Pressable
          style={styles.deleteAction}
          onPress={() => {
            methods.close();
            onRemove();
          }}
          accessibilityRole="button"
          accessibilityLabel={`Remove ${company?.ticker ?? "stock"} from watchlist`}
          testID={`watchlist-delete-${company?.ticker}`}
        >
          <Ionicons name="trash-outline" size={20} color={colors.onPrimary} />
          <AppText style={styles.deleteText}>Remove</AppText>
        </Pressable>
      )}
    >
      <WatchPanel
        ticker={company?.ticker ?? "\u2014"}
        name={company?.company_name ?? ""}
        logoUrl={company?.logo_url}
        closes={closes}
        markers={markers}
        window="2 months"
        notes={notes}
        badges={
          <>
            {pinned ? <Ionicons name="star" size={13} color={colors.accent} accessibilityLabel="Pinned to the top" /> : null}
            {item.muted ? <Ionicons name="notifications-off-outline" size={14} color={colors.textMuted} accessibilityLabel="Alerts muted" /> : null}
          </>
        }
        onPress={onOpen}
        onLongPress={() => confirmRemoval(company?.ticker ?? "this stock", onRemove)}
        accessibilityHint="Swipe left or long-press to remove. Swipe right to pin."
        testID={`watchlist-row-${company?.ticker}`}
      />
    </ReanimatedSwipeable>
  );
}

/**
 * An empty watchlist: what the page will do once it has a company on it, the
 * one action, and three companies whose insiders have been buying, each one
 * tap from being followed.
 */
function EmptyWatchlist({ onAdd, onFollow, onOpen }: { onAdd: () => void; onFollow: (companyId: string) => void; onOpen: (row: LeaderboardEntry) => void }) {
  const leaders = useQuery({ queryKey: queryKeys.leaderboard("buying"), queryFn: () => fetchLeaderboard("buying") });
  const ideas = (leaders.data ?? []).slice(0, 3);
  return (
    <View testID="watchlist-empty">
      {/* What a followed company will look like here, faded and labelled; then the one way to start. */}
      <WatchlistExample />
      <View style={styles.lead}>
        <LeadText label="Your list" phrase={[{ text: "Nothing on your list yet." }]}>
          <AppText variant="body" color={colors.textSecondary} style={styles.emptyBody}>
            Add a company and this page follows its price, what its insiders do, when it reports and each new filing.
          </AppText>
          <Button title="Add a stock" icon="add" onPress={onAdd} style={styles.emptyAction} testID="watchlist-empty-add" />
        </LeadText>
      </View>
      {leaders.isPending ? (
        <View style={styles.ideas}>
          <DetailHeader title="Insiders are buying" />
          <SkeletonRows rows={3} />
        </View>
      ) : ideas.length ? (
        <View style={styles.ideas}>
          <DetailHeader title="Insiders are buying" />
          {ideas.map((row, i) => (
            <View key={row.company_id}>
              {i > 0 ? <RowDivider /> : null}
              <View style={styles.idea}>
                <View style={styles.ideaRow}>
                  <StockRow
                    ticker={row.ticker}
                    name={row.company_name}
                    logoUrl={row.logo_url}
                    right={<AmountText text={`+${formatCompactCurrency(row.buy_value)}`} tone="buy" />}
                    onPress={() => onOpen(row)}
                    testID={`watchlist-idea-${row.ticker}`}
                  />
                </View>
                <IconButton icon="add-circle-outline" size={26} label={`Add ${row.ticker} to your watchlist`} onPress={() => onFollow(row.company_id)} testID={`watchlist-follow-${row.ticker}`} />
              </View>
            </View>
          ))}
          <AppText variant="micro" style={styles.ideasNote}>Open-market buys by executives and directors, last 90 days.</AppText>
        </View>
      ) : null}
    </View>
  );
}

/** One watched company's panel, memoised with its taps bound here: a tick, a refetch or an undo toast elsewhere does not redraw it. */
const WatchItemRow = memo(function WatchItemRow({
  item,
  index,
  enter,
  extras,
  spark,
  trades,
  pinned,
  onOpen,
  onRemove,
  onTogglePin,
}: {
  item: WatchlistItem;
  index: number;
  enter: Entrance;
  extras?: WatchlistExtras;
  spark?: Sparkline;
  trades: InsiderTransaction[];
  pinned: boolean;
  onOpen: (item: WatchlistItem) => void;
  onRemove: (item: WatchlistItem) => void;
  onTogglePin: (item: WatchlistItem) => void;
}) {
  const open = useBound(item, onOpen)!;
  const remove = useBound(item, onRemove)!;
  const pin = useBound(item, onTogglePin)!;
  return (
    <Rise enter={enter} index={index + 1}>
      <WatchlistRow item={item} extras={extras} spark={spark} trades={trades} onOpen={open} onRemove={remove} pinned={pinned} onTogglePin={pin} />
    </Rise>
  );
});

const keyOf = (item: WatchlistItem) => item.id;

export function WatchlistScreen() {
  // On an iPhone the tab bar is frosted and the list runs on under it: its end clears the bar.
  const barSpace = useTabBarSpace();
  const navigation = useNavigation();
  const watchlist = useWatchlist();
  const remove = useRemoveFromWatchlist();
  const add = useAddToWatchlist();
  const [searchOpen, setSearchOpen] = useState(false);
  const [undo, setUndo] = useState<{ ticker: string; companyId: string } | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const undoTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  useEffect(() => () => clearTimeout(undoTimer.current), []);

  function removeItem(item: WatchlistItem) {
    setActionError(null);
    remove.mutate(item, {
      onError: (error) => setActionError(errorMessage(error)),
    });
    if (item.company) {
      setUndo({ ticker: item.company.ticker, companyId: item.company.id });
      clearTimeout(undoTimer.current);
      undoTimer.current = setTimeout(() => setUndo(null), 5000);
    }
  }

  function undoRemove() {
    if (!undo) return;
    add.mutate(undo.companyId, { onError: (error) => setActionError(errorMessage(error)) });
    setUndo(null);
  }

  // The order and pins are this device's own; the backend only knows what is watched.
  const userId = useOwnerId();
  const signedIn = useAuthStore((st) => !!st.user);
  const prefs = useWatchOrderStore((st) => st.prefs);
  const loadOrder = useWatchOrderStore((st) => st.load);
  const setArrangement = useWatchOrderStore((st) => st.setArrangement);
  const togglePin = useWatchOrderStore((st) => st.togglePin);
  useEffect(() => {
    if (userId) loadOrder(userId);
  }, [userId, loadOrder]);
  const [arranging, setArranging] = useState(false);
  const [dragging, setDragging] = useState(false);

  const data = useMemo(() => applyWatchOrder(watchlist.data ?? [], (w) => w.company?.id, prefs), [watchlist.data, prefs]);
  const shownIds = data.map((w) => w.company?.id).filter((id): id is string => !!id);
  const pinnedIds = new Set(prefs.pinned);
  const ids = data.map((w) => w.company?.id).filter((id): id is string => !!id);
  const extras = useWatchlistExtras(ids);
  const storedSparks = useSparklines(ids, CHART_POINTS);
  const quotes = useQuotes(data.map((w) => w.company?.ticker).filter((t): t is string => !!t));
  // Each line ends on the provider's latest quote, so the price and the day's move are current even when stored closes lag.
  const quotedLines = useMemo(
    () => withQuotes(storedSparks.data, data.flatMap((w) => (w.company ? [w.company] : [])), quotes, Date.now()),
    [storedSparks.data, data, quotes],
  );
  // While this tab is in front, each panel's price follows the stream and ticks.
  const liveActive = useTapeActive();
  const liveTickers = useMemo(() => data.flatMap((w) => (w.company ? [w.company.ticker] : [])), [data]);
  const sparks = { data: quotedLines, isPending: storedSparks.isPending, refetch: storedSparks.refetch };
  const trades = useWatchlistTrades(ids);
  const enter = useEntrance("watchlist", !watchlist.isPending && !(ids.length > 0 && sparks.isPending));
  const tradesByCompany = useMemo(() => {
    const map = new Map<string, InsiderTransaction[]>();
    for (const t of trades.data ?? []) map.set(t.company_id, [...(map.get(t.company_id) ?? []), t]);
    return map;
  }, [trades.data]);
  const none: InsiderTransaction[] = useMemo(() => [], []);

  // The lead: how the list moved in the last session, and how much changed around it.
  const watched = data.filter((w) => w.company);
  const phrase = watchlistLead(
    watched.map((w) => ({
      name: shortCompany(w.company!.company_name, w.company!.ticker),
      change: dayChange(sparks.data?.[w.company!.id]?.closes ?? []),
    })),
  );
  const summary = daySummary(watched.map((w) => dayChange(sparks.data?.[w.company!.id]?.closes ?? [])));
  const canArrange = watched.length >= 2;
  const editing = arranging && canArrange;
  const cutoff = Date.now() - NEWS_DAYS * 86_400_000;
  const byline = watchlistByline({
    reporting: watched.filter((w) => earningsSoon(extras.data, w.company!.id, localDay(0))).length,
    filings: watched.filter((w) => newFiling(extras.data, w.company!.id, Date.now(), NEWS_DAYS)).length,
    insiders: watched.filter((w) => (tradesByCompany.get(w.company!.id) ?? []).some((t) => Date.parse(t.filing_date) >= cutoff)).length,
  });
  const openCompany = (companyId: string, ticker: string) => navigation.navigate("CompanyDetail", { companyId, ticker });
  // The rows are handed the same three functions for the life of the screen; each reads the latest state when it is called.
  const latest = useRef({ openCompany, removeItem, togglePin, shownIds });
  latest.current = { openCompany, removeItem, togglePin, shownIds };
  const openItem = useCallback((item: WatchlistItem) => {
    if (item.company) latest.current.openCompany(item.company.id, item.company.ticker);
  }, []);
  const removeRow = useCallback((item: WatchlistItem) => latest.current.removeItem(item), []);
  const pinRow = useCallback((item: WatchlistItem) => {
    if (item.company) latest.current.togglePin(item.company.id, latest.current.shownIds);
  }, []);
  const pull = useBrandRefresh(watchlist.isRefetching, () => {
    watchlist.refetch();
    extras.refetch();
    sparks.refetch();
    trades.refetch();
  });

  return (
    <View style={styles.flex}>
      <LivePricesProvider tickers={liveTickers} active={liveActive}>
      <BrandRefreshView refresh={pull}>
      <Animated.FlatList
        style={styles.list}
        data={editing ? [] : data}
        scrollEnabled={!dragging}
        keyExtractor={keyOf}
        contentContainerStyle={[styles.content, barSpace ? { paddingBottom: spacing.xxl + barSpace } : null]}
      scrollIndicatorInsets={barSpace ? { bottom: barSpace } : undefined}
        ItemSeparatorComponent={RowDivider}
        {...pull.scroll}
        ListHeaderComponent={
          <View>
            {/* Add sits on the title's line, where other tabs keep their aside, so the bar above carries the same three actions on every tab. */}
            <ScreenHeader
              title="Watchlist"
              right={<HeaderActions />}
              aside={<IconButton icon="add" filled label="Add a stock" onPress={() => setSearchOpen(true)} testID="watchlist-add" />}
            />
            {waitingForConnection(watchlist) ? null : watchlist.isPending ? (
              <View style={styles.lead}><LeadSkeleton chart={false} /></View>
            ) : editing ? (
              <View>
                <View style={styles.arrangeHead}>
                  <View style={styles.flexText}>
                    <AppText variant="tag" color={colors.accent}>Arrange your list</AppText>
                    <AppText variant="body" color={colors.textSecondary} style={styles.arrangeHint}>
                      Drag a handle to reorder. A star keeps a company at the top. Saved on this phone.
                    </AppText>
                  </View>
                  <Touchable onPress={() => setArranging(false)} haptic="tap" hitSlop={{ top: 4, bottom: 4 }} style={styles.done} accessibilityRole="button" accessibilityLabel="Done arranging" testID="watchlist-arrange-done">
                    <AppText style={styles.doneText}>Done</AppText>
                  </Touchable>
                </View>
                <ReorderList
                  items={watched.map((w) => ({
                    id: w.company!.id,
                    ticker: w.company!.ticker,
                    name: w.company!.company_name,
                    logoUrl: w.company!.logo_url,
                    pinned: pinnedIds.has(w.company!.id),
                  }))}
                  onArrange={setArrangement}
                  onTogglePin={(id) => togglePin(id, shownIds)}
                  onDragging={setDragging}
                />
              </View>
            ) : watched.length ? (
              <View style={styles.lead}>
                {sparks.isPending ? (
                  // As tall as the lead it stands for (the kicker, the big number, a three-line sentence), so the rows do not jump.
                  <LeadSkeleton chart={false} lines={3} figure={canArrange ? FIGURE_H : undefined} />
                ) : (
                  <Rise enter={enter} index={0}>
                  <LeadText
                    label={`Your list \u00b7 last close`}
                    figure={
                      // The hero: the list's day as one number, with how many stocks it is over; reorder sits beside it.
                      canArrange ? (
                        <View style={styles.figureRow}>
                          {summary ? (
                            <View
                              style={styles.flexText}
                              accessible
                              accessibilityLabel={`Average move of your ${watched.length} stocks at the last close: ${changeLabel(summary.average)}.`}
                              testID="watchlist-summary"
                            >
                              <AppText style={[styles.figure, { color: summary.average >= 0 ? colors.buy : colors.sell }]} numberOfLines={1} adjustsFontSizeToFit maxFontSizeMultiplier={1.1}>
                                {changeLabel(summary.average)}
                              </AppText>
                              <AppText variant="caption">{`Average move of ${watched.length} stock${watched.length === 1 ? "" : "s"}`}</AppText>
                            </View>
                          ) : (
                            <View style={styles.flexText} />
                          )}
                          <IconButton icon="swap-vertical" size={20} color={colors.textSecondary} label="Reorder or pin your list" onPress={() => setArranging(true)} testID="watchlist-arrange" />
                        </View>
                      ) : undefined
                    }
                    phrase={phrase}
                    byline={watched.length < 2 || extras.isPending || trades.isPending ? null : byline}
                  />
                  </Rise>
                )}
                {signedIn ? null : (
                  <Touchable
                    onPress={() => navigation.navigate("Welcome")}
                    haptic="tick"
                    scale={0.98}
                    style={styles.guestNote}
                    accessibilityRole="button"
                    accessibilityLabel="Your list is saved on this phone only. Create an account to keep it on every device and get alerts."
                    testID="watchlist-guest-note"
                  >
                    <Ionicons name="phone-portrait-outline" size={16} color={colors.textMuted} />
                    <AppText variant="caption" style={styles.flexText}>
                      Saved on this phone. <AppText variant="caption" color={colors.text}>Create an account</AppText> to sync it and get alerts.
                    </AppText>
                    <Ionicons name="chevron-forward" size={16} color={colors.textFaint} />
                  </Touchable>
                )}
                <UpdatedLine
                  latest={newest(watched.map((w) => sparks.data?.[w.company!.id]?.days.slice(-1)[0]))}
                  kind="prices"
                  what="Prices"
                  style={styles.updated}
                />
              </View>
            ) : null}
          </View>
        }
        renderItem={({ item, index }) => (
          <WatchItemRow
            item={item}
            index={index}
            enter={enter}
            extras={extras.data}
            spark={item.company ? sparks.data?.[item.company.id] : undefined}
            trades={(item.company && tradesByCompany.get(item.company.id)) || none}
            pinned={!!item.company && pinnedIds.has(item.company.id)}
            onOpen={openItem}
            onRemove={removeRow}
            onTogglePin={pinRow}
          />
        )}
        initialNumToRender={4}
        maxToRenderPerBatch={4}
        windowSize={7}
        ListEmptyComponent={
          editing ? undefined : waitingForConnection(watchlist) ? (
            <ErrorState message={OFFLINE_MESSAGE} onRetry={() => watchlist.refetch()} />
          ) : watchlist.isPending ? (
            <WatchPanelSkeleton />
          ) : watchlist.isError ? (
            <ErrorState message={errorMessage(watchlist.error)} onRetry={() => watchlist.refetch()} />
          ) : (
            <EmptyWatchlist
              onAdd={() => setSearchOpen(true)}
              onFollow={(companyId) => add.mutate(companyId, { onError: (error) => setActionError(errorMessage(error)) })}
              onOpen={(row) => openCompany(row.company_id, row.ticker)}
            />
          )
        }
      />
      </BrandRefreshView>
      </LivePricesProvider>

      {actionError ? (
        <View style={[styles.toast, styles.toastError]}>
          <AppText variant="caption" color={colors.text}>
            {actionError}
          </AppText>
        </View>
      ) : undo ? (
        <View style={styles.toast} accessibilityLiveRegion="polite">
          <AppText variant="body">{undo.ticker} removed</AppText>
          <Pressable onPress={undoRemove} accessibilityRole="button" hitSlop={14}>
            <AppText style={styles.undo}>Undo</AppText>
          </Pressable>
        </View>
      ) : null}

      <TickerSearchModal visible={searchOpen} onClose={() => setSearchOpen(false)} />
    </View>
  );
}

/** The room the hero number and its caption take. */
const FIGURE_H = 96;

const styles = themed(() => StyleSheet.create({
  flex: { flex: 1, backgroundColor: colors.background },
  list: { backgroundColor: colors.background },
  content: { flexGrow: 1, paddingBottom: spacing.xxl },
  lead: { paddingTop: spacing.lg, paddingBottom: spacing.md },
  updated: { paddingTop: spacing.md },
  flexText: { flex: 1, minWidth: 0 },
  // The list's day: the page's one hero number, in the serif like Today's and a company's price.
  figureRow: { flexDirection: "row", alignItems: "center", height: FIGURE_H, marginRight: -12 },
  figure: { ...fonts.serif, fontSize: 64, lineHeight: 66, letterSpacing: -1.5 },
  guestNote: { flexDirection: "row", alignItems: "center", gap: spacing.sm, marginHorizontal: gutter, marginTop: spacing.md, padding: card.inset.padding, borderRadius: card.inset.radius, backgroundColor: colors.surface },
  arrangeHead: { flexDirection: "row", alignItems: "flex-start", gap: spacing.lg, paddingHorizontal: gutter, paddingTop: spacing.md, paddingBottom: spacing.lg },
  arrangeHint: { marginTop: 8 },
  done: { height: 36, paddingHorizontal: 18, borderRadius: radius.pill, backgroundColor: colors.primary, alignItems: "center", justifyContent: "center" },
  doneText: { ...fonts.semibold, fontSize: 15, lineHeight: 21, color: colors.onPrimary },
  pinAction: { width: ACTION_WIDTH, backgroundColor: colors.primary, alignItems: "center", justifyContent: "center", gap: 4 },
  emptyBody: { marginTop: 12 },
  emptyAction: { marginTop: spacing.xl },
  ideas: { paddingTop: sectionGap },
  idea: { flexDirection: "row", alignItems: "center", paddingRight: gutter - 10 },
  ideaRow: { flex: 1, minWidth: 0, marginRight: -gutter + 4 },
  ideasNote: { paddingHorizontal: gutter, paddingTop: spacing.sm },
  deleteAction: {
    width: ACTION_WIDTH,
    backgroundColor: colors.sell,
    alignItems: "center",
    justifyContent: "center",
    gap: 4,
  },
  deleteText: { ...fonts.semibold, fontSize: 13, lineHeight: 18, color: colors.onPrimary },
  toast: {
    position: "absolute",
    left: gutter,
    right: gutter,
    bottom: spacing.lg,
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    backgroundColor: colors.surfaceRaised,
    borderRadius: radius.md,
    paddingHorizontal: spacing.lg,
    paddingVertical: 16,
  },
  toastError: { backgroundColor: colors.sellMuted },
  undo: { ...fonts.semibold, color: colors.primary, fontSize: 15 },
}));
