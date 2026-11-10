/**
 * Building blocks of the 10-K / 10-Q screens: a report as a feed row, one risk
 * or positive as a card with its quote, small count chips, and the quarterly
 * revenue / net income bars.
 */

import { Ionicons } from "@expo/vector-icons";
import { memo } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { formatChange, formatCompactCurrency, formatShortDay } from "../lib/format";
import { CHANGE_LABEL, filingTitle, type ReportFeedRow, type ReportItem } from "../lib/reports";
import { avatarSize, colors, fonts, gutter, spacing } from "../theme";
import { AppText } from "./AppText";
import { TickerAvatar } from "./ui";

type IconName = React.ComponentProps<typeof Ionicons>["name"];

/** A quiet icon + text fact ("2 new risks", "Revenue +25%"): colour on the text, no tinted box. */
export function Chip({ icon, text, color }: { icon: IconName; text: string; color: string }) {
  return (
    <View style={styles.chip}>
      <Ionicons name={icon} size={13} color={color} />
      <AppText variant="micro" color={color} style={styles.chipText}>
        {text}
      </AppText>
    </View>
  );
}

/** "10-K" / "10-Q" tag. */
export function FormTag({ form }: { form: string }) {
  return (
    <View style={styles.formTag}>
      <AppText variant="micro" color={colors.text} style={styles.chipText}>
        {form}
      </AppText>
    </View>
  );
}

export function reportChips(row: Pick<ReportFeedRow, "new_risks" | "removed_risks" | "revenue_yoy">) {
  const chips: { icon: IconName; text: string; color: string }[] = [];
  if (row.revenue_yoy !== null) {
    const up = row.revenue_yoy >= 0;
    chips.push({
      icon: up ? "trending-up" : "trending-down",
      text: `Revenue ${formatChange(row.revenue_yoy)}`,
      color: up ? colors.buy : colors.sell,
    });
  }
  if (row.new_risks > 0) {
    chips.push({ icon: "warning-outline", text: `${row.new_risks} new risk${row.new_risks === 1 ? "" : "s"}`, color: colors.warning });
  }
  if ((row.removed_risks ?? 0) > 0) {
    chips.push({ icon: "remove-circle-outline", text: `${row.removed_risks} dropped`, color: colors.textMuted });
  }
  return chips;
}

/** A report in a list: logo, form and period, the headline change and its chips. */
export const ReportFeedCard = memo(function ReportFeedCard({ row, onPress }: { row: ReportFeedRow; onPress: () => void }) {
  const chips = reportChips(row);
  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [styles.feedRow, pressed && styles.pressed]}
      accessibilityRole="button"
      accessibilityLabel={`${row.ticker} ${filingTitle(row)} report. ${row.biggest_change ?? ""} ${chips.map((c) => c.text).join(", ")}`}
      testID={`report-row-${row.ticker}`}
    >
      <TickerAvatar ticker={row.ticker} logoUrl={row.logo_url} size={avatarSize} />
      <View style={styles.feedBody}>
        <View style={styles.titleRow}>
          <AppText variant="bodyStrong">{row.ticker}</AppText>
          <FormTag form={row.form} />
          <AppText variant="caption" numberOfLines={1} style={styles.flex} color={colors.textSecondary}>
            {[row.fiscal_period, row.fiscal_year].filter(Boolean).join(" ")}
          </AppText>
          <AppText variant="micro">{formatShortDay(row.filed_at)}</AppText>
        </View>
        {row.biggest_change ? (
          <AppText variant="body" numberOfLines={2} style={styles.headline}>
            {row.biggest_change}
          </AppText>
        ) : null}
        {chips.length ? (
          <View style={styles.chips}>
            {chips.map((c) => <Chip key={c.text} {...c} />)}
          </View>
        ) : null}
      </View>
    </Pressable>
  );
});

/** Severity is a fact from the filing, not a verdict: weight of white, never mint, coral or amber. */
const SEVERITY_COLOR = { high: colors.text, medium: colors.textSecondary, low: colors.textMuted } as const;

/**
 * One risk or positive in the report's list: badges, title, why it matters and
 * the verbatim quote in its own inset box. Amber is kept for a new risk, the
 * same meaning it has in every list.
 */
