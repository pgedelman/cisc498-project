/**
 * The Company screen's filing and earnings sections: the latest 10-K / 10-Q in
 * a few lines, the next report date, and EPS against the estimate for recent
 * quarters. Both sit straight on the page.
 */

import { Ionicons } from "@expo/vector-icons";
import { StyleSheet, View } from "react-native";
import { type CompanyEarnings, earningsOutcome, formatEps, formatSurpriseShort, HOUR_LABEL, localDay, nextEarnings, type Outcome } from "../lib/earnings";
import { formatChange, formatShortDay } from "../lib/format";
import { type FilingReport, metricChange } from "../lib/reports";
import { colors, fonts, gutter, spacing, themed } from "../theme";
import { AppText } from "./AppText";
import { Chip, FormTag } from "./ReportParts";
import { Touchable } from "./Touchable";

export function CompanyReportSection({ report, onOpen }: { report: FilingReport | null; onOpen: (reportId: string) => void }) {
  if (!report) {
    return (
      <AppText variant="caption" style={styles.padded}>
        No 10-K or 10-Q analysed yet. It appears here after the company's next filing.
      </AppText>
    );
  }
  const revenue = report.metrics.find((m) => m.metric === "revenue");
  const revenueChange = revenue ? metricChange(revenue) : null;
  const top = report.items.filter((i) => i.change !== "removed").slice(0, 3);
  return (
    <Touchable
      onPress={() => onOpen(report.id)}
      scale={0.99}
      style={styles.report}
      accessibilityRole="button"
      accessibilityLabel={`Latest ${report.filing.form} report. Open the full report.`}
      testID="company-report-card"
    >
      <View style={styles.reportHeader}>
        <FormTag form={report.filing.form} />
        <AppText variant="subheading" style={styles.flex}>
          {[report.filing.fiscal_period, report.filing.fiscal_year].filter(Boolean).join(" ")}
        </AppText>
        <AppText variant="micro">Filed {formatShortDay(report.filing.filed_at)}</AppText>
      </View>
      <View style={styles.chips}>
        {revenueChange !== null ? (
          <Chip text={`Revenue ${formatChange(revenueChange)}`} color={revenueChange >= 0 ? colors.buy : colors.sell} />
        ) : null}
        {report.counts.new_risks > 0 ? <Chip text={`${report.counts.new_risks} new risks`} color={colors.warning} /> : null}
        {report.risk_factors_unchanged ? <Chip text="Risks unchanged" color={colors.textMuted} /> : null}
      </View>
      {report.summary ? (
        <AppText variant="body" color={colors.textSecondary} numberOfLines={4} style={styles.summary}>
          {report.summary}
        </AppText>
      ) : null}
      {top.length ? (
        <View style={styles.items}>
          {top.map((item) => (
            <View key={item.id} style={styles.bullet}>
              <View style={[styles.bulletDot, item.kind === "positive" && styles.bulletPositive]} />
              <AppText variant="caption" color={colors.text} style={styles.flex}>
                {item.title}
              </AppText>
            </View>
          ))}
        </View>
      ) : null}
      <View style={styles.linkRow}>
        <AppText style={styles.link}>Open report</AppText>
        <Ionicons name="chevron-forward" size={16} color={colors.text} />
      </View>
    </Touchable>
  );
}

const OUTCOME_KEY = { beat: "buy", miss: "sell", inline: "textSecondary", pending: "textMuted" } as const;
const OUTCOME_TEXT = { beat: "Beat", miss: "Miss", inline: "In line", pending: "Upcoming" } as const;

