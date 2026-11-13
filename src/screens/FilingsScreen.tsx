import { useNavigation } from "@react-navigation/native";
import { useMemo, useState } from "react";
import { FlatList, RefreshControl, StyleSheet, View } from "react-native";
import { AppText } from "../components/AppText";
import { FilingLead } from "../components/FilingLead";
import { HeaderActions } from "../components/HeaderActions";
import { InfoButton } from "../components/InfoButton";
import { ReportFeedCard } from "../components/ReportParts";
import { Rise, useEntrance } from "../components/Rise";
import { SegmentedControl } from "../components/SegmentedControl";
import { EmptyState, ErrorState } from "../components/StateViews";
import { RowDivider, ScreenHeader, SkeletonRows, UpdatedLine } from "../components/ui";
import { useReportFeed } from "../hooks/useReports";
import { errorMessage } from "../lib/errors";
import { newest } from "../lib/freshness";
import { pickLeadReport } from "../lib/headline";
import { type FilingsSort, sortReports } from "../lib/reports";
import { colors, gutter, spacing, themed } from "../theme";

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
  const enter = useEntrance("filings", !feed.isPending);
  const lead = useMemo(() => pickLeadReport(rows, sort !== "newest"), [rows, sort]);

  return (
    <FlatList
      style={styles.list}
      data={rows}
      keyExtractor={(r) => r.report_id}
      renderItem={({ item, index }) => (
        <Rise enter={enter} index={index + 1}>
          <ReportFeedCard
            row={item}
            onPress={() => navigation.navigate("FilingReport", { reportId: item.report_id, ticker: item.ticker })}
          />
        </Rise>
      )}
      ItemSeparatorComponent={RowDivider}
      contentContainerStyle={styles.content}
      refreshControl={
        <RefreshControl refreshing={feed.isRefetching} onRefresh={() => feed.refetch()} tintColor={colors.textMuted} />
      }
      ListHeaderComponent={
        <View>
          <ScreenHeader title="Filings" right={<HeaderActions />} />
          <SegmentedControl variant="chips" inset={gutter} options={SORTS} value={sort} onChange={setSort} />
          <UpdatedLine latest={newest((feed.data ?? []).map((r) => r.filed_at))} kind="filings" style={styles.updated} />
          <Rise enter={enter} index={0}>
            <FilingLead
              row={lead}
              loading={feed.isPending}
              onOpen={(row) => navigation.navigate("FilingReport", { reportId: row.report_id, ticker: row.ticker })}
            />
          </Rise>
          <View style={styles.statusRow}>
            <AppText variant="micro">10-K and 10-Q reports, compared with the last one</AppText>
            <InfoButton
              title="10-K and 10-Q reports"
              lines={[
                "Every annual (10-K) and quarterly (10-Q) report from the S&P 1500 and Nasdaq-100, compared with the company's previous one of the same kind.",
                "New and dropped risks are counted by code; revenue comes from the company's own XBRL data. The summaries are written by AI and every quote is checked word for word against the filing.",
              ]}
            />
          </View>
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

const styles = themed(() => StyleSheet.create({
  list: { backgroundColor: colors.background },
  content: { flexGrow: 1, paddingBottom: spacing.xxl },
  updated: { paddingTop: spacing.md, marginBottom: -spacing.xs },
  statusRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: gutter,
    minHeight: 44,
    marginTop: spacing.xs,
  },
}));
