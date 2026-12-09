import { dayHeadingInline, dayOf } from "../lib/dates";
import { useNavigation } from "@react-navigation/native";
import { memo, type ReactNode, useCallback, useMemo, useState } from "react";
import { ActivityIndicator, StyleSheet, View } from "react-native";
import Animated from "react-native-reanimated";
import { AppText } from "../components/AppText";
import { useTabBarSpace } from "../components/Frosted";
import { BrandRefreshView, useBrandRefresh } from "../components/BrandRefresh";
import { CongressLead } from "../components/CongressLead";
import { CongressGroupRow, type CongressFeedRow, CongressRow, groupCongressFeed } from "../components/CongressRow";
import { HeaderActions } from "../components/HeaderActions";
import { InfoButton } from "../components/InfoButton";
import { type Entrance, Rise, useEntrance } from "../components/Rise";
import { EmptyState, ErrorState } from "../components/StateViews";
import { ControlLine, type FilterGroup, FilterMenu } from "../components/FilterMenu";
import { RowDivider, ScreenHeader, SkeletonRows } from "../components/ui";
import { useCongressCoverage, useCongressFeed, useOpenMember } from "../hooks/useCongress";
import { useNow } from "../hooks/useNow";
import { type CongressFilters, type CongressParty, type CongressSide, type CongressSize, type CongressTrade, NO_CONGRESS_FILTERS } from "../lib/congress";
import { errorMessage, OFFLINE_MESSAGE, waitingForConnection } from "../lib/errors";
import { blockGap, colors, gutter, sectionGap, spacing, themed } from "../theme";

type FilterKey = "side" | "party" | "size";

/** Three filters that combine; each may be left at All. */
const FILTER_GROUPS: FilterGroup<FilterKey>[] = [
  { key: "side", label: "Direction", allLabel: "All trades", options: [{ value: "buys", label: "Buys" }, { value: "sells", label: "Sells" }] },
  { key: "party", label: "Party", allLabel: "All parties", options: [{ value: "D", label: "Democrats" }, { value: "R", label: "Republicans" }] },
  {
    key: "size",
    label: "Size",
    allLabel: "Any amount",
    options: [
      { value: "15001", label: "$15K+", accessibilityLabel: "Over 15 thousand dollars" },
      { value: "100001", label: "$100K+", accessibilityLabel: "Over 100 thousand dollars" },
      { value: "1000001", label: "$1M+", accessibilityLabel: "Over 1 million dollars" },
    ],
  },
];

export const CONGRESS_NOTES = [
  "Members of Congress must report their stock trades, and those of a spouse or dependent child, within 45 days. These are the House's Periodic Transaction Reports, published by the Clerk of the House.",
  "The law asks for a range, not the amount: a trade is reported as $1,001 to $15,000, $15,001 to $50,000 and so on. The app shows the range as filed and never a figure inside it.",
  "Each row gives the day of the trade and how long the report took. Reports filed on paper are scanned images that cannot be read by machine: they are linked from the member's page, not guessed.",
  "Trades a member reported together in one filing are one row, with how many and how they split; tap it to see each trade.",
];

/** "Filed today", "Filed yesterday", or "Filed Mon, Nov 9" for the day a report reached the Clerk. */
function filedLabel(day: string, now: number): string {
  return `Filed ${dayHeadingInline(day, dayOf(now))}`;
}

/** The "FILED THU, NOV 12" label that opens each day's reports, by row id: only the first row of a day has one. */
export function filedHeaders(rows: { id: string; filed_date: string }[], now: number): Map<string, string> {
  const out = new Map<string, string>();
  let previous: string | null = null;
  for (const row of rows) {
    const day = filedLabel(row.filed_date, now);
    if (day !== previous) out.set(row.id, day);
    previous = day;
  }
  return out;
}

