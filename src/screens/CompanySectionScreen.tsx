/**
 * One of a company's sections, on a page of its own: what used to run down
 * the company page under the Timeline, now behind one summary row each
 * (`CompanySummaries`). Everything each section held is here:
 *
 *   trades    buying vs. selling by month ($ Value | Trades), then the insider
 *             trades (Buys & sells | All filings), eight at first
 *   earnings  the next report, the usual move after reports, the record
 *             against estimates and its dot chart
 *   funds, stakes, congress   the followed funds, 5% holders and members of
 *             Congress, as before
 *
 * The latest filing's row opens the report itself.
 */

import { barTitle } from "../components/BarTitle";
import type { NativeStackScreenProps } from "@react-navigation/native-stack";
import { useQueryClient } from "@tanstack/react-query";
import { useCallback, useLayoutEffect, useMemo, useState } from "react";
import { Linking, RefreshControl, ScrollView, StyleSheet, View } from "react-native";
import { AppText } from "../components/AppText";
import { BuySellChart, type ChartMetric } from "../components/BuySellChart";
import { CompanyCongressSection } from "../components/CompanyCongress";
import { CompanyFundsSection } from "../components/CompanyFunds";
import { CompanyEarningsSection } from "../components/CompanySections";
import { CompanyStakesSection } from "../components/CompanyStakes";
import { Disclaimer } from "../components/Disclaimer";
import { SeeAll, firstRows } from "../components/SeeAll";
import { SegmentedControl } from "../components/SegmentedControl";
import { ShareCardSheet } from "../components/ShareCardSheet";
import { ChartSkeleton, PlainRowsSkeleton } from "../components/Skeletons";
import { ErrorState } from "../components/StateViews";
import { TradeCard } from "../components/TradeCard";
import { Divider, useBottomSpace } from "../components/ui";
import { DetailHeader, sectionGap } from "../components/DetailSection";
import { useCompany, useCompanyTransactions, useInsiderActivity } from "../hooks/useCompany";
import { useCompanyEarnings } from "../hooks/useEarnings";
import { useOpenInsider } from "../hooks/useInsider";
import { useNow } from "../hooks/useNow";
import { usePriceHistory } from "../hooks/usePrices";
import type { InsiderTransaction, TradeScope } from "../lib/api";
import { SECTION_TITLE } from "../lib/companySummary";
import { localDay } from "../lib/earnings";
import { oldestDatedReport, usualMove } from "../lib/earningsInsight";
import { errorMessage } from "../lib/errors";
import { secFilingUrl } from "../lib/format";
import { clusterBuyIds, notableRow } from "../lib/notable";
import { RANGE_DAYS } from "../lib/prices";
import { tradeShareCard } from "../lib/shareCard";
import { routineNote } from "../lib/tradeContext";
import type { AppStackParamList } from "../navigation/types";
import { colors, gutter, spacing, themed } from "../theme";

type Props = NativeStackScreenProps<AppStackParamList, "CompanySection">;

/** How many insider filings the trades view reads; eight show, the rest open in place. */
const TRADES_READ = 50;

export function CompanySectionScreen({ route, navigation }: Props) {
  const { companyId, ticker, section, highlightAccession } = route.params;
  const company = useCompany(companyId);
  const shownTicker = company.data?.ticker ?? ticker ?? "";
  const bottomSpace = useBottomSpace();
  const now = useNow();
  // A pull reads again everything this company's view shows (every query whose key names the company).
  const queryClient = useQueryClient();
  const [refreshing, setRefreshing] = useState(false);
  const refresh = useCallback(() => {
    setRefreshing(true);
    void queryClient
      .refetchQueries({ predicate: (q) => q.queryKey.includes(companyId), type: "active" })
      .finally(() => setRefreshing(false));
  }, [queryClient, companyId]);

  useLayoutEffect(() => {
    const title = shownTicker ? `${shownTicker} · ${SECTION_TITLE[section]}` : SECTION_TITLE[section];
    navigation.setOptions({ title, headerTitle: barTitle(title) });
  }, [navigation, shownTicker, section]);

  return (
    <ScrollView contentInsetAdjustmentBehavior="automatic" style={styles.screen} contentContainerStyle={[styles.content, { paddingBottom: bottomSpace }]} testID={`company-section-${section}`}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={colors.textMuted} />}
    >
      {section === "trades" ? (
        <TradesView companyId={companyId} highlightAccession={highlightAccession} now={now} />
      ) : section === "earnings" ? (
        <EarningsView companyId={companyId} />
      ) : section === "funds" ? (
        <CompanyFundsSection companyId={companyId} now={now} />
      ) : section === "stakes" ? (
        <CompanyStakesSection companyId={companyId} now={now} />
      ) : (
        <CompanyCongressSection companyId={companyId} now={now} />
      )}
      <View style={[styles.padded, styles.disclaimer]}>
        <Disclaimer />
      </View>
    </ScrollView>
  );
}

