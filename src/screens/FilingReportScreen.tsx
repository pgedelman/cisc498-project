import { Rise, useEntrance } from "../components/Rise";
import { Ionicons } from "@expo/vector-icons";
import type { NativeStackScreenProps } from "@react-navigation/native-stack";
import { useQuery } from "@tanstack/react-query";
import { useLayoutEffect, useState } from "react";
import { Linking, Pressable, RefreshControl, ScrollView, StyleSheet, View } from "react-native";
import { AppText } from "../components/AppText";
import { Disclaimer } from "../components/Disclaimer";
import { InfoButton } from "../components/InfoButton";
import { Chip, FinancialBars, FormTag, ReportItemCard } from "../components/ReportParts";
import { SegmentedControl } from "../components/SegmentedControl";
import { ReportSkeleton } from "../components/Skeletons";
import { EmptyState, ErrorState } from "../components/StateViews";
import { Divider, SectionHeader, TickerAvatar, useBottomSpace } from "../components/ui";
import { useCompany } from "../hooks/useCompany";
import { useFilingReport } from "../hooks/useReports";
import { errorMessage, OFFLINE_MESSAGE, waitingForConnection } from "../lib/errors";
import { formatChange, formatCompactCurrency, formatCompactNumber, formatDay } from "../lib/format";
import { fetchCompanyFinancials, METRIC_LABEL, metricChange, type ReportMetric } from "../lib/reports";
import type { AppStackParamList } from "../navigation/types";
import { colors, fonts, gutter, radius, sectionGap, spacing, themed } from "../theme";

type Props = NativeStackScreenProps<AppStackParamList, "FilingReport">;
type Tab = "risks" | "positives" | "numbers";

const OUTLOOK = () => ({
  improving: { text: "Management sounds upbeat", color: colors.textSecondary },
  stable: { text: "Management sounds steady", color: colors.textSecondary },
  deteriorating: { text: "Management sounds cautious", color: colors.textSecondary },
}) as const;

function formatMetric(m: Pick<ReportMetric, "unit">, v: number | null): string {
  if (v === null) return "—";
  if (m.unit === "USD/shares") return `${v < 0 ? "-" : ""}$${Math.abs(v).toFixed(2)}`;
  if (m.unit === "shares") return formatCompactNumber(v);
  return formatCompactCurrency(v);
}

