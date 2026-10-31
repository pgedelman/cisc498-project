import { useNavigation } from "@react-navigation/native";
import { useMemo, useState } from "react";
import { FlatList, RefreshControl, StyleSheet, View } from "react-native";
import { HeaderActions } from "../components/HeaderActions";
import { InfoButton } from "../components/InfoButton";
import { ReportFeedCard } from "../components/ReportParts";
import { SegmentedControl } from "../components/SegmentedControl";
import { EmptyState, ErrorState } from "../components/StateViews";
import { Divider, ScreenHeader, SkeletonRows } from "../components/ui";
import { useReportFeed } from "../hooks/useReports";
import { errorMessage } from "../lib/errors";
import { type FilingsSort, sortReports } from "../lib/reports";
import { colors, gutter, spacing } from "../theme";

const SORTS: { value: FilingsSort; label: string }[] = [
  { value: "newest", label: "Newest" },
  { value: "risks", label: "New risks" },
  { value: "growth", label: "Growing" },
  { value: "decline", label: "Shrinking" },
];

/** 10-K / 10-Q reports: what changed, and the numbers. */
export function FilingsScreen() {
  const navigation = useNavigation();
  const feed = useReportFeed();
  const [sort, setSort] = useState<FilingsSort>("newest");
  const rows = useMemo(() => sortReports(feed.data ?? [], sort), [feed.data, sort]);

  return (
    <FlatList
      style={styles.list}
      data={rows}
      keyExtractor={(r) => r.report_id}
      renderItem={({ item }) => (
        <ReportFeedCard
          row={item}
          onPress={() => navigation.navigate("FilingReport", { reportId: item.report_id, ticker: item.ticker })}
        />
      )}
      ItemSeparatorComponent={RowDivider}
      contentContainerStyle={styles.content}
      refreshControl={
        <RefreshControl refreshing={feed.isRefetching} onRefresh={() => feed.refetch()} tintColor={colors.textMuted} />
      }
      ListHeaderComponent={
        <View>
          <ScreenHeader
            title="Filings"
            right={
              <View style={styles.headerRight}>
                <InfoButton
                  title="10-K and 10-Q reports"
                  lines={[
                    "Every annual (10-K) and quarterly (10-Q) report from the S&P 1500 and Nasdaq-100, compared with the company's previous one of the same kind.",
                    "New and dropped risks are counted by code; revenue comes from the company's own XBRL data. The summaries are written by AI and every quote is checked word for word against the filing.",
                  ]}
                />
                <HeaderActions />
              </View>
            }
          />
          <View style={styles.controls}>
            <SegmentedControl variant="tabs" scrollable inset={gutter} options={SORTS} value={sort} onChange={setSort} />
          </View>
          <Divider />
        </View>
      }
      ListEmptyComponent={
        feed.isPending ? (
          <SkeletonRows />
        ) : feed.isError ? (
          <ErrorState message={errorMessage(feed.error)} onRetry={() => feed.refetch()} />
        ) : (
          <EmptyState
            icon="document-text-outline"
            title={sort === "newest" ? "No reports yet" : "Nothing matches"}
            message={sort === "newest" ? "Reports appear as companies file their 10-K and 10-Q." : "None of the latest reports match this filter."}
          />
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
  headerRight: { flexDirection: "row", alignItems: "center" },
  controls: { marginBottom: spacing.sm },
});
