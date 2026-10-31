import { useNavigation } from "@react-navigation/native";
import { useQuery } from "@tanstack/react-query";
import { type ReactNode, useState } from "react";
import { FlatList, RefreshControl, StyleSheet, View } from "react-native";
import { AppText } from "../components/AppText";
import { HeaderActions } from "../components/HeaderActions";
import { InfoButton } from "../components/InfoButton";
import { SegmentedControl } from "../components/SegmentedControl";
import { EmptyState, ErrorState } from "../components/StateViews";
import { StockRow } from "../components/StockRow";
import { AmountText, Divider, ScreenHeader, SkeletonRows } from "../components/ui";
import { useSparklines } from "../hooks/usePrices";
import { fetchLeaderboard, type LeaderboardEntry, queryKeys, type SignalDirection } from "../lib/api";
import { errorMessage } from "../lib/errors";
import { formatCompactCurrency, formatShortDay } from "../lib/format";
import { colors, gutter, spacing } from "../theme";

/** Index companies ranked by how many dollars insiders put in (or took out) in 90 days. */
export function SignalsScreen({ segment }: { segment?: ReactNode }) {
  const navigation = useNavigation();
  const [direction, setDirection] = useState<SignalDirection>("buying");
  const board = useQuery({ queryKey: queryKeys.leaderboard(direction), queryFn: () => fetchLeaderboard(direction) });
  const rows = board.data ?? [];
  const sparks = useSparklines(rows.map((r) => r.company_id));
  const buying = direction === "buying";

  const renderItem = ({ item, index }: { item: LeaderboardEntry; index: number }) => {
    const value = buying ? item.buy_value : item.sell_value;
    const people = buying ? item.buyers : item.sellers;
    return (
      <StockRow
        ticker={item.ticker}
        name={item.company_name}
        logoUrl={item.logo_url}
        meta={`${people} insider${people === 1 ? "" : "s"} \u00b7 latest ${formatShortDay(item.last_trade_date)}`}
        spark={sparks.data?.[item.company_id]?.closes}
        right={
          <>
            <AmountText text={`${buying ? "+" : "\u2212"}${formatCompactCurrency(value)}`} tone={buying ? "buy" : "sell"} />
            <AppText variant="micro" tabular>#{index + 1}</AppText>
          </>
        }
        onPress={() => navigation.navigate("CompanyDetail", { companyId: item.company_id, ticker: item.ticker })}
        testID={`leader-row-${item.ticker}`}
      />
    );
  };

  return (
    <FlatList
      style={styles.list}
      data={rows}
      keyExtractor={(item) => item.company_id}
      renderItem={renderItem}
      ItemSeparatorComponent={RowDivider}
      contentContainerStyle={styles.content}
      refreshControl={
        <RefreshControl refreshing={board.isRefetching} onRefresh={() => board.refetch()} tintColor={colors.textMuted} />
      }
      ListHeaderComponent={
        <View>
          <ScreenHeader title="Insiders" right={<HeaderActions />} />
          <View style={styles.segmentRow}>{segment}</View>
          <View style={styles.controls}>
            <SegmentedControl
              variant="tabs"
              options={[
                { value: "buying", label: "Most bought" },
                { value: "selling", label: "Most sold" },
              ]}
              value={direction}
              onChange={setDirection}
            />
          </View>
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
          <Divider />
        </View>
      }
      ListEmptyComponent={
        board.isPending ? (
          <SkeletonRows />
        ) : board.isError ? (
          <ErrorState message={errorMessage(board.error)} onRetry={() => board.refetch()} />
        ) : (
          <EmptyState icon="stats-chart-outline" title="Nothing yet" message="No open-market insider trades in 90 days." />
        )
      }
    />
  );
}

function RowDivider() {
  return <Divider inset={gutter + 40 + spacing.md} />;
}

const styles = StyleSheet.create({
  list: { backgroundColor: colors.background },
  content: { flexGrow: 1, paddingBottom: spacing.xxl },
  segmentRow: { paddingRight: gutter },
  controls: { paddingHorizontal: gutter },
  window: { flexDirection: "row", alignItems: "center", gap: spacing.sm, paddingHorizontal: gutter, paddingTop: spacing.sm, paddingBottom: spacing.sm },
});