/** One 10-K / 10-Q: what the company reported, what changed in its risks, with the filing's own words. */
export function FilingReportScreen({ route, navigation }: Props) {
  const { reportId, ticker } = route.params;
  const report = useFilingReport(reportId);
  const enter = useEntrance(`report-${reportId}`, !report.isPending);
  const bottomSpace = useBottomSpace();
  const companyId = report.data?.company_id ?? "";
  const company = useCompany(companyId);
  const financials = useQuery({
    queryKey: ["company", companyId, "financials"],
    queryFn: () => fetchCompanyFinancials(companyId),
    enabled: !!companyId,
  });
  const [tab, setTab] = useState<Tab>("risks");

  useLayoutEffect(() => {
    navigation.setOptions({ title: ticker ?? company.data?.ticker ?? "Report" });
  }, [navigation, ticker, company.data?.ticker]);

  if (waitingForConnection(report)) {
    return (
      <View style={styles.stateScreen}>
        <ErrorState message={OFFLINE_MESSAGE} onRetry={() => report.refetch()} />
      </View>
    );
  }
  if (report.isPending) return <ReportSkeleton />;
  if (report.isLoadingError) {
    return (
      <View style={styles.stateScreen}>
        <ErrorState message={errorMessage(report.error)} onRetry={() => report.refetch()} />
      </View>
    );
  }
  if (!report.data) {
    return (
      <View style={styles.stateScreen}>
        <EmptyState label="Not published" title="This report is not available" message="It may have been withdrawn, or the link is old." />
      </View>
    );
  }

  const r = report.data;
  const openFiling = () => Linking.openURL(r.filing.url);
  const risks = r.items.filter((i) => i.kind === "risk");
  const positives = r.items.filter((i) => i.kind === "positive");
  const revenue = r.metrics.find((m) => m.metric === "revenue");
  const revenueChange = revenue ? metricChange(revenue) : null;
  const outlook = r.outlook ? OUTLOOK()[r.outlook] : null;
  // Quarters with quarters, years with years (a 10-K's annual revenue would dwarf the quarters).
  const bars = (financials.data ?? []).filter((f) => f.form === r.filing.form.slice(0, 4)).map((f) => ({
    label: f.form === "10-K" ? `FY${String(f.fiscal_year ?? "").slice(2)}` : `${f.fiscal_period ?? "Q"} ${String(f.fiscal_year ?? "").slice(2)}`,
    revenue: f.revenue,
    netIncome: f.net_income,
  }));

  return (
    <ScrollView
      style={styles.screen}
      contentContainerStyle={[styles.content, { paddingBottom: bottomSpace }]}
      refreshControl={
        <RefreshControl refreshing={report.isRefetching} onRefresh={() => report.refetch()} tintColor={colors.textMuted} />
      }
    >
      <Rise enter={enter} index={0} style={styles.hero}>
        <TickerAvatar ticker={company.data?.ticker ?? ticker} logoUrl={company.data?.logo_url} size={36} />
        <View style={styles.flex}>
          <AppText variant="subheading" numberOfLines={1}>{company.data?.company_name ?? ticker}</AppText>
          <View style={styles.heroMeta}>
            <FormTag form={r.filing.form} />
            <AppText variant="caption">
              {[r.filing.fiscal_period, r.filing.fiscal_year].filter(Boolean).join(" ")}
              {r.filing.period_end ? ` · ended ${formatDay(r.filing.period_end)}` : ""}
            </AppText>
          </View>
        </View>
      </Rise>

      <Rise enter={enter} index={1} style={styles.chips}>
        {revenueChange !== null ? (
          <Chip text={`Revenue ${formatChange(revenueChange)}`} color={revenueChange >= 0 ? colors.buy : colors.sell} />
        ) : null}
        {r.risk_factors_unchanged ? (
          <Chip text="Risks unchanged" color={colors.textMuted} />
        ) : (
          <>
            {r.counts.new_risks > 0 ? <Chip text={`${r.counts.new_risks} new risks`} color={colors.warning} /> : null}
            {r.counts.removed_risks > 0 ? <Chip text={`${r.counts.removed_risks} dropped`} color={colors.textMuted} /> : null}
          </>
        )}
        {outlook ? <Chip text={outlook.text} color={outlook.color} /> : null}
      </Rise>

      {r.summary ? (
        <Rise enter={enter} index={2} style={styles.summary}>
          <AppText variant="body" style={styles.summaryText}>{r.summary}</AppText>
          <AppText variant="micro">AI summary</AppText>
        </Rise>
      ) : null}

      {bars.length >= 2 ? (
        <View style={styles.section}>
          <SectionHeader title="Revenue and profit" />
          <View style={styles.padded}>
            <FinancialBars bars={bars} />
          </View>
        </View>
      ) : null}

      <View style={styles.tabs}>
        <SegmentedControl
          variant="tabs"
          options={[
            { value: "risks", label: `Risks ${risks.length}` },
            { value: "positives", label: `Positives ${positives.length}` },
            { value: "numbers", label: "Numbers" },
          ]}
          value={tab}
          onChange={setTab}
        />
      </View>

      {tab === "numbers" ? (
        <Numbers metrics={r.metrics} />
      ) : (tab === "risks" ? risks : positives).length === 0 ? (
        <AppText variant="caption" style={styles.empty}>
          {tab === "risks" ? "No new or reworded risks stood out in this filing." : "No positives stood out in this filing."}
        </AppText>
      ) : (
        <View style={styles.items}>
          {(tab === "risks" ? risks : positives).map((item, i) => (
            <View key={item.id}>
              {i > 0 ? <Divider style={styles.rule} /> : null}
              <ReportItemCard item={item} onOpenFiling={openFiling} />
            </View>
          ))}
        </View>
      )}

      <View style={styles.footer}>
        <Pressable onPress={openFiling} accessibilityRole="link" style={styles.edgar}>
          <Ionicons name="document-text-outline" size={18} color={colors.text} />
          <AppText style={styles.edgarText}>Read the full filing on SEC EDGAR</AppText>
          <Ionicons name="open-outline" size={16} color={colors.textMuted} />
        </Pressable>
        <View style={styles.aiNote}>
          <AppText variant="micro" style={styles.flex}>AI summary · quotes checked against the filing</AppText>
          <InfoButton
            title="How this report is made"
            lines={[
              "Code finds the Risk Factors and MD&A sections and compares them with the previous filing of the same kind, paragraph by paragraph.",
              "Only what is new or reworded is sent to an AI model, which picks what matters and explains it. Every quote is then searched for word for word in the filing; anything not found is not shown.",
              "Numbers come from the company's own XBRL data filed with the SEC.",
            ]}
          />
        </View>
        <Disclaimer />
      </View>
    </ScrollView>
  );
}

