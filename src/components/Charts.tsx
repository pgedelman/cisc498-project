/**
 * Price charts drawn with Skia: a small sparkline for rows and cards, and the
 * large chart (company page, Home market hero) with a finger-scrub cursor and
 * dots where insiders bought (green) or sold (red).
 *
 * One look everywhere: a smooth line with a soft glow, a fill that fades out
 * below it, a dot on the latest close, and a dashed line at the range's first
 * close so "up or down since then" reads without a number.
 */

import { BlurMask, Canvas, Circle, DashPathEffect, Line, LinearGradient, Path, Skia, vec } from "@shopify/react-native-skia";
import * as Haptics from "expo-haptics";
import { createElement, useEffect, useMemo, useRef, useState } from "react";
import { type LayoutChangeEvent, Platform, StyleSheet, View } from "react-native";
import { colors } from "../theme";

/** Green when the line ends higher than it started, red when lower. */
export function trendColor(values: number[]): string {
  if (values.length < 2) return colors.textMuted;
  return values[values.length - 1] >= values[0] ? colors.buy : colors.sell;
}

interface Box {
  width: number;
  height: number;
  padTop: number;
  padBottom: number;
  /** Room on the right for the end dot and its halo. */
  padRight: number;
}

function scale(values: number[], box: Box) {
  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = max - min || 1;
  const w = box.width - box.padRight;
  const x = (i: number) => (values.length === 1 ? w / 2 : (i / (values.length - 1)) * w);
  const y = (v: number) => box.padTop + (1 - (v - min) / span) * (box.height - box.padTop - box.padBottom);
  return { x, y };
}

/**
 * Monotone cubic interpolation (Fritsch–Carlson): the curve passes through
 * every close and never overshoots between two of them, so a smoothed line
 * cannot show a high or low that did not happen.
 */
function tangents(xs: number[], ys: number[]): number[] {
  const n = xs.length;
  const slope: number[] = [];
  for (let i = 0; i < n - 1; i++) slope.push((ys[i + 1] - ys[i]) / (xs[i + 1] - xs[i] || 1));
  const t: number[] = new Array(n).fill(0);
  t[0] = slope[0];
  t[n - 1] = slope[n - 2];
  for (let i = 1; i < n - 1; i++) {
    if (slope[i - 1] * slope[i] <= 0) {
      t[i] = 0;
    } else {
      const a = xs[i] - xs[i - 1];
      const b = xs[i + 1] - xs[i];
      t[i] = (3 * (a + b)) / ((2 * b + a) / slope[i - 1] + (b + 2 * a) / slope[i]);
    }
  }
  return t;
}

/** How far control points sit along each segment: 1/3 is a full spline, lower keeps the line honest with soft corners. */
const SMOOTHING = 0.2;

/** The line as points plus, for each segment, the two bezier control points and the end point. */
function geometry(values: number[], box: Box) {
  const { x, y } = scale(values, box);
  const xs = values.map((_, i) => x(i));
  const ys = values.map((v) => y(v));
  const curves: (readonly [number, number, number, number, number, number])[] = [];
  if (values.length >= 3) {
    const t = tangents(xs, ys);
    for (let i = 0; i < values.length - 1; i++) {
      const d = (xs[i + 1] - xs[i]) * SMOOTHING;
      curves.push([xs[i] + d, ys[i] + t[i] * d, xs[i + 1] - d, ys[i + 1] - t[i + 1] * d, xs[i + 1], ys[i + 1]]);
    }
  } else {
    for (let i = 1; i < values.length; i++) curves.push([xs[i - 1], ys[i - 1], xs[i], ys[i], xs[i], ys[i]]);
  }
  return { xs, ys, curves };
}

function buildPaths(values: number[], box: Box) {
  const { xs, ys, curves } = geometry(values, box);
  const line = Skia.PathBuilder.Make();
  const area = Skia.PathBuilder.Make();
  line.moveTo(xs[0], ys[0]);
  area.moveTo(xs[0], box.height);
  area.lineTo(xs[0], ys[0]);
  for (const c of curves) {
    line.cubicTo(...c);
    area.cubicTo(...c);
  }
  area.lineTo(xs[xs.length - 1], box.height);
  area.close();
  return { line: line.detach(), area: area.detach(), xs, ys };
}

export interface ChartMarker {
  /** Index of the point the marker sits on. */
  index: number;
  kind: "buy" | "sell";
}

