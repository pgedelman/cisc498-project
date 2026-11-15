import { useNavigation } from "@react-navigation/native";
import { useQuery } from "@tanstack/react-query";
import { memo, type ReactNode, useCallback, useState } from "react";
import { StyleSheet, View } from "react-native";
import Animated from "react-native-reanimated";
import { AppText } from "../components/AppText";
import { BrandRefreshView, useBrandRefresh } from "../components/BrandRefresh";
import { HeaderActions } from "../components/HeaderActions";
import { InfoButton } from "../components/InfoButton";
import { type Entrance, Rise, useEntrance } from "../components/Rise";
import { LeaderLead } from "../components/InsiderLeads";
import { SegmentedControl } from "../components/SegmentedControl";
import { EmptyState, ErrorState } from "../components/StateViews";
import { StockRow } from "../components/StockRow";
import { AmountText, RowDivider, ScreenHeader, SkeletonRows, UpdatedLine } from "../components/ui";
import { useBound } from "../hooks/useBound";
import { useOpenInsider } from "../hooks/useInsider";
import { useInsiderFeed } from "../hooks/useInsiderFeed";
import { useSparklines } from "../hooks/usePrices";
import { fetchLeaderboard, type LeaderboardEntry, queryKeys, type SignalDirection } from "../lib/api";
import { errorMessage, OFFLINE_MESSAGE, waitingForConnection } from "../lib/errors";
import { formatCompactCurrency, formatShortDay } from "../lib/format";
import { colors, gutter, spacing, themed } from "../theme";

/** One company on the leaderboard, memoised with its tap bound here. */
const LeaderRow = memo(function LeaderRow({
  item,
  index,
  buying,
  enter,
  spark,
  onOpen,
}: {
  item: LeaderboardEntry;
  index: number;
  buying: boolean;
  enter: Entrance;
  spark: number[] | undefined;
  onOpen: (item: LeaderboardEntry) => void;
}) {
  const press = useBound(item, onOpen);
  const value = buying ? item.buy_value : item.sell_value;
  const people = buying ? item.buyers : item.sellers;
  return (
    <Rise enter={enter} index={index + 1}>
      <StockRow
        ticker={item.ticker}
        name={item.company_name}
        logoUrl={item.logo_url}
        rank={index + 1}
        meta={`${people} insider${people === 1 ? "" : "s"} \u00b7 ${formatShortDay(item.last_trade_date)}`}
        spark={spark}
        sparkWidth={46}
        right={<AmountText text={`${buying ? "+" : "\u2212"}${formatCompactCurrency(value)}`} tone={buying ? "buy" : "sell"} />}
        onPress={press}
        testID={`leader-row-${item.ticker}`}
      />
    </Rise>
  );
});

const keyOf = (item: LeaderboardEntry) => item.company_id;

/** Index companies ranked by how many dollars insiders put in (or took out) in 90 days. */
export function SignalsScreen({ segment }: { segment?: ReactNode }) {
  const navigation = useNavigation();
  const openInsider = useOpenInsider();
  const [direction, setDirection] = useState<SignalDirection>("buying");
  const board = useQuery({ queryKey: queryKeys.leaderboard(direction), queryFn: () => fetchLeaderboard(direction) });
  const rows = board.data ?? [];
  const sparks = useSparklines(rows.map((r) => r.company_id));
  const buying = direction === "buying";
  // The same newest filing the Live trades view reads (already cached), so both views agree on how old the data is.
  const newestFiling = useInsiderFeed("key").items[0]?.filing_date;
  const enter = useEntrance("insiders-leaders", !board.isPending);

  const openEntry = useCallback(
    (item: LeaderboardEntry) => navigation.navigate("CompanyDetail", { companyId: item.company_id, ticker: item.ticker }),
    [navigation],
  );
  const renderItem = useCallback(
    ({ item, index }: { item: LeaderboardEntry; index: number }) => (
      <LeaderRow item={item} index={index} buying={buying} enter={enter} spark={sparks.data?.[item.company_id]?.closes} onOpen={openEntry} />
    ),
    [buying, enter, sparks.data, openEntry],
  );

  const pull = useBrandRefresh(board.isRefetching, () => board.refetch());

  return (
    <BrandRefreshView refresh={pull}>
    <Animated.FlatList
      style={styles.list}
      data={rows}
      keyExtractor={keyOf}
      initialNumToRender={10}
      maxToRenderPerBatch={8}
      windowSize={9}
      renderItem={renderItem}
      ItemSeparatorComponent={RowDivider}
      contentContainerStyle={styles.content}
      {...pull.scroll}
      ListHeaderComponent={
        <View>
          <ScreenHeader title="Insiders" right={<HeaderActions />} />
          {segment}
          <View>
            <SegmentedControl
              variant="chips"
              inset={gutter}
              options={[
                { value: "buying", label: "Most bought" },
                { value: "selling", label: "Most sold" },
              ]}
              value={direction}
              onChange={setDirection}
            />
          </View>
          <UpdatedLine latest={newestFiling} kind="insiders" style={styles.updated} />
          <Rise enter={enter} index={0}>
            <LeaderLead
              rows={rows}
              direction={direction}
              loading={board.isPending && !board.isPaused}
              onOpen={(row) => navigation.navigate("CompanyDetail", { companyId: row.company_id, ticker: row.ticker })}
              onOpenInsider={(ref) => openInsider({ insider_cik: ref.cik, reporting_owner_name: ref.name })}
            />
          </Rise>
          <View style={styles.window}>
            <AppText variant="micro">Open-market trades, last 90 days</AppText>
            <InfoButton
              title="Insider leaderboard"
              lines={[
                "Companies in the S&P 1500 and Nasdaq-100, ranked by the dollars their own executives and directors spent buying (or received selling) on the open market in the last 90 days.",
                "Pre-planned 10b5-1 sales, tax sales, option cash-outs, stock awards and trades under $10K are left out.",
              ]}
            />
          </View>
        </View>
      }
      ListEmptyComponent={
        waitingForConnection(board) ? (
          <ErrorState message={OFFLINE_MESSAGE} onRetry={() => board.refetch()} />
        ) : board.isPending ? (
          <SkeletonRows />
        ) : board.isError ? (
          <ErrorState message={errorMessage(board.error)} onRetry={() => board.refetch()} />
        ) : (
          <EmptyState title={buying ? "No insider buying to rank" : "No insider selling to rank"} message="No open-market trades in the last 90 days." />
        )
      }
    />
    </BrandRefreshView>
  );
}

const styles = themed(() => StyleSheet.create({
  list: { backgroundColor: colors.background },
  content: { flexGrow: 1, paddingBottom: spacing.xxl },
  updated: { paddingTop: spacing.md, marginBottom: -spacing.xs },
  window: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: gutter,
    minHeight: 44,
    marginTop: spacing.xs,
  },
}));
