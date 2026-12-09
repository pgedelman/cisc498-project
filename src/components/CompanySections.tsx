/**
 * The Company screen's filing and earnings sections: the latest 10-K / 10-Q in
 * a few lines, the next report date, and EPS against the estimate for recent
 * quarters. Both sit straight on the page.
 */

import { dayWordInline } from "../lib/dates";
import { Ionicons } from "@expo/vector-icons";
import { StyleSheet, View } from "react-native";
import { type CompanyEarnings, formatEps, HOUR_LABEL, localDay, nextEarnings } from "../lib/earnings";
import { type EpsChart, epsChart, formatUsualMove, hourBucket, hourWords, longDay, reactionLabel, type RecordMark, recordWords, reportsIn, type TrackRecord, trackRecord, type UsualMove } from "../lib/earningsInsight";
import { formatChange, formatCompactCurrency } from "../lib/format";
import { type FilingReport, metricChange } from "../lib/reports";
import { colors, fonts, gutter, spacing, themed } from "../theme";
import { AppText } from "./AppText";
import { Chip, FormTag } from "./ReportParts";
import { Touchable } from "./Touchable";
import { changeLabel } from "./ui";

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
      haptic="tick"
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
        <AppText variant="micro">Filed {dayWordInline(report.filing.filed_at)}</AppText>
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

const MARK_COLOR = (m: RecordMark | "next") => (m === "beat" ? colors.buy : m === "miss" ? colors.sell : colors.textMuted);
const MARK_TEXT = { beat: "beat", miss: "missed", inline: "in line", unknown: "no estimate", next: "expected" } as const;
const CHART_H = 112;
const DOT = 11;

/** Estimate against actual for each quarter: a hollow ring for the estimate, a filled dot for the actual, green beat, red miss. */
function EpsDots({ chart }: { chart: EpsChart }) {
  const at = (v: number) => (1 - v) * (CHART_H - DOT);
  return (
    <View>
      <View style={[styles.plot, { height: CHART_H }]}>
        {chart.zeroY !== null ? <View style={[styles.zero, { top: at(chart.zeroY) + DOT / 2 }]} /> : null}
        {chart.columns.map((c) => (
          <View key={c.key} style={styles.col}>
            {c.mark !== "next" && c.estimateY !== null && c.actualY !== null ? (
              <View
                style={[
                  styles.stem,
                  { top: at(Math.max(c.estimateY, c.actualY)) + DOT / 2, height: Math.abs(c.estimateY - c.actualY) * (CHART_H - DOT), backgroundColor: MARK_COLOR(c.mark) },
                ]}
              />
            ) : null}
            {c.estimateY !== null ? <View style={[styles.ring, { top: at(c.estimateY) }]} /> : null}
            {c.actualY !== null ? <View style={[styles.fill, { top: at(c.actualY), backgroundColor: MARK_COLOR(c.mark) }]} /> : null}
          </View>
        ))}
      </View>
      <View style={styles.labels}>
        {chart.columns.map((c) => (
          <View key={c.key} style={styles.col}>
            <AppText variant="mono" style={[styles.center, c.mark === "next" && styles.nextLabel]} numberOfLines={1}>{c.mark === "next" ? "Next" : c.label}</AppText>
            <AppText variant="mono" tabular style={styles.center} color={c.mark === "next" ? colors.textMuted : colors.text} numberOfLines={1} adjustsFontSizeToFit>
              {formatEps(c.mark === "next" ? c.estimate : c.actual)}
            </AppText>
          </View>
        ))}
      </View>
    </View>
  );
}

/** The chart in words, for screen readers and as its caption. */
export function epsSummary(chart: EpsChart, record: TrackRecord): string {
  const past = chart.columns.filter((c) => c.mark !== "next");
  if (past.length === 0) return "";
  const latest = past[past.length - 1];
  const head = record.measured >= 2 ? `Beat estimates in ${record.beats} of the last ${record.measured} quarters.` : "";
  const last = `Latest, Q${latest.fiscal_quarter} ${latest.fiscal_year}: ${formatEps(latest.actual)}${latest.estimate !== null ? ` against ${formatEps(latest.estimate)} expected (${MARK_TEXT[latest.mark]})` : ""}.`;
  return [head, last].filter(Boolean).join(" ");
}

/**
 * A company's earnings: how long until the next report and what is expected,
 * its record against estimates over up to eight quarters as a dot chart, and
 * how far the stock has moved after its reports, from daily closes.
 */
