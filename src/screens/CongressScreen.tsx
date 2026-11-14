import { useNavigation } from "@react-navigation/native";
import { type ReactNode, useCallback, useRef, useState } from "react";
import { ActivityIndicator, StyleSheet, View, type ViewToken } from "react-native";
import Animated from "react-native-reanimated";
import { AppText } from "../components/AppText";
import { BrandRefreshView, useBrandRefresh } from "../components/BrandRefresh";
import { CongressLead } from "../components/CongressLead";
import { CongressRow } from "../components/CongressRow";
import { HeaderActions } from "../components/HeaderActions";
import { InfoButton } from "../components/InfoButton";
import { Rise, useEntrance } from "../components/Rise";
import { EmptyState, ErrorState } from "../components/StateViews";
import { type ChipGroup, ToggleChips } from "../components/ToggleChips";
import { RowDivider, ScreenHeader, SkeletonRows } from "../components/ui";
import { useCongressCoverage, useCongressFeed, useOpenMember } from "../hooks/useCongress";
import { useNow } from "../hooks/useNow";
import { useLazySparklines } from "../hooks/usePrices";
import { type CongressFilters, type CongressParty, type CongressSide, type CongressSize, type CongressTrade, NO_CONGRESS_FILTERS } from "../lib/congress";
import { errorMessage, OFFLINE_MESSAGE, waitingForConnection } from "../lib/errors";
import { colors, gutter, spacing, themed } from "../theme";

type FilterKey = "side" | "party" | "size";

const FILTER_GROUPS: ChipGroup<FilterKey>[] = [
  { key: "side", label: "Direction", options: [{ value: "buys", label: "Buys" }, { value: "sells", label: "Sells" }] },
  { key: "party", label: "Party", options: [{ value: "D", label: "Democrats" }, { value: "R", label: "Republicans" }] },
  {
    key: "size",
    label: "Size",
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
];

/** "Filed today", "Filed yesterday", or "Filed Mon, Nov 9" for the day a report reached the Clerk. */
function filedLabel(day: string, now: number): string {
  const [y, m, d] = day.split("-").map(Number);
  const date = new Date(y, m - 1, d);
  const days = Math.round((new Date(now).setHours(0, 0, 0, 0) - date.getTime()) / 86_400_000);
  if (days <= 0) return "Filed today";
  if (days === 1) return "Filed yesterday";
  return `Filed ${date.toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric", ...(date.getFullYear() === new Date(now).getFullYear() ? {} : { year: "numeric" }) })}`;
}

/** Three months of closes behind each row's small chart. */
const ROW_POINTS = 63;
const VIEWABILITY = { itemVisiblePercentThreshold: 10, minimumViewTime: 120 };

/**
 * Congress: stock trades reported by members of the House, newest report
 * first. `segment` is the Insiders tab's view switcher, shown under the title.
 */
export function CongressScreen({ segment }: { segment?: ReactNode }) {
  const navigation = useNavigation();
  const [filters, setFilters] = useState<CongressFilters>(NO_CONGRESS_FILTERS);
  const feed = useCongressFeed(filters);
  const coverage = useCongressCoverage(!feed.notSwitchedOn && !feed.isPending);
  const now = useNow();
  const enter = useEntrance("insiders-congress", !feed.isPending);
  const openMember = useOpenMember();
  const rows = feed.items;
  const filtered = !!(filters.side || filters.party || filters.size);

  const open = useCallback(
    (trade: CongressTrade) => {
      if (trade.company) navigation.navigate("CompanyDetail", { companyId: trade.company.id, ticker: trade.company.ticker });
      else openMember(trade.member_id);
    },
    [navigation, openMember],
  );

  // Each row's small chart loads when the row comes into view.
  const { lines, want } = useLazySparklines(ROW_POINTS);
  const onViewable = useRef(({ viewableItems }: { viewableItems: ViewToken[] }) => {
    want(viewableItems.map((v) => (v.item as CongressTrade).company?.id ?? "").filter(Boolean));
  }).current;

  const renderItem = useCallback(
    ({ item, index }: { item: CongressTrade; index: number }) => {
      const day = filedLabel(item.filed_date, now);
      const previous = index > 0 ? filedLabel(rows[index - 1].filed_date, now) : null;
      return (
        <Rise enter={enter} index={index + 1}>
          {day !== previous ? <AppText variant="eyebrow" style={styles.day} accessibilityRole="header">{day}</AppText> : null}
          <CongressRow
            trade={item}
            now={now}
            variant="feed"
            chart={item.company ? lines[item.company.id] ?? null : undefined}
            onPress={() => open(item)}
            onOpenMember={() => openMember(item.member_id)}
          />
        </Rise>
      );
    },
    [now, rows, enter, lines, open, openMember],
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
        keyExtractor={(row) => row.id}
        onViewableItemsChanged={onViewable}
        viewabilityConfig={VIEWABILITY}
        renderItem={renderItem}
        ItemSeparatorComponent={RowDivider}
        contentContainerStyle={styles.content}
        ListHeaderComponent={
          <View>
            <ScreenHeader title="Insiders" right={<HeaderActions />} aside={<InfoButton title="Congress trades" lines={CONGRESS_NOTES} />} />
            {segment}
            {feed.notSwitchedOn ? null : (
              <>
                <ToggleChips
                  groups={FILTER_GROUPS}
                  value={{ side: filters.side, party: filters.party, size: filters.size ? String(filters.size) : null }}
                  onChange={setFilter}
                  inset={gutter}
                  testID="congress-filters"
                />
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
              <AppText variant="eyebrow">You're all caught up</AppText>
              <AppText variant="micro" style={styles.source}>
                {`From Periodic Transaction Reports filed with the Clerk of the House. Amounts are the ranges the law asks for, not exact figures.${
                  unread > 0 ? ` ${unread} report${unread === 1 ? " was" : "s were"} filed on paper and cannot be read by machine; ${unread === 1 ? "it is" : "they are"} linked on the member's page.` : ""
                }`}
              </AppText>
            </View>
          ) : null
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
              message="This version of the app can show the stock trades members of the House report. The backend that collects them has not been set up for this project yet, so there is nothing to show."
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
        initialNumToRender={10}
        windowSize={9}
        removeClippedSubviews
      />
    </BrandRefreshView>
  );
}

const styles = themed(() => StyleSheet.create({
  list: { backgroundColor: colors.background },
  day: { paddingHorizontal: gutter, paddingTop: 18, paddingBottom: 2 },
  content: { flexGrow: 1, paddingBottom: spacing.xxl },
  footer: { marginVertical: spacing.lg },
  end: { marginHorizontal: gutter, marginTop: spacing.xl, marginBottom: spacing.xxl, paddingTop: spacing.lg, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border, gap: spacing.sm },
  source: { lineHeight: 18 },
}));
