import { useNavigation } from "@react-navigation/native";
import { dayWordInline } from "../lib/dates";
import { useQuery } from "@tanstack/react-query";
import { memo, type ReactNode, useCallback, useState } from "react";
import { StyleSheet, View } from "react-native";
import Animated from "react-native-reanimated";
import { MetaLine } from "../components/AppText";
import { useTabBarSpace } from "../components/Frosted";
import { BrandRefreshView, useBrandRefresh } from "../components/BrandRefresh";
import { HeaderActions } from "../components/HeaderActions";
import { InfoButton } from "../components/InfoButton";
import { type Entrance, Rise, useEntrance } from "../components/Rise";
import { LeaderLead } from "../components/InsiderLeads";
import { ChoiceMenu, ControlLine } from "../components/FilterMenu";
import { EmptyState, ErrorState } from "../components/StateViews";
import { RowPressable } from "../components/Touchable";
import { RankBar, rankDelay } from "../components/RankBar";
import { AmountText, feedRow, RowDivider, RowLines, rowTitle, ScreenHeader, SkeletonRows, TickerAvatar } from "../components/ui";
import { useBound } from "../hooks/useBound";
import { useOpenInsider } from "../hooks/useInsider";
import { useInsiderFeed } from "../hooks/useInsiderFeed";
import { fetchLeaderboard, type LeaderboardEntry, queryKeys, type SignalDirection } from "../lib/api";
import { errorMessage, OFFLINE_MESSAGE, waitingForConnection } from "../lib/errors";
import { formatCompactCurrency } from "../lib/format";
import { avatarSize, colors, spacing, themed } from "../theme";

/**
 * One company on the leaderboard, memoised with its tap bound here. Along
 * its foot, over the hairline that parts it from the next row, a thin bar is
 * its dollars against the list's largest (`MagnitudeBar`): the rule under a
 * row is drawn heavier for as far as the row's value reaches, so the ranking
 * reads as a bar chart with no second thing to read and no taller row. The
 * amount beside it already says the figure, in its colour; the bar is a
 * quiet grey.
 */
const LeaderRow = memo(function LeaderRow({
  item,
  index,
  buying,
  max,
  enter,
  onOpen,
}: {
  item: LeaderboardEntry;
  index: number;
  buying: boolean;
  /** The largest value in the list (the first row's): the same for every row, so the lengths compare. */
  max: number;
  enter: Entrance;
  onOpen: (item: LeaderboardEntry) => void;
}) {
  const press = useBound(item, onOpen);
  const value = buying ? item.buy_value : item.sell_value;
  const people = buying ? item.buyers : item.sellers;
  const insiders = `${people} insider${people === 1 ? "" : "s"}`;
  const amount = `${buying ? "+" : "\u2212"}${formatCompactCurrency(value)}`;
  const last = dayWordInline(item.last_trade_date);
  // Two lines: "1 · RSG · Republic Services" with the dollars at the right, then how many insiders and the last trade.
  return (
    <Rise enter={enter} index={index + 1}>
      <RowPressable
        onPress={press}
        style={feedRow.row}
        accessibilityRole="button"
        accessibilityLabel={`${index + 1}. ${item.ticker}, ${item.company_name}, ${amount} ${buying ? "bought" : "sold"} by ${insiders}, last ${last}`}
        testID={`leader-row-${item.ticker}`}
      >
        <TickerAvatar ticker={item.ticker} logoUrl={item.logo_url} size={avatarSize} />
        <RowLines
          title={rowTitle(String(index + 1), item.ticker, item.company_name)}
          amount={<AmountText text={amount} tone={buying ? "buy" : "sell"} />}
          meta={<MetaLine parts={[insiders, last]} />}
        />
        {/* Only the first screenful grows in, with the rows; a row that mounts while scrolling is simply drawn. */}
        <RankBar value={value} max={max} arrive={enter(index + 1) !== undefined} delay={rankDelay(index + 1)} testID="leader-bar" />
      </RowPressable>
    </Rise>
  );
});

const keyOf = (item: LeaderboardEntry) => item.company_id;

const DIRECTIONS: { value: SignalDirection; label: string }[] = [
  { value: "buying", label: "Most bought" },
  { value: "selling", label: "Most sold" },
];

/** Index companies ranked by how many dollars insiders put in (or took out) in 90 days. */
export function SignalsScreen({ segment }: { segment?: ReactNode }) {
  // On an iPhone the tab bar is frosted and the list runs on under it: its end clears the bar.
  const barSpace = useTabBarSpace();
  const navigation = useNavigation();
  const openInsider = useOpenInsider();
  const [direction, setDirection] = useState<SignalDirection>("buying");
  const board = useQuery({ queryKey: queryKeys.leaderboard(direction), queryFn: () => fetchLeaderboard(direction) });
  const rows = board.data ?? [];
  const buying = direction === "buying";
  // The same newest filing the Live trades view reads (already cached), so both views agree on how old the data is.
  const newestFiling = useInsiderFeed("key").items[0]?.filing_date;
  const enter = useEntrance("insiders-leaders", !board.isPending);

  const openEntry = useCallback(
    (item: LeaderboardEntry) => navigation.navigate("CompanyDetail", { companyId: item.company_id, ticker: item.ticker }),
    [navigation],
  );
  // The list is ranked, so its first row holds the largest value: every row's bar is drawn against it.
  const max = rows.reduce((top, r) => Math.max(top, buying ? r.buy_value : r.sell_value), 0);
  const renderItem = useCallback(
    ({ item, index }: { item: LeaderboardEntry; index: number }) => (
      <LeaderRow item={item} index={index} buying={buying} max={max} enter={enter} onOpen={openEntry} />
    ),
    [buying, max, enter, openEntry],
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
      contentContainerStyle={[styles.content, barSpace ? { paddingBottom: spacing.xxl + barSpace } : null]}
      scrollIndicatorInsets={barSpace ? { bottom: barSpace } : undefined}
      {...pull.scroll}
      ListHeaderComponent={
        <View>
          <ScreenHeader
            title="Insiders"
            right={<HeaderActions />}
            aside={
              <InfoButton
                title="Insider leaderboard"
                lines={[
                  "Companies in the S&P 1500 and Nasdaq-100, ranked by the dollars their own executives and directors spent buying (or received selling) on the open market in the last 90 days.",
                  "Pre-planned 10b5-1 sales, tax sales, option cash-outs, stock awards and trades under $10K are left out.",
                ]}
              />
            }
          />
          {segment}
          <ControlLine latest={newestFiling} kind="insiders">
            <ChoiceMenu title="Rank companies by" kind="Sort" options={DIRECTIONS} value={direction} onChange={setDirection} testID="leader-direction" />
          </ControlLine>
          <Rise enter={enter} index={0}>
            <LeaderLead
              rows={rows}
              direction={direction}
              loading={board.isPending && !board.isPaused}
              onOpen={(row) => navigation.navigate("CompanyDetail", { companyId: row.company_id, ticker: row.ticker })}
              onOpenInsider={(ref) => openInsider({ insider_cik: ref.cik, reporting_owner_name: ref.name })}
            />
          </Rise>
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
}));