export function CompanyEarningsSection({ rows, move, today = localDay(0) }: { rows: CompanyEarnings[]; move?: UsualMove | null; today?: string }) {
  const next = nextEarnings(rows, today);
  const record = trackRecord(rows);
  const chart = epsChart(rows, next);
  const hasPast = chart.columns.some((c) => c.mark !== "next");
  if (!next && !hasPast) {
    return (
      <AppText variant="caption" style={styles.padded}>
        No earnings dates or results yet.
      </AppText>
    );
  }
  const summary = epsSummary(chart, record);
  const legend = (["beat", "miss", "inline"] as const).filter((o) => record.marks.includes(o));
  const words = recordWords(record);
  // "Thu, Nov 19 · after the close": the tab's one date format, with the date since it may be weeks away.
  const when = next ? `${longDay(next.report_date!)}${hourBucket(next.hour) === "unknown" ? "" : ` · ${hourWords(next.hour)}`}` : "";
  return (
    <View style={[styles.padded, styles.earnings]}>
      {next ? (
        <View
          style={styles.next}
          accessible
          accessibilityLabel={`Next report: ${reportsIn(next.report_date!, today).toLowerCase()}, ${when}.${
            next.eps_estimate !== null ? ` Earnings per share expected ${formatEps(next.eps_estimate)}.` : ""
          }${next.revenue_estimate ? ` Revenue expected ${formatCompactCurrency(next.revenue_estimate)}.` : ""}`}
        >
          <View style={styles.flex}>
            <AppText variant="tag" color={colors.accent}>Next report</AppText>
            <AppText variant="heading">{reportsIn(next.report_date!, today)}</AppText>
            <AppText variant="caption">{when}</AppText>
          </View>
          {next.eps_estimate !== null ? (
            <View style={styles.right}>
              <AppText variant="caption">EPS estimate</AppText>
              <AppText variant="figure" tabular>{formatEps(next.eps_estimate)}</AppText>
              {next.revenue_estimate ? <AppText variant="micro" tabular>{formatCompactCurrency(next.revenue_estimate)} revenue est.</AppText> : null}
            </View>
          ) : null}
        </View>
      ) : null}
      {move ? (
        <View accessible accessibilityLabel={moveSentence(move)} style={styles.move}>
          {move.usual ? (
            <AppText variant="story">Usually moves {formatUsualMove(move.average)} after reports</AppText>
          ) : (
            <AppText variant="story">
              Moved{" "}
              <AppText variant="story" color={move.last.move >= 0 ? colors.buy : colors.sell}>{changeLabel(move.last.move, 1)}</AppText>
              {" "}after its last report
            </AppText>
          )}
          <AppText variant="micro">
            {move.usual
              ? `The average move, either way, the session after each of the last ${move.reports} reports, from daily closes. History, not a forecast.`
              : `${reactionLabel(move.last.window) === "that day" ? "On the day of the report" : reactionLabel(move.last.window) === "next day" ? "The session after the report" : "Over the two sessions around the report"}, from daily closes. Too few dated reports to say what is usual.`}
          </AppText>
        </View>
      ) : null}
      {hasPast ? (
        <View accessible accessibilityRole="image" accessibilityLabel={`Earnings per share, estimate against actual. ${summary}`} style={styles.chartBlock}>
          {words ? (
            <AppText variant="label" color={colors.text}>
              {words.parts.map((p, i) => (
                <AppText key={i} variant="label" color={p.tone === "beat" && record.beats > 0 ? colors.buy : p.tone === "miss" ? colors.sell : colors.textSecondary}>{p.text}</AppText>
              ))}
            </AppText>
          ) : null}
          <View style={styles.legend}>
            <View style={styles.legendRing} />
            <AppText variant="micro">Estimate</AppText>
            {legend.map((o) => (
              <View key={o} style={styles.legendItem}>
                <View style={[styles.legendDot, { backgroundColor: MARK_COLOR(o) }]} />
                <AppText variant="micro">Actual, {MARK_TEXT[o]}</AppText>
              </View>
            ))}
          </View>
          <EpsDots chart={chart} />
        </View>
      ) : null}
    </View>
  );
}

/** The usual move in words. */
export function moveSentence(move: UsualMove): string {
  return move.usual
    ? `After its last ${move.reports} reports the stock moved ${formatUsualMove(move.average).replace("\u00B1", "")} on average, either way, the next session. From daily closes; history, not a forecast.`
    : `The stock moved ${changeLabel(move.last.move, 1)} ${reactionLabel(move.last.window)} after its last report, from daily closes.`;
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
  link: { ...fonts.semibold, fontSize: 15, lineHeight: 21, color: colors.text },
  earnings: { gap: spacing.xl },
  next: { flexDirection: "row", alignItems: "flex-end", gap: spacing.md },
  right: { alignItems: "flex-end" },
  move: { gap: 4 },
  chartBlock: { gap: spacing.md },
  plot: { flexDirection: "row" },
  zero: { position: "absolute", left: 0, right: 0, height: StyleSheet.hairlineWidth, backgroundColor: colors.border },
  col: { flex: 1, alignItems: "center", minWidth: 0 },
  stem: { position: "absolute", width: 2, borderRadius: 1, opacity: 0.45 },
  ring: { position: "absolute", width: DOT, height: DOT, borderRadius: DOT / 2, borderWidth: 1.5, borderColor: colors.textMuted, backgroundColor: colors.background },
  fill: { position: "absolute", width: DOT, height: DOT, borderRadius: DOT / 2 },
  labels: { flexDirection: "row", marginTop: spacing.sm },
  nextLabel: { color: colors.accent },
  legend: { flexDirection: "row", alignItems: "center", flexWrap: "wrap", columnGap: 6, rowGap: 4 },
  legendItem: { flexDirection: "row", alignItems: "center", gap: 6, marginLeft: 8 },
  legendRing: { width: 9, height: 9, borderRadius: 4.5, borderWidth: 1.5, borderColor: colors.textMuted },
  legendDot: { width: 9, height: 9, borderRadius: 4.5 },
}));
