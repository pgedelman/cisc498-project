/**
 * The Company screen's filing and earnings cards: the latest 10-K / 10-Q in a
 * few lines, the next report date, and EPS against the estimate for recent quarters.
 */

import { Ionicons } from "@expo/vector-icons";
import { StyleSheet, View } from "react-native";
import { type CompanyEarnings, earningsOutcome, formatEps, formatSurpriseShort, HOUR_LABEL, localDay, nextEarnings, type Outcome } from "../lib/earnings";
import { formatShortDay } from "../lib/format";
import { type FilingReport, metricChange } from "../lib/reports";
import { colors, display, fonts, gutter, radius, spacing } from "../theme";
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
    <View style={styles.padded}>
      <Touchable
        onPress={() => onOpen(report.id)}
        scale={0.985}
        style={styles.card}
        accessibilityRole="button"
        accessibilityLabel={`Latest ${report.filing.form} report. Open the full report.`}
        testID="company-report-card"
      >
        <View style={styles.cardHeader}>
          <FormTag form={report.filing.form} />
          <AppText variant="subheading" style={styles.flex}>
            {[report.filing.fiscal_period, report.filing.fiscal_year].filter(Boolean).join(" ")}
          </AppText>
          <AppText variant="micro">Filed {formatShortDay(report.filing.filed_at)}</AppText>
        </View>
        <View style={styles.chips}>
          {revenueChange !== null ? (
            <Chip
              icon={revenueChange >= 0 ? "trending-up" : "trending-down"}
              text={`Revenue ${revenueChange >= 0 ? "+" : "−"}${Math.abs(revenueChange * 100).toFixed(1)}%`}
              color={revenueChange >= 0 ? colors.buy : colors.sell}
            />
          ) : null}
          {report.counts.new_risks > 0 ? <Chip icon="warning-outline" text={`${report.counts.new_risks} new risks`} color={colors.warning} /> : null}
          {report.risk_factors_unchanged ? <Chip icon="checkmark-circle-outline" text="Risks unchanged" color={colors.textMuted} /> : null}
        </View>
        {report.summary ? <AppText variant="body" numberOfLines={4} style={styles.summary}>{report.summary}</AppText> : null}
        {top.map((item) => (
          <View key={item.id} style={styles.bullet}>
            <Ionicons
              name={item.kind === "positive" ? "arrow-up-circle" : "alert-circle"}
              size={15}
              color={item.kind === "positive" ? colors.buy : colors.sell}
            />
            <AppText variant="caption" color={colors.text} style={styles.flex}>
              {item.title}
            </AppText>
          </View>
        ))}
        <View style={styles.linkRow}>
          <AppText style={styles.link}>Open report</AppText>
          <Ionicons name="chevron-forward" size={16} color={colors.textMuted} />
        </View>
      </Touchable>
    </View>
  );
}

const OUTCOME_COLOR = { beat: colors.buy, miss: colors.sell, inline: colors.textSecondary, pending: colors.textMuted } as const;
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
          <View style={styles.nextDisc}>
            <Ionicons name={next.hour === "bmo" ? "sunny-outline" : next.hour === "amc" ? "moon-outline" : "calendar-outline"} size={20} color={colors.text} />
          </View>
          <View style={styles.flex}>
            <AppText variant="micro">Next report</AppText>
            <AppText variant="subheading">
              {formatShortDay(next.report_date)}
              {next.hour && HOUR_LABEL[next.hour] ? ` · ${HOUR_LABEL[next.hour]}` : ""}
            </AppText>
          </View>
          {next.eps_estimate !== null ? (
            <View style={styles.right}>
              <AppText variant="micro">EPS est.</AppText>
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
              <View
                key={`${r.fiscal_year}-${r.fiscal_quarter}`}
                style={styles.quarter}
                accessibilityLabel={`Q${r.fiscal_quarter} ${r.fiscal_year}: EPS ${formatEps(r.eps_actual)} versus ${formatEps(r.eps_estimate)} expected, ${OUTCOME_TEXT[outcome]}`}
              >
                <AppText style={styles.epsValue} tabular numberOfLines={1}>{formatEps(r.eps_actual).replace("-", "\u2212")}</AppText>
                <View style={[styles.barPair, { height: H }]}>
                  <View style={[styles.epsBar, { height: Math.max(2, (Math.abs(r.eps_estimate ?? 0) / max) * H), backgroundColor: colors.barNeutral }]} />
                  <View style={[styles.epsBar, { height: Math.max(2, (Math.abs(r.eps_actual ?? 0) / max) * H), backgroundColor: OUTCOME_COLOR[outcome] }]} />
                </View>
                <AppText variant="micro" color={OUTCOME_COLOR[outcome]} style={[styles.center, styles.outcome]} numberOfLines={1} adjustsFontSizeToFit>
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
              <View style={[styles.swatch, { backgroundColor: OUTCOME_COLOR[o] }]} />
              <AppText variant="micro">Actual, {OUTCOME_TEXT[o].toLowerCase()}</AppText>
            </View>
          ))}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  center: { textAlign: "center" },
  padded: { paddingHorizontal: gutter },
  card: { backgroundColor: colors.surface, borderRadius: radius.lg, padding: spacing.lg, gap: spacing.md },
  summary: { lineHeight: 22 },
  cardHeader: { flexDirection: "row", alignItems: "center", gap: spacing.sm },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
  bullet: { flexDirection: "row", alignItems: "flex-start", gap: spacing.sm },
  linkRow: { flexDirection: "row", alignItems: "center", gap: 2 },
  link: { ...fonts.semibold, fontSize: 15, color: colors.text, letterSpacing: -0.1 },
  earnings: { gap: spacing.lg },
  next: { flexDirection: "row", alignItems: "center", gap: spacing.md, backgroundColor: colors.surface, borderRadius: radius.lg, padding: spacing.lg },
  nextDisc: { width: 40, height: 40, borderRadius: 20, backgroundColor: colors.surfaceRaised, alignItems: "center", justifyContent: "center" },
  right: { alignItems: "flex-end" },
  quarters: { flexDirection: "row", justifyContent: "space-between", gap: spacing.sm },
  quarter: { flex: 1, alignItems: "center", gap: 4, minWidth: 0 },
  epsValue: { ...display.semibold, fontSize: 12.5, lineHeight: 17, color: colors.text, letterSpacing: -0.2 },
  outcome: { ...fonts.semibold, alignSelf: "stretch" },
  barPair: { flexDirection: "row", alignItems: "flex-end", gap: 4 },
  epsBar: { width: 16, borderTopLeftRadius: 4, borderTopRightRadius: 4 },
  legend: { flexDirection: "row", alignItems: "center", flexWrap: "wrap", columnGap: 6, rowGap: 4 },
  legendItem: { flexDirection: "row", alignItems: "center", gap: 6, marginLeft: 8 },
  swatch: { width: 8, height: 8, borderRadius: 2 },
});
