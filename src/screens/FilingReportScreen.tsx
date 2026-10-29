import type { NativeStackScreenProps } from "@react-navigation/native-stack";
import { useLayoutEffect, useState } from "react";
import { Linking, Pressable, RefreshControl, ScrollView, StyleSheet, View } from "react-native";
import { AppText } from "../components/AppText";
import { Disclaimer } from "../components/Disclaimer";
import { ReportItemCard, ScoreComponents, scoreColor } from "../components/ReportParts";
import { SegmentedControl } from "../components/SegmentedControl";
import { EmptyState, ErrorState, LoadingView } from "../components/StateViews";
import { Divider, SectionHeader } from "../components/ui";
import { useFilingReport } from "../hooks/useReports";
import { errorMessage } from "../lib/errors";
import { formatCompactCurrency, formatCompactNumber, formatDay, formatPercent } from "../lib/format";
import {
  filingTitle,
  METRIC_LABEL,
  metricChange,
  type ReportMetric,
  riskChangeSummary,
  scoreDelta,
} from "../lib/reports";
import type { AppStackParamList } from "../navigation/types";
import { colors, fonts, gutter, radius, spacing } from "../theme";

type Props = NativeStackScreenProps<AppStackParamList, "FilingReport">;
type Tab = "risks" | "positives" | "numbers";

const OUTLOOK_COPY = { improving: "Improving", stable: "Stable", deteriorating: "Deteriorating" } as const;

function formatMetric(m: Pick<ReportMetric, "unit">, v: number | null): string {
  if (v === null) return "\u2014";
  if (m.unit === "USD/shares") return `$${v.toFixed(2)}`;
  if (m.unit === "shares") return formatCompactNumber(v);
  return formatCompactCurrency(v);
}

/** One 10-K / 10-Q: the score and how it is built, what changed, and the reported numbers. */
export function FilingReportScreen({ route, navigation }: Props) {
  const { reportId, ticker } = route.params;
  const report = useFilingReport(reportId);
  const [tab, setTab] = useState<Tab>("risks");
  const [showScore, setShowScore] = useState(false);

  useLayoutEffect(() => {
    const data = report.data;
    navigation.setOptions({ title: data ? `${ticker ?? ""} ${data.filing.form}`.trim() : ticker ?? "Report" });
  }, [navigation, report.data, ticker]);

  if (report.isPending) return <LoadingView label="Loading report..." />;
  if (report.isLoadingError) return <ErrorState message={errorMessage(report.error)} onRetry={() => report.refetch()} />;
  if (!report.data) {
    return <EmptyState icon="document-text-outline" title="Report not available" message="This report is not published." />;
  }

  const r = report.data;
  const openFiling = () => Linking.openURL(r.filing.url);
  const delta = scoreDelta(r.report_score, r.prior?.report_score ?? null);
  const risks = r.items.filter((i) => i.kind === "risk");
  const positives = r.items.filter((i) => i.kind === "positive");
  const color = scoreColor(r.score_label);

  return (
    <ScrollView
      style={styles.screen}
      contentContainerStyle={styles.content}
      refreshControl={
        <RefreshControl refreshing={report.isRefetching} onRefresh={() => report.refetch()} tintColor={colors.textMuted} />
      }
    >
      <View style={styles.hero}>
        <AppText variant="caption">
          {filingTitle({ ...r.filing })}
          {r.filing.period_end ? ` \u00b7 period ended ${formatDay(r.filing.period_end)}` : ""}
        </AppText>
        <View style={styles.scoreRow}>
          <AppText variant="hero" color={color} tabular>
            {r.report_score ?? "\u2014"}
          </AppText>
          <View style={styles.scoreSide}>
            <AppText variant="heading" color={color}>
              {r.score_label ?? "Not scored"}
            </AppText>
            <AppText variant="caption">
              Report Score
              {delta !== null && r.prior
                ? ` \u00b7 ${delta > 0 ? "+" : ""}${delta} vs ${filingTitle(r.prior).replace(`${r.prior.form} \u00b7 `, "")}`
                : ""}
            </AppText>
          </View>
        </View>
        <Pressable
          onPress={() => setShowScore((v) => !v)}
          accessibilityRole="button"
          accessibilityState={{ expanded: showScore }}
          hitSlop={8}
          style={styles.link}
        >
          <AppText style={styles.linkText}>{showScore ? "Hide" : "How this score is built"}</AppText>
        </Pressable>
        {showScore ? (
          <View style={styles.scoreCard}>
            <ScoreComponents components={r.score_components} />
            <AppText variant="caption">
              Computed from the company's own XBRL numbers and counted changes to its risk factors; the written
              summaries below are never part of the score.
            </AppText>
          </View>
        ) : null}
      </View>

      {r.summary ? (
        <View style={styles.block}>
          <AppText variant="body">{r.summary}</AppText>
          {r.outlook ? (
            <AppText variant="caption">
              Management's tone: <AppText variant="caption" color={colors.text}>{OUTLOOK_COPY[r.outlook]}</AppText>
            </AppText>
          ) : null}
        </View>
      ) : null}

      <View style={styles.block}>
        <AppText variant="caption" color={colors.text}>
          {riskChangeSummary(r)}
        </AppText>
      </View>

      <Divider />

      <View style={styles.tabs}>
        <SegmentedControl
          variant="tabs"
          options={[
            { value: "risks", label: `Risks (${risks.length})` },
            { value: "positives", label: `Positives (${positives.length})` },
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
        (tab === "risks" ? risks : positives).map((item, i) => (
          <View key={item.id}>
            {i > 0 ? <Divider inset={gutter} /> : null}
            <ReportItemCard item={item} onOpenFiling={openFiling} />
          </View>
        ))
      )}

      <Divider />

      <View style={styles.block}>
        <Pressable onPress={openFiling} accessibilityRole="link" style={styles.link} hitSlop={8}>
          <AppText style={styles.linkText}>Open the filing on SEC EDGAR</AppText>
        </Pressable>
        <AppText variant="micro">
          Summaries and explanations are written by an AI model from the filing text. Every quote was checked word for
          word against the filing; items whose quote could not be found are not shown.
        </AppText>
        <Disclaimer />
      </View>
    </ScrollView>
  );
}

