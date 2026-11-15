import { memo } from "react";
import { StyleSheet, View } from "react-native";
import { asOfShort, type Fund, headlineLine, type TopHolding } from "../lib/funds";
import { formatCompactCurrency } from "../lib/format";
import { shortCompany } from "../lib/headline";
import { avatarGap, avatarSize, colors, gutter, themed } from "../theme";
import { AppText } from "./AppText";
import { FundLogo } from "./FundLogo";
import { RowPressable } from "./Touchable";
import { TickerAvatar } from "./ui";

/** The size of each of the three logos that preview a fund's largest positions. */
const TOP_LOGO = 22;

/** The three largest positions as small overlapping logos (letters for a holding with no company in the app). */
export function TopHoldingLogos({ holdings }: { holdings: TopHolding[] }) {
  if (holdings.length === 0) return null;
  return (
    <View style={styles.tops} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      {holdings.slice(0, 3).map((h, i) => (
        <View key={h.cusip} style={[styles.disc, i > 0 && styles.discNext]}>
          <TickerAvatar ticker={h.ticker ?? h.name} logoUrl={h.logo_url} size={TOP_LOGO} />
        </View>
      ))}
    </View>
  );
}

const topName = (h: TopHolding) => h.ticker ?? shortCompany(h.name);

/**
 * One fund in the list: its logo, name and reported value; who runs it and
 * how many positions; the quarter's changes in a few words with the three
 * largest positions as logos; and, in the small-caps line, the day the
 * holdings are from and the day they were filed.
 */
export const FundRow = memo(function FundRow({ fund, now, onPress }: { fund: Fund; now: number; onPress?: () => void }) {
  const tops = fund.top_holdings ?? [];
  const who = [fund.manager, fund.positions !== null ? `${fund.positions} position${fund.positions === 1 ? "" : "s"}` : null].filter(Boolean).join(" · ");
  const moves = headlineLine(fund.headline);
  const dates = asOfShort(fund.latest_period, fund.latest_filed, now);
  const value = fund.total_value !== null ? formatCompactCurrency(fund.total_value) : "—";
  return (
    <RowPressable
      onPress={onPress}
      disabled={!onPress}
      style={styles.row}
      accessibilityRole={onPress ? "button" : "summary"}
      accessibilityLabel={[
        fund.name,
        fund.manager ? `run by ${fund.manager}` : null,
        fund.total_value !== null ? `reported ${value} in ${fund.positions ?? 0} positions` : "no holdings report on record",
        tops.length ? `largest: ${tops.map(topName).join(", ")}` : null,
        moves,
        dates,
      ].filter(Boolean).join(", ")}
      accessibilityHint="Opens the fund's holdings"
      testID={`fund-row-${fund.slug}`}
    >
      <FundLogo name={fund.name} logoUrl={fund.logo_url} size={avatarSize} />
      <View style={styles.body}>
        <View style={styles.top}>
          <AppText variant="rowTitle" numberOfLines={1} style={styles.name}>{fund.name}</AppText>
          <AppText variant="figure" tabular numberOfLines={1}>{value}</AppText>
        </View>
        {who ? <AppText variant="caption" numberOfLines={1}>{who}</AppText> : null}
        <View style={styles.moves}>
          <AppText variant="caption" color={colors.textSecondary} numberOfLines={2} style={styles.movesText}>{moves}</AppText>
          <TopHoldingLogos holdings={tops} />
        </View>
        <AppText variant="mono" tabular numberOfLines={1} style={styles.dates}>{dates}</AppText>
      </View>
    </RowPressable>
  );
});

const styles = themed(() => StyleSheet.create({
  row: { flexDirection: "row", alignItems: "flex-start", gap: avatarGap, paddingHorizontal: gutter, paddingVertical: 14, minHeight: 70, backgroundColor: colors.background },
  body: { flex: 1, minWidth: 0, gap: 2 },
  top: { flexDirection: "row", alignItems: "baseline", gap: 12 },
  name: { flex: 1, minWidth: 0 },
  moves: { flexDirection: "row", alignItems: "center", gap: 12, marginTop: 1 },
  movesText: { flex: 1, minWidth: 0 },
  dates: { textTransform: "uppercase", marginTop: 3 },
  tops: { flexDirection: "row", alignItems: "center" },
  // Each logo sits on a ring of the page colour, so the overlap reads as three discs.
  disc: { borderRadius: (TOP_LOGO + 4) / 2, borderWidth: 2, borderColor: colors.background },
  discNext: { marginLeft: -8 },
}));
