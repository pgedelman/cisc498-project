import { memo, type ReactNode, useCallback, useState } from "react";
import { StyleSheet, View } from "react-native";
import Animated from "react-native-reanimated";
import { AppText } from "../components/AppText";
import { useTabBarSpace } from "../components/Frosted";
import { BrandRefreshView, useBrandRefresh } from "../components/BrandRefresh";
import { HeaderActions } from "../components/HeaderActions";
import { InfoButton } from "../components/InfoButton";
import { ChoiceMenu, ControlLine } from "../components/FilterMenu";
import { StakeRow } from "../components/StakeRow";
import { StakesLead } from "../components/StakesLead";
import { type Entrance, Rise, useEntrance } from "../components/Rise";
import { EmptyState, ErrorState } from "../components/StateViews";
import { RowDivider, ScreenHeader, SkeletonRows } from "../components/ui";
import { useBound } from "../hooks/useBound";
import { useNow } from "../hooks/useNow";
import { useOpenStake, useStakeFeed } from "../hooks/useStakes";
import { dayOf } from "../lib/dates";
import { errorMessage, OFFLINE_MESSAGE, waitingForConnection } from "../lib/errors";
import type { Stake } from "../lib/stakes";
import type { StakeFilter } from "../lib/stakesApi";
import { colors, gutter, sectionGap, spacing, themed } from "../theme";

const FILTERS: { value: StakeFilter; label: string; accessibilityLabel?: string }[] = [
  { value: "all", label: "All stakes" },
  { value: "13D", label: "Activist", accessibilityLabel: "Activist, Schedule 13D" },
  { value: "13G", label: "Passive", accessibilityLabel: "Passive, Schedule 13G" },
];

export const STAKE_NOTES = [
  "Whoever comes to own more than 5% of a listed company's shares must tell the SEC within days. The list shows the newest filings first.",
  "Activist: a Schedule 13D, filed by a holder who may try to influence the company. Its Item 4, “Purpose of Transaction”, says why, in the filer's own words.",
  "Passive: a Schedule 13G, the short form for passive holders, such as index funds and most institutions.",
  "Amended: an amendment (13D/A, 13G/A) reports a change, including a fall below 5%. The figures are as filed; the app adds nothing to them.",
  "From Schedule 13D and 13G filings on SEC EDGAR about companies the app follows. A filing reports the stake on the day of its event; holdings move after it.",
];

/** One row, memoised with its tap bound here; the first rows rise in with the screen's entrance, once. */
const StakeListRow = memo(function StakeListRow({ stake, index, enter, today, onOpen }: { stake: Stake; index: number; enter: Entrance; today: string; onOpen: (stake: Stake) => void }) {
  const press = useBound(stake, onOpen);
  return (
    <Rise enter={enter} index={index + 1}>
      <StakeRow stake={stake} today={today} onPress={press} />
    </Rise>
  );
});

const keyOf = (s: Stake) => s.id;

/**
 * Stakes: the newest Schedule 13D and 13G filings about companies the app
 * has, newest first, with a filter for activists and passive holders. `segment`
 * is the Insiders tab's view switcher.
 */
export function StakesScreen({ segment }: { segment?: ReactNode }) {
  // On an iPhone the tab bar is frosted and the list runs on under it: its end clears the bar.
  const barSpace = useTabBarSpace();
  const [filter, setFilter] = useState<StakeFilter>("all");
  const feed = useStakeFeed(filter);
  const now = useNow();
  const today = dayOf(now);
  const openStake = useOpenStake();
  const open = useCallback((s: Stake) => openStake(s.id), [openStake]);
  const enter = useEntrance("insiders-stakes", !feed.isPending);
  const renderItem = useCallback(({ item, index }: { item: Stake; index: number }) => <StakeListRow stake={item} index={index} enter={enter} today={today} onOpen={open} />, [today, open, enter]);
  const pull = useBrandRefresh(feed.isRefetching && !feed.isFetchingNextPage, () => feed.refetch());
  const rows = feed.rows;
  const onEnd = useCallback(() => {
    if (feed.hasNextPage && !feed.isFetchingNextPage) void feed.fetchNextPage();
  }, [feed]);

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
        onEndReached={onEnd}
        onEndReachedThreshold={0.6}
        ListHeaderComponent={
          <View>
            <ScreenHeader title="Insiders" right={<HeaderActions />} aside={<InfoButton title="5% stakes: 13D and 13G" lines={STAKE_NOTES} />} />
            {segment}
            {feed.notSwitchedOn ? null : (
              <ControlLine style={styles.filters}>
                <ChoiceMenu title="Show stakes" options={FILTERS} value={filter} onChange={setFilter} testID="stakes-filter" />
              </ControlLine>
            )}
            {feed.notSwitchedOn || feed.isError || waitingForConnection(feed) ? null : (
              <Rise enter={enter} index={0}>
                <StakesLead rows={rows} loading={feed.isPending} onOpen={open} />
              </Rise>
            )}
          </View>
        }
        {...pull.scroll}
        ListFooterComponent={
          rows.length > 0 && (feed.isFetchingNextPage || !feed.hasNextPage) ? (
            <View style={styles.end}>
              {feed.isFetchingNextPage ? <SkeletonRows rows={2} /> : null}
              {!feed.hasNextPage ? <AppText variant="tag">You're all caught up</AppText> : null}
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
              title="5% stakes aren't switched on yet"
              message="The app is ready to show who files Schedule 13D and 13G stakes in the companies it follows. The backend that reads them from the SEC has not been set up yet."
            />
          ) : feed.isError ? (
            <ErrorState message={errorMessage(feed.error)} onRetry={() => feed.refetch()} />
          ) : (
            <EmptyState
              label={filter === "all" ? "Nothing yet" : "No match"}
              title={filter === "13D" ? "No activist stakes yet" : filter === "13G" ? "No passive stakes yet" : "No 5% stakes yet"}
              message="Stakes appear here as the SEC's filings are read."
            />
          )
        }
        initialNumToRender={8}
        maxToRenderPerBatch={6}
        windowSize={9}
        removeClippedSubviews
      />
    </BrandRefreshView>
  );
}

const styles = themed(() => StyleSheet.create({
  list: { backgroundColor: colors.background },
  content: { flexGrow: 1, paddingBottom: spacing.xxl },
  filters: { marginBottom: spacing.sm },
  end: { marginHorizontal: gutter, marginTop: sectionGap, marginBottom: spacing.xxl, gap: spacing.sm },
}));
