/**
 * A fund's portfolio as one donut with its key in words (`PortfolioDonut`).
 * Drawn on one Skia canvas; the key and the centre are ordinary text that
 * follows the phone's text size. Colour is never the only cue: every slice
 * is named in the key with its share and value.
 */

import { Ionicons } from "@expo/vector-icons";
import { Canvas, Group, Path, Skia } from "@shopify/react-native-skia";
import { useEffect, useMemo, useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { Easing, type SharedValue, useDerivedValue, useReducedMotion, useSharedValue, withTiming } from "react-native-reanimated";
import { type DonutSlice, donutSummary, holdingSlices, holdingTicker, type PositionRow, type SectorRow, sectorSlices } from "../lib/funds";
import { formatCompactCurrency } from "../lib/format";
import { tick } from "../lib/haptics";
import { colors, fonts, gutter, holdingColor, motion, sectorColor, spacing, themed } from "../theme";
import { AppText } from "./AppText";
import { SectorSwatch } from "./FundCharts";
import { Touchable } from "./Touchable";


/** The donut's size: its outer diameter and the thickness of its ring. */
export const DONUT = { size: 232, ring: 26, grow: 6 } as const;
/** The gap of page colour between two slices, measured along the middle of the ring. */
const SLICE_GAP = 3;

export type DonutMode = "holdings" | "sectors";

/** A slice's colour: by rank for a position, by sector for a sector; null draws it hollow ("Unclassified"). */
function sliceColor(slice: DonutSlice, rank: number, named: number, mode: DonutMode): string | null {
  if (mode === "holdings") return holdingColor(slice.row ? rank : null, named);
  if (slice.sector === null) return colors.holdingRest;
  return sectorColor(slice.sector);
}

interface Arc {
  slice: DonutSlice;
  color: string | null;
  /** Where the slice starts and how much of the turn it takes, from 0 to 1. */
  from: number;
  span: number;
}

function arcPath(cx: number, cy: number, r: number, fromDeg: number, sweepDeg: number) {
  return Skia.PathBuilder.Make()
    .addArc({ x: cx - r, y: cy - r, width: r * 2, height: r * 2 }, fromDeg, sweepDeg)
    .detach();
}

/** One slice, drawn from the top clockwise; it grows in as the turn `progress` passes over it. */
function DonutArc({ arc, progress, selected, dimmed }: { arc: Arc; progress: SharedValue<number>; selected: boolean; dimmed: boolean }) {
  const c = DONUT.size / 2;
  const mid = c - DONUT.ring / 2 - DONUT.grow / 2;
  const gapDeg = arc.span >= 0.9999 ? 0 : (SLICE_GAP / mid) * (180 / Math.PI);
  const sweep = Math.max(0.6, arc.span * 360 - gapDeg);
  const from = -90 + arc.from * 360 + gapDeg / 2;
  const path = useMemo(() => arcPath(c, c, mid, from, sweep), [c, mid, from, sweep]);
  const end = useDerivedValue(() => Math.max(0, Math.min(1, (progress.value - arc.from) / Math.max(arc.span, 0.0001))));
  const width = DONUT.ring + (selected ? DONUT.grow : 0);
  const opacity = dimmed ? 0.28 : 1;
  if (!arc.color) {
    // Hollow: a thin line along each edge of the ring.
    const outer = arcPath(c, c, mid + width / 2 - 0.75, from, sweep);
    const inner = arcPath(c, c, mid - width / 2 + 0.75, from, sweep);
    return (
      <Group opacity={opacity}>
        <Path path={outer} style="stroke" strokeWidth={1.5} color={colors.textMuted} end={end} />
        <Path path={inner} style="stroke" strokeWidth={1.5} color={colors.textMuted} end={end} />
      </Group>
    );
  }
  return <Path path={path} style="stroke" strokeWidth={width} strokeCap="butt" color={arc.color} opacity={opacity} end={end} />;
}

/**
 * A fund's portfolio as one donut, by position or by sector. By position: the
 * eight largest one slice each in one hue by rank, then everything else, with
 * no list under it (the holdings list below the page already lists every
 * position by weight): touching a slice picks it out, the centre says its
 * name, share and value, and one row under the ring names it and opens its
 * company. By sector: each sector in its own colour, the small ones together
 * as "Other", with its key in words under it; a sector filters the holdings
 * list below. The centre says the whole (the reported value and how many
 * positions); touching a slice again lets go. Draws itself round once, still
 * with Reduce Motion. The key's percentages add up to exactly 100.0.
 */
export function PortfolioDonut({
  mode,
  longs,
  sectors,
  sector,
  onSector,
  onOpen,
}: {
  mode: DonutMode;
  longs: PositionRow[];
  sectors: SectorRow[];
  /** The sector the holdings list is filtered to, if any. */
  sector: string | null;
  onSector: (sector: string | null) => void;
  onOpen?: (row: PositionRow) => void;
}) {
  const reduceMotion = useReducedMotion();
  const slices = useMemo(() => (mode === "holdings" ? holdingSlices(longs) : sectorSlices(sectors)), [mode, longs, sectors]);
  const named = slices.filter((x) => x.row).length;
  const arcs = useMemo(() => {
    let from = 0;
    return slices.map((slice, i): Arc => {
      const arc = { slice, color: sliceColor(slice, i, named, mode), from, span: slice.weight };
      from += slice.weight;
      return arc;
    });
    // Colours are read in the render: the tree is rebuilt when the mode changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [slices, named, mode]);
  const [picked, setPicked] = useState<string | null>(null);
  const [otherOpen, setOtherOpen] = useState(false);
  // Changing view starts from the whole again.
  useEffect(() => {
    setPicked(null);
    setOtherOpen(false);
  }, [mode]);

  // In Sectors the pick is the list's filter; a small sector picks out "Other".
  const pickedKey = mode === "sectors" ? (sector ? (slices.some((x) => x.key === sector) ? sector : slices.find((x) => x.members?.some((m) => m.sector === sector))?.key ?? null) : otherOpen ? "other" : null) : picked;
  const active = slices.find((x) => x.key === pickedKey) ?? null;

  const progress = useSharedValue(reduceMotion ? 1 : 0);
  useEffect(() => {
    if (reduceMotion) {
      progress.value = 1;
      return;
    }
    progress.value = 0;
    progress.value = withTiming(1, { duration: motion.chart + 200, easing: Easing.out(Easing.exp) });
  }, [mode, reduceMotion, progress]);

  const pick = (slice: DonutSlice) => {
    if (mode === "holdings") {
      setPicked((p) => (p === slice.key ? null : slice.key));
      return;
    }
    if (slice.members) {
      const closing = pickedKey === "other";
      setOtherOpen(!closing);
      if (sector && slice.members.some((m) => m.sector === sector)) onSector(null);
      return;
    }
    onSector(sector === slice.sector ? null : slice.sector ?? null);
  };

  // A touch on the ring: which slice is under it, by its angle from the top.
  const onTouch = (x: number, y: number) => {
    const c = DONUT.size / 2;
    const dx = x - c;
    const dy = y - c;
    const r = Math.hypot(dx, dy);
    if (r < c - DONUT.ring - DONUT.grow - 14 || r > c + 6) return;
    const turn = ((Math.atan2(dy, dx) * 180) / Math.PI + 90 + 360) % 360 / 360;
    const hit = arcs.find((a) => turn >= a.from && turn < a.from + a.span);
    if (hit) {
      tick();
      pick(hit.slice);
    }
  };

  if (slices.length === 0) return null;
  const total = slices.reduce((s, x) => s + x.value, 0);
  const positions = longs.length;
  return (
    <View testID="fund-donut">
      <View style={styles.donutWrap}>
        <Pressable
          onPress={(e) => onTouch(e.nativeEvent.locationX, e.nativeEvent.locationY)}
          style={styles.donut}
          accessible
          accessibilityRole="image"
          accessibilityLabel={donutSummary(slices, mode)}
          testID="fund-donut-chart"
        >
          <Canvas style={styles.donut} pointerEvents="none">
            {arcs.map((a) => (
              <DonutArc key={`${mode}-${a.slice.key}`} arc={a} progress={progress} selected={a.slice.key === pickedKey} dimmed={!!pickedKey && a.slice.key !== pickedKey} />
            ))}
          </Canvas>
          <View style={styles.centre} pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
            {active ? (
              <>
                <AppText variant="story" numberOfLines={2} style={styles.centreName} adjustsFontSizeToFit minimumFontScale={0.8}>{active.label}</AppText>
                <AppText style={styles.centrePct} tabular>{`${active.percent.toFixed(1)}%`}</AppText>
                <AppText variant="mono" tabular>{formatCompactCurrency(active.value)}</AppText>
              </>
            ) : (
              <>
                <AppText style={styles.centreValue} tabular numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7}>{formatCompactCurrency(total)}</AppText>
                <AppText variant="tag" tabular>{`${positions} position${positions === 1 ? "" : "s"}`}</AppText>
              </>
            )}
          </View>
        </Pressable>
      </View>
      <View style={styles.legend}>
        {arcs.map((a, i) => {
          const x = a.slice;
          // By position the ring is the key: only the slice picked out has a row, to name it and open its company.
          if (mode === "holdings" && x.key !== pickedKey) return null;
          const on = x.key === pickedKey;
          const company = x.row?.holding.security?.company ?? null;
          const canOpen = mode === "holdings" && !!company && !!onOpen && !!x.row;
          const count = x.count > 1 || !x.row ? ` · ${x.count} position${x.count === 1 ? "" : "s"}` : "";
          return (
            <View key={x.key}>
              <View style={[styles.legendRow, on && styles.legendRowOn]}>
                <Touchable
                  onPress={() => pick(x)}
                  haptic="tick"
                  scale={0.99}
                  style={styles.legendPick}
                  accessibilityRole={mode === "sectors" && !x.members ? "checkbox" : "button"}
                  accessibilityState={mode === "sectors" && !x.members ? { checked: on } : { selected: on }}
                  accessibilityLabel={`${x.label}${x.members ? `: ${x.members.map((m) => m.sector).join(", ")}` : ""}, ${x.percent.toFixed(1)} percent of reported value, ${formatCompactCurrency(x.value)}${mode === "sectors" ? `, ${x.count} position${x.count === 1 ? "" : "s"}` : count.replace(" · ", ", ")}`}
                  accessibilityHint={mode === "sectors" && !x.members ? (on ? "Shows every holding again" : "Shows only these holdings in the list below") : on ? "Shows the whole portfolio again" : "Picks it out in the chart"}
                  testID={mode === "sectors" ? `fund-sector-${x.key}` : `fund-slice-${i}`}
                >
                  <View style={[styles.swatch, a.color ? { backgroundColor: a.color } : styles.hollow]} />
                  <View style={styles.legendText}>
                    <AppText variant="body" numberOfLines={1} style={styles.legendName}>{x.label}</AppText>
                    {mode === "sectors" || !x.row ? (
                      <AppText variant="mono" numberOfLines={1}>{`${formatCompactCurrency(x.value)}${count}`}</AppText>
                    ) : (
                      <AppText variant="mono" numberOfLines={1}>{`${holdingTicker(x.row.holding) ?? x.row.sector} · ${formatCompactCurrency(x.value)}`}</AppText>
                    )}
                  </View>
                  <AppText variant="figure" tabular numberOfLines={1} style={styles.legendPct}>{`${x.percent.toFixed(1)}%`}</AppText>
                  {x.members ? <Ionicons name={on ? "chevron-up" : "chevron-down"} size={14} color={colors.textMuted} /> : null}
                  {mode === "sectors" && !x.members ? <Ionicons name={on ? "close" : "chevron-forward"} size={14} color={on ? colors.text : colors.textFaint} /> : null}
                </Touchable>
                {canOpen ? (
                  <Touchable onPress={() => onOpen!(x.row!)} haptic="tick" scale={0.9} style={styles.legendOpen} accessibilityRole="button" accessibilityLabel={`Open ${company!.ticker}`} testID={`fund-open-${x.row!.holding.cusip}`}>
                    <Ionicons name="chevron-forward" size={15} color={colors.textMuted} />
                  </Touchable>
                ) : mode === "holdings" ? <View style={styles.legendOpen} /> : null}
              </View>
              {x.members && on ? (
                <View style={styles.members}>
                  {x.members.map((m) => {
                    const mOn = sector === m.sector;
                    return (
                      <Touchable
                        key={m.sector}
                        onPress={() => onSector(mOn ? null : m.sector)}
                        haptic="tick"
                        scale={0.99}
                        style={[styles.memberRow, mOn && styles.legendRowOn]}
                        accessibilityRole="checkbox"
                        accessibilityState={{ checked: mOn }}
                        accessibilityLabel={`${m.sector}, ${m.percent.toFixed(1)} percent of reported value, ${m.positions} position${m.positions === 1 ? "" : "s"}`}
                        accessibilityHint={mOn ? "Shows every holding again" : "Shows only these holdings in the list below"}
                        testID={`fund-sector-${m.sector}`}
                      >
                        <SectorSwatch sector={m.sector} size={8} />
                        <AppText variant="caption" numberOfLines={1} style={styles.memberName}>{m.sector}</AppText>
                        <AppText variant="mono" tabular numberOfLines={1} style={styles.legendPct}>{`${m.percent.toFixed(1)}%`}</AppText>
                        <Ionicons name={mOn ? "close" : "chevron-forward"} size={14} color={mOn ? colors.text : colors.textFaint} />
                      </Touchable>
                    );
                  })}
                </View>
              ) : null}
            </View>
          );
        })}
      </View>
    </View>
  );
}

const styles = themed(() => StyleSheet.create({
  hollow: { borderWidth: 1, borderColor: colors.textFaint, backgroundColor: "transparent" },
  donutWrap: { alignItems: "center", paddingVertical: spacing.sm },
  donut: { width: DONUT.size, height: DONUT.size },
  centre: { position: "absolute", left: DONUT.ring + DONUT.grow + 10, right: DONUT.ring + DONUT.grow + 10, top: 0, bottom: 0, alignItems: "center", justifyContent: "center", gap: 2 },
  centreValue: { ...fonts.serif, fontSize: 34, lineHeight: 38, letterSpacing: -0.3, color: colors.text },
  centreName: { textAlign: "center" },
  centrePct: { ...fonts.serif, fontSize: 24, lineHeight: 28, color: colors.text },
  legend: { marginTop: spacing.sm },
  legendRow: { flexDirection: "row", alignItems: "center", paddingLeft: gutter, paddingRight: gutter - 12 },
  legendRowOn: { backgroundColor: colors.surface },
  legendPick: { flex: 1, minWidth: 0, flexDirection: "row", alignItems: "center", gap: 12, minHeight: 52, paddingRight: 4 },
  legendText: { flex: 1, minWidth: 0, gap: 1 },
  legendName: {},
  legendPct: { minWidth: 58, textAlign: "right" },
  legendOpen: { width: 36, height: 44, alignItems: "center", justifyContent: "center" },
  swatch: { width: 10, height: 10, borderRadius: 5 },
  members: { paddingBottom: spacing.xs },
  memberName: { flex: 1, minWidth: 0 },
  memberRow: { flexDirection: "row", alignItems: "center", gap: 10, minHeight: 44, paddingLeft: gutter + 22, paddingRight: gutter },
}));
