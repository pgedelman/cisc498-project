import { memo } from "react";
import { StyleSheet, View } from "react-native";
import { changeSpoken, changeTag, type ExitRow, formatWeight, holdingName, holdingTicker, type PositionRow, sharesLabel } from "../lib/funds";
import { formatCompactCurrency } from "../lib/format";
import { spelledAmount } from "../lib/headline";
import { avatarGap, avatarSize, colors, fonts, gutter, themed } from "../theme";
import { AppText, MetaLine } from "./AppText";
import { rowPad } from "./DetailSection";
import { RankBar } from "./RankBar";
import { RowPressable } from "./Touchable";
import { TickerAvatar } from "./ui";

export interface HoldingRowProps {
  row: PositionRow | ExitRow;
  /**
   * list     the full holdings list: weight over value, the change as a tag
   * change   the "This quarter" lists: the change over the weight (a position sold out of: what it was worth)
   */
  variant?: "list" | "change";
  /** How many of the company's own insiders bought on the open market in the last 90 days. */
  insiders?: number;
  /**
   * The largest weight in a list ranked by weight (the first row's): the rule
   * along the row's foot is drawn heavier for as far as this position's
   * weight reaches against it (`RankBar`), so the list reads as a bar chart.
   * Left out in any other order.
   */
  max?: number | null;
  onPress?: () => void;
}

/** Short facts joined by middle dots; the words of one fact stay together, so a long line breaks between facts. */

const toneColor = (tone: "buy" | "sell" | "neutral") => (tone === "buy" ? colors.buy : tone === "sell" ? colors.sell : colors.textSecondary);

/**
 * One position a fund reported, in two lines: the ticker and name, then the
 * sector and how many shares ("Technology · 9.4M shares"); on the right its
 * share of the reported value over the value itself. Each fact once: no
 * sector swatch on a row (that is the Sectors view's) and no weight in words
 * where the figure is on the right. A change against the quarter before is a
 * small signed tag, green for buying and red for selling (the change itself,
 * so it keeps its colour), and is also said in words to a screen reader. An
 * option says which kind it is and carries no weight; a position sold out of
 * shows what it was worth a quarter ago. In the list ranked by weight (`max`)
 * the rule along the row's foot is its weight as a length, so the holdings
 * read as a bar chart (`RankBar`).
 */
function HoldingRowComponent({ row, variant = "list", insiders = 0, max, onPress }: HoldingRowProps) {
  const h = row.holding;
  const exit = row.change?.kind === "exited";
  const option = h.kind !== "long";
  const ticker = holdingTicker(h);
  const name = holdingName(h);
  const tag = changeTag(row.change);
  const sector = "sector" in row ? row.sector : h.security?.sector ?? "Unclassified";
  const value = exit ? row.change!.previousValue : h.value;
  const weight = option ? null : exit ? null : h.weight;
  const amount = sharesLabel(exit ? row.change!.previousShares : h.shares, h.share_type);
  const kindWord = h.kind === "put" ? "Put options" : h.kind === "call" ? "Call options" : h.share_type === "PRN" ? "Convertible notes" : null;

  const a11y = [
    name,
    ticker,
    kindWord,
    option ? `on shares worth ${spelledAmount(h.value)}` : exit ? `was ${spelledAmount(value)} a quarter earlier` : `${formatWeight(weight)} of reported value, ${spelledAmount(value)}`,
    amount,
    option ? null : sector,
    changeSpoken(row.change),
    insiders > 0 ? `${insiders} of its own insiders bought in the last 90 days` : null,
  ].filter(Boolean).join(", ");

  return (
    <RowPressable
      onPress={onPress}
      disabled={!onPress}
      style={styles.row}
      accessibilityRole={onPress ? "button" : "summary"}
      accessibilityLabel={a11y}
      accessibilityHint={onPress && ticker ? `Opens ${ticker}` : undefined}
      testID={`holding-${h.cusip}-${h.kind}`}
    >
      <TickerAvatar ticker={ticker ?? name} logoUrl={h.security?.company?.logo_url} size={avatarSize} />
      <View style={styles.body}>
        {/* Line 1: the ticker, the name after it in grey. */}
        <View style={styles.titleRow}>
          <AppText variant="bodyStrong" numberOfLines={1} style={styles.ticker}>{ticker ?? name}</AppText>
          {kindWord ? <AppText variant="eyebrow" numberOfLines={1} style={styles.kind}>{h.kind === "long" ? "Notes" : h.kind}</AppText> : null}
          {ticker ? <AppText variant="caption" numberOfLines={1} style={styles.name}>{name}</AppText> : null}
        </View>
        {/* Line 2: the sector in words, then the share count in the mono face. */}
        <MetaLine numberOfLines={2} parts={option ? [{ text: amount, mono: true }] : [sector, { text: amount, mono: true }]} />
        {insiders > 0 ? (
          // A label, so brass: the row's one green or red is its change.
          <AppText variant="micro" color={colors.accent} numberOfLines={1} testID="holding-insiders">
            {`${insiders} insider${insiders === 1 ? "" : "s"} bought in 90 days`}
          </AppText>
        ) : null}
      </View>
      <View style={styles.right}>
        {variant === "change" && tag ? (
          <AppText variant="figure" tabular numberOfLines={1} style={{ color: toneColor(tag.tone) }}>{tag.text}</AppText>
        ) : (
          <AppText variant="figure" tabular numberOfLines={1}>{option ? formatCompactCurrency(value) : formatWeight(weight)}</AppText>
        )}
        <AppText variant="mono" tabular numberOfLines={1}>
          {option
            ? "of shares"
            : variant === "change"
              ? exit ? `was ${formatCompactCurrency(value)}` : formatWeight(weight)
              : formatCompactCurrency(value)}
        </AppText>
        {variant === "list" && tag ? (
          <AppText tabular numberOfLines={1} style={[styles.tag, { color: toneColor(tag.tone) }]}>{tag.text}</AppText>
        ) : null}
      </View>
      {/* The weight as a length, in the list ranked by weight only; drawn still (these rows sit far down the page). */}
      {max && weight !== null ? <RankBar value={weight} max={max} testID="holding-bar" /> : null}
    </RowPressable>
  );
}

export const HoldingRow = memo(HoldingRowComponent);

const styles = themed(() => StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", gap: avatarGap, paddingHorizontal: gutter, paddingVertical: rowPad, minHeight: 64, backgroundColor: colors.background },
  body: { flex: 1, minWidth: 0, gap: 2 },
  titleRow: { flexDirection: "row", alignItems: "baseline", gap: 8, minWidth: 0 },
  ticker: { flexShrink: 0, maxWidth: "70%" },
  name: { flexShrink: 1, minWidth: 0 },
  kind: { color: colors.accent },
  right: { alignItems: "flex-end", gap: 2 },
  tag: { ...fonts.monoMedium, fontSize: 12, lineHeight: 16, letterSpacing: 0.3 },
}));
