/**
 * Building blocks of the 10-K / 10-Q report screens: the score badge, a
 * report as a feed row, one risk or positive with its quote, and the
 * "How this score is built" bars.
 */

import { Ionicons } from "@expo/vector-icons";
import { memo } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { formatPercent, formatShortDay } from "../lib/format";
import {
  CHANGE_LABEL,
  filingTitle,
  type ReportFeedRow,
  type ReportItem,
  type ScoreComponent,
  type ScoreLabel,
  scoreDelta,
  scoreTone,
} from "../lib/reports";
import { colors, fonts, gutter, radius, spacing } from "../theme";
import { AppText } from "./AppText";
import { TickerAvatar, ValuePill } from "./ui";

const toneColor = { buy: colors.buy, sell: colors.sell, neutral: colors.textMuted } as const;

export function scoreColor(label: ScoreLabel | null | undefined): string {
  return toneColor[scoreTone(label)];
}

/** The Report Score as a solid pill ("72"), coloured by its label. */
export function ScoreBadge({ score, label }: { score: number | null; label: ScoreLabel | null }) {
  return <ValuePill text={score === null ? "\u2014" : String(score)} tone={scoreTone(label)} minWidth={52} />;
}

function DeltaText({ delta }: { delta: number | null }) {
  if (delta === null || delta === 0) return null;
  const up = delta > 0;
  return (
    <AppText variant="caption" color={up ? colors.buy : colors.sell} tabular>
      {up ? "\u25b2" : "\u25bc"} {Math.abs(delta)}
    </AppText>
  );
}

/** A report in a list: company, form and period, the headline change and the score. */
export const ReportFeedCard = memo(function ReportFeedCard({
  row,
  onPress,
  logoUrl,
}: {
  row: ReportFeedRow;
  onPress: () => void;
  logoUrl?: string | null;
}) {
  const delta = scoreDelta(row.report_score, row.prior_score);
  const revenue = row.revenue_yoy !== null ? `Revenue ${formatPercent(row.revenue_yoy * 100)} y/y` : null;
  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [styles.feedRow, pressed && styles.pressed]}
      accessibilityRole="button"
      accessibilityLabel={`${row.ticker} ${filingTitle(row)} report, score ${row.report_score ?? "not available"}, ${
        row.score_label ?? ""
      }. ${row.biggest_change ?? ""}`}
      testID={`report-row-${row.ticker}`}
    >
      <TickerAvatar ticker={row.ticker} logoUrl={logoUrl} />
      <View style={styles.feedBody}>
        <AppText variant="bodyStrong" numberOfLines={1}>
          {row.ticker}
          <AppText variant="caption">{` ${filingTitle(row)} \u00b7 ${formatShortDay(row.filed_at)}`}</AppText>
        </AppText>
        {row.biggest_change ? (
          <AppText variant="caption" color={colors.text} numberOfLines={2}>
            {row.biggest_change}
          </AppText>
        ) : null}
        <View style={styles.feedMeta}>
          {row.new_risks > 0 ? (
            <AppText variant="caption" color={colors.warning}>
              {row.new_risks} new risk{row.new_risks === 1 ? "" : "s"}
            </AppText>
          ) : null}
          {revenue ? <AppText variant="caption">{revenue}</AppText> : null}
        </View>
      </View>
      <View style={styles.feedScore}>
        <ScoreBadge score={row.report_score} label={row.score_label} />
        <DeltaText delta={delta} />
      </View>
    </Pressable>
  );
});

const SEVERITY_COLOR = { high: colors.sell, medium: colors.warning, low: colors.textMuted } as const;

/** One risk or positive: badges, title, why it matters and the verbatim quote. */
export function ReportItemCard({ item, onOpenFiling }: { item: ReportItem; onOpenFiling?: () => void }) {
  const change = CHANGE_LABEL[item.change];
  const positive = item.kind === "positive";
  return (
    <View style={styles.item}>
      <View style={styles.badges}>
        {positive ? (
          <Badge text="Positive" color={colors.buy} />
        ) : item.severity && item.change !== "removed" ? (
          <Badge text={`${item.severity[0].toUpperCase()}${item.severity.slice(1)} risk`} color={SEVERITY_COLOR[item.severity]} />
        ) : null}
        {change ? <Badge text={change} color={item.change === "removed" ? colors.buy : colors.text} outline /> : null}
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
          <AppText variant="caption" color={colors.text} style={styles.quoteText}>
            {"\u201c"}
            {item.quote}
            {"\u201d"}
          </AppText>
          <View style={styles.quoteFooter}>
            <AppText variant="micro">{item.page ? `Filing, page ${item.page}` : "From the filing"}</AppText>
            {onOpenFiling ? <Ionicons name="open-outline" size={12} color={colors.textMuted} /> : null}
          </View>
        </Pressable>
      ) : null}
    </View>
  );
}

function Badge({ text, color, outline }: { text: string; color: string; outline?: boolean }) {
  return (
    <View style={[styles.badge, outline ? { borderColor: colors.border, borderWidth: 1 } : { backgroundColor: `${color}22` }]}>
      <AppText variant="micro" color={color} style={styles.badgeText}>
        {text}
      </AppText>
    </View>
  );
}

/** "How this score is built": one bar per component, points out of its maximum. */
export function ScoreComponents({ components }: { components: ScoreComponent[] }) {
  return (
    <View style={styles.components}>
      {components.map((c) => {
        const share = c.max > 0 ? Math.max(0, Math.min(1, c.points / c.max)) : 0;
        return (
          <View key={c.key} style={styles.component} accessibilityLabel={`${c.label}: ${c.points} of ${c.max}`}>
            <View style={styles.componentHeader}>
              <AppText variant="caption" color={colors.text}>
                {c.label}
                {c.available ? "" : " (no data)"}
              </AppText>
              <AppText variant="caption" tabular>
                {Number.isInteger(c.points) ? c.points : c.points.toFixed(1)} / {c.max}
              </AppText>
            </View>
            <View style={styles.track}>
              <View
                style={[
                  styles.fill,
                  { width: `${share * 100}%`, backgroundColor: c.available ? (share >= 0.5 ? colors.buy : colors.sell) : colors.neutral },
                ]}
              />
            </View>
          </View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  pressed: { opacity: 0.7 },
  feedRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: spacing.md,
    paddingHorizontal: gutter,
    paddingVertical: spacing.md,
    minHeight: 64,
  },
  feedBody: { flex: 1, gap: 2 },
  feedMeta: { flexDirection: "row", gap: spacing.md, flexWrap: "wrap" },
  feedScore: { alignItems: "flex-end", gap: 4 },
  item: { paddingHorizontal: gutter, paddingVertical: spacing.lg, gap: spacing.sm },
  badges: { flexDirection: "row", alignItems: "center", gap: spacing.sm, flexWrap: "wrap" },
  badge: { borderRadius: radius.pill, paddingHorizontal: 8, paddingVertical: 2 },
  badgeText: { fontFamily: fonts.semibold },
  quote: {
    borderLeftWidth: 2,
    borderLeftColor: colors.primary,
    backgroundColor: colors.surface,
    borderRadius: radius.sm,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    gap: 4,
  },
  quoteText: { fontStyle: "italic" },
  quoteFooter: { flexDirection: "row", alignItems: "center", gap: 4 },
  components: { gap: spacing.md },
  component: { gap: 6 },
  componentHeader: { flexDirection: "row", justifyContent: "space-between" },
  track: { height: 6, borderRadius: 3, backgroundColor: colors.surfaceRaised, overflow: "hidden" },
  fill: { height: 6, borderRadius: 3 },
});
