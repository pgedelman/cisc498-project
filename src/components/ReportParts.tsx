/**
 * Building blocks of the 10-K / 10-Q screens: a report as a feed row, one risk
 * or positive with its quote, small coloured facts, and the quarterly revenue /
 * net income bars.
 */

import { Ionicons } from "@expo/vector-icons";
import { dayWord } from "../lib/dates";
import { memo, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { formatChange, formatCompactCurrency } from "../lib/format";
import { CHANGE_LABEL, type FilingVerdict, filingTitle, filingVerdict, type ReportFeedRow, type ReportItem } from "../lib/reports";
import { card, radius, avatarGap, avatarSize, colors, fonts, gutter, spacing, themed } from "../theme";
import { AppText } from "./AppText";
import { Collapsible } from "./Collapsible";
import { RowPressable, Touchable } from "./Touchable";
import { TickerAvatar } from "./ui";

/**
 * A short fact in its own colour ("2 new risks", "Revenue +25%"): text only, no box, no icon.
 * With a `lead` ("Revenue "), the lead stays grey and only the figure takes the colour.
 */
export function Chip({ text, color, lead }: { text: string; color: string; lead?: string }) {
  if (lead) {
    return (
      <AppText variant="caption" style={styles.chipText}>
        {lead}
        <Text style={[styles.chipFigure, { color }]}>{text}</Text>
      </AppText>
    );
  }
  return (
    <AppText variant="caption" color={color} style={styles.chipText}>
      {text}
    </AppText>
  );
}

/** "10-K" / "10-Q" tag. */
export function FormTag({ form }: { form: string }) {
  return (
    <View style={styles.formTag}>
      <AppText style={styles.formText}>{form}</AppText>
    </View>
  );
}

export function reportChips(row: Pick<ReportFeedRow, "new_risks" | "removed_risks" | "revenue_yoy">) {
  const chips: { text: string; color: string }[] = [];
  if (row.revenue_yoy !== null) {
    chips.push({ text: `Revenue ${formatChange(row.revenue_yoy)}`, color: row.revenue_yoy >= 0 ? colors.buy : colors.sell });
  }
  if (row.new_risks > 0) {
    chips.push({ text: `${row.new_risks} new risk${row.new_risks === 1 ? "" : "s"}`, color: colors.warning });
  }
  if ((row.removed_risks ?? 0) > 0) {
    chips.push({ text: `${row.removed_risks} dropped`, color: colors.textMuted });
  }
  return chips;
}

/** The colour of a verdict word: amber for risk, green and red for revenue, grey otherwise. */
export function verdictColor(tone: FilingVerdict["tone"]): string {
  return tone === "risk" ? colors.warning : tone === "buy" ? colors.buy : tone === "sell" ? colors.sell : colors.textMuted;
}

/**
 * The one-word description of a filing ("MORE RISK", "GROWING") as a
 * small-caps run-in, the way a newspaper opens a brief. Set inside a headline.
 */
export function VerdictWord({ verdict }: { verdict: FilingVerdict }) {
  return (
    <AppText style={[styles.verdict, { color: verdictColor(verdict.tone) }]} testID="filing-verdict">
      {`${verdict.word} `}
    </AppText>
  );
}

/** A report in a list: logo, form and period, a one-word description, the headline change and its facts. */
export const ReportFeedCard = memo(function ReportFeedCard({ row, onPress }: { row: ReportFeedRow; onPress: () => void }) {
  const chips = reportChips(row);
  const verdict = filingVerdict(row);
  return (
    <RowPressable
      onPress={onPress}
      style={styles.feedRow}
      accessibilityRole="button"
      accessibilityLabel={`${row.ticker} ${filingTitle(row)} report. ${verdict.word}: ${verdict.because}. ${row.biggest_change ?? ""} ${chips.map((c) => c.text).join(", ")}`}
      testID={`report-row-${row.ticker}`}
    >
      <TickerAvatar ticker={row.ticker} logoUrl={row.logo_url} size={avatarSize} />
      <View style={styles.feedBody}>
        <View style={styles.titleRow}>
          <AppText variant="bodyStrong">{row.ticker}</AppText>
          <FormTag form={row.form} />
          <AppText variant="caption" numberOfLines={1} style={styles.flex}>
            {[row.fiscal_period, row.fiscal_year].filter(Boolean).join(" ")}
          </AppText>
          <AppText variant="micro">{dayWord(row.filed_at)}</AppText>
        </View>
        <AppText variant="rowTitle" numberOfLines={2} style={styles.headline}>
          <VerdictWord verdict={verdict} />
          {row.biggest_change ?? ""}
        </AppText>
        {chips.length ? (
          <View style={styles.chips}>
            {chips.map((c) => <Chip key={c.text} {...c} />)}
          </View>
        ) : null}
      </View>
    </RowPressable>
  );
});

/** Severity is a fact from the filing, not a verdict: weight of white, never green, red or amber. */
const SEVERITY_KEY = { high: "text", medium: "textSecondary", low: "textMuted" } as const;

/**
 * One risk or positive in the report's list: its facts, title and why it
 * matters in plain words. The verbatim quote waits behind one labelled tap,
 * "The filing's words", and opens in place in its own inset box. Amber is
 * kept for a new risk, the same meaning it has in every list.
 */
export function ReportItemCard({ item, onOpenFiling }: { item: ReportItem; onOpenFiling?: () => void }) {
  const [open, setOpen] = useState(false);
  const change = CHANGE_LABEL[item.change];
  const positive = item.kind === "positive";
  return (
    <View style={styles.item}>
      <View style={styles.badges}>
        {positive ? (
          // A label, so brass: green is kept for money.
          <Chip text="Positive" color={colors.accent} />
        ) : item.severity && item.change !== "removed" ? (
          <Chip text={`${item.severity[0].toUpperCase()}${item.severity.slice(1)} risk`} color={colors[SEVERITY_KEY[item.severity]]} />
        ) : null}
        {change ? <Chip text={change} color={item.change === "new" && !positive ? colors.warning : colors.textSecondary} /> : null}
        <AppText variant="caption">{item.section === "mdna" ? "MD&A" : "Risk Factors"}</AppText>
      </View>
      <AppText variant="story">{item.title}</AppText>
      {item.why_it_matters ? <AppText variant="body" color={colors.textSecondary}>{item.why_it_matters}</AppText> : null}
      {item.quote ? (
        <>
          <Touchable
            onPress={() => setOpen((v) => !v)}
            haptic="tick"
            scale={0.98}
            hitSlop={{ top: 6, bottom: 6 }}
            style={styles.words}
            accessibilityRole="button"
            accessibilityState={{ expanded: open }}
            accessibilityLabel={`The filing's words${item.page ? `, page ${item.page}` : ""}`}
            testID="report-item-words"
          >
            <AppText variant="label" color={colors.textSecondary}>The filing's words</AppText>
            <Ionicons name={open ? "chevron-up" : "chevron-down"} size={14} color={colors.textMuted} />
          </Touchable>
          <Collapsible open={open}>
            <Pressable
              onPress={onOpenFiling}
              disabled={!onOpenFiling}
              style={styles.quote}
              accessibilityRole={onOpenFiling ? "link" : undefined}
              accessibilityLabel={`Quote from the filing${item.page ? `, page ${item.page}` : ""}: ${item.quote}`}
            >
              <AppText variant="body">{item.quote}</AppText>
              <AppText variant="label">{item.page ? `Filing, page ${item.page}` : "From the filing"}</AppText>
            </Pressable>
          </Collapsible>
        </>
      ) : null}
    </View>
  );
}

export interface FinancialBar {
  label: string;
  revenue: number | null;
  netIncome: number | null;
}

/**
 * Revenue and net income per period as paired bars on one scale (so the gap
 * between them is the margin), with each period's two figures written out:
 * revenue above the bars, profit or loss under the period.
 */
export function FinancialBars({ bars, height = 104 }: { bars: FinancialBar[]; height?: number }) {
  const max = Math.max(1, ...bars.flatMap((b) => [Math.abs(b.revenue ?? 0), Math.abs(b.netIncome ?? 0)]));
  const hasProfit = bars.some((b) => (b.netIncome ?? 0) > 0);
  const hasLoss = bars.some((b) => (b.netIncome ?? 0) < 0);
  return (
    <View>
      <View style={styles.bars}>
        {bars.map((b) => {
          const profit = (b.netIncome ?? 0) >= 0;
          return (
            <View accessible
              key={b.label}
              style={styles.barCol}
              accessibilityLabel={`${b.label}: revenue ${formatCompactCurrency(b.revenue)}, net income ${formatCompactCurrency(b.netIncome)}`}
            >
              <AppText style={styles.barValue} tabular numberOfLines={1} adjustsFontSizeToFit>
                {formatCompactCurrency(b.revenue)}
              </AppText>
              <View style={[styles.barGroup, { height }]}>
                <View style={[styles.bar, { height: Math.max(2, (Math.abs(b.revenue ?? 0) / max) * height), backgroundColor: colors.barNeutral }]} />
                <View
                  style={[
                    styles.bar,
                    { height: Math.max(3, (Math.abs(b.netIncome ?? 0) / max) * height), backgroundColor: profit ? colors.buy : colors.sell },
                  ]}
                />
              </View>
              <AppText variant="micro" style={styles.barLabel} numberOfLines={1}>
                {b.label}
              </AppText>
              {b.netIncome !== null ? (
                <AppText style={[styles.barValue, { color: profit ? colors.buy : colors.sell }]} tabular numberOfLines={1} adjustsFontSizeToFit>
                  {formatCompactCurrency(b.netIncome)}
                </AppText>
              ) : null}
            </View>
          );
        })}
      </View>
      <View style={styles.legend}>
        <View style={[styles.swatch, { backgroundColor: colors.barNeutral }]} />
        <AppText variant="micro">Revenue</AppText>
        {hasProfit ? (
          <>
            <View style={[styles.swatch, styles.swatchGap, { backgroundColor: colors.buy }]} />
            <AppText variant="micro">Net income</AppText>
          </>
        ) : null}
        {hasLoss ? (
          <>
            <View style={[styles.swatch, styles.swatchGap, { backgroundColor: colors.sell }]} />
            <AppText variant="micro">Net loss</AppText>
          </>
        ) : null}
      </View>
    </View>
  );
}

const styles = themed(() => StyleSheet.create({
  flex: { flex: 1 },
  flexShrink: { flexShrink: 1 },
  verdict: { ...fonts.monoMedium, fontSize: 12, letterSpacing: 0.8, textTransform: "uppercase" },
  chipText: { ...fonts.medium },
  chipFigure: { ...fonts.mono },
  formTag: { borderRadius: radius.xs, paddingHorizontal: 6, paddingVertical: 2, backgroundColor: colors.surfaceRaised },
  formText: { ...fonts.medium, fontSize: 12, lineHeight: 16, color: colors.textSecondary },
  feedRow: { flexDirection: "row", alignItems: "flex-start", gap: avatarGap, paddingHorizontal: gutter, paddingVertical: 16 },
  feedBody: { flex: 1, gap: 6, minWidth: 0 },
  titleRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  headline: { lineHeight: 22 },
  chips: { flexDirection: "row", flexWrap: "wrap", columnGap: 14, rowGap: 4 },
  item: { paddingHorizontal: gutter, paddingVertical: 20, gap: spacing.sm },
  badges: { flexDirection: "row", alignItems: "center", columnGap: 14, rowGap: 4, flexWrap: "wrap" },
  words: { flexDirection: "row", alignItems: "center", gap: 6, alignSelf: "flex-start", minHeight: 32 },
  quote: { gap: 6, backgroundColor: colors.surface, borderRadius: card.inset.radius, padding: card.inset.padding, marginTop: 2 },
  bars: { flexDirection: "row", gap: 6 },
  barCol: { flex: 1, alignItems: "center", gap: 4, minWidth: 0 },
  barGroup: { flexDirection: "row", alignItems: "flex-end", justifyContent: "center", gap: 3 },
  bar: { width: 12, borderTopLeftRadius: 4, borderTopRightRadius: 4 },
  barLabel: { textAlign: "center" },
  barValue: { ...fonts.medium, fontSize: 12, lineHeight: 16, color: colors.textSecondary, textAlign: "center", alignSelf: "stretch" },
  legend: { flexDirection: "row", alignItems: "center", gap: 6, marginTop: spacing.lg },
  swatch: { width: 8, height: 8, borderRadius: 2 },
  swatchGap: { marginLeft: 8 },
}));
