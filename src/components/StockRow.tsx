import { memo, type ReactNode } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { avatarSize, colors, display, gutter, spacing } from "../theme";
import { AppText } from "./AppText";
import { Sparkline } from "./Charts";
import { TickerAvatar } from "./ui";

export interface StockRowProps {
  ticker: string;
  name?: string;
  logoUrl?: string | null;
  /** Second line; replaces the company name when given. */
  subtitle?: string;
  subtitleColor?: string;
  /** Third line, only when it carries information. */
  meta?: string;
  /**
   * Closes for the mini chart between the text and the right column. Drawn in
   * a neutral colour: the number beside it carries the direction, and may
   * describe a different window than the line.
   */
  spark?: number[];
  sparkWidth?: number;
  /** Right column: a value with a small caption under it. */
  right?: ReactNode;
  /** Small icons after the ticker (earnings this week, new filing). */
  badges?: ReactNode;
  /** A position number drawn before the logo (leaderboards). */
  rank?: number;
  highlighted?: boolean;
  onPress?: () => void;
  onLongPress?: () => void;
  accessibilityLabel?: string;
  accessibilityHint?: string;
  testID?: string;
}

/** The app's one list row: logo, ticker over a secondary line, optional sparkline, a value on the right. */
export const StockRow = memo(function StockRow({
  ticker,
  name,
  logoUrl,
  subtitle,
  subtitleColor,
  meta,
  spark,
  sparkWidth = 64,
  right,
  badges,
  rank,
  highlighted,
  onPress,
  onLongPress,
  accessibilityLabel,
  accessibilityHint,
  testID,
}: StockRowProps) {
  const second = subtitle ?? name;
  return (
    <Pressable
      onPress={onPress}
      onLongPress={onLongPress}
      delayLongPress={450}
      disabled={!onPress && !onLongPress}
      style={({ pressed }) => [styles.row, highlighted && styles.highlighted, pressed && styles.pressed]}
      accessibilityRole={onPress ? "button" : undefined}
      accessibilityLabel={accessibilityLabel ?? [ticker, name, subtitle].filter(Boolean).join(", ")}
      accessibilityHint={accessibilityHint}
      testID={testID}
    >
      {rank !== undefined ? (
        <AppText style={styles.rank} tabular>
          {rank}
        </AppText>
      ) : null}
      <TickerAvatar ticker={ticker} logoUrl={logoUrl} size={avatarSize} />
      <View style={styles.body}>
        <View style={styles.titleRow}>
          <AppText variant="bodyStrong" numberOfLines={1} style={styles.ticker}>
            {ticker}
          </AppText>
          {badges}
        </View>
        {second ? (
          <AppText variant="caption" numberOfLines={1} color={subtitleColor ?? colors.textSecondary}>
            {second}
          </AppText>
        ) : null}
        {meta ? (
          <AppText variant="micro" numberOfLines={1}>
            {meta}
          </AppText>
        ) : null}
      </View>
      {spark && spark.length >= 2 ? <Sparkline values={spark} width={sparkWidth} height={30} color={colors.textMuted} /> : null}
      {right ? <View style={styles.right}>{right}</View> : null}
    </Pressable>
  );
});

const styles = StyleSheet.create({
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
    paddingHorizontal: gutter,
    paddingVertical: 12,
    minHeight: 68,
  },
  rank: { ...display.semibold, width: 22, fontSize: 13, color: colors.textMuted, textAlign: "center", marginRight: -4 },
  highlighted: { backgroundColor: colors.primaryMuted },
  pressed: { backgroundColor: colors.surface },
  body: { flex: 1, gap: 2, minWidth: 0 },
  titleRow: { flexDirection: "row", alignItems: "center", gap: 6 },
  ticker: { flexShrink: 1 },
  right: { alignItems: "flex-end", gap: 3 },
});
