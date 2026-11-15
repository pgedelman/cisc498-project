import { memo, type ReactNode, useCallback, useMemo, useState } from "react";
import { StyleSheet, View } from "react-native";
import Animated from "react-native-reanimated";
import { AppText } from "../components/AppText";
import { BrandRefreshView, useBrandRefresh } from "../components/BrandRefresh";
import { FundRow } from "../components/FundRow";
import { FundsLead } from "../components/FundsLead";
import { HeaderActions } from "../components/HeaderActions";
import { InfoButton } from "../components/InfoButton";
import { type Entrance, Rise, useEntrance } from "../components/Rise";
import { SegmentedControl } from "../components/SegmentedControl";
import { EmptyState, ErrorState } from "../components/StateViews";
import { RowDivider, ScreenHeader, SkeletonRows } from "../components/ui";
import { useBound } from "../hooks/useBound";
import { useFunds, useOpenFund } from "../hooks/useFunds";
import { useNow } from "../hooks/useNow";
import { errorMessage, OFFLINE_MESSAGE, waitingForConnection } from "../lib/errors";
import { type Fund, FUND_NOTES, type FundSort, longDay, reportingProgress, sortFunds } from "../lib/funds";
import { colors, gutter, spacing, themed } from "../theme";

const SORTS: { value: FundSort; label: string }[] = [
  { value: "size", label: "Largest" },
  { value: "changed", label: "Most changed" },
];

/** One row of the Funds view, memoised with its tap bound here: it redraws only when its own fund changes. */
const FundListRow = memo(function FundListRow({ fund, index, enter, now, onOpen }: { fund: Fund; index: number; enter: Entrance; now: number; onOpen: (fund: Fund) => void }) {
  const press = useBound(fund, onOpen);
  return (
    <Rise enter={enter} index={index + 1}>
      <FundRow fund={fund} now={now} onPress={press} />
    </Rise>
  );
});

const keyOf = (fund: Fund) => fund.id;

/**
 * Funds: the holdings a short list of large, concentrated investment firms
 * report each quarter on SEC Form 13F, largest first. Every row says which
 * day its holdings are from and when they were filed: the list is weeks old
 * by its nature and says so. `segment` is the Insiders tab's view switcher.
 */
export function FundsScreen({ segment }: { segment?: ReactNode }) {
  const funds = useFunds();
  const [sort, setSort] = useState<FundSort>("size");
  const now = useNow();
  const enter = useEntrance("insiders-funds", !funds.isPending);
  const openFund = useOpenFund();
  const open = useCallback((fund: Fund) => openFund(fund.id), [openFund]);
  const all = useMemo(() => funds.data ?? [], [funds.data]);
  const rows = useMemo(() => sortFunds(all, sort), [all, sort]);
  const progress = useMemo(() => reportingProgress(all), [all]);
  // Day-level time is enough for the date line: rows do not redraw every tick of the clock.
  const today = new Date(now).setHours(0, 0, 0, 0);

  const renderItem = useCallback(
    ({ item, index }: { item: Fund; index: number }) => <FundListRow fund={item} index={index} enter={enter} now={today} onOpen={open} />,
    [enter, today, open],
  );
  const pull = useBrandRefresh(funds.isRefetching, () => funds.refetch());
  const waiting = progress && progress.reported < progress.total;

  return (
    <BrandRefreshView refresh={pull}>
      <Animated.FlatList
        style={styles.list}
        data={rows}
        keyExtractor={keyOf}
        renderItem={renderItem}
        ItemSeparatorComponent={RowDivider}
        contentContainerStyle={styles.content}
        ListHeaderComponent={
          <View>
            <ScreenHeader title="Insiders" right={<HeaderActions />} aside={<InfoButton title="Funds and Form 13F" lines={FUND_NOTES} />} />
            {segment}
            {funds.notSwitchedOn || (!funds.isPending && rows.length === 0) ? null : (
              <>
                <SegmentedControl variant="chips" options={SORTS} value={sort} onChange={setSort} inset={gutter} />
                {progress ? (
                  <AppText variant="eyebrow" style={styles.asOf} numberOfLines={2} testID="funds-as-of">
                    {waiting
                      ? `Form 13F · ${progress.reported} of ${progress.total} have filed ${progress.label} · the rest show the quarter before`
                      : `Form 13F · holdings as of ${longDay(progress.period)}`}
                  </AppText>
                ) : null}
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
              <AppText variant="eyebrow">{`${rows.length} funds followed`}</AppText>
              <AppText variant="micro" style={styles.source}>
                From Form 13F reports filed with the SEC. A 13F lists long US-listed positions on a quarter's last day and is filed up to 45 days later: it is a snapshot, not what a fund holds today. Shorts, cash, bonds and most foreign shares are not in it.
              </AppText>
            </View>
          ) : null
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
  asOf: { paddingHorizontal: gutter, paddingTop: spacing.lg, lineHeight: 18 },
  end: { marginHorizontal: gutter, marginTop: spacing.xl, marginBottom: spacing.xxl, paddingTop: spacing.lg, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border, gap: spacing.sm },
  source: { lineHeight: 18 },
}));
