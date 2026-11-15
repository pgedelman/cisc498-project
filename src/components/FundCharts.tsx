/**
 * The charts of a fund's page: the position map, the sector bar with its
 * legend, concentration, and reported value over the quarters on record.
 *
 * The map, the bar and the concentration bars are drawn with views, not on a
 * canvas: every block is its own touch target with its own name for a screen
 * reader, labels are ordinary text that follows the phone's text size, and a
 * page may hold only a few canvases on the web. The value line is the app's
 * `Sparkline`. Colour names a sector and nothing else, and never alone: each
 * sector is written out beside its share. Each chart carries one sentence
 * that says what it shows, for a screen reader.
 */

import { Ionicons } from "@expo/vector-icons";
import { memo, useEffect, useMemo, useState } from "react";
import { type LayoutChangeEvent, StyleSheet, useWindowDimensions, View } from "react-native";
import Animated, { Easing, FadeIn, useAnimatedStyle, useReducedMotion, useSharedValue, withTiming } from "react-native-reanimated";
import {
  formatWeight,
  type FundQuarter,
  holdingName,
  holdingTicker,
  type MapItem,
  mapLayout,
  mapSummary,
  type PositionRow,
  quarterLabel,
  type SectorRow,
  sectorSummary,
} from "../lib/funds";
import { formatCompactCurrency } from "../lib/format";
import { colors, fonts, gutter, motion, radius, sectorColor, sectorTint, spacing, themed } from "../theme";
import { AppText } from "./AppText";
import { Sparkline } from "./Charts";
import { Touchable } from "./Touchable";
import { TickerAvatar } from "./ui";

/** The gap of page colour between two filled marks. */
const GAP = 2;
/** The smallest block that is its own touch target. */
const TOUCH = 44;

/** A sector's swatch: its colour, or a hollow ring for "Unclassified". */
export function SectorSwatch({ sector, size = 10 }: { sector: string; size?: number }) {
  const color = sectorColor(sector);
  return <View style={[{ width: size, height: size, borderRadius: 3 }, color ? { backgroundColor: color } : styles.hollow]} />;
}

// ---------------------------------------------------------------------------
// The position map

export const MAP_HEIGHT = 236;

const MapBlockView = memo(function MapBlockView({
  item,
  x,
  y,
  width,
  height,
  index,
  onOpen,
}: {
  item: MapItem;
  x: number;
  y: number;
  width: number;
  height: number;
  index: number;
  onOpen?: (row: PositionRow) => void;
}) {
  const row = item.row;
  const w = Math.max(0, width - GAP);
  const h = Math.max(0, height - GAP);
  const color = row ? sectorColor(row.sector) : null;
  // Only a named position is set in the serif; the count of the rest stays in the mono face, like every figure.
  const roomy = !!row && w >= 104 && h >= 76;
  const labelled = w >= 42 && h >= 32;
  const company = row?.holding.security?.company ?? null;
  const ticker = row ? holdingTicker(row.holding) : null;
  const name = row ? holdingName(row.holding) : w >= 70 ? `${item.count} more` : `+${item.count}`;
  const canOpen = !!row && !!company && !!onOpen && w >= TOUCH && h >= TOUCH;
  const label = row
    ? `${name}${ticker ? `, ${ticker}` : ""}, ${formatWeight(item.weight)} of reported value, ${row.sector}`
    : `${item.count} smaller positions, ${formatWeight(item.weight)} of reported value together`;
  const body = (
    <>
      {color ? <View style={[StyleSheet.absoluteFill, { backgroundColor: color, opacity: sectorTint() }]} /> : null}
      {color ? <View style={[styles.stripe, { backgroundColor: color }]} /> : null}
      {labelled ? (
        <View style={styles.blockText}>
          {roomy && row ? <TickerAvatar ticker={ticker ?? name} logoUrl={company?.logo_url} size={22} /> : null}
          <AppText allowFontScaling={false} numberOfLines={1} style={[styles.blockName, roomy && styles.blockNameRoomy]}>
            {roomy ? name : ticker ?? name}
          </AppText>
          <AppText allowFontScaling={false} numberOfLines={1} tabular style={styles.blockWeight}>{formatWeight(item.weight)}</AppText>
        </View>
      ) : null}
    </>
  );
  const frame = [styles.block, !color && styles.blockHollow, { left: x + GAP / 2, top: y + GAP / 2, width: w, height: h }];
  return (
    <Animated.View entering={FadeIn.duration(motion.enter).delay(Math.min(index, 12) * 28)} style={frame}>
      {canOpen ? (
        <Touchable
          onPress={() => onOpen(row)}
          scale={0.98}
          haptic="tick"
          style={styles.blockPress}
          accessibilityRole="button"
          accessibilityLabel={label}
          accessibilityHint={`Opens ${company.ticker}`}
          testID={`fund-map-${row.holding.cusip}`}
        >
          {body}
        </Touchable>
      ) : (
        <View style={styles.blockPress} accessible accessibilityLabel={label}>{body}</View>
      )}
    </Animated.View>
  );
});

