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
  /** Second line, e.g. "Bought · Jane Doe · CEO". */
  subtitle?: string;
  subtitleColor?: string;
  /** Third line, small and faint (e.g. "2h ago"). */
  meta?: string;
  /** Closes for the mini chart between the text and the right column. */
  spark?: number[];
  /** Right column, e.g. a value or change pill. */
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

/** The one list row of the app: logo, ticker and a line or two, an optional sparkline, a value on the right. */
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
      <TickerAvatar ticker={ticker} logoUrl={logoUrl} size={42} />
      <View style={styles.body}>
        <View style={styles.titleRow}>
          <AppText variant="bodyStrong" numberOfLines={1} style={styles.ticker}>
            {ticker}
          </AppText>
          {badges}
        </View>
        {subtitle ? (
          <AppText variant="caption" numberOfLines={1} color={subtitleColor ?? colors.textMuted}>
            {subtitle}
          </AppText>
        ) : name ? (
          <AppText variant="caption" numberOfLines={1}>
            {name}
          </AppText>
        ) : null}
        {meta ? (
          <AppText variant="micro" numberOfLines={1} color={colors.textFaint}>
            {meta}
          </AppText>
        ) : null}
      </View>
      {spark && spark.length >= 2 ? <Sparkline values={spark} width={64} height={30} /> : null}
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
  right: { alignItems: "flex-end", gap: 3 },
});
