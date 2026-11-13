import { memo, type ReactNode } from "react";
import { StyleSheet, View } from "react-native";
import { avatarGap, avatarSize, colors, fonts, gutter, themed } from "../theme";
import { AppText } from "./AppText";
import { Sparkline } from "./Charts";
import { RowPressable } from "./Touchable";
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
  /** Small marks after the ticker (earnings this week, new filing). */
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

/** The app's one list row: logo, ticker over a quiet second line, optional sparkline, a value on the right. */
export const StockRow = memo(function StockRow({
  ticker,
  name,
  logoUrl,
  subtitle,
  subtitleColor,
  meta,
  spark,
  sparkWidth = 56,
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
    <RowPressable
      onPress={onPress}
      onLongPress={onLongPress}
      delayLongPress={450}
      disabled={!onPress && !onLongPress}
      style={[styles.row, highlighted && styles.highlighted]}
      accessibilityRole={onPress ? "button" : undefined}
      accessibilityLabel={accessibilityLabel ?? [ticker, name, subtitle].filter(Boolean).join(", ")}
      accessibilityHint={accessibilityHint}
      testID={testID}
    >
      {rank !== undefined ? (
        <AppText style={styles.rank} tabular numberOfLines={1}>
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
          <AppText variant="caption" numberOfLines={1} color={subtitleColor ?? colors.textMuted}>
            {second}
          </AppText>
        ) : null}
        {meta ? (
          <AppText variant="micro" numberOfLines={1}>
            {meta}
          </AppText>
        ) : null}
      </View>
      {spark && spark.length >= 2 ? <Sparkline values={spark} width={sparkWidth} height={28} color={colors.textFaint} /> : null}
      {right ? <View style={styles.right}>{right}</View> : null}
    </RowPressable>
  );
});

const styles = themed(() => StyleSheet.create({
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: avatarGap,
    paddingHorizontal: gutter,
    paddingVertical: 14,
    minHeight: 72,
  },
  rank: { ...fonts.medium, width: 24, fontSize: 15, color: colors.textMuted, textAlign: "left", marginRight: -8 },
  highlighted: { backgroundColor: colors.primaryMuted },
  body: { flex: 1, gap: 2, minWidth: 0 },
  titleRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  ticker: { flexShrink: 1 },
  right: { alignItems: "flex-end", gap: 2 },
}));
