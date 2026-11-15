import { memo } from "react";
import { StyleSheet, View } from "react-native";
import { changeSpoken, changeTag, type ExitRow, formatWeight, holdingName, holdingTicker, type PositionRow, sharesLabel } from "../lib/funds";
import { formatCompactCurrency } from "../lib/format";
import { spelledAmount } from "../lib/headline";
import { avatarGap, avatarSize, colors, fonts, gutter, themed } from "../theme";
import { AppText } from "./AppText";
import { SectorSwatch } from "./FundCharts";
import { RowPressable } from "./Touchable";
import { TickerAvatar } from "./ui";

export interface HoldingRowProps {
  row: PositionRow | ExitRow;
  /**
   * list     the full holdings list: weight over value, the change as a tag
   * change   the "This quarter" lists: the change leads, the weight follows
   */
  variant?: "list" | "change";
  /** How many of the company's own insiders bought on the open market in the last 90 days. */
  insiders?: number;
  onPress?: () => void;
}

/** Short facts joined by middle dots; the words of one fact stay together, so a long line breaks between facts. */
const facts = (...parts: (string | null | undefined)[]) => parts.filter((p): p is string => !!p).map((p) => p.replace(/ /g, "\u00a0")).join(" · ");

const toneColor = (tone: "buy" | "sell" | "neutral") => (tone === "buy" ? colors.buy : tone === "sell" ? colors.sell : colors.textSecondary);

/**
 * One position a fund reported: the company's logo, its ticker and name, how
 * many shares and which sector, and on the right its share of the reported
 * value over the value itself. A change against the quarter before is a
 * small signed tag, green for buying and red for selling, and is also said in
 * words to a screen reader. An option says which kind it is and carries no
 * weight; a position sold out of shows what it was worth a quarter ago.
 */
function HoldingRowComponent({ row, variant = "list", insiders = 0, onPress }: HoldingRowProps) {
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
        <View style={styles.titleRow}>
          <AppText variant="bodyStrong" numberOfLines={1} style={styles.title}>{ticker ?? name}</AppText>
          {kindWord ? <AppText variant="eyebrow" numberOfLines={1} style={styles.kind}>{h.kind === "long" ? "Notes" : h.kind}</AppText> : null}
        </View>
        {ticker ? <AppText variant="caption" numberOfLines={1}>{name}</AppText> : null}
        <View style={styles.metaRow}>
          {option ? null : <View style={styles.swatch}><SectorSwatch sector={sector} size={8} /></View>}
          <AppText variant="mono" tabular numberOfLines={2} style={styles.meta}>
            {option ? amount : variant === "change" ? facts(sector, exit ? null : `${formatWeight(weight)} of portfolio`) : facts(amount, sector)}
          </AppText>
        </View>
        {insiders > 0 ? (
          <AppText variant="micro" color={colors.buy} numberOfLines={1} testID="holding-insiders">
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
          {option ? "of shares" : variant === "change" && exit ? `was ${formatCompactCurrency(value)}` : formatCompactCurrency(value)}
        </AppText>
        {variant === "list" && tag ? (
          <AppText tabular numberOfLines={1} style={[styles.tag, { color: toneColor(tag.tone) }]}>{tag.text}</AppText>
        ) : null}
      </View>
    </RowPressable>
  );
}

export const HoldingRow = memo(HoldingRowComponent);

const styles = themed(() => StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", gap: avatarGap, paddingHorizontal: gutter, paddingVertical: 13, minHeight: 72, backgroundColor: colors.background },
  body: { flex: 1, minWidth: 0, gap: 2 },
  titleRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  title: { flexShrink: 1 },
  kind: { color: colors.accent },
  metaRow: { flexDirection: "row", alignItems: "flex-start", gap: 6 },
  // The swatch sits level with the first line of the facts, which may run to two.
  swatch: { height: 16, justifyContent: "center" },
  meta: { flex: 1, minWidth: 0, textTransform: "uppercase" },
  right: { alignItems: "flex-end", gap: 2 },
  tag: { ...fonts.monoMedium, fontSize: 12, lineHeight: 16, letterSpacing: 0.3 },
}));
