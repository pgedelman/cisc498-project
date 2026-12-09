import { memo, type ReactNode } from "react";
import { StyleSheet, View } from "react-native";
import { avatarGap, avatarSize, colors, fonts, gutter, rowPad, themed, typeScale } from "../theme";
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
  /** How many lines the third line may take before it is cut (one by default). */
  metaLines?: number;
  /** A small drawn line under the text (an earnings track record); decoration for screen readers, so the row's label must say it. */
  footer?: ReactNode;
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
  /**
   * The row leads its group (the biggest report of the morning): a larger
   * logo and the company's name in the serif in place of the ticker, which
   * moves to the second line. Everything else is the same row.
   */
  headline?: string;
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
  metaLines = 1,
  footer,
  spark,
  sparkWidth = 56,
  right,
  badges,
  rank,
  headline,
  highlighted,
  onPress,
  onLongPress,
  accessibilityLabel,
  accessibilityHint,
  testID,
}: StockRowProps) {
  const second = subtitle ?? name;
  // A row of three lines or more hangs from its first line (logo and figures level with the ticker), like a feed row.
  const tall = !!footer || !!meta;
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
      <View style={tall ? styles.hang : null}>
        <TickerAvatar ticker={ticker} logoUrl={logoUrl} size={headline ? LEAD_LOGO : avatarSize} />
      </View>
      <View style={styles.body}>
        <View style={styles.titleRow}>
          {headline ? (
            <AppText variant="rowTitle" numberOfLines={1} style={[styles.ticker, styles.headline]}>
              {headline}
            </AppText>
          ) : (
            <AppText variant="bodyStrong" numberOfLines={1} style={styles.ticker}>
              {ticker}
            </AppText>
          )}
          {badges}
        </View>
        {second ? (
          <AppText variant="caption" numberOfLines={1} color={subtitleColor ?? colors.textMuted}>
            {second}
          </AppText>
        ) : null}
        {meta ? (
          <AppText variant="micro" numberOfLines={metaLines}>
            {meta}
          </AppText>
        ) : null}
        {footer}
      </View>
      {spark && spark.length >= 2 ? <Sparkline values={spark} width={sparkWidth} height={28} color={colors.textFaint} /> : null}
      {right ? <View style={[styles.right, tall && styles.hang]}>{right}</View> : null}
    </RowPressable>
  );
});

/** The logo of a row that leads its group. */
export const LEAD_LOGO = 50;

const styles = themed(() => StyleSheet.create({
  headline: { ...typeScale.headline },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: avatarGap,
    paddingHorizontal: gutter,
    paddingVertical: rowPad,
    minHeight: 72,
  },
  rank: { ...fonts.medium, width: 24, fontSize: typeScale.body.fontSize, color: colors.textMuted, textAlign: "left", marginRight: -8 },
  highlighted: { backgroundColor: colors.primaryMuted },
  body: { flex: 1, gap: 2, minWidth: 0 },
  titleRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  ticker: { flexShrink: 1 },
  right: { alignItems: "flex-end", gap: 2 },
  hang: { alignSelf: "flex-start" },
}));
