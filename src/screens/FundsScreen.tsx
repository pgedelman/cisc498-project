import { memo, type ReactNode, useCallback, useMemo, useState } from "react";
import { StyleSheet, View } from "react-native";
import Animated from "react-native-reanimated";
import { AppText } from "../components/AppText";
import { useTabBarSpace } from "../components/Frosted";
import { BrandRefreshView, useBrandRefresh } from "../components/BrandRefresh";
import { type FundListItem, fundGroups, FundRow } from "../components/FundRow";
import { FundsLead } from "../components/FundsLead";
import { HeaderActions } from "../components/HeaderActions";
import { InfoButton } from "../components/InfoButton";
import { rankDelay } from "../components/RankBar";
import { type Entrance, Rise, useEntrance } from "../components/Rise";
import { ChoiceMenu, ControlLine } from "../components/FilterMenu";
import { EmptyState, ErrorState } from "../components/StateViews";
import { RowDivider, ScreenHeader, SkeletonRows } from "../components/ui";
import { useFunds, useOpenFund } from "../hooks/useFunds";
import { useNow } from "../hooks/useNow";
import { errorMessage, OFFLINE_MESSAGE, waitingForConnection } from "../lib/errors";
import { type Fund, FUND_NOTES, type FundSort, sortFunds } from "../lib/funds";
import { colors, gutter, sectionGap, spacing, themed } from "../theme";

const SORTS: { value: FundSort; label: string }[] = [
  { value: "size", label: "Largest" },
  { value: "changed", label: "Most changed" },
];

/** One row of the Funds view, memoised with its tap bound here: it redraws only when its own fund changes. */
const FundListRow = memo(function FundListRow({
  item,
  index,
  enter,
  now,
  max,
  onOpen,
}: {
  item: FundListItem;
  index: number;
  enter: Entrance;
  now: number;
  /** The largest fund's reported value while the list is ranked by size; null in any other order (no bars then). */
  max: number | null;
  onOpen: (fund: Fund) => void;
}) {
  const press = useCallback(() => item.type === "fund" && onOpen(item.fund), [item, onOpen]);
  return (
    <Rise enter={enter} index={index + 1}>
      {item.type === "header" ? (
        <AppText variant="tag" style={styles.quarter} numberOfLines={2} accessibilityRole="header" testID={item.id}>
          {item.text}
        </AppText>
      ) : (
        // Only the first screenful's bars grow in, with their rows; a row that mounts while scrolling is simply drawn.
        <FundRow fund={item.fund} now={now} onPress={press} group={item.dates} max={max} arrive={enter(index + 1) !== undefined} delay={rankDelay(index + 1)} />
      )}
    </Rise>
  );
});

const keyOf = (item: FundListItem) => item.id;

/** The hairline between two funds; none around a quarter's header. */
function FundDivider({ leadingItem, trailingItem }: { leadingItem?: FundListItem; trailingItem?: FundListItem }) {
  return leadingItem?.type === "header" || trailingItem?.type === "header" ? null : <RowDivider />;
}

/**
 * Funds: the holdings a short list of large, concentrated investment firms
 * report each quarter on SEC Form 13F, largest first, under a header for each
 * quarter that says which day the holdings are from and when they were
 * filed: the list is weeks old by its nature and says so once. `segment` is
 * the Insiders tab's view switcher.
 */
export function FundsScreen({ segment }: { segment?: ReactNode }) {
  // On an iPhone the tab bar is frosted and the list runs on under it: its end clears the bar.
  const barSpace = useTabBarSpace();
  const funds = useFunds();
  const [sort, setSort] = useState<FundSort>("size");
  const now = useNow();
  const enter = useEntrance("insiders-funds", !funds.isPending);
  const openFund = useOpenFund();
  const open = useCallback((fund: Fund) => openFund(fund.id), [openFund]);
  const all = useMemo(() => funds.data ?? [], [funds.data]);
  const rows = useMemo(() => sortFunds(all, sort), [all, sort]);
  // Day-level time is enough for the date lines: rows do not redraw every tick of the clock.
  const today = new Date(now).setHours(0, 0, 0, 0);
  const items = useMemo(() => fundGroups(rows, today), [rows, today]);
  // Ranked by size, the list is a bar chart: every row's bar is its reported value against the largest fund's.
  // In the other order (most changed) a bar would compare nothing, so there is none.
  const max = useMemo(() => (sort === "size" ? all.reduce((top, f) => Math.max(top, f.total_value ?? 0), 0) || null : null), [all, sort]);

  const renderItem = useCallback(
    ({ item, index }: { item: FundListItem; index: number }) => <FundListRow item={item} index={index} enter={enter} now={today} max={max} onOpen={open} />,
    [enter, today, max, open],
  );
  const pull = useBrandRefresh(funds.isRefetching, () => funds.refetch());

  return (
    <BrandRefreshView refresh={pull}>
      <Animated.FlatList
        style={styles.list}
        data={rows.length ? items : []}
        keyExtractor={keyOf}
        renderItem={renderItem}
        ItemSeparatorComponent={FundDivider}
        contentContainerStyle={[styles.content, barSpace ? { paddingBottom: spacing.xxl + barSpace } : null]}
      scrollIndicatorInsets={barSpace ? { bottom: barSpace } : undefined}
        ListHeaderComponent={
          <View>
            <ScreenHeader title="Insiders" right={<HeaderActions />} aside={<InfoButton title="Funds and Form 13F" lines={FUND_NOTES} />} />
            {segment}
            {funds.notSwitchedOn || (!funds.isPending && rows.length === 0) ? null : (
              <>
                <ControlLine>
                  <ChoiceMenu title="Order funds by" kind="Sort" options={SORTS} value={sort} onChange={setSort} testID="funds-sort" />
                </ControlLine>
                <Rise enter={enter} index={0}>
                  <FundsLead funds={all} loading={funds.isPending && !funds.isPaused} onOpen={open} />
                </Rise>
              </>
            )}
          </View>
        }
        {...pull.scroll}
        ListFooterComponent={
          rows.length > 0 ? (
            <View style={styles.end}>
              <AppText variant="tag">{`${rows.length} funds followed`}</AppText>
            </View>
          ) : undefined
        }
        ListEmptyComponent={
          waitingForConnection(funds) ? (
            <ErrorState message={OFFLINE_MESSAGE} onRetry={() => funds.refetch()} />
          ) : funds.isPending ? (
            <SkeletonRows />
          ) : funds.notSwitchedOn ? (
            <EmptyState
              label="Not switched on yet"
              title="Fund holdings aren't switched on yet"
              message="The app is ready to show what large investment firms report on Form 13F. The backend that collects the reports has not been set up yet."
            />
          ) : funds.isError ? (
            <ErrorState message={errorMessage(funds.error)} onRetry={() => funds.refetch()} />
          ) : (
            <EmptyState title="No fund holdings yet" message="Funds appear here once their quarterly 13F reports have been read." />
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
  // A quarter's header, like a day's in the other lists.
  quarter: { paddingHorizontal: gutter, paddingTop: 18, paddingBottom: 2 },
  end: { marginHorizontal: gutter, marginTop: sectionGap, marginBottom: spacing.xxl, gap: spacing.sm },
}));