/** Buying vs. selling by month, then every insider trade, as the company page had them. */
function TradesView({ companyId, highlightAccession, now }: { companyId: string; highlightAccession?: string; now: number }) {
  const company = useCompany(companyId);
  const openInsider = useOpenInsider();
  const [metric, setMetric] = useState<ChartMetric>("value");
  const [scope, setScope] = useState<TradeScope>("key");
  const [open, setOpen] = useState(false);
  const activity = useInsiderActivity(companyId, 12);
  const transactions = useCompanyTransactions(companyId, scope, TRADES_READ);
  const keyTrades = useCompanyTransactions(companyId, "key", 200);
  const year = usePriceHistory(companyId, RANGE_DAYS["1Y"]);
  // Rare events among the trades: a $10M+ purchase, or three insiders buying $1M+ within 10 days.
  const clusterIds = useMemo(() => clusterBuyIds(keyTrades.data ?? []), [keyTrades.data]);
  const rows = transactions.data ?? [];
  // The trade an alert pointed at is never hidden behind "See all".
  const marked = highlightAccession ? rows.findIndex((t) => t.accession_number === highlightAccession) : -1;
  const list = firstRows(rows, open || marked >= 8);

  // Touch and hold a row to share it, as on the company page.
  const [shared, setShared] = useState<InsiderTransaction | null>(null);
  const shareSpec = useMemo(() => {
    if (!shared || !company.data) return null;
    const recent = (year.data ?? []).slice(-64);
    return tradeShareCard(shared, company.data, { days: recent.map((p) => p.day), closes: recent.map((p) => p.close) }, now);
  }, [shared, company.data, year.data, now]);
  const cik = company.data?.cik ?? "";
  const openFiling = useCallback((t: InsiderTransaction) => Linking.openURL(secFilingUrl(cik, t.accession_number)), [cik]);

  return (
    <View>
      <View style={styles.sectionFirst}>
        <DetailHeader
          title="Buying vs. selling"
          right={
            <SegmentedControl
              options={[
                { value: "value", label: "$ Value" },
                { value: "count", label: "Trades" },
              ]}
              value={metric}
              onChange={setMetric}
            />
          }
        />
        {activity.isPending ? <ChartSkeleton height={180} inset /> : activity.isLoadingError ? (
          <ErrorState compact message={errorMessage(activity.error)} onRetry={() => activity.refetch()} />
        ) : (
          <View style={styles.padded}>
            <BuySellChart data={activity.data} metric={metric} />
          </View>
        )}
      </View>

      <View style={styles.section}>
        <DetailHeader
          title="Insider trades"
          right={
            <SegmentedControl
              options={[
                { value: "key", label: "Buys & sells" },
                { value: "all", label: "All filings" },
              ]}
              value={scope}
              onChange={(next) => {
                setScope(next);
                setOpen(false);
              }}
            />
          }
        />
        {transactions.isPending || !company.data ? <PlainRowsSkeleton /> : transactions.isLoadingError ? (
          <ErrorState compact message={errorMessage(transactions.error)} onRetry={() => transactions.refetch()} />
        ) : rows.length === 0 ? (
          <AppText variant="caption" style={styles.padded}>
            {scope === "key" ? "No open-market buys or sells yet." : "No filings yet."}
          </AppText>
        ) : (
          <>
            {list.rows.map((trade, i) => (
              <View key={trade.id}>
                {i > 0 ? <Divider style={styles.rule} /> : null}
                <TradeCard
                  trade={trade}
                  now={now}
                  highlighted={trade.accession_number === highlightAccession}
                  onPress={() => openFiling(trade)}
                  onShare={() => setShared(trade)}
                  onOpenInsider={() => openInsider(trade)}
                  // The company's Timeline says why an open-market trade matters; here only routine filings are explained.
                  note={routineNote(trade)}
                  notable={notableRow(trade, clusterIds)}
                />
              </View>
            ))}
            {list.more ? <SeeAll count={rows.length} label="trades" onPress={() => setOpen(true)} testID="trades-see-all" /> : null}
          </>
        )}
      </View>
      <ShareCardSheet spec={shareSpec} visible={!!shared} onClose={() => setShared(null)} />
    </View>
  );
}

/** The earnings section: next report, the usual move after reports, and the record against estimates. */
function EarningsView({ companyId }: { companyId: string }) {
  const earnings = useCompanyEarnings(companyId);
  // How far the stock has moved after its reports: the year's closes, or two years' when a dated report is older.
  const oldestReport = oldestDatedReport(earnings.data ?? []);
  const reach = oldestReport && Date.parse(localDay(0)) - Date.parse(oldestReport) > 350 * 86_400_000 ? RANGE_DAYS["2Y"] : RANGE_DAYS["1Y"];
  const reportCloses = usePriceHistory(companyId, reach);
  const usual = useMemo(() => {
    const pts = reportCloses.data ?? [];
    return pts.length >= 2 ? usualMove(earnings.data ?? [], pts.map((p) => p.day), pts.map((p) => p.close)) : null;
  }, [reportCloses.data, earnings.data]);
  return (
    <View style={styles.sectionFirst}>
      <DetailHeader title="Earnings" />
      {earnings.isPending ? <ChartSkeleton height={150} inset /> : earnings.isLoadingError ? (
        <ErrorState compact message={errorMessage(earnings.error)} onRetry={() => earnings.refetch()} />
      ) : (
        <CompanyEarningsSection rows={earnings.data} move={usual} />
      )}
    </View>
  );
}

const styles = themed(() => StyleSheet.create({
  screen: { backgroundColor: colors.background },
  content: { paddingTop: spacing.sm },
  padded: { paddingHorizontal: gutter },
  rule: { marginHorizontal: gutter },
  // The first section sits a step under the header; the next are a section's space apart.
  sectionFirst: { paddingTop: spacing.lg },
  section: { paddingTop: sectionGap },
  disclaimer: { paddingTop: spacing.xxl },
}));
