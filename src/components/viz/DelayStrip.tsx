import { createElement, useEffect, useMemo, useState } from "react";
import { Platform, StyleSheet, View } from "react-native";
import { type SharedValue, useDerivedValue } from "react-native-reanimated";
import { colors, themed, typeScale } from "../../theme";
import { AppText } from "../AppText";
import { loadSkia, spoken, toneColor, useArrival, VIZ_CSS_EASING, VIZ_MS, type VizCommonProps } from "./shared";

export interface DelayStripProps extends VizCommonProps {
  /**
   * Days from each trade to its report, one number a trade, in any order:
   * `rows.map(filingDelay)`. Nulls (a trade dated after its own report) and
   * anything that is not a number of days are left out.
   */
  days: readonly (number | null | undefined)[];
  /** The law's limit in days (45 for Congress): the dotted rule, with every later report to its right in amber. */
  limit: number;
  /** Height of the dots' area in points; the axis labels sit under it. 44 by default. */
  height?: number;
}

/** A dot's radius, and the distance from one dot's centre to the next. */
const RADIUS = 3;
const PITCH = RADIUS * 2 + 1;
/** How much of the arrival is spent starting dots one after another, left to right; the rest is each dot growing. */
const SPREAD = 0.5;
/** Room kept at each end of the axis line for its "0" and its last number. */
const AXIS_ROOM = { left: 14, right: 38 };

export interface StripDot {
  x: number;
  y: number;
  /** Reported after the limit. */
  late: boolean;
  /** 0 at the left of the axis, 1 at the right: when its turn comes as the dots settle. */
  order: number;
}

export interface StripLayout {
  dots: StripDot[];
  radius: number;
  /** The right end of the axis, in days. */
  axisMax: number;
  /** Some reports took longer than the axis runs: they are drawn in its last column, and its end reads "135+". */
  overflow: boolean;
  /** Where the limit's rule stands, between the last column in time and the first one late; null without a limit. */
  ruleX: number | null;
  /** The line the dots stand on. */
  baseline: number;
}

const cleanDays = (days: readonly (number | null | undefined)[]) =>
  days.filter((d): d is number => typeof d === "number" && Number.isFinite(d) && d >= 0).map((d) => Math.round(d));

/**
 * Where every dot goes. The axis runs from 0 days to a round number past the
 * limit (a third past it at least, three times it at most; anything later
 * is stacked in the last column). Days are gathered into columns one dot
 * wide and each column is stacked up from the baseline, so the picture is a
 * count you can read: one dot, one trade. The rule falls between two
 * columns, so a report in time and one a day late never share a column.
 * A stack too tall for the height is packed closer rather than cut.
 */
export function stripLayout(days: readonly (number | null | undefined)[], limit: number, width: number, height: number): StripLayout | null {
  const all = cleanDays(days);
  if (all.length === 0 || !(width > PITCH * 2) || !(height > RADIUS * 2 + 2)) return null;
  const longest = Math.max(...all);
  const bounded = limit > 0;
  const step = bounded ? Math.max(1, Math.round(limit / 3)) : 15;
  const axisMax = Math.min(bounded ? limit * 3 : Number.POSITIVE_INFINITY, Math.max(bounded ? limit + step : step * 4, Math.ceil(longest / step) * step));
  const x0 = RADIUS;
  const x1 = width - RADIUS;
  const columns = Math.max(2, Math.floor((x1 - x0) / PITCH) + 1);
  const columnWidth = (x1 - x0) / (columns - 1);
  // The last column that is still in time: the rule stands half a column to its right.
  const lastInTime = bounded && limit < axisMax ? Math.max(0, Math.min(columns - 2, Math.floor((limit / axisMax) * (columns - 1)))) : columns - 1;
  const columnOf = (d: number) => {
    if (!bounded || limit >= axisMax) return Math.round((Math.min(d, axisMax) / axisMax) * (columns - 1));
    if (d <= limit) return Math.round((d / limit) * lastInTime);
    const lateColumns = columns - 2 - lastInTime;
    const along = Math.min(1, (d - limit - 1) / Math.max(1, axisMax - limit - 1));
    return lastInTime + 1 + Math.round(along * lateColumns);
  };
  const stacks = new Map<number, number>();
  const placed = all
    .slice()
    .sort((a, b) => a - b)
    .map((d) => {
      const column = columnOf(d);
      const level = stacks.get(column) ?? 0;
      stacks.set(column, level + 1);
      return { column, level, late: bounded && d > limit };
    });
  const tallest = Math.max(...stacks.values());
  const floor = height - 2 - RADIUS;
  const rise = tallest > 1 ? Math.min(PITCH, (floor - RADIUS) / (tallest - 1)) : PITCH;
  return {
    dots: placed.map((p) => ({ x: x0 + p.column * columnWidth, y: floor - p.level * rise, late: p.late, order: p.column / (columns - 1) })),
    radius: RADIUS,
    axisMax,
    overflow: longest > axisMax,
    ruleX: bounded && limit < axisMax ? Math.round(x0 + (lastInTime + 0.5) * columnWidth - 0.5) + 0.5 : null,
    baseline: height - 0.5,
  };
}