export function ReportItemCard({ item, onOpenFiling }: { item: ReportItem; onOpenFiling?: () => void }) {
  const change = CHANGE_LABEL[item.change];
  const positive = item.kind === "positive";
  return (
    <View style={styles.item}>
      <View style={styles.badges}>
        {positive ? (
          <Chip icon="arrow-up-circle" text="Positive" color={colors.buy} />
        ) : item.severity && item.change !== "removed" ? (
          <Chip icon="alert-circle-outline" text={`${item.severity[0].toUpperCase()}${item.severity.slice(1)} risk`} color={SEVERITY_COLOR[item.severity]} />
        ) : null}
        {change ? (
          item.change === "new" && !positive ? (
            <Chip icon="warning-outline" text={change} color={colors.warning} />
          ) : (
            <Chip
              icon={item.change === "new" ? "add-circle-outline" : item.change === "removed" ? "remove-circle-outline" : "create-outline"}
              text={change}
              color={colors.textSecondary}
            />
          )
        ) : null}
        <AppText variant="micro">{item.section === "mdna" ? "MD&A" : "Risk Factors"}</AppText>
      </View>
      <AppText variant="subheading">{item.title}</AppText>
      {item.why_it_matters ? <AppText variant="body" color={colors.textSecondary}>{item.why_it_matters}</AppText> : null}
      {item.quote ? (
        <Pressable
          onPress={onOpenFiling}
          disabled={!onOpenFiling}
          style={styles.quote}
          accessibilityRole={onOpenFiling ? "link" : undefined}
          accessibilityLabel={`Quote from the filing${item.page ? `, page ${item.page}` : ""}: ${item.quote}`}
        >
          <Ionicons name="chatbox-ellipses-outline" size={14} color={colors.textMuted} />
          <View style={styles.flex}>
            <AppText variant="caption" color={colors.text} style={styles.quoteText}>
              {item.quote}
            </AppText>
            <AppText variant="micro" style={styles.quoteFooter}>
              {item.page ? `Filing, page ${item.page}` : "From the filing"}
            </AppText>
          </View>
        </Pressable>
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
            <View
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
                  {formatCompactCurrency(b.netIncome).replace("-", "\u2212")}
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

const styles = StyleSheet.create({
  flex: { flex: 1 },
  pressed: { backgroundColor: colors.surface },
  chip: { flexDirection: "row", alignItems: "center", gap: 5, minHeight: 20 },
  chipText: { ...fonts.semibold, fontSize: 12.5 },
  formTag: { borderRadius: 6, paddingHorizontal: 6, paddingVertical: 2, backgroundColor: colors.surfaceRaised },
  headline: { lineHeight: 21 },
  feedRow: { flexDirection: "row", alignItems: "flex-start", gap: spacing.md, paddingHorizontal: gutter, paddingVertical: 14 },
  feedBody: { flex: 1, gap: 6, minWidth: 0 },
  titleRow: { flexDirection: "row", alignItems: "center", gap: 6 },
  chips: { flexDirection: "row", flexWrap: "wrap", columnGap: 14, rowGap: 6 },
  item: { paddingHorizontal: gutter, paddingVertical: 18, gap: spacing.sm },
  badges: { flexDirection: "row", alignItems: "center", columnGap: 14, rowGap: 6, flexWrap: "wrap" },
  quote: { flexDirection: "row", gap: spacing.sm, backgroundColor: colors.surface, borderRadius: 12, padding: spacing.md, marginTop: 2 },
  quoteText: { fontStyle: "italic", lineHeight: 19 },
  quoteFooter: { marginTop: 4 },
  bars: { flexDirection: "row", gap: 6 },
  barCol: { flex: 1, alignItems: "center", gap: 4, minWidth: 0 },
  barGroup: { flexDirection: "row", alignItems: "flex-end", justifyContent: "center", gap: 3 },
  bar: { width: 12, borderTopLeftRadius: 4, borderTopRightRadius: 4 },
  barLabel: { textAlign: "center" },
  barValue: { ...fonts.semibold, fontSize: 11.5, lineHeight: 15, color: colors.textSecondary, textAlign: "center", alignSelf: "stretch" },
  legend: { flexDirection: "row", alignItems: "center", gap: 6, marginTop: spacing.lg },
  swatch: { width: 8, height: 8, borderRadius: 2 },
  swatchGap: { marginLeft: 8 },
});
