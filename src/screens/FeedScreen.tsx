import { useNavigation } from "@react-navigation/native";
import { memo, type ReactNode, useCallback, useMemo, useRef, useState } from "react";
import { ActivityIndicator, StyleSheet, View, type ViewToken } from "react-native";
import Animated from "react-native-reanimated";
import { AppText } from "../components/AppText";
import { BrandRefreshView, useBrandRefresh } from "../components/BrandRefresh";
import { ShareCardSheet } from "../components/ShareCardSheet";
import { ClusterRow } from "../components/ClusterRow";
import { HeaderActions } from "../components/HeaderActions";
import { InfoButton } from "../components/InfoButton";
import { type Entrance, Rise, useEntrance } from "../components/Rise";
import { TradeLead } from "../components/InsiderLeads";
import { SegmentedControl } from "../components/SegmentedControl";
import { EmptyState, ErrorState } from "../components/StateViews";
import { StatusPill } from "../components/StatusPill";
import { TradeCard } from "../components/TradeCard";
import { RowDivider, ScreenHeader, SkeletonRows, UpdatedLine } from "../components/ui";
import { useOpenInsider } from "../hooks/useInsider";
import { type RealtimeStatus, useInsiderFeed, useRealtimeFeed } from "../hooks/useInsiderFeed";
import { useNow } from "../hooks/useNow";
import { useLazySparklines } from "../hooks/usePrices";
import type { FeedFilter, FeedItem } from "../lib/api";
import { clusterFeed, type FeedRow } from "../lib/clusters";
import { errorMessage, OFFLINE_MESSAGE, waitingForConnection } from "../lib/errors";
import { tradeShareCard } from "../lib/shareCard";
import { colors, gutter, spacing, themed } from "../theme";

const FILTERS: { value: FeedFilter; label: string }[] = [
  { value: "key", label: "Key trades" },
  { value: "buys", label: "Buys" },
  { value: "sells", label: "Sells" },
  { value: "whales", label: "$1M+" },
  { value: "all", label: "All filings" },
];

const FILTER_NOTES: Record<FeedFilter, string> = {
  key: "Insiders buying or selling their own company's stock on the open market ($10K+), in the S&P 1500 and Nasdaq-100. Pre-planned 10b5-1 sales, tax sales, option cash-outs and stock awards are hidden.",
  buys: "Every open-market purchase by an insider. Insiders buy for one reason: they think the stock will go up.",
  sells: "Open-market sales the insider chose to make. Pre-planned 10b5-1 sales, tax sales and options exercised and sold the same day are left out.",
  whales: "Open-market buys and sells worth $1 million or more.",
  all: "Every Form 4 filing, including stock awards, option exercises, tax withholding and pre-planned sales.",
};

const EMPTY_TITLE: Record<FeedFilter, string> = {
  key: "No insider trades yet",
  buys: "No insider buys yet",
  sells: "No insider sales yet",
  whales: "No trades of $1M or more yet",
  all: "No filings yet",
};

const EMPTY_COPY: Record<FeedFilter, string> = {
  key: "Open-market buys and sales appear here within minutes of reaching the SEC.",
  buys: "Open-market purchases appear here within minutes of reaching the SEC.",
  sells: "Sales an insider chose to make appear here within minutes of reaching the SEC.",
  whales: "Buys and sales worth $1 million or more appear here as they are filed.",
  all: "Every Form 4 appears here as it is filed.",
};

/** "Today", "Yesterday", or "Mon, Nov 9" for the day a trade was filed. */
function dayLabel(iso: string, now: number): string {
  const date = new Date(iso);
  const start = (ms: number) => new Date(ms).setHours(0, 0, 0, 0);
  const days = Math.round((start(now) - start(date.getTime())) / 86_400_000);
  if (days <= 0) return "Today";
  if (days === 1) return "Yesterday";
  return date.toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" });
}

type Item = FeedItem & { relatedFilers: number };
type Row = FeedRow<Item>;

/** Three months of closes behind each row's small chart. */
const ROW_POINTS = 63;
const VIEWABILITY = { itemVisiblePercentThreshold: 10, minimumViewTime: 120 };

const liveCopy: Record<RealtimeStatus, { label: string; tone: "live" | "neutral" | "warning" }> = {
  live: { label: "Live", tone: "live" },
  connecting: { label: "Connecting", tone: "neutral" },
  offline: { label: "Paused", tone: "warning" },
};

/**
 * The small-caps label that opens each day's trades, by row id: only the first
 * row of a day has one. Worked out once per list (and per calendar day), not
 * per row per render: formatting a date is the slowest thing a row would do.
 */
