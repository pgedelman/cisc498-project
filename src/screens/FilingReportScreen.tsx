import { Rise, useEntrance } from "../components/Rise";
import { Ionicons } from "@expo/vector-icons";
import type { NativeStackScreenProps } from "@react-navigation/native-stack";
import { useQuery } from "@tanstack/react-query";
import { useLayoutEffect, useMemo, useState } from "react";
import { Linking, Platform, Pressable, RefreshControl, ScrollView, StyleSheet, View } from "react-native";
import { AppText } from "../components/AppText";
import { Disclaimer } from "../components/Disclaimer";
import { InfoButton } from "../components/InfoButton";
import { leadFigures } from "../components/FilingLead";
import { PhraseText } from "../components/Lead";
import { Chip, FinancialBars, PullQuote, ReportItemCard } from "../components/ReportParts";
import { ShareCardSheet } from "../components/ShareCardSheet";
import { RowPressable, Touchable } from "../components/Touchable";
import { SegmentedControl } from "../components/SegmentedControl";
import { ReportSkeleton } from "../components/Skeletons";
import { EmptyState, ErrorState } from "../components/StateViews";
import { Divider, SectionHeader, TickerAvatar, useBottomSpace } from "../components/ui";
import { useCompany } from "../hooks/useCompany";
import { useFilingReport } from "../hooks/useReports";
import { errorMessage, OFFLINE_MESSAGE, waitingForConnection } from "../lib/errors";
import { formatChange, formatCompactCurrency, formatCompactNumber, formatDay, formatShortDay } from "../lib/format";
import { filingLead, phraseText, shortCompany } from "../lib/headline";
import { filingShareCard } from "../lib/shareCard";
import { fetchCompanyFinancials, METRIC_LABEL, metricChange, pullQuotes, type ReportMetric, splitStandfirst } from "../lib/reports";
import type { AppStackParamList } from "../navigation/types";
import { colors, fonts, gutter, radius, sectionGap, spacing, themed, card } from "../theme";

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

  const [sharing, setSharing] = useState(false);
  const canShare = !!report.data && !!company.data;
  useLayoutEffect(() => {
    navigation.setOptions({
      title: ticker ?? company.data?.ticker ?? "Report",
      headerRight: canShare
        ? () => (
            <Touchable
              hitSlop={12}
              scale={0.9}
              haptic="tick"
              onPress={() => setSharing(true)}
              style={styles.headerShare}
              accessibilityRole="button"
              accessibilityLabel="Share this report"
              testID="report-share"
            >
              <Ionicons name="share-outline" size={23} color={colors.text} />
            </Touchable>
          )
        : undefined,
    });
  }, [navigation, ticker, company.data?.ticker, canShare]);
  const shareSpec = useMemo(
    () => (report.data && company.data ? filingShareCard(report.data, company.data) : null),
    [report.data, company.data],
  );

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
  const tickerShown = company.data?.ticker ?? ticker ?? "";
  const name = company.data?.company_name ?? ticker ?? "This company";
  const period = [r.filing.fiscal_period, r.filing.fiscal_year].filter(Boolean).join(" ");
  const headline = filingLead({
    company: shortCompany(company.data?.company_name, tickerShown),
    form: r.filing.form,
    newRisks: r.risk_factors_unchanged ? 0 : r.counts.new_risks,
    removedRisks: r.counts.removed_risks,
    revenueYoy: revenueChange,
  });
  const { standfirst, rest } = splitStandfirst(r.summary);
  const figures = leadFigures(r);
  const pulls = pullQuotes(r);
  const source = `${shortCompany(company.data?.company_name, tickerShown)} ${r.filing.form}`;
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
      {/* The article's head: where and when, the headline from the report's own counts, who filed it. */}
      <Rise enter={enter} index={0} style={styles.head}>
        <AppText variant="eyebrow" color={colors.accent} numberOfLines={1}>
          {[r.filing.form, period, `Filed ${formatShortDay(r.filing.filed_at)}`].filter(Boolean).join(" \u00b7 ")}
        </AppText>
        <PhraseText phrase={headline} variant={phraseText(headline).length > 58 ? "lead" : "headline"} style={styles.headline} />
      </Rise>

      <Rise enter={enter} index={1}>
        <RowPressable
          style={styles.byline}
          onPress={() => navigation.navigate("CompanyDetail", { companyId: r.company_id, ticker: tickerShown })}
          accessibilityRole="button"
          accessibilityLabel={`${name}. Opens the company`}
          testID="report-company"
        >
          <TickerAvatar ticker={tickerShown} logoUrl={company.data?.logo_url} size={34} />
          <View style={styles.flex}>
            <AppText variant="subheading" numberOfLines={1}>{name}</AppText>
            <AppText variant="micro" numberOfLines={1}>
              {r.filing.period_end ? `Period ended ${formatDay(r.filing.period_end)}` : r.filing.form}
            </AppText>
          </View>
          <Ionicons name="chevron-forward" size={16} color={colors.textFaint} />
        </RowPressable>
      </Rise>

      <Rise enter={enter} index={2} style={styles.chips}>
        {revenueChange !== null ? (
          <Chip text={`Revenue ${formatChange(revenueChange)}`} color={revenueChange >= 0 ? colors.buy : colors.sell} />
        ) : null}
        {r.risk_factors_unchanged ? (
          <Chip text="Risks unchanged" color={colors.textMuted} />
        ) : (
          <>
            {r.counts.new_risks > 0 ? <Chip text={`${r.counts.new_risks} new risk${r.counts.new_risks === 1 ? "" : "s"}`} color={colors.warning} /> : null}
            {r.counts.removed_risks > 0 ? <Chip text={`${r.counts.removed_risks} dropped`} color={colors.textMuted} /> : null}
          </>
        )}
        {outlook ? <Chip text={outlook.text} color={outlook.color} /> : null}
      </Rise>

      {/* The standfirst, then the rest of the summary with the period's figures set beside it. */}
      {r.summary ? (
        <Rise enter={enter} index={3} style={styles.summary}>
          <AppText variant="story" style={styles.standfirst}>{standfirst}</AppText>
          {rest || figures.length ? (
            <View style={styles.columns}>
              {rest ? (
                <View style={styles.flex}>
                  <AppText variant="body" color={colors.textSecondary} style={styles.rest}>{rest}</AppText>
                  <AppText variant="micro" style={styles.aiLabel}>AI summary</AppText>
                </View>
              ) : null}
              {figures.length ? <Figures figures={figures} beside={!!rest} /> : null}
            </View>
          ) : null}
          {!rest ? <AppText variant="micro" style={styles.aiLabel}>AI summary</AppText> : null}
        </Rise>
      ) : figures.length ? (
        <View style={styles.summary}>
          <Figures figures={figures} beside={false} />
        </View>
      ) : null}

      {pulls[0] ? <PullQuote item={pulls[0]} source={source} onOpenFiling={openFiling} /> : null}

      {bars.length >= 2 ? (
        <View style={styles.section}>
          <SectionHeader title="Revenue and profit" />
          <View style={styles.padded}>
            <FinancialBars bars={bars} />
          </View>
        </View>
      ) : null}

      {pulls[1] && bars.length >= 2 ? <PullQuote item={pulls[1]} source={source} onOpenFiling={openFiling} /> : null}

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
      <ShareCardSheet spec={shareSpec} visible={sharing} onClose={() => setSharing(false)} />
    </ScrollView>
  );
}

