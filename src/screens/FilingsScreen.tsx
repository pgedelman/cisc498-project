import { useNavigation } from "@react-navigation/native";
import { memo, useCallback, useMemo, useState } from "react";
import { StyleSheet, View } from "react-native";
import Animated from "react-native-reanimated";
import { AppText } from "../components/AppText";
import { BrandRefreshView, useBrandRefresh } from "../components/BrandRefresh";
import { FilingLead } from "../components/FilingLead";
import { HeaderActions } from "../components/HeaderActions";
import { InfoButton } from "../components/InfoButton";
import { ReportFeedCard } from "../components/ReportParts";
import { type Entrance, Rise, useEntrance } from "../components/Rise";
import { SegmentedControl } from "../components/SegmentedControl";
import { EmptyState, ErrorState } from "../components/StateViews";
import { ReportRowsSkeleton } from "../components/Skeletons";
import { RowDivider, ScreenHeader, UpdatedLine } from "../components/ui";
import { useBound } from "../hooks/useBound";
import { useReportFeed } from "../hooks/useReports";
import { errorMessage, OFFLINE_MESSAGE, waitingForConnection } from "../lib/errors";
import { newest } from "../lib/freshness";
import { pickLeadReport } from "../lib/headline";
import { type FilingsSort, type ReportFeedRow, sortReports } from "../lib/reports";
import { colors, gutter, spacing, themed } from "../theme";

const SORTS: { value: FilingsSort; label: string }[] = [
  { value: "newest", label: "Newest" },
  { value: "risks", label: "New risks" },
  { value: "growth", label: "Growing" },
  { value: "decline", label: "Shrinking" },
];

/** One report in the list, memoised with its tap bound here. */
const FilingRow = memo(function FilingRow({ row, index, enter, onOpen }: { row: ReportFeedRow; index: number; enter: Entrance; onOpen: (row: ReportFeedRow) => void }) {
  const press = useBound(row, onOpen)!;
  return (
    <Rise enter={enter} index={index + 1}>
      <ReportFeedCard row={row} onPress={press} />
    </Rise>
  );
});

const keyOf = (row: ReportFeedRow) => row.report_id;

/** 10-K / 10-Q reports: what changed, and the numbers. */
export function FilingsScreen() {
  const navigation = useNavigation();
  const feed = useReportFeed();
  const [sort, setSort] = useState<FilingsSort>("newest");
  const rows = useMemo(() => sortReports(feed.data ?? [], sort), [feed.data, sort]);
  const enter = useEntrance("filings", !feed.isPending);
  const lead = useMemo(() => pickLeadReport(rows, sort !== "newest"), [rows, sort]);

  const pull = useBrandRefresh(feed.isRefetching, () => feed.refetch());
  const openReport = useCallback(
    (row: ReportFeedRow) => navigation.navigate("FilingReport", { reportId: row.report_id, ticker: row.ticker }),
    [navigation],
  );
  const renderItem = useCallback(
    ({ item, index }: { item: ReportFeedRow; index: number }) => <FilingRow row={item} index={index} enter={enter} onOpen={openReport} />,
    [enter, openReport],
  );

  return (
    <BrandRefreshView refresh={pull}>
    <Animated.FlatList
      style={styles.list}
      data={rows}
      keyExtractor={keyOf}
      renderItem={renderItem}
      initialNumToRender={8}
      maxToRenderPerBatch={8}
      updateCellsBatchingPeriod={40}
      windowSize={9}
      removeClippedSubviews
      ItemSeparatorComponent={RowDivider}
      contentContainerStyle={styles.content}
      {...pull.scroll}
      ListHeaderComponent={
        <View>
          <ScreenHeader title="Filings" right={<HeaderActions />} />
          <SegmentedControl variant="chips" inset={gutter} options={SORTS} value={sort} onChange={setSort} />
          <UpdatedLine latest={newest((feed.data ?? []).map((r) => r.filed_at))} kind="filings" style={styles.updated} />
          <Rise enter={enter} index={0}>
            <FilingLead
              row={lead}
              loading={feed.isPending && !feed.isPaused}
              onOpen={openReport}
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
        waitingForConnection(feed) ? (
          <ErrorState message={OFFLINE_MESSAGE} onRetry={() => feed.refetch()} />
        ) : feed.isPending ? (
          <ReportRowsSkeleton />
        ) : feed.isError ? (
          <ErrorState message={errorMessage(feed.error)} onRetry={() => feed.refetch()} />
        ) : (
          <EmptyState
            label={sort === "newest" ? "Nothing yet" : "No match"}
            title={sort === "newest" ? "No reports yet" : "Nothing matches this filter"}
            message={sort === "newest" ? "Reports appear as companies file their 10-K and 10-Q." : "None of the latest reports fit. Try Newest."}
          />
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
  statusRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: gutter,
    minHeight: 44,
    marginTop: spacing.xs,
  },
}));
