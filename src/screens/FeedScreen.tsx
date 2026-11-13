import { useNavigation } from "@react-navigation/native";
import { type ReactNode, useCallback, useState } from "react";
import { ActivityIndicator, FlatList, RefreshControl, StyleSheet, View } from "react-native";
import { AppText } from "../components/AppText";
import { HeaderActions } from "../components/HeaderActions";
import { InfoButton } from "../components/InfoButton";
import { Rise, useEntrance } from "../components/Rise";
import { TradeLead } from "../components/InsiderLeads";
import { SegmentedControl } from "../components/SegmentedControl";
import { EmptyState, ErrorState } from "../components/StateViews";
import { StatusPill } from "../components/StatusPill";
import { TradeCard } from "../components/TradeCard";
import { RowDivider, ScreenHeader, SkeletonRows, UpdatedLine } from "../components/ui";
import { type RealtimeStatus, useInsiderFeed, useRealtimeFeed } from "../hooks/useInsiderFeed";
import { useNow } from "../hooks/useNow";
import type { FeedFilter, FeedItem } from "../lib/api";
import { errorMessage, OFFLINE_MESSAGE, waitingForConnection } from "../lib/errors";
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

const liveCopy: Record<RealtimeStatus, { label: string; tone: "live" | "neutral" | "warning" }> = {
  live: { label: "Live", tone: "live" },
  connecting: { label: "Connecting", tone: "neutral" },
  offline: { label: "Paused", tone: "warning" },
};

/** The live insider feed. `segment` is the Insiders tab's view switcher, shown under the title. */
export function FeedScreen({ segment }: { segment?: ReactNode }) {
  const navigation = useNavigation();
  const [filter, setFilter] = useState<FeedFilter>("key");
  const feed = useInsiderFeed(filter);
  const { status, freshIds } = useRealtimeFeed();
  const now = useNow();
  const enter = useEntrance("insiders-feed", !feed.isPending);

  const openCompany = useCallback(
    (item: FeedItem) => {
      if (item.company) navigation.navigate("CompanyDetail", { companyId: item.company.id, ticker: item.company.ticker });
    },
    [navigation],
  );

  const renderItem = useCallback(
    ({ item, index }: { item: FeedItem & { relatedFilers: number }; index: number }) => {
      // A small-caps day label opens each day's trades: TODAY, YESTERDAY, then the date.
      const day = dayLabel(item.filing_date, now);
      const previous = index > 0 ? dayLabel(feed.items[index - 1].filing_date, now) : null;
      return (
        <Rise enter={enter} index={index + 1}>
          {day !== previous ? <AppText variant="eyebrow" style={styles.day} accessibilityRole="header">{day}</AppText> : null}
          <TradeCard
            trade={item}
            company={item.company}
            now={now}
            highlighted={freshIds.has(item.id)}
            relatedFilers={item.relatedFilers}
            onPress={() => openCompany(item)}
          />
        </Rise>
      );
    },
    [now, freshIds, openCompany, feed.items, enter],
  );

  const loadMore = () => {
    if (feed.hasNextPage && !feed.isFetchingNextPage && !feed.isError) feed.fetchNextPage();
  };

  const live = liveCopy[status];

  return (
    <FlatList
      style={styles.list}
      data={feed.items}
      keyExtractor={(item) => item.id}
      renderItem={renderItem}
      ItemSeparatorComponent={RowDivider}
      contentContainerStyle={styles.content}
      ListHeaderComponent={
        <View>
          <ScreenHeader title="Insiders" right={<HeaderActions />} />
          <View>
            {segment}
            <View style={styles.status}>
              <StatusPill label={live.label} tone={live.tone} />
              <InfoButton title={FILTERS.find((f) => f.value === filter)?.label ?? "Filter"} lines={[FILTER_NOTES[filter]]} />
            </View>
          </View>
          <SegmentedControl variant="chips" inset={gutter} options={FILTERS} value={filter} onChange={setFilter} />
          <UpdatedLine latest={feed.items[0]?.filing_date} kind="insiders" now={now} style={styles.updated} />
          <Rise enter={enter} index={0}>
            <TradeLead items={feed.data?.pages[0] ?? []} loading={feed.isPending && !feed.isPaused} now={now} onOpen={openCompany} />
          </Rise>
        </View>
      }
      onEndReached={loadMore}
      onEndReachedThreshold={0.6}
      refreshControl={
        <RefreshControl
          refreshing={feed.isRefetching && !feed.isFetchingNextPage}
          onRefresh={() => feed.refetch()}
          tintColor={colors.textMuted}
        />
      }
      ListFooterComponent={
        feed.isFetchingNextPage ? (
          <ActivityIndicator color={colors.textMuted} style={styles.footer} />
        ) : feed.items.length > 0 && !feed.hasNextPage ? (
          <AppText variant="caption" style={styles.end}>
            You're all caught up.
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
      initialNumToRender={10}
      windowSize={9}
      removeClippedSubviews
    />
  );
}

const styles = themed(() => StyleSheet.create({
  list: { backgroundColor: colors.background },
  status: { position: "absolute", right: gutter - 6, top: 0, height: 34, flexDirection: "row", alignItems: "center", gap: 6 },
  updated: { paddingTop: spacing.md, marginBottom: -spacing.xs },
  day: { paddingHorizontal: gutter, paddingTop: 18, paddingBottom: 2 },
  content: { flexGrow: 1, paddingBottom: spacing.xxl },
  footer: { marginVertical: spacing.lg },
  end: { textAlign: "center", marginVertical: spacing.xl },
}));