/**
 * The portfolio as a map: one block per position, its area the position's
 * share of reported value and its tint the sector, the largest fourteen by
 * name and everything else as one strip down the right edge. A block large
 * enough to touch opens its company. Edge to edge, like every chart.
 */
export function PositionMap({ longs, onOpen }: { longs: PositionRow[]; onOpen?: (row: PositionRow) => void }) {
  const { width: windowWidth } = useWindowDimensions();
  const [measured, setMeasured] = useState(0);
  const width = measured || windowWidth;
  const blocks = useMemo(() => mapLayout(longs, width, MAP_HEIGHT), [longs, width]);
  const onLayout = (e: LayoutChangeEvent) => {
    const w = Math.round(e.nativeEvent.layout.width);
    if (w > 0 && w !== measured) setMeasured(w);
  };
  if (longs.length === 0) return null;
  return (
    <View>
      <View style={styles.map} onLayout={onLayout} testID="fund-map">
        {blocks.map((b, i) => (
          <MapBlockView key={b.item.key} item={b.item} x={b.x} y={b.y} width={b.width} height={b.height} index={i} onOpen={onOpen} />
        ))}
      </View>
      <AppText variant="eyebrow" style={styles.chartFoot} accessibilityLabel={mapSummary(longs)}>
        Area is share of reported value · tint is sector
      </AppText>
    </View>
  );
}

// ---------------------------------------------------------------------------
// Sectors

/** Sectors listed before "Show all". */
const SECTORS_SHOWN = 5;

/**
 * A portfolio by sector: one bar split by share of reported value, and under
 * it each sector by name with its percentage (they add up to exactly 100.0)
 * and how many positions it holds. Tapping a sector, in the bar or the list,
 * filters the holdings below to it; tapping it again clears the filter.
 */
export function SectorBreakdown({ rows, selected, onSelect }: { rows: SectorRow[]; selected: string | null; onSelect: (sector: string | null) => void }) {
  const reduceMotion = useReducedMotion();
  const grow = useSharedValue(reduceMotion ? 1 : 0);
  useEffect(() => {
    grow.value = reduceMotion ? 1 : withTiming(1, { duration: motion.chart, easing: Easing.out(Easing.exp) });
  }, [grow, reduceMotion]);
  const reveal = useAnimatedStyle(() => ({ width: `${grow.value * 100}%` }));
  const [all, setAll] = useState(false);
  const [barWidth, setBarWidth] = useState(0);
  if (rows.length === 0) return null;
  // A selected sector is always in view, even when it sits below the fold of the list.
  const shown = all || rows.length <= SECTORS_SHOWN + 1 ? rows : rows.filter((r, i) => i < SECTORS_SHOWN || r.sector === selected);
  const toggle = (sector: string) => onSelect(selected === sector ? null : sector);
  return (
    <View testID="fund-sectors">
      <View style={styles.barClip} accessible accessibilityRole="image" accessibilityLabel={sectorSummary(rows)} onLayout={(e) => setBarWidth(e.nativeEvent.layout.width)}>
        <Animated.View style={[styles.barReveal, reveal]}>
          {/* The segments keep their full width while the bar is revealed from the left. */}
          <View style={[styles.bar, { width: barWidth || "100%" }]}>
            {rows.map((r) => {
              const color = sectorColor(r.sector);
              return (
                <View
                  key={r.sector}
                  style={[styles.segment, { flexGrow: Math.max(r.weight, 0.004), flexBasis: 0 }, color ? { backgroundColor: color } : styles.hollow, selected && selected !== r.sector ? styles.dimmed : null]}
                />
              );
            })}
          </View>
        </Animated.View>
      </View>
      <View style={styles.legend}>
        {shown.map((r) => {
          const on = selected === r.sector;
          return (
            <Touchable
              key={r.sector}
              onPress={() => toggle(r.sector)}
              haptic="tick"
              scale={0.99}
              style={[styles.legendRow, on && styles.legendRowOn]}
              accessibilityRole="checkbox"
              accessibilityState={{ checked: on }}
              accessibilityLabel={`${r.sector}, ${r.percent.toFixed(1)} percent of reported value, ${r.positions} position${r.positions === 1 ? "" : "s"}`}
              accessibilityHint={on ? "Shows every holding again" : "Shows only these holdings in the list below"}
              testID={`fund-sector-${r.sector}`}
            >
              <SectorSwatch sector={r.sector} />
              <AppText variant="body" numberOfLines={1} style={styles.legendName}>{r.sector}</AppText>
              <AppText variant="figure" tabular numberOfLines={1} style={styles.legendPct}>{`${r.percent.toFixed(1)}%`}</AppText>
              <Ionicons name={on ? "close" : "chevron-forward"} size={14} color={on ? colors.text : colors.textFaint} />
            </Touchable>
          );
        })}
      </View>
      {shown.length < rows.length ? (
        <Touchable onPress={() => setAll(true)} haptic="tick" scale={0.98} style={styles.showAll} accessibilityRole="button" accessibilityLabel={`Show all ${rows.length} sectors`}>
          <AppText style={styles.showAllText}>{`Show all ${rows.length} sectors`}</AppText>
          <Ionicons name="chevron-down" size={14} color={colors.textMuted} />
        </Touchable>
      ) : null}
    </View>
  );
}

