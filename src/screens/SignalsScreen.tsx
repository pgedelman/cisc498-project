import { useNavigation } from "@react-navigation/native";
import { useQuery } from "@tanstack/react-query";
import { type ReactNode, useState } from "react";
import { StyleSheet, View } from "react-native";
import Animated from "react-native-reanimated";
import { AppText } from "../components/AppText";
import { BrandRefreshView, useBrandRefresh } from "../components/BrandRefresh";
import { HeaderActions } from "../components/HeaderActions";
import { InfoButton } from "../components/InfoButton";
import { Rise, useEntrance } from "../components/Rise";
import { LeaderLead } from "../components/InsiderLeads";
import { SegmentedControl } from "../components/SegmentedControl";
import { EmptyState, ErrorState } from "../components/StateViews";
import { StockRow } from "../components/StockRow";
import { AmountText, RowDivider, ScreenHeader, SkeletonRows, UpdatedLine } from "../components/ui";
import { useOpenInsider } from "../hooks/useInsider";
import { useInsiderFeed } from "../hooks/useInsiderFeed";
import { useSparklines } from "../hooks/usePrices";
import { fetchLeaderboard, type LeaderboardEntry, queryKeys, type SignalDirection } from "../lib/api";
import { errorMessage, OFFLINE_MESSAGE, waitingForConnection } from "../lib/errors";
import { formatCompactCurrency, formatShortDay } from "../lib/format";
import { colors, gutter, spacing, themed } from "../theme";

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

  const renderItem = ({ item, index }: { item: LeaderboardEntry; index: number }) => {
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
        spark={sparks.data?.[item.company_id]?.closes}
        sparkWidth={46}
        right={<AmountText text={`${buying ? "+" : "\u2212"}${formatCompactCurrency(value)}`} tone={buying ? "buy" : "sell"} />}
        onPress={() => navigation.navigate("CompanyDetail", { companyId: item.company_id, ticker: item.ticker })}
        testID={`leader-row-${item.ticker}`}
      />
      </Rise>
    );
  };

  const pull = useBrandRefresh(board.isRefetching, () => board.refetch());

  return (
    <BrandRefreshView refresh={pull}>
    <Animated.FlatList
      style={styles.list}
      data={rows}
      keyExtractor={(item) => item.company_id}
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
