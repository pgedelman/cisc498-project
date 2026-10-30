/**
 * Building blocks of the 10-K / 10-Q screens: a report as a feed row, one risk
 * or positive as a card with its quote, small count chips, and the quarterly
 * revenue / net income bars.
 */

import { Ionicons } from "@expo/vector-icons";
import { memo } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { formatCompactCurrency, formatShortDay } from "../lib/format";
import { CHANGE_LABEL, filingTitle, type ReportFeedRow, type ReportItem } from "../lib/reports";
import { colors, fonts, gutter, radius, spacing } from "../theme";
import { AppText } from "./AppText";
import { TickerAvatar } from "./ui";

type IconName = React.ComponentProps<typeof Ionicons>["name"];

/** A small icon + text chip ("2 new risks", "Revenue +25%"). */
export function Chip({ icon, text, color }: { icon: IconName; text: string; color: string }) {
  return (
    <View style={[styles.chip, { backgroundColor: `${color}1F` }]}>
      <Ionicons name={icon} size={12} color={color} />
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
      text: `Revenue ${up ? "+" : "−"}${Math.abs(row.revenue_yoy * 100).toFixed(1)}%`,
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
      <TickerAvatar ticker={row.ticker} logoUrl={row.logo_url} size={42} />
      <View style={styles.feedBody}>
        <View style={styles.titleRow}>
          <AppText variant="bodyStrong">{row.ticker}</AppText>
          <FormTag form={row.form} />
          <AppText variant="caption" numberOfLines={1} style={styles.flex}>
            {[row.fiscal_period, row.fiscal_year].filter(Boolean).join(" ")}
          </AppText>
          <AppText variant="micro">{formatShortDay(row.filed_at)}</AppText>
        </View>
        {row.biggest_change ? (
          <AppText variant="body" numberOfLines={2}>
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

const SEVERITY_COLOR = { high: colors.sell, medium: colors.warning, low: colors.textMuted } as const;

/** One risk or positive as a card: coloured edge, badges, title, why it matters and the verbatim quote. */
export function ReportItemCard({ item, onOpenFiling }: { item: ReportItem; onOpenFiling?: () => void }) {
  const change = CHANGE_LABEL[item.change];
  const positive = item.kind === "positive";
  const edge = positive ? colors.buy : item.change === "removed" ? colors.textFaint : item.severity ? SEVERITY_COLOR[item.severity] : colors.sell;
  return (
    <View style={[styles.item, { borderLeftColor: edge }]}>
      <View style={styles.badges}>
        {positive ? (
          <Chip icon="arrow-up-circle" text="Positive" color={colors.buy} />
        ) : item.severity && item.change !== "removed" ? (
          <Chip icon="alert-circle" text={`${item.severity[0].toUpperCase()}${item.severity.slice(1)} risk`} color={SEVERITY_COLOR[item.severity]} />
        ) : null}
        {change ? <Chip icon={item.change === "new" ? "sparkles-outline" : item.change === "removed" ? "remove-circle-outline" : "create-outline"} text={change} color={colors.text} /> : null}
        <AppText variant="micro">{item.section === "mdna" ? "MD&A" : "Risk Factors"}</AppText>
      </View>
      <AppText variant="subheading">{item.title}</AppText>
      {item.why_it_matters ? <AppText variant="body" color={colors.textMuted}>{item.why_it_matters}</AppText> : null}
      {item.quote ? (
        <Pressable
          onPress={onOpenFiling}
          disabled={!onOpenFiling}
          style={styles.quote}
          accessibilityRole={onOpenFiling ? "link" : undefined}
          accessibilityLabel={`Quote from the filing${item.page ? `, page ${item.page}` : ""}: ${item.quote}`}
        >
          <Ionicons name="chatbox-ellipses-outline" size={14} color={colors.textFaint} />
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

/** Revenue (grey) and net income (mint / orange-red) per period, as simple bars. */
export function FinancialBars({ bars, height = 120 }: { bars: FinancialBar[]; height?: number }) {
  const max = Math.max(1, ...bars.flatMap((b) => [Math.abs(b.revenue ?? 0), Math.abs(b.netIncome ?? 0)]));
  return (
    <View>
      <View style={[styles.bars, { height }]}>
        {bars.map((b) => (
          <View
            key={b.label}
            style={styles.barGroup}
            accessibilityLabel={`${b.label}: revenue ${formatCompactCurrency(b.revenue)}, net income ${formatCompactCurrency(b.netIncome)}`}
          >
            <View style={[styles.bar, { height: (Math.abs(b.revenue ?? 0) / max) * height, backgroundColor: colors.neutralFill }]} />
            <View
              style={[
                styles.bar,
                {
                  height: Math.max(2, (Math.abs(b.netIncome ?? 0) / max) * height),
                  backgroundColor: (b.netIncome ?? 0) >= 0 ? colors.buy : colors.sell,
                },
              ]}
            />
          </View>
        ))}
      </View>
      <View style={styles.barLabels}>
        {bars.map((b) => (
          <AppText key={b.label} variant="micro" style={styles.barLabel} numberOfLines={1}>
            {b.label}
          </AppText>
        ))}
      </View>
      <View style={styles.legend}>
        <View style={[styles.swatch, { backgroundColor: colors.neutralFill }]} />
        <AppText variant="micro">Revenue</AppText>
        <View style={[styles.swatch, { backgroundColor: colors.buy }]} />
        <AppText variant="micro">Net income</AppText>
        <View style={[styles.swatch, { backgroundColor: colors.sell }]} />
        <AppText variant="micro">Net loss</AppText>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  pressed: { backgroundColor: colors.surface },
  chip: { flexDirection: "row", alignItems: "center", gap: 4, borderRadius: radius.pill, paddingHorizontal: 8, paddingVertical: 3 },
  chipText: { fontFamily: fonts.semibold },
  formTag: { borderRadius: 4, paddingHorizontal: 5, paddingVertical: 1, backgroundColor: colors.surfaceRaised },
  feedRow: { flexDirection: "row", alignItems: "flex-start", gap: spacing.md, paddingHorizontal: gutter, paddingVertical: 14 },
  feedBody: { flex: 1, gap: 6, minWidth: 0 },
  titleRow: { flexDirection: "row", alignItems: "center", gap: 6 },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
  item: {
    marginHorizontal: gutter,
    marginVertical: spacing.sm,
    padding: spacing.lg,
    gap: spacing.sm,
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    borderLeftWidth: 3,
  },
  badges: { flexDirection: "row", alignItems: "center", gap: spacing.sm, flexWrap: "wrap" },
  quote: { flexDirection: "row", gap: spacing.sm, backgroundColor: colors.background, borderRadius: radius.sm, padding: spacing.md },
  quoteText: { fontStyle: "italic", lineHeight: 19 },
  quoteFooter: { marginTop: 4 },
  bars: { flexDirection: "row", alignItems: "flex-end", justifyContent: "space-between", gap: 6 },
  barGroup: { flex: 1, flexDirection: "row", alignItems: "flex-end", justifyContent: "center", gap: 2 },
  bar: { width: 10, borderTopLeftRadius: 3, borderTopRightRadius: 3 },
  barLabels: { flexDirection: "row", gap: 6, marginTop: 6 },
  barLabel: { flex: 1, textAlign: "center" },
  legend: { flexDirection: "row", alignItems: "center", gap: 6, marginTop: spacing.md },
  swatch: { width: 8, height: 8, borderRadius: 2, marginLeft: 4 },
});