/** Next report date, then EPS actual vs estimate as paired bars for the last four quarters. */
export function CompanyEarningsSection({ rows }: { rows: CompanyEarnings[] }) {
  const next = nextEarnings(rows, localDay(0));
  const past = rows.filter((r) => r.eps_actual !== null).slice(0, 4).reverse();
  if (!next && past.length === 0) {
    return (
      <AppText variant="caption" style={styles.padded}>
        No earnings dates or results yet.
      </AppText>
    );
  }
  const max = Math.max(0.01, ...past.flatMap((r) => [Math.abs(r.eps_actual ?? 0), Math.abs(r.eps_estimate ?? 0)]));
  const H = 72;
  // The legend names only what is drawn.
  const seen = new Set<Outcome>(past.map((r) => earningsOutcome(r)));
  const legend = (["beat", "miss", "inline"] as const).filter((o) => seen.has(o));
  return (
    <View style={[styles.padded, styles.earnings]}>
      {next ? (
        <View style={styles.next}>
          <View style={styles.flex}>
            <AppText variant="caption">Next report</AppText>
            <AppText variant="subheading">
              {formatShortDay(next.report_date)}
              {next.hour && HOUR_LABEL[next.hour] ? ` · ${HOUR_LABEL[next.hour]}` : ""}
            </AppText>
          </View>
          {next.eps_estimate !== null ? (
            <View style={styles.right}>
              <AppText variant="caption">EPS estimate</AppText>
              <AppText variant="figure" tabular>{formatEps(next.eps_estimate)}</AppText>
            </View>
          ) : null}
        </View>
      ) : null}
      {past.length ? (
        <View style={styles.quarters}>
          {past.map((r) => {
            const outcome = earningsOutcome(r);
            return (
              <View accessible
                key={`${r.fiscal_year}-${r.fiscal_quarter}`}
                style={styles.quarter}
                accessibilityLabel={`Q${r.fiscal_quarter} ${r.fiscal_year}: EPS ${formatEps(r.eps_actual)} versus ${formatEps(r.eps_estimate)} expected, ${OUTCOME_TEXT[outcome]}`}
              >
                <AppText style={styles.epsValue} tabular numberOfLines={1}>{formatEps(r.eps_actual).replace("-", "−")}</AppText>
                <View style={[styles.barPair, { height: H }]}>
                  <View style={[styles.epsBar, { height: Math.max(2, (Math.abs(r.eps_estimate ?? 0) / max) * H), backgroundColor: colors.barNeutral }]} />
                  <View style={[styles.epsBar, { height: Math.max(2, (Math.abs(r.eps_actual ?? 0) / max) * H), backgroundColor: colors[OUTCOME_KEY[outcome]] }]} />
                </View>
                <AppText variant="micro" color={colors[OUTCOME_KEY[outcome]]} style={[styles.center, styles.outcome]} numberOfLines={1} adjustsFontSizeToFit>
                  {OUTCOME_TEXT[outcome]}{outcome === "inline" ? "" : formatSurpriseShort(r.eps_surprise_pct)}
                </AppText>
                <AppText variant="micro" style={styles.center}>Q{r.fiscal_quarter} {String(r.fiscal_year).slice(2)}</AppText>
              </View>
            );
          })}
        </View>
      ) : null}
      {past.length ? (
        <View style={styles.legend}>
          <View style={[styles.swatch, { backgroundColor: colors.barNeutral }]} />
          <AppText variant="micro">Expected EPS</AppText>
          {legend.map((o) => (
            <View key={o} style={styles.legendItem}>
              <View style={[styles.swatch, { backgroundColor: colors[OUTCOME_KEY[o]] }]} />
              <AppText variant="micro">Actual, {OUTCOME_TEXT[o].toLowerCase()}</AppText>
            </View>
          ))}
        </View>
      ) : null}
    </View>
  );
}

const styles = themed(() => StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  center: { textAlign: "center" },
  padded: { paddingHorizontal: gutter },
  report: { paddingHorizontal: gutter, gap: spacing.md },
  reportHeader: { flexDirection: "row", alignItems: "center", gap: spacing.sm },
  chips: { flexDirection: "row", flexWrap: "wrap", columnGap: 14, rowGap: 4 },
  summary: { lineHeight: 24 },
  items: { gap: spacing.sm },
  bullet: { flexDirection: "row", alignItems: "flex-start", gap: 10 },
  bulletDot: { width: 6, height: 6, borderRadius: 3, marginTop: 7, backgroundColor: colors.textFaint },
  bulletPositive: { backgroundColor: colors.buy },
  linkRow: { flexDirection: "row", alignItems: "center", gap: 2, minHeight: 32 },
  link: { ...fonts.semibold, fontSize: 16, color: colors.text },
  earnings: { gap: spacing.xl },
  next: { flexDirection: "row", alignItems: "center", gap: spacing.md },
  right: { alignItems: "flex-end" },
  quarters: { flexDirection: "row", justifyContent: "space-between", gap: spacing.sm },
  quarter: { flex: 1, alignItems: "center", gap: 4, minWidth: 0 },
  epsValue: { ...fonts.medium, fontSize: 14, lineHeight: 19, color: colors.text },
  outcome: { ...fonts.medium, alignSelf: "stretch" },
  barPair: { flexDirection: "row", alignItems: "flex-end", gap: 4 },
  epsBar: { width: 16, borderTopLeftRadius: 4, borderTopRightRadius: 4 },
  legend: { flexDirection: "row", alignItems: "center", flexWrap: "wrap", columnGap: 6, rowGap: 4 },
  legendItem: { flexDirection: "row", alignItems: "center", gap: 6, marginLeft: 8 },
  swatch: { width: 8, height: 8, borderRadius: 2 },
}));