/** A small trend line; `markers` adds dots (e.g. the day an insider bought). */
export function Sparkline({
  values,
  width,
  height,
  color,
  markers = [],
  fill = false,
  endDot = false,
  ringColor = colors.surface,
}: {
  values: number[];
  width: number;
  height: number;
  color?: string;
  markers?: ChartMarker[];
  fill?: boolean;
  /** A dot on the latest close. */
  endDot?: boolean;
  /** Colour of the ring around markers: the surface the chart sits on. */
  ringColor?: string;
}) {
  const stroke = color ?? trendColor(values);
  const box: Box = useMemo(
    () => ({ width, height, padTop: fill ? 8 : 3, padBottom: fill ? 10 : 3, padRight: endDot ? 6 : 0 }),
    [width, height, fill, endDot],
  );
  const web = Platform.OS === "web";
  const paths = useMemo(() => (!web && values.length >= 2 ? buildPaths(values, box) : null), [web, values, box]);
  if (values.length < 2) return <View style={{ width, height }} />;
  // A browser allows only a handful of WebGL canvases per page, and lists hold dozens of
  // sparklines: on the web they are drawn on plain 2D canvases instead.
  if (web) return <WebSparkline values={values} box={box} stroke={stroke} markers={markers} fill={fill} endDot={endDot} ringColor={ringColor} />;
  if (!paths) return <View style={{ width, height }} />;
  const last = values.length - 1;
  return (
    <Canvas style={{ width, height }} pointerEvents="none">
      {fill ? (
        <Path path={paths.area}>
          <LinearGradient start={vec(0, 0)} end={vec(0, height)} colors={[`${stroke}38`, `${stroke}0A`, `${stroke}00`]} positions={[0, 0.7, 1]} />
        </Path>
      ) : null}
      <Path path={paths.line} style="stroke" strokeWidth={fill ? 2 : 1.75} strokeJoin="round" strokeCap="round" color={stroke} />
      {markers.filter((m) => m.index >= 0 && m.index < values.length).map((m, i) => (
        <Circle key={`r${i}`} cx={paths.xs[m.index]} cy={paths.ys[m.index]} r={6} color={ringColor} />
      ))}
      {markers.filter((m) => m.index >= 0 && m.index < values.length).map((m, i) => (
        <Circle key={`m${i}`} cx={paths.xs[m.index]} cy={paths.ys[m.index]} r={4} color={m.kind === "buy" ? colors.buy : colors.sell} />
      ))}
      {endDot ? <Circle cx={paths.xs[last]} cy={paths.ys[last]} r={3} color={stroke} /> : null}
    </Canvas>
  );
}

/** The sparkline on a 2D canvas (web only): same geometry, same look. */
function WebSparkline({
  values,
  box,
  stroke,
  markers,
  fill,
  endDot,
  ringColor,
}: {
  values: number[];
  box: Box;
  stroke: string;
  markers: ChartMarker[];
  fill: boolean;
  endDot: boolean;
  ringColor: string;
}) {
  const ref = useRef<unknown>(null);
  const markerKey = markers.map((m) => `${m.index}${m.kind}`).join(",");
  useEffect(() => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const canvas = ref.current as any;
    const ctx = canvas?.getContext?.("2d");
    if (!ctx) return;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const ratio = Math.min(3, (globalThis as any).devicePixelRatio || 1);
    canvas.width = Math.round(box.width * ratio);
    canvas.height = Math.round(box.height * ratio);
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    ctx.clearRect(0, 0, box.width, box.height);
    const { xs, ys, curves } = geometry(values, box);
    const trace = () => {
      ctx.moveTo(xs[0], ys[0]);
      for (const c of curves) ctx.bezierCurveTo(c[0], c[1], c[2], c[3], c[4], c[5]);
    };
    if (fill) {
      const gradient = ctx.createLinearGradient(0, 0, 0, box.height);
      gradient.addColorStop(0, `${stroke}38`);
      gradient.addColorStop(0.7, `${stroke}0A`);
      gradient.addColorStop(1, `${stroke}00`);
      ctx.beginPath();
      ctx.moveTo(xs[0], box.height);
      ctx.lineTo(xs[0], ys[0]);
      for (const c of curves) ctx.bezierCurveTo(c[0], c[1], c[2], c[3], c[4], c[5]);
      ctx.lineTo(xs[xs.length - 1], box.height);
      ctx.closePath();
      ctx.fillStyle = gradient;
      ctx.fill();
    }
    ctx.beginPath();
    trace();
    ctx.lineWidth = fill ? 2 : 1.75;
    ctx.lineJoin = "round";
    ctx.lineCap = "round";
    ctx.strokeStyle = stroke;
    ctx.stroke();
    const dot = (cx: number, cy: number, r: number, color: string) => {
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.fillStyle = color;
      ctx.fill();
    };
    for (const m of markers) {
      if (m.index < 0 || m.index >= values.length) continue;
      dot(xs[m.index], ys[m.index], 6, ringColor);
      dot(xs[m.index], ys[m.index], 4, m.kind === "buy" ? colors.buy : colors.sell);
    }
    if (endDot) dot(xs[xs.length - 1], ys[ys.length - 1], 3, stroke);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [values, box, stroke, markerKey, fill, endDot, ringColor]);
  return createElement("canvas", { ref, style: { width: box.width, height: box.height, display: "block", pointerEvents: "none" } });
}

