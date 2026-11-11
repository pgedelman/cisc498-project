import { memo, type ReactNode } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { colors, gutter, spacing } from "../theme";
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
  /** Closes for the mini chart between the text and the right column. */
  spark?: number[];
  /** Right column: a value with a small caption under it. */
  right?: ReactNode;
  /** Small icons after the ticker (earnings this week, new filing). */
  badges?: ReactNode;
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
  right,
  badges,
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
      <TickerAvatar ticker={ticker} logoUrl={logoUrl} size={44} />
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
      {spark && spark.length >= 2 ? <Sparkline values={spark} width={56} height={28} ringColor={colors.background} /> : null}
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
  highlighted: { backgroundColor: colors.primaryMuted },
  pressed: { backgroundColor: colors.surface },
  body: { flex: 1, gap: 2, minWidth: 0 },
  titleRow: { flexDirection: "row", alignItems: "center", gap: 6 },
  ticker: { flexShrink: 1 },
  right: { alignItems: "flex-end", gap: 2 },
});