export function dayHeaders(rows: { id: string; filing_date: string }[], now: number): Map<string, string> {
  const out = new Map<string, string>();
  let previous: string | null = null;
  for (const row of rows) {
    const day = dayLabel(row.filing_date, now);
    if (day !== previous) out.set(row.id, day);
    previous = day;
  }
  return out;
}

/**
 * One row of the feed. Memoised, with its taps bound here, so a row redraws
 * only when its own trade, chart or highlight changes: not when another
 * page arrives, a chart elsewhere loads or a group opens.
 */
const FeedRowView = memo(function FeedRowView({
  row,
  index,
  header,
  enter,
  now,
  open,
  chart,
  freshIds,
  onToggle,
  onOpenTrade,
  onShareTrade,
  onOpenInsider,
}: {
  row: Row;
  index: number;
  header: string | undefined;
  enter: Entrance;
  now: number;
  open: boolean;
  chart: React.ComponentProps<typeof TradeCard>["chart"];
  freshIds: ReadonlySet<string>;
  onToggle: (id: string) => void;
  onOpenTrade: (item: FeedItem) => void;
  onShareTrade: (item: FeedItem) => void;
  onOpenInsider: (item: FeedItem) => void;
}) {
  const item = row.type === "trade" ? row.item : null;
  const press = useCallback(() => item && onOpenTrade(item), [item, onOpenTrade]);
  const share = useCallback(() => item && onShareTrade(item), [item, onShareTrade]);
  const insider = useCallback(() => item && onOpenInsider(item), [item, onOpenInsider]);
  return (
    <Rise enter={enter} index={index + 1}>
      {/* A small-caps day label opens each day's trades: TODAY, YESTERDAY, then the date. */}
      {header ? <AppText variant="eyebrow" style={styles.day} accessibilityRole="header">{header}</AppText> : null}
      {row.type === "cluster" ? (
        <ClusterRow
          cluster={row}
          now={now}
          open={open}
          onToggle={onToggle}
          onOpenTrade={onOpenTrade}
          chart={chart ?? null}
          freshIds={freshIds}
          onShareTrade={onShareTrade}
          onOpenInsider={onOpenInsider}
        />
      ) : (
        <TradeCard
          trade={row.item}
          company={row.item.company}
          now={now}
          highlighted={freshIds.has(row.item.id)}
          relatedFilers={row.item.relatedFilers}
          chart={chart ?? null}
          onPress={press}
          onShare={share}
          onOpenInsider={insider}
        />
      )}
    </Rise>
  );
});

const keyOf = (row: Row) => row.id;

