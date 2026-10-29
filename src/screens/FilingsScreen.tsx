import { useNavigation } from "@react-navigation/native";
import { useMemo, useState } from "react";
import { FlatList, RefreshControl, StyleSheet, View } from "react-native";
import { AppText } from "../components/AppText";
import { HeaderActions } from "../components/HeaderActions";
import { ReportFeedCard } from "../components/ReportParts";
import { SegmentedControl } from "../components/SegmentedControl";
import { EmptyState, ErrorState, LoadingView } from "../components/StateViews";
import { Divider, ScreenHeader } from "../components/ui";
import { useReportFeed } from "../hooks/useReports";
import { errorMessage } from "../lib/errors";
import { type FilingsSort, sortReports } from "../lib/reports";
import { colors, gutter, spacing } from "../theme";

const SORTS: { value: FilingsSort; label: string }[] = [
  { value: "newest", label: "Newest" },
  { value: "best", label: "Highest score" },
  { value: "worst", label: "Lowest score" },
  { value: "risks", label: "New risks" },
];

const NOTES: Record<FilingsSort, string> = {
  newest: "Every new 10-K (annual) and 10-Q (quarterly) report we analysed, newest first.",
  best: "Growing revenue and cash flow, profits, and few new risks.",
  worst: "Shrinking numbers, losses, or many new and reworded risks.",
  risks: "Filings that added risk factors since the company's previous report.",
};


/** 10-K / 10-Q reports: score, what changed, and the numbers. */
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
          <ScreenHeader title="Filings" subtitle="What companies had to admit in their 10-K and 10-Q reports." right={<HeaderActions />} />
          <SegmentedControl variant="tabs" scrollable inset={gutter} options={SORTS} value={sort} onChange={setSort} />
          <AppText variant="caption" style={styles.note}>
            {NOTES[sort]} The Report Score (0-100) comes only from the reported numbers and counted risk changes; the
            written summaries are explained, never scored.
          </AppText>
          <Divider />
        </View>
      }
      ListEmptyComponent={
        feed.isPending ? (
          <LoadingView label="Loading reports..." />
        ) : feed.isError ? (
          <ErrorState message={errorMessage(feed.error)} onRetry={() => feed.refetch()} />
        ) : (
          <EmptyState
            icon="document-text-outline"
            title={sort === "risks" ? "No new risks" : "No reports yet"}
            message={
              sort === "risks"
                ? "None of the latest filings added a risk factor."
                : "Reports appear as companies on watchlists and with recent insider buying file their 10-K and 10-Q."
            }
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
  note: { paddingHorizontal: gutter, marginTop: spacing.md, marginBottom: spacing.md },
});