/**
 * The period's money figures. Beside the text they stack in a narrow rail
 * with a hairline on its left; on their own they run across the page.
 */
function Figures({ figures, beside }: { figures: ReturnType<typeof leadFigures>; beside: boolean }) {
  return (
    <View style={beside ? styles.rail : styles.strip}>
      {figures.map((f) => (
        <View accessible key={f.label} style={beside ? styles.railFigure : styles.flex} accessibilityLabel={`${f.label} ${f.value}${f.change !== null ? `, ${formatChange(f.change)} from a year earlier` : ""}`}>
          <AppText variant="eyebrow" numberOfLines={1}>{f.label}</AppText>
          <AppText variant="heading" tabular numberOfLines={1} adjustsFontSizeToFit style={styles.figureValue}>{f.value}</AppText>
          {f.change !== null ? (
            <AppText variant="mono" tabular color={f.change >= 0 ? colors.buy : colors.sell}>{formatChange(f.change)}</AppText>
          ) : null}
        </View>
      ))}
    </View>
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
          <View accessible key={m.metric} style={styles.metricRow} accessibilityLabel={`${METRIC_LABEL[m.metric] ?? m.metric}: ${formatMetric(m, m.value)}`}>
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
  headerShare: { marginRight: Platform.OS === "web" ? gutter - 4 : 0 },
  screen: { backgroundColor: colors.background },
  stateScreen: { flex: 1, backgroundColor: colors.background },
  content: { paddingBottom: spacing.xxl },
  flex: { flex: 1 },
  padded: { paddingHorizontal: gutter },
  head: { paddingHorizontal: gutter, paddingTop: spacing.md },
  headline: { marginTop: 12 },
  byline: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
    marginHorizontal: gutter,
    marginTop: 22,
    paddingVertical: 12,
    paddingHorizontal: card.inset.padding,
    minHeight: 64,
    backgroundColor: colors.surface,
    borderRadius: card.inset.radius,
  },
  chips: { flexDirection: "row", flexWrap: "wrap", columnGap: 14, rowGap: 4, paddingHorizontal: gutter, paddingTop: spacing.lg },
  summary: { paddingHorizontal: gutter, marginTop: 22 },
  standfirst: { fontSize: 23, lineHeight: 30, letterSpacing: -0.1 },
  columns: { flexDirection: "row", gap: 18, marginTop: 18 },
  rest: { fontSize: 16, lineHeight: 25 },
  aiLabel: { marginTop: 10 },
  rail: { width: 116, padding: card.inset.padding, backgroundColor: colors.surface, borderRadius: card.inset.radius, gap: 18, alignSelf: "flex-start" },
  railFigure: {},
  strip: { flex: 1, flexDirection: "row", gap: spacing.md, marginTop: 4 },
  figureValue: { marginTop: 3 },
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