function Numbers({ metrics }: { metrics: ReportMetric[] }) {
  if (metrics.length === 0) {
    return (
      <AppText variant="caption" style={styles.empty}>
        No headline numbers in the company's XBRL data for this filing.
      </AppText>
    );
  }
  return (
    <View>
      {metrics.map((m) => {
        const change = metricChange(m);
        return (
          <View key={m.metric} style={styles.metricRow} accessibilityLabel={`${METRIC_LABEL[m.metric] ?? m.metric}: ${formatMetric(m, m.value)}`}>
            <View style={styles.flex}>
              <AppText variant="body">{METRIC_LABEL[m.metric] ?? m.metric}</AppText>
              {m.yoy_value !== null ? <AppText variant="micro">Year earlier {formatMetric(m, m.yoy_value)}</AppText> : null}
            </View>
            <View style={styles.metricValue}>
              <AppText variant="figure" tabular>{formatMetric(m, m.value)}</AppText>
              {change !== null ? (
                <AppText variant="caption" tabular color={change >= 0 ? colors.buy : colors.sell}>
                  {formatChange(change)}
                </AppText>
              ) : null}
            </View>
          </View>
        );
      })}
    </View>
  );
}

const styles = themed(() => StyleSheet.create({
  screen: { backgroundColor: colors.background },
  stateScreen: { flex: 1, backgroundColor: colors.background },
  content: { paddingBottom: spacing.xxl },
  flex: { flex: 1 },
  padded: { paddingHorizontal: gutter },
  hero: { flexDirection: "row", alignItems: "center", gap: spacing.md, paddingHorizontal: gutter, paddingTop: spacing.sm },
  heroMeta: { flexDirection: "row", alignItems: "center", gap: 8, marginTop: 4 },
  chips: { flexDirection: "row", flexWrap: "wrap", columnGap: 14, rowGap: 4, paddingHorizontal: gutter, paddingTop: spacing.xl },
  summary: { paddingHorizontal: gutter, marginTop: spacing.lg, gap: spacing.sm },
  summaryText: { fontSize: 18, lineHeight: 27, letterSpacing: -0.2 },
  section: { paddingTop: sectionGap },
  tabs: { paddingHorizontal: gutter, paddingTop: sectionGap },
  items: { paddingTop: spacing.xs },
  rule: { marginHorizontal: gutter },
  empty: { paddingHorizontal: gutter, paddingVertical: spacing.xl },
  metricRow: {
    flexDirection: "row",
    alignItems: "center",
    marginHorizontal: gutter,
    paddingVertical: 16,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
  },
  metricValue: { alignItems: "flex-end" },
  footer: { paddingHorizontal: gutter, paddingTop: spacing.xxl, gap: spacing.lg },
  edgar: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    minHeight: 56,
    paddingHorizontal: spacing.lg,
    borderRadius: radius.pill,
    backgroundColor: colors.surfaceRaised,
  },
  edgarText: { flex: 1, ...fonts.semibold, fontSize: 16, color: colors.text },
  aiNote: { flexDirection: "row", alignItems: "center", gap: spacing.sm },
}));
