import { Ionicons } from "@expo/vector-icons";
import { useNavigation } from "@react-navigation/native";
import { useQuery } from "@tanstack/react-query";
import { useEffect, useMemo, useRef, useState } from "react";
import { Alert, FlatList, Platform, Pressable, RefreshControl, StyleSheet, View } from "react-native";
import ReanimatedSwipeable from "react-native-gesture-handler/ReanimatedSwipeable";
import { AppText } from "../components/AppText";
import { Button } from "../components/Button";
import { HeaderActions } from "../components/HeaderActions";
import { LeadSkeleton, LeadText } from "../components/Lead";
import { Rise, useEntrance } from "../components/Rise";
import { ErrorState } from "../components/StateViews";
import { StockRow } from "../components/StockRow";
import { TickerSearchModal } from "../components/TickerSearchModal";
import { AmountText, IconButton, RowDivider, ScreenHeader, SectionHeader, SkeletonRows, UpdatedLine } from "../components/ui";
import { WatchPanel, WatchPanelSkeleton } from "../components/WatchPanel";
import { useWatchlistExtras } from "../hooks/useEarnings";
import { useSparklines } from "../hooks/usePrices";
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
import { formatCompactCurrency, formatShortDay } from "../lib/format";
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
import { colors, fonts, gutter, radius, sectionGap, spacing, themed } from "../theme";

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
      when: formatShortDay(insiders.lastDay, now),
    }));
  }
  const next = extras?.earnings[companyId];
  if (next) {
    const day = dayHeading(next.date, localDay(0), localDay(1), localDay(-1));
    notes.push(earningsNote({ day: /^(Today|Tomorrow|Yesterday)$/.test(day) ? day.toLowerCase() : day, hour: next.hour }));
  }
  const report = extras?.reports[companyId];
  if (report && Date.parse(report.createdAt) >= cutoff) {
    notes.push(filingNote({ when: formatShortDay(report.createdAt.slice(0, 10), now), newRisks: report.newRisks }));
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
  onOpen,
  onRemove,
}: {
  item: WatchlistItem;
  extras?: WatchlistExtras;
  spark?: Sparkline;
  trades: InsiderTransaction[];
  onOpen: () => void;
  onRemove: () => void;
}) {
  const company = item.company;
  const closes = spark?.closes ?? [];
  const soon = company ? earningsSoon(extras, company.id, localDay(0)) : false;
  const filing = company ? newFiling(extras, company.id) : false;
  const markers = useMemo(() => (spark ? tradeMarkers(spark.days, trades).markers : []), [spark, trades]);
  const notes = company ? watchNotes(company.id, trades, extras, Date.now()) : [];
  return (
    <ReanimatedSwipeable
      friction={2}
      rightThreshold={ACTION_WIDTH / 2}
      overshootRight={false}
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
            {soon ? <Ionicons name="calendar-outline" size={14} color={colors.textMuted} accessibilityLabel="Earnings this week" /> : null}
            {filing ? <Ionicons name="document-text-outline" size={14} color={colors.textMuted} accessibilityLabel="New filing" /> : null}
            {item.muted ? <Ionicons name="notifications-off-outline" size={14} color={colors.textMuted} accessibilityLabel="Alerts muted" /> : null}
          </>
        }
        onPress={onOpen}
        onLongPress={() => confirmRemoval(company?.ticker ?? "this stock", onRemove)}
        accessibilityHint="Swipe left or long-press to remove"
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
          <SectionHeader title="Insiders are buying" />
          <SkeletonRows rows={3} />
        </View>
      ) : ideas.length ? (
        <View style={styles.ideas}>
          <SectionHeader title="Insiders are buying" />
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

export function WatchlistScreen() {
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

  const data = watchlist.data ?? [];
  const ids = data.map((w) => w.company?.id).filter((id): id is string => !!id);
  const extras = useWatchlistExtras(ids);
  const sparks = useSparklines(ids, CHART_POINTS);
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
  const cutoff = Date.now() - NEWS_DAYS * 86_400_000;
  const byline = watchlistByline({
    reporting: watched.filter((w) => earningsSoon(extras.data, w.company!.id, localDay(0))).length,
    filings: watched.filter((w) => newFiling(extras.data, w.company!.id, Date.now(), NEWS_DAYS)).length,
    insiders: watched.filter((w) => (tradesByCompany.get(w.company!.id) ?? []).some((t) => Date.parse(t.filing_date) >= cutoff)).length,
  });
  const openCompany = (companyId: string, ticker: string) => navigation.navigate("CompanyDetail", { companyId, ticker });

  return (
    <View style={styles.flex}>
      <FlatList
        style={styles.list}
        data={data}
        keyExtractor={(item) => item.id}
        contentContainerStyle={styles.content}
        ItemSeparatorComponent={RowDivider}
        refreshControl={
          <RefreshControl
            refreshing={watchlist.isRefetching}
            onRefresh={() => {
              watchlist.refetch();
              extras.refetch();
              sparks.refetch();
              trades.refetch();
            }}
            tintColor={colors.textMuted}
          />
        }
        ListHeaderComponent={
          <View>
            <ScreenHeader
              title="Watchlist"
              right={
                <View style={styles.headerRight}>
                  <IconButton icon="add" filled label="Add a stock" onPress={() => setSearchOpen(true)} testID="watchlist-add" />
                  <HeaderActions />
                </View>
              }
            />
            {waitingForConnection(watchlist) ? null : watchlist.isPending ? (
              <View style={styles.lead}><LeadSkeleton chart={false} /></View>
            ) : watched.length ? (
              <View style={styles.lead}>
                {sparks.isPending ? (
                  <LeadSkeleton chart={false} />
                ) : (
                  <Rise enter={enter} index={0}>
                  <LeadText
                    label={`Your list \u00b7 ${watched.length} stock${watched.length === 1 ? "" : "s"} \u00b7 last close`}
                    phrase={phrase}
                    byline={watched.length < 2 || extras.isPending || trades.isPending ? null : byline}
                  />
                  </Rise>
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
          <Rise enter={enter} index={index + 1}>
          <WatchlistRow
            item={item}
            extras={extras.data}
            spark={item.company ? sparks.data?.[item.company.id] : undefined}
            trades={(item.company && tradesByCompany.get(item.company.id)) || none}
            onOpen={() => item.company && openCompany(item.company.id, item.company.ticker)}
            onRemove={() => removeItem(item)}
          />
          </Rise>
        )}
        ListEmptyComponent={
          waitingForConnection(watchlist) ? (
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

const styles = themed(() => StyleSheet.create({
  flex: { flex: 1, backgroundColor: colors.background },
  list: { backgroundColor: colors.background },
  content: { flexGrow: 1, paddingBottom: spacing.xxl },
  headerRight: { flexDirection: "row", alignItems: "center" },
  lead: { paddingTop: spacing.md, paddingBottom: spacing.md },
  updated: { paddingTop: spacing.md },
  emptyBody: { marginTop: 12 },
  emptyAction: { marginTop: spacing.xl },
  ideas: { paddingTop: sectionGap - spacing.md },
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
  deleteText: { ...fonts.semibold, fontSize: 12.5, color: colors.onPrimary },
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