const dayCount = (days: number) => `${days} day${days === 1 ? "" : "s"}`;

/**
 * The sentence a `DelayStrip` says to a screen reader: "35 trades by how long
 * each took to report: typically 35 days, from 9 to 97. 7 past the 45-day
 * limit." Null with nothing to show.
 */
export function delayStripLabel(days: readonly (number | null | undefined)[], limit: number): string | null {
  const all = cleanDays(days).sort((a, b) => a - b);
  if (all.length === 0) return null;
  const late = limit > 0 ? all.filter((d) => d > limit).length : 0;
  const limitWords = limit > 0 ? ` ${late === 0 ? "None" : late} past the ${limit}-day limit.` : "";
  if (all.length === 1) return `One trade, reported ${all[0] === 0 ? "the same day" : `${dayCount(all[0])} later`}.${limitWords}`;
  const mid = Math.floor(all.length / 2);
  const typical = all.length % 2 ? all[mid] : Math.round((all[mid - 1] + all[mid]) / 2);
  const range = all[0] === all[all.length - 1] ? "" : `, from ${all[0]} to ${all[all.length - 1]}`;
  return `${all.length} trades by how long each took to report: typically ${dayCount(typical)}${range}.${limitWords}`;
}

interface Art {
  layout: StripLayout;
  width: number;
  height: number;
  moving: boolean;
  delay: number;
  progress: SharedValue<number>;
}

/** The palette of the strip, read when it is drawn. */
const ink = () => ({ dot: toneColor("quiet"), late: colors.warning, rule: colors.textMuted, base: colors.border });

function SkiaStrip({ S, layout, width, height, progress }: Art & { S: NonNullable<ReturnType<typeof loadSkia>> }) {
  const { Canvas, DashPathEffect, Line, Path, Skia, vec } = S;
  const c = ink();
  const flat = useMemo(
    () => ({ xs: layout.dots.map((d) => d.x), ys: layout.dots.map((d) => d.y), lates: layout.dots.map((d) => d.late), orders: layout.dots.map((d) => d.order), r: layout.radius }),
    [layout],
  );
  // Each dot grows from nothing when its turn comes, left to right. Two paths, rebuilt on the UI thread while the dots settle.
  const dotsAt = (late: boolean, t: number) => {
    "worklet";
    const b = Skia.PathBuilder.Make();
    for (let i = 0; i < flat.xs.length; i++) {
      if (flat.lates[i] !== late) continue;
      const grown = Math.max(0, Math.min(1, (t - flat.orders[i] * SPREAD) / (1 - SPREAD)));
      if (grown > 0) b.addCircle(flat.xs[i], flat.ys[i], flat.r * grown);
    }
    return b.detach();
  };
  const inTime = useDerivedValue(() => dotsAt(false, progress.value));
  const late = useDerivedValue(() => dotsAt(true, progress.value));
  return (
    <Canvas style={{ width, height }} pointerEvents="none">
      <Line p1={vec(0, layout.baseline)} p2={vec(width, layout.baseline)} color={c.base} strokeWidth={1} />
      {layout.ruleX !== null ? (
        <Line p1={vec(layout.ruleX, 0)} p2={vec(layout.ruleX, layout.baseline)} color={c.rule} strokeWidth={1}>
          <DashPathEffect intervals={[2, 3]} />
        </Line>
      ) : null}
      <Path path={inTime} color={c.dot} />
      <Path path={late} color={c.late} />
    </Canvas>
  );
}

