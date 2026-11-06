/**
 * Price charts drawn with Skia: a small sparkline for list rows and cards, and
 * the large company chart with a finger-scrub crosshair. Insider trades sit on
 * the line as dots (mint = bought, coral = sold), and the biggest ones carry a
 * caption pill with a leader line ("CEO bought $10.0M"): the app's signature.
 */

import { Canvas, Circle, Group, Line, LinearGradient, Path, Skia, vec } from "@shopify/react-native-skia";
import * as Haptics from "expo-haptics";
import { useEffect, useMemo, useRef, useState } from "react";
import { type LayoutChangeEvent, Platform, StyleSheet, Text, View } from "react-native";
import Animated, {
  Easing,
  useAnimatedStyle,
  useDerivedValue,
  useReducedMotion,
  useSharedValue,
  withTiming,
} from "react-native-reanimated";
import { colors, fonts, motion } from "../theme";

/** Green when the line ends higher than it started, red when lower. */
export function trendColor(values: number[]): string {
  if (values.length < 2) return colors.textMuted;
  return values[values.length - 1] >= values[0] ? colors.buy : colors.sell;
}

function scale(values: number[], width: number, height: number, pad: number) {
  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = max - min || 1;
  const x = (i: number) => (values.length === 1 ? width / 2 : (i / (values.length - 1)) * width);
  const y = (v: number) => pad + (1 - (v - min) / span) * (height - pad * 2);
  return { x, y };
}

function linePath(values: number[], width: number, height: number, pad: number) {
  const { x, y } = scale(values, width, height, pad);
  const b = Skia.PathBuilder.Make();
  values.forEach((v, i) => (i === 0 ? b.moveTo(x(i), y(v)) : b.lineTo(x(i), y(v))));
  return b.detach();
}

function areaPath(values: number[], width: number, height: number, pad: number) {
  const { x, y } = scale(values, width, height, pad);
  const b = Skia.PathBuilder.Make();
  b.moveTo(x(0), height);
  values.forEach((v, i) => b.lineTo(x(i), y(v)));
  b.lineTo(x(values.length - 1), height);
  b.close();
  return b.detach();
}

export interface ChartMarker {
  /** Index of the point the marker sits on. */
  index: number;
  kind: "buy" | "sell";
}

export interface ChartCaption extends ChartMarker {
  /** "CEO bought $10.0M" */
  label: string;
}

/** A trade dot with a ring of page colour around it, so it reads on top of the line. */
function TradeDot({ cx, cy, r, kind }: { cx: number; cy: number; r: number; kind: "buy" | "sell" }) {
  return (
    <Group>
      <Circle cx={cx} cy={cy} r={r + 2} color={colors.background} />
      <Circle cx={cx} cy={cy} r={r} color={kind === "buy" ? colors.buy : colors.sell} />
    </Group>
  );
}

const PILL_H = 22;
const LEADER = 24;
const EDGE = 4;

interface PlacedCaption extends ChartCaption {
  x: number;
  y: number;
  left: number;
  top: number;
  above: boolean;
}

/**
 * Where each caption goes: above its dot when the dot sits low on the chart,
 * below when it sits high, nudged inside the chart's edges. A second caption
 * that would overlap the first flips to the other side, and is dropped if it
 * still collides.
 */
function placeCaptions(
  captions: ChartCaption[],
  point: (index: number) => { x: number; y: number },
  widths: Record<string, number>,
  width: number,
  height: number,
): PlacedCaption[] {
  const placed: PlacedCaption[] = [];
  const box = (left: number, top: number, w: number) => ({ l: left, r: left + w, t: top, b: top + PILL_H });
  const hits = (a: ReturnType<typeof box>, b: ReturnType<typeof box>) => a.l < b.r + 6 && b.l < a.r + 6 && a.t < b.b + 4 && b.t < a.b + 4;
  for (const c of captions) {
    const w = widths[c.label];
    if (!w) continue;
    const { x, y } = point(c.index);
    const left = Math.max(EDGE, Math.min(width - w - EDGE, x - w / 2));
    const topFor = (above: boolean) =>
      Math.max(0, Math.min(height - PILL_H, above ? y - LEADER - PILL_H : y + LEADER));
    const prefer = y > height * 0.42;
    const others = placed.map((p) => box(p.left, p.top, widths[p.label]));
    const fits = (above: boolean) => !others.some((o) => hits(o, box(left, topFor(above), w)));
    const above = fits(prefer) ? prefer : fits(!prefer) ? !prefer : null;
    if (above === null) continue;
    placed.push({ ...c, x, y, left, top: topFor(above), above });
  }
  return placed;
}