/** One row of the Congress view, memoised with its taps bound here: it redraws only when its own trade changes. */
const CongressFeedRowView = memo(function CongressFeedRowView({
  row,
  index,
  header,
  enter,
  now,
  open,
  onToggle,
  onOpen,
  onOpenMember,
}: {
  row: CongressFeedRow;
  index: number;
  header: string | undefined;
  enter: Entrance;
  now: number;
  /** A group of trades from one report: whether it is open. */
  open: boolean;
  onToggle: (id: string) => void;
  onOpen: (trade: CongressTrade) => void;
  onOpenMember: (memberId: string) => void;
}) {
  const trade = row.type === "trade" ? row.trade : null;
  const press = useCallback(() => trade && onOpen(trade), [trade, onOpen]);
  const member = useCallback(() => trade && onOpenMember(trade.member_id), [trade, onOpenMember]);
  return (
    <Rise enter={enter} index={index + 1}>
      {header ? <AppText variant="tag" style={styles.day} accessibilityRole="header">{header}</AppText> : null}
      {row.type === "group" ? (
        <CongressGroupRow group={row} now={now} open={open} onToggle={onToggle} onOpenTrade={onOpen} onOpenMember={onOpenMember} />
      ) : (
        <CongressRow trade={row.trade} now={now} variant="feed" onPress={press} onOpenMember={member} />
      )}
    </Rise>
  );
});

const keyOf = (row: CongressFeedRow) => row.id;

/**
 * Congress: stock trades reported by members of the House, newest report
 * first. `segment` is the Insiders tab's view switcher, shown under the title.
 */