/** The live insider feed. `segment` is the Insiders tab's view switcher, shown under the title. */
export function FeedScreen({ segment }: { segment?: ReactNode }) {
  const navigation = useNavigation();
  const [filter, setFilter] = useState<FeedFilter>("key");
  const feed = useInsiderFeed(filter);
  const { status, freshIds } = useRealtimeFeed();
  const now = useNow();
  const enter = useEntrance("insiders-feed", !feed.isPending);

  const openInsider = useOpenInsider();
  const openCompany = useCallback(
    (item: FeedItem) => {
      if (item.company) navigation.navigate("CompanyDetail", { companyId: item.company.id, ticker: item.company.ticker });
    },
    [navigation],
  );

  // Insiders of one company trading the same way within a few days are one row that opens in place.
  const rows = useMemo(() => clusterFeed(feed.items), [feed.items]);
  const [openClusters, setOpenClusters] = useState<ReadonlySet<string>>(new Set());
  const toggleCluster = useCallback((id: string) => {
    setOpenClusters((prev) => {
      const next = new Set(prev);
      if (!next.delete(id)) next.add(id);
      return next;
    });
  }, []);

  // Each row's small chart loads when the row comes into view, one request per screenful.
  const { lines, want } = useLazySparklines(ROW_POINTS);
  const onViewable = useRef(({ viewableItems }: { viewableItems: ViewToken[] }) => {
    want(viewableItems.map((v) => {
      const row = v.item as Row;
      return row.type === "cluster" ? row.items[0].company_id : row.item.company_id;
    }));
  }).current;

  // Touch and hold a row: its share card.
  const [shared, setShared] = useState<FeedItem | null>(null);
  const shareTrade = useCallback((item: FeedItem) => setShared(item), []);
  const shareSpec = useMemo(
    () => (shared?.company ? tradeShareCard(shared, shared.company, lines[shared.company_id], now) : null),
    [shared, lines, now],
  );

  // Day labels depend on the calendar day, not the minute: they are rebuilt when the list or the day changes.
  const today = new Date(now).setHours(0, 0, 0, 0);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const headers = useMemo(() => dayHeaders(rows, now), [rows, today]);

  const renderItem = useCallback(
    ({ item: row, index }: { item: Row; index: number }) => (
      <FeedRowView
        row={row}
        index={index}
        header={headers.get(row.id)}
        enter={enter}
        now={now}
        open={row.type === "cluster" && openClusters.has(row.id)}
        chart={lines[row.type === "cluster" ? row.items[0].company_id : row.item.company_id]}
        freshIds={freshIds}
        onToggle={toggleCluster}
        onOpenTrade={openCompany}
        onShareTrade={shareTrade}
        onOpenInsider={openInsider}
      />
    ),
    [now, freshIds, openCompany, openInsider, headers, enter, openClusters, toggleCluster, lines, shareTrade],
  );

  const { hasNextPage, isFetchingNextPage, isError, fetchNextPage } = feed;
  const loadMore = useCallback(() => {
    if (hasNextPage && !isFetchingNextPage && !isError) fetchNextPage();
  }, [hasNextPage, isFetchingNextPage, isError, fetchNextPage]);

  const live = liveCopy[status];
  const pull = useBrandRefresh(feed.isRefetching && !feed.isFetchingNextPage, () => feed.refetch());

  return (
    <BrandRefreshView refresh={pull}>
    <Animated.FlatList
      style={styles.list}
      data={rows}
      keyExtractor={keyOf}
      onViewableItemsChanged={onViewable}
      viewabilityConfig={VIEWABILITY}
      renderItem={renderItem}
      ItemSeparatorComponent={RowDivider}
      contentContainerStyle={styles.content}
      ListHeaderComponent={
        <View>
          {/* The live status sits on the title's line: the tab row under it now holds three tabs. */}
          <ScreenHeader
            title="Insiders"
            right={<HeaderActions />}
            aside={
              <>
                <StatusPill label={live.label} tone={live.tone} />
                <InfoButton title={FILTERS.find((f) => f.value === filter)?.label ?? "Filter"} lines={[FILTER_NOTES[filter]]} />
              </>
            }
          />
          {segment}
          <SegmentedControl variant="chips" inset={gutter} options={FILTERS} value={filter} onChange={setFilter} />
          <UpdatedLine latest={feed.items[0]?.filing_date} kind="insiders" now={now} style={styles.updated} />
          <Rise enter={enter} index={0}>
            <TradeLead items={feed.data?.pages[0] ?? []} loading={feed.isPending && !feed.isPaused} now={now} onOpen={openCompany} />
          </Rise>
        </View>
      }
      onEndReached={loadMore}
      onEndReachedThreshold={0.6}
      {...pull.scroll}
      ListFooterComponent={
        feed.isFetchingNextPage ? (
          <ActivityIndicator color={colors.textMuted} style={styles.footer} />
        ) : feed.items.length > 0 && !feed.hasNextPage ? (
          <AppText variant="eyebrow" style={styles.end}>
            You're all caught up
          </AppText>
        ) : null
      }
      ListEmptyComponent={
        waitingForConnection(feed) ? (
          <ErrorState message={OFFLINE_MESSAGE} onRetry={() => feed.refetch()} />
        ) : feed.isPending ? (
          <SkeletonRows />
        ) : feed.isError ? (
          <ErrorState message={errorMessage(feed.error)} onRetry={() => feed.refetch()} />
        ) : (
          <EmptyState title={EMPTY_TITLE[filter]} message={EMPTY_COPY[filter]} />
        )
      }
      // Rows are tall (three lines and a chart): eight fill a screen and a half; the rest arrive in small batches.
      initialNumToRender={8}
      maxToRenderPerBatch={6}
      updateCellsBatchingPeriod={40}
      windowSize={9}
      removeClippedSubviews
    />
    <ShareCardSheet spec={shareSpec} visible={!!shared} onClose={() => setShared(null)} />
    </BrandRefreshView>
  );
}

const styles = themed(() => StyleSheet.create({
  list: { backgroundColor: colors.background },
  updated: { paddingTop: spacing.md, marginBottom: -spacing.xs },
  day: { paddingHorizontal: gutter, paddingTop: 18, paddingBottom: 2 },
  content: { flexGrow: 1, paddingBottom: spacing.xxl },
  footer: { marginVertical: spacing.lg },
  end: { marginHorizontal: gutter, marginTop: spacing.xl, marginBottom: spacing.xxl, paddingTop: spacing.lg, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
}));
