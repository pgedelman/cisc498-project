/**
 * The Company screen's 10-K / 10-Q and earnings sections: the latest Report
 * Score next to the Insider Signal (aligned or split), its top items, and the
 * next report date with the last quarters' results.
 */

import { Pressable, StyleSheet, View } from "react-native";
import { type CompanyEarnings, earningsOutcome, formatEps, formatSurprise, HOUR_LABEL, localDay, nextEarnings } from "../lib/earnings";
import { formatShortDay } from "../lib/format";
import { alignment, type FilingReport, filingTitle, riskChangeSummary, scoreTone } from "../lib/reports";
import type { Tone } from "../lib/signal";
import { colors, fonts, gutter, radius, spacing } from "../theme";
import { AppText } from "./AppText";
import { ScoreBadge, scoreColor } from "./ReportParts";

export function CompanyReportSection({
  report,
  insiderTone,
  onOpen,
}: {
  report: FilingReport | null;
  insiderTone: Tone;
  onOpen: (reportId: string) => void;
}) {
  if (!report) {
    return (
      <AppText variant="caption" style={styles.padded}>
        No 10-K or 10-Q report analysed yet. Reports are added for companies on a watchlist or with recent insider
        buying when they file.
      </AppText>
    );
  }
  const tag = alignment(insiderTone, scoreTone(report.score_label));
  const top = report.items.filter((i) => i.change !== "removed").slice(0, 3);
  return (
    <View style={styles.padded}>
      <Pressable
        onPress={() => onOpen(report.id)}
        style={({ pressed }) => [styles.card, pressed && styles.pressed]}
        accessibilityRole="button"
        accessibilityLabel={`Latest filing report, ${filingTitle(report.filing)}, score ${report.report_score ?? "not available"} ${
          report.score_label ?? ""
        }. Open the full report.`}
        testID="company-report-card"
      >
        <View style={styles.cardHeader}>
          <View style={styles.flex}>
            <AppText variant="subheading">{filingTitle(report.filing)}</AppText>
            <AppText variant="caption" color={scoreColor(report.score_label)}>
              {report.score_label ?? "Not scored"}
              {tag ? (
                <AppText variant="caption" color={tag === "aligned" ? colors.text : colors.warning}>
                  {tag === "aligned" ? "  \u00b7 Aligned with insiders" : "  \u00b7 Split from insiders"}
                </AppText>
              ) : null}
            </AppText>
          </View>
          <ScoreBadge score={report.report_score} label={report.score_label} />
        </View>
        {report.summary ? <AppText variant="body">{report.summary}</AppText> : null}
        <AppText variant="caption">{riskChangeSummary(report)}</AppText>
        {top.map((item) => (
          <View key={item.id} style={styles.bullet}>
            <View style={[styles.dot, { backgroundColor: item.kind === "positive" ? colors.buy : colors.sell }]} />
            <AppText variant="caption" color={colors.text} style={styles.flex}>
              {item.title}
            </AppText>
          </View>
        ))}
        <AppText style={styles.link}>See the full report</AppText>
      </Pressable>
    </View>
  );
}

const OUTCOME_COLOR = { beat: colors.buy, miss: colors.sell, inline: colors.textMuted, pending: colors.textMuted } as const;
const OUTCOME_TEXT = { beat: "Beat", miss: "Miss", inline: "In line", pending: "Upcoming" } as const;

export function CompanyEarningsSection({ rows }: { rows: CompanyEarnings[] }) {
  const next = nextEarnings(rows, localDay(0));
  const past = rows.filter((r) => r.eps_actual !== null).slice(0, 4);
  if (!next && past.length === 0) {
    return (
      <AppText variant="caption" style={styles.padded}>
        No earnings dates or results yet.
      </AppText>
    );
  }
  return (
    <View style={[styles.padded, styles.earnings]}>
      {next ? (
        <View style={styles.next}>
          <AppText variant="caption">Next report</AppText>
          <AppText variant="subheading">
            {formatShortDay(next.report_date)}
            {next.hour && HOUR_LABEL[next.hour] ? ` \u00b7 ${HOUR_LABEL[next.hour]}` : ""}
          </AppText>
          {next.eps_estimate !== null ? (
            <AppText variant="caption">Expected EPS {formatEps(next.eps_estimate)}</AppText>
          ) : null}
        </View>
      ) : null}
      {past.map((r) => {
        const outcome = earningsOutcome(r);
        return (
          <View
            key={`${r.fiscal_year}-${r.fiscal_quarter}`}
            style={styles.quarter}
            accessibilityLabel={`Q${r.fiscal_quarter} ${r.fiscal_year}: EPS ${r.eps_actual} versus ${r.eps_estimate} expected, ${OUTCOME_TEXT[outcome]}`}
          >
            <AppText variant="body" style={styles.flex}>
              Q{r.fiscal_quarter} {r.fiscal_year}
            </AppText>
            <AppText variant="caption" tabular>
              {formatEps(r.eps_actual)} vs {formatEps(r.eps_estimate)}
            </AppText>
            <AppText variant="caption" color={OUTCOME_COLOR[outcome]} style={styles.outcome} tabular>
              {OUTCOME_TEXT[outcome]}
              {formatSurprise(r.eps_surprise_pct)}
            </AppText>
          </View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  padded: { paddingHorizontal: gutter },
  pressed: { opacity: 0.8 },
  card: { backgroundColor: colors.surface, borderRadius: radius.lg, padding: spacing.lg, gap: spacing.sm },
  cardHeader: { flexDirection: "row", alignItems: "center", gap: spacing.md },
  bullet: { flexDirection: "row", alignItems: "flex-start", gap: spacing.sm },
  dot: { width: 6, height: 6, borderRadius: 3, marginTop: 6 },
  link: { fontFamily: fonts.semibold, fontSize: 14, color: colors.primary, marginTop: spacing.xs },
  earnings: { gap: spacing.sm },
  next: { backgroundColor: colors.surface, borderRadius: radius.md, padding: spacing.md, gap: 2, marginBottom: spacing.sm },
  quarter: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
    paddingVertical: spacing.sm,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
  },
  outcome: { minWidth: 92, textAlign: "right" },
});