export function CongressScreen({ segment }: { segment?: ReactNode }) {
  // On an iPhone the tab bar is frosted and the list runs on under it: its end clears the bar.
  const barSpace = useTabBarSpace();
  const navigation = useNavigation();
  const [filters, setFilters] = useState<CongressFilters>(NO_CONGRESS_FILTERS);
  const feed = useCongressFeed(filters);
  const coverage = useCongressCoverage(!feed.notSwitchedOn && !feed.isPending);
  const now = useNow();
  const enter = useEntrance("insiders-congress", !feed.isPending);
  const openMember = useOpenMember();
  // A member's report of many trades is one row that opens in place.
  const rows = useMemo(() => groupCongressFeed(feed.items), [feed.items]);
  const filtered = !!(filters.side || filters.party || filters.size);

  const open = useCallback(
    (trade: CongressTrade) => {
      if (trade.company) navigation.navigate("CompanyDetail", { companyId: trade.company.id, ticker: trade.company.ticker });
      else openMember(trade.member_id);
    },
    [navigation, openMember],
  );

  // Groups opened in place.
  const [openGroups, setOpenGroups] = useState<ReadonlySet<string>>(new Set());
  const toggleGroup = useCallback((id: string) => {
    setOpenGroups((prev) => {
      const next = new Set(prev);
      if (!next.delete(id)) next.add(id);
      return next;
    });
  }, []);

  // Day labels follow the calendar day, not the minute.
  const today = new Date(now).setHours(0, 0, 0, 0);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const headers = useMemo(() => filedHeaders(rows, now), [rows, today]);

  const renderItem = useCallback(
    ({ item, index }: { item: CongressFeedRow; index: number }) => (
      <CongressFeedRowView
        row={item}
        index={index}
        header={headers.get(item.id)}
        enter={enter}
        now={now}
        open={item.type === "group" && openGroups.has(item.id)}
        onToggle={toggleGroup}
        onOpen={open}
        onOpenMember={openMember}
      />
    ),
    [now, headers, enter, open, openMember, openGroups, toggleGroup],
  );

  const loadMore = () => {
    if (feed.hasNextPage && !feed.isFetchingNextPage && !feed.isError) feed.fetchNextPage();
  };
  const pull = useBrandRefresh(feed.isRefetching && !feed.isFetchingNextPage, () => feed.refetch());
  const setFilter = (key: FilterKey, next: string | null) =>
    setFilters((f) => ({
      ...f,
      [key]: key === "size" ? (next ? (Number(next) as CongressSize) : null) : (next as CongressSide | CongressParty | null),
    }));
  const unread = coverage.data?.unparsed ?? 0;

  return (
    <BrandRefreshView refresh={pull}>
      <Animated.FlatList
        style={styles.list}
        data={rows}
        keyExtractor={keyOf}
        renderItem={renderItem}
        ItemSeparatorComponent={RowDivider}
        contentContainerStyle={[styles.content, barSpace ? { paddingBottom: spacing.xxl + barSpace } : null]}
      scrollIndicatorInsets={barSpace ? { bottom: barSpace } : undefined}
        ListHeaderComponent={
          <View>
            <ScreenHeader title="Insiders" right={<HeaderActions />} aside={<InfoButton title="Congress trades" lines={CONGRESS_NOTES} />} />
            {segment}
            {feed.notSwitchedOn ? null : (
              <>
                <ControlLine>
                  <FilterMenu
                    title="Show trades"
                    groups={FILTER_GROUPS}
                    value={{ side: filters.side, party: filters.party, size: filters.size ? String(filters.size) : null }}
                    onChange={setFilter}
                    testID="congress-filters"
                  />
                </ControlLine>
                <Rise enter={enter} index={0}>
                  <CongressLead filters={filters} newest={rows[0]?.filed_date ?? null} loading={feed.isPending && !feed.isPaused} now={now} onOpen={open} />
                </Rise>
              </>
            )}
          </View>
        }
        onEndReached={loadMore}
        onEndReachedThreshold={0.6}
        {...pull.scroll}
        ListFooterComponent={
          feed.isFetchingNextPage ? (
            <ActivityIndicator color={colors.textMuted} style={styles.footer} />
          ) : rows.length > 0 && !feed.hasNextPage ? (
            <View style={styles.end}>
              <AppText variant="tag">You're all caught up</AppText>
              {/* Where the trades come from and what a range means are in the info sheet; only the count of unreadable reports is news. */}
              {unread > 0 ? (
                <AppText variant="micro" style={styles.source}>
                  {`${unread} report${unread === 1 ? " was" : "s were"} filed on paper and cannot be read by machine; ${unread === 1 ? "it is" : "they are"} linked on the member's page.`}
                </AppText>
              ) : null}
            </View>
          ) : undefined
        }
        ListEmptyComponent={
          waitingForConnection(feed) ? (
            <ErrorState message={OFFLINE_MESSAGE} onRetry={() => feed.refetch()} />
          ) : feed.isPending ? (
            <SkeletonRows />
          ) : feed.notSwitchedOn ? (
            <EmptyState
              label="Not switched on yet"
              title="Congress trades aren't switched on yet"
              message="The app is ready to show the stock trades House members report. The backend that collects them has not been set up yet."
            />
          ) : feed.isError ? (
            <ErrorState message={errorMessage(feed.error)} onRetry={() => feed.refetch()} />
          ) : filtered ? (
            <EmptyState
              label="No match"
              title="No trades match these filters"
              message="Fewer filters show more trades."
              actionLabel="Show every trade"
              onAction={() => setFilters(NO_CONGRESS_FILTERS)}
            />
          ) : (
            <EmptyState title="No trades reported yet" message="Stock trades appear here as members of the House report them." />
          )
        }
        initialNumToRender={8}
        maxToRenderPerBatch={6}
        updateCellsBatchingPeriod={40}
        windowSize={9}
        removeClippedSubviews
      />
    </BrandRefreshView>
  );
}

const styles = themed(() => StyleSheet.create({
  list: { backgroundColor: colors.background },
  day: { paddingHorizontal: gutter, paddingTop: blockGap + 4, paddingBottom: 2 },
  content: { flexGrow: 1, paddingBottom: spacing.xxl },
  footer: { marginVertical: spacing.lg },
  end: { marginHorizontal: gutter, marginTop: sectionGap, marginBottom: spacing.xxl, gap: spacing.sm },
  source: { lineHeight: 18 },
}));