/**
 * The caption pills and their leader lines, laid over a chart canvas. Pills
 * are measured once (invisibly) so they can be centred on their dot.
 */
function CaptionLayer({
  captions,
  point,
  width,
  height,
  visible,
}: {
  captions: ChartCaption[];
  point: (index: number) => { x: number; y: number };
  width: number;
  height: number;
  visible: boolean;
}) {
  const [widths, setWidths] = useState<Record<string, number>>({});
  const unmeasured = captions.filter((c) => !widths[c.label]);
  const placed = useMemo(() => placeCaptions(captions, point, widths, width, height), [captions, point, widths, width, height]);
  if (!visible) return null;
  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="none">
      {unmeasured.map((c) => (
        <View
          key={`m-${c.label}`}
          style={[styles.pill, styles.measure]}
          onLayout={(e) => {
            const w = Math.ceil(e.nativeEvent.layout.width);
            setWidths((prev) => (prev[c.label] === w ? prev : { ...prev, [c.label]: w }));
          }}
        >
          <Text style={styles.pillText}>{c.label}</Text>
        </View>
      ))}
      {placed.map((c) => {
        const tint = c.kind === "buy" ? colors.buy : colors.sell;
        const lineTop = c.above ? c.top + PILL_H : c.y + 7;
        const lineBottom = c.above ? c.y - 7 : c.top;
        return (
          <View key={`${c.index}-${c.label}`} style={StyleSheet.absoluteFill}>
            {lineBottom > lineTop ? (
              <View style={[styles.leader, { left: c.x - 0.5, top: lineTop, height: lineBottom - lineTop, backgroundColor: tint }]} />
            ) : null}
            <View style={[styles.pill, { left: c.left, top: c.top, backgroundColor: tint }]}>
              <Text style={[styles.pillText, { color: c.kind === "buy" ? colors.onBuy : colors.onSell }]} numberOfLines={1}>
                {c.label}
              </Text>
            </View>
          </View>
        );
      })}
    </View>
  );
}

/** A small trend line; `markers` adds dots (e.g. the day an insider bought), `captions` labels the biggest. */
export function Sparkline({
  values,
  width,
  height,
  color,
  markers = [],
  captions = [],
  fill = false,
}: {
  values: number[];
  width: number;
  height: number;
  color?: string;
  markers?: ChartMarker[];
  captions?: ChartCaption[];
  fill?: boolean;
}) {
  const stroke = color ?? trendColor(values);
  const pad = captions.length ? 8 : 3;
  const paths = useMemo(
    () => (values.length >= 2 ? { line: linePath(values, width, height, pad), area: areaPath(values, width, height, pad) } : null),
    [values, width, height, pad],
  );
  const s = useMemo(() => scale(values, width, height, pad), [values, width, height, pad]);
  const point = useMemo(() => (i: number) => ({ x: s.x(i), y: s.y(values[i]) }), [s, values]);
  if (!paths) return <View style={{ width, height }} />;
  const shown = markers.filter((m) => m.index >= 0 && m.index < values.length);
  return (
    <View style={{ width, height }} pointerEvents="none">
      <Canvas style={{ width, height }}>
        {fill ? (
          <Path path={paths.area}>
            <LinearGradient start={vec(0, 0)} end={vec(0, height)} colors={[`${stroke}48`, `${stroke}00`]} />
          </Path>
        ) : null}
        <Path path={paths.line} style="stroke" strokeWidth={captions.length ? 2 : 1.6} strokeJoin="round" strokeCap="round" color={stroke} />
        {shown.map((m, i) => (
          <TradeDot key={i} cx={s.x(m.index)} cy={s.y(values[m.index])} r={captions.length ? 4.5 : 3.5} kind={m.kind} />
        ))}
      </Canvas>
      {captions.length ? (
        <CaptionLayer
          captions={captions.filter((c) => c.index >= 0 && c.index < values.length)}
          point={point}
          width={width}
          height={height}
          visible
        />
      ) : null}
    </View>
  );
}

/**
 * The big chart on the company page. The line draws itself in from the left
 * when the data or range changes (instant with Reduce Motion), then the trade
 * dots and their captions appear. Drag a finger across it to read any day's
 * close (`onScrub` reports the index, or null when released); captions hide
 * while scrubbing so the crosshair reads cleanly.
 */