/**
 * The big chart. With `interactive` (the default) a finger dragged across it
 * reads any day's close (`onScrub` reports the index, or null when released);
 * without it the chart is a picture and never takes a touch from the page.
 */
export function PriceChart({
  values,
  height = 240,
  markers = [],
  onScrub,
  interactive = true,
  color,
}: {
  values: number[];
  height?: number;
  markers?: ChartMarker[];
  onScrub?: (index: number | null) => void;
  interactive?: boolean;
  color?: string;
}) {
  const [width, setWidth] = useState(0);
  const [active, setActive] = useState<number | null>(null);
  const lastIndex = useRef<number | null>(null);
  const stroke = color ?? trendColor(values);
  const box: Box = useMemo(() => ({ width, height, padTop: 18, padBottom: 22, padRight: 14 }), [width, height]);
  const paths = useMemo(() => (width > 0 && values.length >= 2 ? buildPaths(values, box) : null), [values, width, box]);

  const pick = (x: number) => {
    if (values.length < 2 || width <= 0) return;
    const span = width - box.padRight;
    const i = Math.max(0, Math.min(values.length - 1, Math.round((x / span) * (values.length - 1))));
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

  const last = values.length - 1;
  const shown = markers.filter((m) => m.index >= 0 && m.index < values.length);
  const touch = interactive
    ? {
        onStartShouldSetResponder: () => true,
        onMoveShouldSetResponder: () => true,
        onResponderTerminationRequest: () => false,
        onResponderGrant: (e: { nativeEvent: { locationX: number } }) => pick(e.nativeEvent.locationX),
        onResponderMove: (e: { nativeEvent: { locationX: number } }) => pick(e.nativeEvent.locationX),
        onResponderRelease: release,
        onResponderTerminate: release,
        accessibilityRole: "adjustable" as const,
        accessibilityLabel: "Price chart. Drag to read a day's close.",
      }
    : { pointerEvents: "none" as const, accessibilityElementsHidden: true };
  return (
    <View
      style={[styles.chart, { height }]}
      onLayout={(e: LayoutChangeEvent) => setWidth(e.nativeEvent.layout.width)}
      {...touch}
    >
      {paths ? (
        <Canvas style={StyleSheet.absoluteFill} pointerEvents="none">
          <Path path={paths.area}>
            <LinearGradient start={vec(0, 0)} end={vec(0, height)} colors={[`${stroke}3D`, `${stroke}0F`, `${stroke}00`]} positions={[0, 0.65, 1]} />
          </Path>
          {/* Where the range started: above it the stock is up, below it down. */}
          <Line p1={vec(0, paths.ys[0])} p2={vec(width, paths.ys[0])} color={colors.textFaint} strokeWidth={1} opacity={0.7}>
            <DashPathEffect intervals={[2, 6]} />
          </Line>
          <Path path={paths.line} style="stroke" strokeWidth={5} strokeJoin="round" strokeCap="round" color={stroke} opacity={0.35}>
            <BlurMask blur={7} style="normal" />
          </Path>
          <Path path={paths.line} style="stroke" strokeWidth={2.25} strokeJoin="round" strokeCap="round" color={stroke} />
          {shown.map((m, i) => (
            <Circle key={`r${i}`} cx={paths.xs[m.index]} cy={paths.ys[m.index]} r={7.5} color={colors.background} />
          ))}
          {shown.map((m, i) => (
            <Circle key={`m${i}`} cx={paths.xs[m.index]} cy={paths.ys[m.index]} r={5} color={m.kind === "buy" ? colors.buy : colors.sell} />
          ))}
          {active === null ? (
            <>
              <Circle cx={paths.xs[last]} cy={paths.ys[last]} r={9} color={stroke} opacity={0.22} />
              <Circle cx={paths.xs[last]} cy={paths.ys[last]} r={4} color={stroke} />
            </>
          ) : (
            <>
              <Line p1={vec(paths.xs[active], 0)} p2={vec(paths.xs[active], height)} color={colors.textMuted} strokeWidth={1} />
              <Circle cx={paths.xs[active]} cy={paths.ys[active]} r={8} color={colors.background} />
              <Circle cx={paths.xs[active]} cy={paths.ys[active]} r={5} color={colors.text} />
            </>
          )}
        </Canvas>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  chart: { width: "100%" },
});
