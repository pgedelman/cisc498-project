import { StyleSheet, View } from "react-native";
import { useFilingReport } from "../hooks/useReports";
import { formatChange, formatCompactCurrency, formatShortDay } from "../lib/format";
import { filingLead, phraseText, shortCompany } from "../lib/headline";
import { type FilingReport, metricChange, type ReportFeedRow, type ReportItem } from "../lib/reports";
import { colors, gutter, spacing, themed, card } from "../theme";
import { AppText } from "./AppText";
import { LeadSkeleton, LeadText } from "./Lead";
import { Touchable } from "./Touchable";
import { Skeleton } from "./ui";

/** Short enough for a third of the screen. */
const FIGURE_LABEL: Record<string, string> = {
  revenue: "Revenue",
  net_income: "Net income",
  operating_cash_flow: "Cash flow",
  operating_income: "Op. income",
  cash: "Cash",
};

const SEVERITY_RANK = { high: 0, medium: 1, low: 2 } as const;

/** The passage that leads: a new risk first (the most severe), then a reworded one, then anything quoted. */
export function leadPassage(report: FilingReport | null | undefined): ReportItem | null {
  const quoted = (report?.items ?? []).filter((i) => i.quote && i.change !== "removed");
  const rank = (i: ReportItem) =>
    (i.kind === "risk" && i.change === "new" ? 0 : i.kind === "risk" && i.change === "changed" ? 10 : 20) + (i.severity ? SEVERITY_RANK[i.severity] : 3);
  return [...quoted].sort((a, b) => rank(a) - rank(b))[0] ?? null;
}

/** Up to three money figures from the report, in the order a reader asks for them. */
export function leadFigures(report: FilingReport | null | undefined) {
  const order = ["revenue", "net_income", "operating_cash_flow", "operating_income", "cash"];
  return order
    .map((key) => report?.metrics.find((m) => m.metric === key && m.unit === "USD"))
    .filter((m) => !!m)
    .slice(0, 3)
    .map((m) => ({ label: FIGURE_LABEL[m.metric] ?? m.metric, value: formatCompactCurrency(m.value).replace("-", "−"), change: metricChange(m) }));
}

/**
 * The lead of Filings: the most important new report as a short story. A
 * sentence built from the report's own counts ("Microsoft added 7 new risks
 * while revenue grew 18.8%."), the passage behind it in the company's own
 * words, and the period's figures. Tapping opens the report, which is
 * already loaded by then.
 */
export function FilingLead({ row, loading, onOpen }: { row: ReportFeedRow | null; loading: boolean; onOpen: (row: ReportFeedRow) => void }) {
  const report = useFilingReport(row?.report_id ?? "", !!row);
  if (loading) return <View style={styles.lead}><LeadSkeleton chart={false} lines={3} /></View>;
  if (!row) return null;

  const phrase = filingLead({
    company: shortCompany(row.company_name, row.ticker),
    form: row.form,
    newRisks: row.new_risks,
    removedRisks: row.removed_risks ?? 0,
    revenueYoy: row.revenue_yoy,
  });
  const period = [row.fiscal_period, row.fiscal_year].filter(Boolean).join(" ");
  const passage = leadPassage(report.data);
  const figures = leadFigures(report.data);
  const title = passage?.title ?? row.biggest_change;
  const tag = passage
    ? passage.kind === "positive" ? "Positive" : passage.change === "new" ? "New risk" : passage.change === "changed" ? "Reworded risk" : "Risk"
    : null;
  const tagColor = passage?.kind === "positive" ? colors.buy : passage?.change === "new" ? colors.warning : colors.textMuted;

  return (
    <Touchable
      style={styles.lead}
      scale={0.99}
      onPress={() => onOpen(row)}
      accessibilityRole="button"
      accessibilityLabel={`${phraseText(phrase)} ${title ?? ""}`}
      accessibilityHint="Opens the report"
      testID={`filing-lead-${row.ticker}`}
    >
      <LeadText label={[row.ticker, row.form, period, `filed ${formatShortDay(row.filed_at)}`].filter(Boolean).join(" · ")} phrase={phrase} />

      {title ? (
        <View style={styles.passage}>
          <View style={styles.rule} />
          <View style={styles.passageBody}>
            {tag ? <AppText variant="eyebrow" color={tagColor}>{tag}</AppText> : null}
            <AppText variant="story" numberOfLines={3} style={styles.passageTitle}>{title}</AppText>
            {passage?.quote ? (
              <AppText variant="caption" color={colors.textSecondary} numberOfLines={3} style={styles.quote}>
                {`“${passage.quote.trim()}”`}
              </AppText>
            ) : report.isPending ? (
              <View style={styles.quoteLoading}>
                <Skeleton width="100%" height={12} />
                <Skeleton width="82%" height={12} />
              </View>
            ) : null}
            {passage?.quote ? (
              <AppText variant="eyebrow" style={styles.source}>{passage.page ? `The filing, page ${passage.page}` : "From the filing"}</AppText>
            ) : null}
          </View>
        </View>
      ) : null}

      {figures.length ? (
        <View style={styles.figures}>
          {figures.map((f) => (
            <View key={f.label} style={styles.figure}>
              <AppText variant="eyebrow" numberOfLines={1}>{f.label}</AppText>
              <AppText variant="heading" tabular numberOfLines={1} adjustsFontSizeToFit style={styles.figureValue}>{f.value}</AppText>
              {f.change !== null ? (
                <AppText variant="mono" tabular color={f.change >= 0 ? colors.buy : colors.sell}>{formatChange(f.change)}</AppText>
              ) : (
                <AppText variant="mono"> </AppText>
              )}
            </View>
          ))}
        </View>
      ) : report.isPending ? (
        <View style={styles.figures}>
          {[0, 1, 2].map((i) => (
            <View key={i} style={styles.figure}>
              <Skeleton width={64} height={10} />
              <Skeleton width={78} height={24} style={styles.figureValue} />
              <Skeleton width={44} height={10} />
            </View>
          ))}
        </View>
      ) : null}
    </Touchable>
  );
}

const styles = themed(() => StyleSheet.create({
  lead: { paddingTop: spacing.lg, paddingBottom: spacing.sm },
  passage: { flexDirection: "row", gap: 14, marginHorizontal: gutter, marginTop: 20 },
  rule: { width: 2, borderRadius: 1, backgroundColor: colors.accent },
  passageBody: { flex: 1, minWidth: 0, paddingVertical: 2 },
  passageTitle: { marginTop: 6 },
  quote: { marginTop: 8, fontSize: 15, lineHeight: 21 },
  quoteLoading: { marginTop: 10, gap: 8 },
  source: { marginTop: 8, color: colors.textMuted },
  figures: {
    flexDirection: "row",
    gap: spacing.md,
    marginHorizontal: gutter,
    marginTop: 22,
    backgroundColor: colors.surface,
    borderRadius: card.inset.radius,
    padding: card.inset.padding,
  },
  figure: { flex: 1, minWidth: 0 },
  figureValue: { marginTop: 4 },
}));