export function PriceChart({
  values,
  height = 220,
  markers = [],
  captions = [],
  onScrub,
}: {
  values: number[];
  height?: number;
  markers?: ChartMarker[];
  captions?: ChartCaption[];
  onScrub?: (index: number | null) => void;
}) {
  const [width, setWidth] = useState(0);
  const [active, setActive] = useState<number | null>(null);
  const lastIndex = useRef<number | null>(null);
  const reduceMotion = useReducedMotion();
  const progress = useSharedValue(reduceMotion ? 1 : 0);
  const stroke = trendColor(values);
  const pad = 16;

  useEffect(() => {
    if (reduceMotion) {
      progress.value = 1;
      return;
    }
    progress.value = 0;
    progress.value = withTiming(1, { duration: motion.chart, easing: Easing.out(Easing.exp) });
  }, [values, reduceMotion, progress]);

  const areaOpacity = useDerivedValue(() => progress.value);
  const dotOpacity = useDerivedValue(() => Math.max(0, (progress.value - 0.75) * 4));
  const captionStyle = useAnimatedStyle(() => ({ opacity: Math.max(0, (progress.value - 0.8) * 5) }));

  const paths = useMemo(
    () => (width > 0 && values.length >= 2
      ? { line: linePath(values, width, height, pad), area: areaPath(values, width, height, pad) }
      : null),
    [values, width, height],
  );

  const pick = (x: number) => {
    if (values.length < 2 || width <= 0) return;
    const i = Math.max(0, Math.min(values.length - 1, Math.round((x / width) * (values.length - 1))));
    if (i !== lastIndex.current) {
      lastIndex.current = i;
      setActive(i);
      onScrub?.(i);
      if (Platform.OS !== "web") Haptics.selectionAsync().catch(() => {});
    }
  };
  const release = () => {
    lastIndex.current = null;
    setActive(null);
    onScrub?.(null);
  };

  const s = useMemo(() => (width > 0 && values.length >= 2 ? scale(values, width, height, pad) : null), [values, width, height]);
  const point = useMemo(() => (i: number) => (s ? { x: s.x(i), y: s.y(values[i]) } : { x: 0, y: 0 }), [s, values]);
  const shownCaptions = useMemo(() => captions.filter((c) => c.index >= 0 && c.index < values.length), [captions, values.length]);
  return (
    <View
      style={[styles.chart, { height }]}
      onLayout={(e: LayoutChangeEvent) => setWidth(e.nativeEvent.layout.width)}
      onStartShouldSetResponder={() => true}
      onMoveShouldSetResponder={() => true}
      onResponderTerminationRequest={() => false}
      onResponderGrant={(e) => pick(e.nativeEvent.locationX)}
      onResponderMove={(e) => pick(e.nativeEvent.locationX)}
      onResponderRelease={release}
      onResponderTerminate={release}
      accessibilityRole="adjustable"
      accessibilityLabel={[
        "Price chart. Drag to read a day's close.",
        ...shownCaptions.map((c) => c.label),
      ].join(" ")}
    >
      {paths && s ? (
        <Canvas style={StyleSheet.absoluteFill} pointerEvents="none">
          <Path path={paths.area} opacity={areaOpacity}>
            <LinearGradient start={vec(0, 0)} end={vec(0, height)} colors={[`${stroke}3D`, `${stroke}00`]} />
          </Path>
          <Path path={paths.line} style="stroke" strokeWidth={2} strokeJoin="round" strokeCap="round" color={stroke} end={progress} />
          <Group opacity={dotOpacity}>
            {markers.filter((m) => m.index >= 0 && m.index < values.length).map((m, i) => (
              <TradeDot key={i} cx={s.x(m.index)} cy={s.y(values[m.index])} r={5} kind={m.kind} />
            ))}
          </Group>
          {active !== null ? (
            <>
              <Line p1={vec(s.x(active), 0)} p2={vec(s.x(active), height)} color={colors.textMuted} strokeWidth={1} />
              <Circle cx={s.x(active)} cy={s.y(values[active])} r={7} color={colors.background} />
              <Circle cx={s.x(active)} cy={s.y(values[active])} r={5} color={colors.text} />
            </>
          ) : null}
        </Canvas>
      ) : null}
      {s && shownCaptions.length ? (
        <Animated.View style={[StyleSheet.absoluteFill, captionStyle]} pointerEvents="none">
          <CaptionLayer captions={shownCaptions} point={point} width={width} height={height} visible={active === null} />
        </Animated.View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  chart: { width: "100%" },
  pill: {
    position: "absolute",
    height: PILL_H,
    borderRadius: PILL_H / 2,
    paddingHorizontal: 9,
    justifyContent: "center",
  },
  measure: { opacity: 0, left: 0, top: 0 },
  pillText: { ...fonts.bold, fontSize: 11.5, lineHeight: 14, letterSpacing: -0.1, fontVariant: ["tabular-nums"] },
  leader: { position: "absolute", width: 1, opacity: 0.75 },
});
