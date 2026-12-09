/**
 * The smaller charts of a fund's page: a sector's swatch and reported value
 * over the quarters on record (the portfolio itself is the donut,
 * `PortfolioDonut`; how concentrated it is sits in the page's figures). The
 * value line is the app's `Sparkline`, with one sentence that says what it
 * shows, for a screen reader.
 */

import { useMemo } from "react";
import { StyleSheet, useWindowDimensions, View } from "react-native";
import { type FundQuarter, quarterLabel } from "../lib/funds";
import { formatCompactCurrency } from "../lib/format";
import { colors, gutter, sectorColor, themed } from "../theme";
import { AppText } from "./AppText";
import { Sparkline } from "./Charts";

/** A sector's swatch: its colour, or a hollow ring for "Unclassified". */
export function SectorSwatch({ sector, size = 10 }: { sector: string; size?: number }) {
  const color = sectorColor(sector);
  return <View style={[{ width: size, height: size, borderRadius: 3 }, color ? { backgroundColor: color } : styles.hollow]} />;
}

// ---------------------------------------------------------------------------
// Reported value over the quarters on record

const HISTORY_H = 92;
/** The sparkline's own vertical padding (see `Sparkline`): the dot is placed with the same scale. */
const LINE_PAD = 3;
const DOT = 9;

/**
 * Reported value at each quarter's end, oldest to newest, as the app's line
 * with the quarter on screen marked by a dot. It is not a return: the figure
 * moves with prices and with what the fund bought and sold. Needs two
 * quarters; draws nothing with fewer.
 */
export function ValueHistory({ quarters, period }: { quarters: FundQuarter[]; period: string | null }) {
  const { width: windowWidth } = useWindowDimensions();
  const ordered = useMemo(() => [...quarters].sort((a, b) => a.period.localeCompare(b.period)), [quarters]);
  if (ordered.length < 2) return null;
  const width = windowWidth - gutter * 2 - DOT;
  const values = ordered.map((q) => q.total_value);
  const min = Math.min(...values);
  const max = Math.max(...values);
  const at = ordered.findIndex((q) => q.period === period);
  const x = (i: number) => (i / (values.length - 1)) * width;
  const y = (v: number) => LINE_PAD + (1 - (v - min) / (max - min || 1)) * (HISTORY_H - LINE_PAD * 2);
  const first = ordered[0];
  const last = ordered[ordered.length - 1];
  const summary = `Reported value by quarter: ${ordered.map((q) => `${quarterLabel(q.period)} ${formatCompactCurrency(q.total_value)}`).join(", ")}.`;
  return (
    <View style={styles.history} accessible accessibilityRole="image" accessibilityLabel={summary} testID="fund-history">
      <View style={styles.historyChart}>
        <Sparkline values={values} width={width} height={HISTORY_H} color={colors.textSecondary} strokeWidth={2} wash drawIn />
        {at >= 0 ? <View style={[styles.historyDot, { left: x(at) - DOT / 2, top: y(values[at]) - DOT / 2 }]} /> : null}
      </View>
      <View style={styles.historyFoot}>
        <AppText variant="eyebrow" tabular numberOfLines={1}>{`${quarterLabel(first.period)} · ${formatCompactCurrency(first.total_value)}`}</AppText>
        <AppText variant="eyebrow" tabular numberOfLines={1}>{`${quarterLabel(last.period)} · ${formatCompactCurrency(last.total_value)}`}</AppText>
      </View>
    </View>
  );
}

const styles = themed(() => StyleSheet.create({
  hollow: { borderWidth: 1, borderColor: colors.textFaint, backgroundColor: "transparent" },
  history: { paddingHorizontal: gutter },
  historyChart: { height: HISTORY_H, marginHorizontal: DOT / 2 },
  historyDot: { position: "absolute", width: DOT, height: DOT, borderRadius: DOT / 2, backgroundColor: colors.text, borderWidth: 2, borderColor: colors.background },
  historyFoot: { flexDirection: "row", justifyContent: "space-between", paddingTop: 6 },
}));