function Numbers({ metrics }: { metrics: ReportMetric[] }) {
  if (metrics.length === 0) {
    return (
      <AppText variant="caption" style={styles.empty}>
        The company's XBRL data has no headline numbers for this filing.
      </AppText>
    );
  }
  return (
    <View style={styles.numbers}>
      <SectionHeader title="Reported numbers" />
      {metrics.map((m) => {
        const change = metricChange(m);
        return (
          <View key={m.metric} style={styles.metricRow} accessibilityLabel={`${METRIC_LABEL[m.metric] ?? m.metric}: ${formatMetric(m, m.value)}`}>
            <View style={styles.metricName}>
              <AppText variant="body">{METRIC_LABEL[m.metric] ?? m.metric}</AppText>
              <AppText variant="micro">
                {m.yoy_value !== null ? `Year earlier ${formatMetric(m, m.yoy_value)}` : "No year-earlier value"}
              </AppText>
            </View>
            <View style={styles.metricValue}>
              <AppText variant="bodyStrong" tabular>
                {formatMetric(m, m.value)}
              </AppText>
              {change !== null ? (
                <AppText variant="caption" tabular color={change >= 0 ? colors.buy : colors.sell}>
                  {formatPercent(change * 100)}
                </AppText>
              ) : null}
            </View>
          </View>
        );
      })}
      <AppText variant="micro" style={styles.source}>
        Source: the company's XBRL data filed with the SEC.
      </AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { backgroundColor: colors.background },
  content: { paddingBottom: spacing.xxl },
  hero: { paddingHorizontal: gutter, paddingTop: spacing.sm, paddingBottom: spacing.lg, gap: spacing.sm },
  scoreRow: { flexDirection: "row", alignItems: "center", gap: spacing.lg },
  scoreSide: { flex: 1, gap: 2 },
  link: { alignSelf: "flex-start", minHeight: 32, justifyContent: "center" },
  linkText: { fontFamily: fonts.semibold, fontSize: 14, color: colors.primary },
  scoreCard: { backgroundColor: colors.surface, borderRadius: radius.md, padding: spacing.lg, gap: spacing.md },
  block: { paddingHorizontal: gutter, paddingBottom: spacing.lg, gap: spacing.sm },
  tabs: { paddingHorizontal: gutter, paddingTop: spacing.md },
  empty: { paddingHorizontal: gutter, paddingVertical: spacing.xl },
  numbers: { paddingTop: spacing.lg },
  metricRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingHorizontal: gutter,
    paddingVertical: spacing.md,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
  },
  metricName: { flex: 1, gap: 2 },
  metricValue: { alignItems: "flex-end" },
  source: { paddingHorizontal: gutter, paddingTop: spacing.md },
});
