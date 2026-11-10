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
import { EmptyState, ErrorState, LoadingView } from "../components/StateViews";
import { Divider, SectionHeader, TickerAvatar } from "../components/ui";
import { useCompany } from "../hooks/useCompany";
import { useFilingReport } from "../hooks/useReports";
import { errorMessage } from "../lib/errors";
import { formatChange, formatCompactCurrency, formatCompactNumber, formatDay } from "../lib/format";
import { fetchCompanyFinancials, METRIC_LABEL, metricChange, type ReportMetric } from "../lib/reports";
import type { AppStackParamList } from "../navigation/types";
import { colors, fonts, gutter, radius, spacing } from "../theme";

type Props = NativeStackScreenProps<AppStackParamList, "FilingReport">;
type Tab = "risks" | "positives" | "numbers";

const OUTLOOK = {
  improving: { text: "Management sounds upbeat", icon: "chatbubble-ellipses-outline", color: colors.textSecondary },
  stable: { text: "Management sounds steady", icon: "chatbubble-ellipses-outline", color: colors.textSecondary },
  deteriorating: { text: "Management sounds cautious", icon: "chatbubble-ellipses-outline", color: colors.textSecondary },
} as const;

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

  if (report.isPending) return <LoadingView label="Loading report..." />;
  if (report.isLoadingError) return <ErrorState message={errorMessage(report.error)} onRetry={() => report.refetch()} />;
  if (!report.data) {
    return <EmptyState icon="document-text-outline" title="Report not available" message="This report is not published." />;
  }

  const r = report.data;
  const openFiling = () => Linking.openURL(r.filing.url);
  const risks = r.items.filter((i) => i.kind === "risk");
  const positives = r.items.filter((i) => i.kind === "positive");
  const revenue = r.metrics.find((m) => m.metric === "revenue");
  const revenueChange = revenue ? metricChange(revenue) : null;
  const outlook = r.outlook ? OUTLOOK[r.outlook] : null;
  // Quarters with quarters, years with years (a 10-K's annual revenue would dwarf the quarters).
  const bars = (financials.data ?? []).filter((f) => f.form === r.filing.form.slice(0, 4)).map((f) => ({
    label: f.form === "10-K" ? `FY${String(f.fiscal_year ?? "").slice(2)}` : `${f.fiscal_period ?? "Q"} ${String(f.fiscal_year ?? "").slice(2)}`,
    revenue: f.revenue,
    netIncome: f.net_income,
  }));

  return (
    <ScrollView
      style={styles.screen}
      contentContainerStyle={styles.content}
      refreshControl={
        <RefreshControl refreshing={report.isRefetching} onRefresh={() => report.refetch()} tintColor={colors.textMuted} />
      }
    >
      <View style={styles.hero}>
        <TickerAvatar ticker={company.data?.ticker ?? ticker} logoUrl={company.data?.logo_url} size={48} />
        <View style={styles.flex}>
          <AppText variant="subheading" style={styles.name} numberOfLines={1}>{company.data?.company_name ?? ticker}</AppText>
          <View style={styles.heroMeta}>
            <FormTag form={r.filing.form} />
            <AppText variant="caption" color={colors.textSecondary}>
              {[r.filing.fiscal_period, r.filing.fiscal_year].filter(Boolean).join(" ")}
              {r.filing.period_end ? ` · ended ${formatDay(r.filing.period_end)}` : ""}
            </AppText>
          </View>
        </View>
      </View>

      <View style={styles.chips}>
        {revenueChange !== null ? (
          <Chip
            icon={revenueChange >= 0 ? "trending-up" : "trending-down"}
            text={`Revenue ${formatChange(revenueChange)}`}
            color={revenueChange >= 0 ? colors.buy : colors.sell}
          />
        ) : null}
        {r.risk_factors_unchanged ? (
          <Chip icon="checkmark-circle-outline" text="Risks unchanged" color={colors.textMuted} />
        ) : (
          <>
            {r.counts.new_risks > 0 ? <Chip icon="warning-outline" text={`${r.counts.new_risks} new risks`} color={colors.warning} /> : null}
            {r.counts.removed_risks > 0 ? <Chip icon="remove-circle-outline" text={`${r.counts.removed_risks} dropped`} color={colors.textMuted} /> : null}
          </>
        )}
        {outlook ? <Chip icon={outlook.icon} text={outlook.text} color={outlook.color} /> : null}
      </View>

      {r.summary ? (
        <View style={styles.summary}>
          <View style={styles.summaryLabel}>
            <Ionicons name="sparkles" size={13} color={colors.textMuted} />
            <AppText variant="micro">AI summary</AppText>
          </View>
          <AppText variant="body" style={styles.summaryText}>{r.summary}</AppText>
        </View>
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
          stretch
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
              {i > 0 ? <Divider inset={gutter} /> : null}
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

const styles = StyleSheet.create({
  screen: { backgroundColor: colors.background },
  content: { paddingBottom: spacing.xxl },
  flex: { flex: 1 },
  padded: { paddingHorizontal: gutter },
  hero: { flexDirection: "row", alignItems: "center", gap: spacing.md, paddingHorizontal: gutter, paddingTop: spacing.sm },
  name: { fontSize: 18, lineHeight: 23, letterSpacing: -0.3 },
  heroMeta: { flexDirection: "row", alignItems: "center", gap: 8, marginTop: 4 },
  chips: { flexDirection: "row", flexWrap: "wrap", columnGap: 14, rowGap: 6, paddingHorizontal: gutter, paddingTop: spacing.xl },
  summary: { marginHorizontal: gutter, marginTop: spacing.lg, padding: spacing.lg, gap: spacing.sm, backgroundColor: colors.surface, borderRadius: radius.lg },
  summaryLabel: { flexDirection: "row", alignItems: "center", gap: 6 },
  summaryText: { fontSize: 16, lineHeight: 24 },
  section: { paddingTop: 32 },
  tabs: { paddingHorizontal: gutter, paddingTop: 32 },
  items: { paddingTop: spacing.sm },
  empty: { paddingHorizontal: gutter, paddingVertical: spacing.xl },
  metricRow: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: gutter,
    paddingVertical: 14,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
  },
  metricValue: { alignItems: "flex-end" },
  footer: { paddingHorizontal: gutter, paddingTop: spacing.xl, gap: spacing.md },
  edgar: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    minHeight: 54,
    paddingHorizontal: spacing.lg,
    borderRadius: radius.md,
    backgroundColor: colors.surface,
  },
  edgarText: { flex: 1, ...fonts.semibold, fontSize: 14, color: colors.text },
  aiNote: { flexDirection: "row", alignItems: "center", gap: spacing.sm },
});
