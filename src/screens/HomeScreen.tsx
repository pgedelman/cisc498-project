import { useNavigation } from "@react-navigation/native";
import { useCallback } from "react";
import { RefreshControl, ScrollView, StyleSheet, View } from "react-native";
import { AppText } from "../components/AppText";
import { BiggestBuys } from "../components/BiggestBuys";
import { EarningsRow } from "../components/EarningsRow";
import { HeaderActions } from "../components/HeaderActions";
import { ReportFeedCard } from "../components/ReportParts";
import { ErrorState, LoadingView } from "../components/StateViews";
import { Divider, ScreenHeader, SectionHeader } from "../components/ui";
import { useEarningsCalendar } from "../hooks/useEarnings";
import { useNow } from "../hooks/useNow";
import { useReportFeed } from "../hooks/useReports";
import type { BigBuy, FeedItem } from "../lib/api";
import { type EarningsEvent, localDay, pickReported, pickUpcoming } from "../lib/earnings";
import { errorMessage } from "../lib/errors";
import { colors, gutter, spacing } from "../theme";

const HOME_ROWS = 4;

/**
 * The three pillars on one page: what insiders did, what companies had to
 * admit in their filings, and who reports next.
 */
export function HomeScreen() {
  const navigation = useNavigation();
  const now = useNow();
  const reports = useReportFeed();
  const upcoming = useEarningsCalendar(0, 7);
  const reported = useEarningsCalendar(-4, 0);
  const today = localDay(0);

  const openCompany = useCallback(
    (companyId: string, ticker?: string) => navigation.navigate("CompanyDetail", { companyId, ticker }),
    [navigation],
  );
  const openTrade = useCallback(
    (item: FeedItem | BigBuy) => item.company && openCompany(item.company.id, item.company.ticker),
    [openCompany],
  );

  const refreshing = reports.isRefetching || upcoming.isRefetching || reported.isRefetching;
  const nextUp = pickUpcoming(upcoming.data ?? [], today, HOME_ROWS);
  const results = pickReported(reported.data ?? [], HOME_ROWS);

  return (
    <ScrollView
      style={styles.screen}
      contentContainerStyle={styles.content}
      refreshControl={
        <RefreshControl
          refreshing={refreshing}
          onRefresh={() => {
            reports.refetch();
            upcoming.refetch();
            reported.refetch();
          }}
          tintColor={colors.textMuted}
        />
      }
    >
      <ScreenHeader title="InsiderPulse" subtitle="What insiders did, what companies admitted, who reports next." right={<HeaderActions />} />

      <BiggestBuys now={now} onOpen={openTrade} />

      <View style={styles.section}>
        <SectionHeader
          title="New filing reports"
          actionLabel="See all"
          onAction={() => navigation.navigate("MainTabs", { screen: "Filings" })}
        />
        {reports.isPending ? (
          <LoadingView />
        ) : reports.isLoadingError ? (
          <ErrorState message={errorMessage(reports.error)} onRetry={() => reports.refetch()} />
        ) : (reports.data ?? []).length === 0 ? (
          <AppText variant="caption" style={styles.empty}>
            Reports appear here as new 10-K and 10-Q filings are analysed.
          </AppText>
        ) : (
          (reports.data ?? []).slice(0, HOME_ROWS).map((row, i) => (
            <View key={row.report_id}>
              {i > 0 ? <Divider inset={gutter + 40 + spacing.md} /> : null}
              <ReportFeedCard row={row} onPress={() => navigation.navigate("FilingReport", { reportId: row.report_id, ticker: row.ticker })} />
            </View>
          ))
        )}
      </View>

      <Divider />

      <View style={styles.section}>
        <SectionHeader
          title="Reporting this week"
          actionLabel="Calendar"
          onAction={() => navigation.navigate("MainTabs", { screen: "Earnings" })}
        />
        <EarningsList query={upcoming} rows={nextUp} empty="No earnings scheduled in the next 7 days." onOpen={openCompany} />
      </View>

      <Divider />

      <View style={styles.section}>
        <SectionHeader title="Just reported" />
        <EarningsList query={reported} rows={results} empty="No results in the last few days." onOpen={openCompany} />
      </View>
    </ScrollView>
  );
}

function EarningsList({
  query,
  rows,
  empty,
  onOpen,
}: {
  query: ReturnType<typeof useEarningsCalendar>;
  rows: EarningsEvent[];
  empty: string;
  onOpen: (companyId: string, ticker?: string) => void;
}) {
  if (query.isPending) return <LoadingView />;
  if (query.isLoadingError) return <ErrorState message={errorMessage(query.error)} onRetry={() => query.refetch()} />;
  if (rows.length === 0) {
    return (
      <AppText variant="caption" style={styles.empty}>
        {empty}
      </AppText>
    );
  }
  return (
    <View>
      {rows.map((e, i) => (
        <View key={`${e.company_id}-${e.fiscal_year}-${e.fiscal_quarter}`}>
          {i > 0 ? <Divider inset={gutter + 40 + spacing.md} /> : null}
          <EarningsRow event={e} onPress={() => onOpen(e.company_id, e.ticker)} />
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { backgroundColor: colors.background },
  content: { paddingBottom: spacing.xxl },
  section: { paddingVertical: spacing.xl },
  empty: { paddingHorizontal: gutter },
});