/** The same strip drawn by the browser (web only): no WebGL canvas, and each dot settles with a CSS transition. */
function SvgStrip({ layout, width, height, moving, delay }: Art) {
  const [drawn, setDrawn] = useState(!moving);
  useEffect(() => {
    if (drawn) return;
    const frame = requestAnimationFrame(() => setDrawn(true));
    return () => cancelAnimationFrame(frame);
  }, [drawn]);
  const c = ink();
  const each = Math.round(VIZ_MS * (1 - SPREAD));
  return createElement(
    "svg",
    { width, height, viewBox: `0 0 ${width} ${height}`, "aria-hidden": true, style: { display: "block", pointerEvents: "none" } },
    createElement("line", { x1: 0, y1: layout.baseline, x2: width, y2: layout.baseline, stroke: c.base, strokeWidth: 1 }),
    layout.ruleX !== null
      ? createElement("line", { x1: layout.ruleX, y1: 0, x2: layout.ruleX, y2: layout.baseline, stroke: c.rule, strokeWidth: 1, strokeDasharray: "2 3" })
      : null,
    ...layout.dots.map((d, i) =>
      createElement("circle", {
        key: i,
        cx: d.x,
        cy: d.y,
        r: layout.radius,
        fill: d.late ? c.late : c.dot,
        style: moving
          ? {
              transformBox: "fill-box",
              transformOrigin: "center",
              transform: drawn ? "scale(1)" : "scale(0)",
              transition: `transform ${each}ms ${VIZ_CSS_EASING} ${Math.round(Math.max(0, delay) + d.order * VIZ_MS * SPREAD)}ms`,
            }
          : undefined,
      }),
    ),
  );
}

/**
 * Many trades at once, each a dot along an axis of days from trade to
 * report, with the law's limit as a dotted rule. Dots stack where trades
 * took the same time, so the shape shows how a member usually files; every
 * report past the limit is to the right of the rule, in amber.
 *
 * Use it once on a member's page, under "How late they file". For a single
 * trade use `DelayTrack`.
 *
 * It measures its own width and fits any phone: more trades make taller
 * stacks, packed closer when they would not fit; reports far past the limit
 * gather in the last column and the axis says so ("135+"). With no usable
 * delay it draws nothing. The dots settle once, left to right (still with
 * Reduce Motion). On a phone Skia draws them; in a browser, SVG. Screen
 * readers hear one sentence (`delayStripLabel`).
 */
export function DelayStrip({ days, limit, height = 44, accessibilityLabel, decorative, animate = true, delay = 0, style, testID }: DelayStripProps) {
  const [width, setWidth] = useState(0);
  const { progress, moving } = useArrival(animate, delay, width > 0);
  const layout = useMemo(() => stripLayout(days, limit, width, height), [days, limit, width, height]);
  const label = accessibilityLabel ?? delayStripLabel(days, limit);
  if (!label) return null;
  const art = layout ? { layout, width, height, moving, delay, progress } : null;
  const S = Platform.OS === "web" ? null : loadSkia();
  // The limit's words lean towards the rule and keep clear of the two ends of the axis.
  const lean = layout && layout.ruleX !== null && width > 0 ? Math.max(0, Math.min(1, (layout.ruleX - AXIS_ROOM.left) / Math.max(1, width - AXIS_ROOM.left - AXIS_ROOM.right))) : 0.5;
  return (
    <View style={[styles.root, style]} onLayout={(e) => setWidth(Math.round(e.nativeEvent.layout.width))} {...spoken(label, decorative)} testID={testID}>
      <View style={{ height }}>{art ? Platform.OS === "web" ? <SvgStrip {...art} /> : S ? <SkiaStrip S={S} {...art} /> : null : null}</View>
      {/* The axis keeps its line from the first frame, before the strip knows its width, so nothing under it moves. */}
      <View style={styles.axis}>
        {layout ? (
          <>
            <AppText style={[styles.axisText, styles.axisStart]} maxFontSizeMultiplier={1.2} numberOfLines={1}>0</AppText>
            {layout.ruleX !== null ? (
              <View style={styles.axisLimit}>
                <View style={{ flexGrow: lean }} />
                <AppText style={styles.axisText} maxFontSizeMultiplier={1.2} numberOfLines={1}>{`${limit}-day limit`}</AppText>
                <View style={{ flexGrow: 1 - lean }} />
              </View>
            ) : null}
            <AppText style={[styles.axisText, styles.axisEnd]} maxFontSizeMultiplier={1.2} numberOfLines={1}>{`${layout.axisMax}${layout.overflow ? "+" : ""}`}</AppText>
          </>
        ) : null}
      </View>
    </View>
  );
}

const styles = themed(() => StyleSheet.create({
  root: { alignSelf: "stretch" },
  axis: { marginTop: 4, minHeight: typeScale.axis.lineHeight, justifyContent: "center" },
  axisText: { ...typeScale.axis, color: colors.textMuted },
  axisStart: { position: "absolute", left: 0, top: 0 },
  axisEnd: { position: "absolute", right: 0, top: 0 },
  axisLimit: { flexDirection: "row", marginLeft: AXIS_ROOM.left, marginRight: AXIS_ROOM.right },
}));