// ---------------------------------------------------------------------------
// Concentration

function ShareBar({ label, share }: { label: string; share: number }) {
  const reduceMotion = useReducedMotion();
  const grow = useSharedValue(reduceMotion ? 1 : 0);
  useEffect(() => {
    grow.value = reduceMotion ? 1 : withTiming(1, { duration: motion.chart, easing: Easing.out(Easing.exp) });
  }, [grow, reduceMotion]);
  const fill = useAnimatedStyle(() => ({ width: `${Math.max(0, Math.min(1, share)) * grow.value * 100}%` }));
  return (
    <View style={styles.shareRow} accessible accessibilityLabel={`${label}: ${Math.round(share * 100)} percent of reported value`}>
      <AppText variant="caption" numberOfLines={1} style={styles.shareLabel}>{label}</AppText>
      <View style={styles.track}>
        <Animated.View style={[styles.fill, fill]} />
      </View>
      <AppText variant="figure" tabular numberOfLines={1} style={styles.sharePct}>{`${(share * 100).toFixed(1)}%`}</AppText>
    </View>
  );
}

/** How much of the reported value sits in the largest one, five and ten positions. */
export function Concentration({ quarter }: { quarter: Pick<FundQuarter, "top1_pct" | "top5_pct" | "top10_pct" | "positions"> }) {
  return (
    <View style={styles.shares} testID="fund-concentration">
      <ShareBar label="Largest position" share={quarter.top1_pct} />
      {quarter.positions > 1 ? <ShareBar label="Largest five" share={quarter.top5_pct} /> : null}
      {quarter.positions > 5 ? <ShareBar label="Largest ten" share={quarter.top10_pct} /> : null}
    </View>
  );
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
  map: { height: MAP_HEIGHT, overflow: "hidden" },
  block: { position: "absolute", borderRadius: radius.xs, overflow: "hidden", backgroundColor: colors.surface },
  blockHollow: { backgroundColor: colors.surfaceRaised },
  blockPress: { flex: 1 },
  stripe: { position: "absolute", left: 0, top: 0, bottom: 0, width: 3 },
  blockText: { flex: 1, paddingLeft: 9, paddingRight: 4, paddingVertical: 6, justifyContent: "flex-end", gap: 1 },
  blockName: { ...fonts.monoMedium, fontSize: 12, lineHeight: 15, color: colors.text, letterSpacing: 0.2 },
  blockNameRoomy: { ...fonts.serif, fontSize: 19, lineHeight: 22, letterSpacing: 0, marginTop: 5 },
  blockWeight: { ...fonts.mono, fontSize: 12, lineHeight: 15, color: colors.textSecondary },
  chartFoot: { paddingHorizontal: gutter, paddingTop: spacing.sm },
  barClip: { marginHorizontal: gutter, height: 14 },
  barReveal: { height: 14, overflow: "hidden", borderRadius: 4 },
  bar: { flexDirection: "row", height: 14, gap: GAP },
  segment: { height: 14, minWidth: 3, borderRadius: 2 },
  dimmed: { opacity: 0.28 },
  legend: { marginTop: spacing.sm },
  legendRow: { flexDirection: "row", alignItems: "center", gap: 10, minHeight: 44, paddingHorizontal: gutter },
  legendRowOn: { backgroundColor: colors.surface },
  legendName: { flex: 1, minWidth: 0, fontSize: 15 },
  legendPct: { minWidth: 58, textAlign: "right" },
  showAll: { flexDirection: "row", alignItems: "center", gap: 6, alignSelf: "flex-start", marginLeft: gutter, minHeight: 44, paddingRight: spacing.md },
  showAllText: { ...fonts.medium, fontSize: 14, color: colors.textSecondary },
  shares: { paddingHorizontal: gutter, gap: 10 },
  shareRow: { flexDirection: "row", alignItems: "center", gap: 12, minHeight: 24 },
  shareLabel: { width: 112 },
  track: { flex: 1, height: 8, borderRadius: 4, backgroundColor: colors.surfaceRaised, overflow: "hidden" },
  fill: { height: 8, borderRadius: 4, backgroundColor: colors.text },
  sharePct: { minWidth: 58, textAlign: "right" },
  history: { paddingHorizontal: gutter },
  historyChart: { height: HISTORY_H, marginHorizontal: DOT / 2 },
  historyDot: { position: "absolute", width: DOT, height: DOT, borderRadius: DOT / 2, backgroundColor: colors.text, borderWidth: 2, borderColor: colors.background },
  historyFoot: { flexDirection: "row", justifyContent: "space-between", paddingTop: 6 },
}));
