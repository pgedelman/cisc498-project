/**
 * Price charts: a small sparkline for rows and the hero, and the large company
 * chart with a finger-scrub crosshair. One look everywhere: a thin line on
 * the page, its colour fading away beneath it. Insider trades sit on the line as dots (green =
 * bought, red = sold), and the biggest carry a small caption on a leader
 * ("CEO bought $10.0M"): the app's signature.
 */

import { BlurMask, Canvas, Circle, DashPathEffect, Group, Line, LinearGradient, Path, Rect, rect, Skia, vec } from "@shopify/react-native-skia";
import { createElement, useEffect, useMemo, useRef, useState } from "react";
import { type LayoutChangeEvent, Platform, StyleSheet, Text, View } from "react-native";
import Animated, {
  cancelAnimation,
  Easing,
  useAnimatedStyle,
  useDerivedValue,
  useReducedMotion,
  useSharedValue,
  withRepeat,
  withTiming,
} from "react-native-reanimated";
import { snapIndex } from "../lib/chartSpan";
import { alphaHex, blend, FADE_STOPS, type MorphPair, morphPair, polyline, rgb } from "../lib/chartMorph";
import { tap, tick } from "../lib/haptics";
import { colors, fonts, getScheme, motion, themed } from "../theme";

/** How far down each stop of the fade sits, for a gradient. */
const FADE_AT = FADE_STOPS.map((s) => s.at);
/** The fade under a line of colour `stroke`, strongest at `top` (0 to 1). */
function fadeColors(stroke: string, top: number): string[] {
  return FADE_STOPS.map((s) => `${stroke}${alphaHex(s.alpha * top)}`);
}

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

/**
 * Where the dot for point `i` is drawn. The line runs edge to edge, so a dot
 * on the first or last day would be cut in half; it slides along the line
 * until it is `r` clear of the edge instead (a few pixels, under a day or two).
 */
function dotAt(values: number[], s: ReturnType<typeof scale>, width: number, i: number, r: number) {
  const x = s.x(i);
  const cx = Math.max(r, Math.min(width - r, x));
  if (cx === x || values.length < 2 || width <= 0) return { x, y: s.y(values[i]) };
  const f = (cx / width) * (values.length - 1);
  const lo = Math.max(0, Math.min(values.length - 2, Math.floor(f)));
  const v = values[lo] + (values[lo + 1] - values[lo]) * (f - lo);
  return { x: cx, y: s.y(v) };
}

/** The area under the line, for the soft wash of the line's colour beneath it. */
function areaPath(values: number[], width: number, height: number, pad: number) {
  const { x, y } = scale(values, width, height, pad);
  const b = Skia.PathBuilder.Make();
  b.moveTo(x(0), height);
  values.forEach((v, i) => b.lineTo(x(i), y(v)));
  b.lineTo(x(values.length - 1), height);
  b.close();
  return b.detach();
}

function linePath(values: number[], width: number, height: number, pad: number) {
  const { x, y } = scale(values, width, height, pad);
  const b = Skia.PathBuilder.Make();
  values.forEach((v, i) => (i === 0 ? b.moveTo(x(i), y(v)) : b.lineTo(x(i), y(v))));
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

/** A trade dot with a ring of black around it, so it reads on top of the line. */
function TradeDot({ cx, cy, r, kind }: { cx: number; cy: number; r: number; kind: "buy" | "sell" }) {
  return (
    <Group>
      <Circle cx={cx} cy={cy} r={r + 2.5} color={colors.background} />
      <Circle cx={cx} cy={cy} r={r} color={kind === "buy" ? colors.buy : colors.sell} />
    </Group>
  );
}

const PILL_H = 24;
const LEADER = 26;

interface PlacedCaption extends ChartCaption {
  x: number;
  y: number;
  left: number;
  top: number;
  above: boolean;
}

/**
 * Where each caption goes: above its dot when the dot sits low on the chart,
 * below when it sits high, kept inside the chart's margins. A caption never
 * covers another caption or another trade's dot: it flips to the other side,
 * and is dropped if it still collides.
 */
function placeCaptions(
  captions: ChartCaption[],
  point: (index: number) => { x: number; y: number },
  widths: Record<string, number>,
  width: number,
  height: number,
  edge: number,
  dots: number[] = [],
): PlacedCaption[] {
  const placed: PlacedCaption[] = [];
  const DOT = 11;
  const box = (left: number, top: number, w: number) => ({ l: left, r: left + w, t: top, b: top + PILL_H });
  const hits = (a: ReturnType<typeof box>, b: ReturnType<typeof box>) => a.l < b.r + 6 && b.l < a.r + 6 && a.t < b.b + 4 && b.t < a.b + 4;
  for (const c of captions) {
    const w = widths[c.label];
    if (!w) continue;
    const { x, y } = point(c.index);
    const left = Math.max(edge, Math.min(width - w - edge, x - w / 2));
    const topFor = (above: boolean) =>
      Math.max(0, Math.min(height - PILL_H, above ? y - LEADER - PILL_H : y + LEADER));
    const prefer = y > height * 0.42;
    const others = [
      ...placed.map((p) => box(p.left, p.top, widths[p.label])),
      ...dots.filter((i) => i !== c.index).map((i) => {
        const d = point(i);
        return { l: d.x - DOT, r: d.x + DOT, t: d.y - DOT, b: d.y + DOT };
      }),
    ];
    const fits = (above: boolean) => !others.some((o) => hits(o, box(left, topFor(above), w)));
    const above = fits(prefer) ? prefer : fits(!prefer) ? !prefer : null;
    if (above === null) continue;
    placed.push({ ...c, x, y, left, top: topFor(above), above });
  }
  return placed;
}

/**
 * The captions and their leaders, laid over a chart. Each is measured once
 * (invisibly) so it can be centred on its dot.
 */
function CaptionLayer({
  captions,
  point,
  width,
  height,
  visible,
  edge,
  dots,
}: {
  captions: ChartCaption[];
  point: (index: number) => { x: number; y: number };
  width: number;
  height: number;
  visible: boolean;
  /** How far a caption stays from the chart's left and right edges (the page gutter). */
  edge: number;
  /** Indexes of every trade dot on the chart, so a caption never covers another trade. */
  dots?: number[];
}) {
  const [widths, setWidths] = useState<Record<string, number>>({});
  const unmeasured = captions.filter((c) => !widths[c.label]);
  const placed = useMemo(() => placeCaptions(captions, point, widths, width, height, edge, dots), [captions, point, widths, width, height, edge, dots]);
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
          <Text style={styles.pillText} maxFontSizeMultiplier={1.2}>{c.label}</Text>
        </View>
      ))}
      {placed.map((c) => {
        const lineTop = c.above ? c.top + PILL_H : c.y + 8;
        const lineBottom = c.above ? c.y - 8 : c.top;
        return (
          <View key={`${c.index}-${c.label}`} style={StyleSheet.absoluteFill}>
            {lineBottom > lineTop ? <View style={[styles.leader, { left: c.x - 0.5, top: lineTop, height: lineBottom - lineTop }]} /> : null}
            <View style={[styles.pill, { left: c.left, top: c.top }]}>
              <Text style={styles.pillText} numberOfLines={1} maxFontSizeMultiplier={1.2}>
                {c.label}
              </Text>
            </View>
          </View>
        );
      })}
    </View>
  );
}

/**
 * The line and dots on a plain 2D canvas (web only). A browser allows only a
 * handful of WebGL canvases per page and lists hold dozens of sparklines.
 */
function WebLine({
  values,
  width,
  height,
  pad,
  stroke,
  strokeWidth,
  dots,
  wash,
  drawIn,
}: {
  values: number[];
  width: number;
  height: number;
  pad: number;
  stroke: string;
  strokeWidth: number;
  dots: { x: number; y: number; r: number; color: string }[];
  wash: boolean;
  drawIn: boolean;
}) {
  const ref = useRef<unknown>(null);
  /** The line draws itself in once, the first time it has something to draw. */
  const drawn = useRef(!drawIn);
  const dotKey = dots.map((d) => `${d.x.toFixed(1)},${d.y.toFixed(1)},${d.color}`).join("|");
  useEffect(() => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const canvas = ref.current as any;
    const ctx = canvas?.getContext?.("2d");
    if (!ctx) return;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const ratio = Math.min(3, (globalThis as any).devicePixelRatio || 1);
    canvas.width = Math.round(width * ratio);
    canvas.height = Math.round(height * ratio);
    const s = scale(values, width, height, pad);
    const dark = getScheme() === "dark";
    const fadeTop = dark ? 0.26 : 0.18;
    const glow = dark ? 0.7 : 0.3;
    /** Paints the chart up to `p` of its width (1 = all of it, with the trade dots). */
    const paint = (p: number) => {
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    ctx.clearRect(0, 0, width, height);
    ctx.save();
    if (p < 1) {
      ctx.beginPath();
      ctx.rect(0, 0, width * p, height);
      ctx.clip();
    }
    if (wash) {
      const g = ctx.createLinearGradient(0, pad, 0, height);
      fadeColors(stroke, fadeTop).forEach((c, i) => g.addColorStop(FADE_AT[i], c));
      ctx.beginPath();
      ctx.moveTo(0, height);
      values.forEach((v, i) => ctx.lineTo(s.x(i), s.y(v)));
      ctx.lineTo(width, height);
      ctx.closePath();
      ctx.fillStyle = g;
      ctx.fill();
      ctx.shadowColor = `${stroke}${alphaHex(glow)}`;
      ctx.shadowBlur = 12;
    }
    ctx.beginPath();
    values.forEach((v, i) => (i === 0 ? ctx.moveTo(s.x(i), s.y(v)) : ctx.lineTo(s.x(i), s.y(v))));
    ctx.lineWidth = strokeWidth;
    ctx.lineJoin = "round";
    ctx.lineCap = "round";
    ctx.strokeStyle = stroke;
    ctx.stroke();
    ctx.shadowBlur = 0;
    ctx.restore();
    if (p < 1) return;
    const disc = (cx: number, cy: number, r: number, color: string) => {
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.fillStyle = color;
      ctx.fill();
    };
    for (const d of dots) {
      disc(d.x, d.y, d.r + 2.5, colors.background);
      disc(d.x, d.y, d.r, d.color);
    }
    };
    if (drawn.current) {
      paint(1);
      return;
    }
    drawn.current = true;
    const t0 = Date.now();
    let frame: ReturnType<typeof requestAnimationFrame>;
    const step = () => {
      const t = Math.min(1, (Date.now() - t0) / motion.chart);
      paint(t >= 1 ? 1 : 1 - Math.pow(2, -10 * t));
      if (t < 1) frame = requestAnimationFrame(step);
    };
    step();
    return () => {
      cancelAnimationFrame(frame);
      // Interrupted (the data changed mid-draw): the next paint is the finished chart.
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [values, width, height, pad, stroke, strokeWidth, dotKey, wash]);
  return createElement("canvas", { ref, style: { width, height, display: "block", pointerEvents: "none" } });
}

/**
 * The story chart (Home's story of the day): the stock's months with the
 * buy as the turn in the story. Before the buy the line is ink, printed
 * over a faint ink wash (the context); from the dot on it takes the colour of
 * what the stock has done since (green above the day of the buy, red below),
 * with its own fade under that stretch. A dotted rule carries the level of the
 * buy across to the right edge, so the reader sees at once whether the line
 * ended above or below it, and a hairline drops from the dot to the foot of
 * the chart. The latest close is a dot with a faint halo. It draws itself in
 * from the left once; still with Reduce Motion.
 */
export function StoryChart({
  values,
  width,
  height,
  split,
  caption,
  captionInset = 24,
  drawIn = false,
}: {
  values: number[];
  width: number;
  height: number;
  /** Index of the close on (or after) the day of the buy. */
  split: number;
  caption?: string;
  captionInset?: number;
  drawIn?: boolean;
}) {
  const reduceMotion = useReducedMotion();
  const animate = drawIn && !reduceMotion;
  const progress = useSharedValue(animate ? 0 : 1);
  const ready = values.length >= 2 && width > 0 && split >= 0 && split < values.length;
  useEffect(() => {
    if (!animate || !ready) return;
    progress.value = withTiming(1, { duration: motion.chart + 300, easing: Easing.out(Easing.exp) });
  }, [animate, ready, progress]);
  const lateOpacity = useDerivedValue(() => Math.max(0, (progress.value - 0.7) * 3.4));
  const captionStyle = useAnimatedStyle(() => ({ opacity: Math.max(0, (progress.value - 0.78) * 4.6) }));
  const clip = useDerivedValue(() => rect(0, 0, width * progress.value, height));
  const dark = getScheme() === "dark";
  const web = Platform.OS === "web";
  const pad = 14;
  const END = 10;
  const s = useMemo(() => {
    const base = scale(values, width - END, height, pad);
    return base;
  }, [values, width, height]);
  const tone = ready && values[values.length - 1] < values[split] ? colors.sell : colors.buy;
  const paths = useMemo(() => {
    if (web || !ready) return null;
    const before = Skia.PathBuilder.Make();
    for (let i = 0; i <= split; i++) (i === 0 ? before.moveTo(s.x(i), s.y(values[i])) : before.lineTo(s.x(i), s.y(values[i])));
    const after = Skia.PathBuilder.Make();
    const area = Skia.PathBuilder.Make();
    area.moveTo(s.x(split), height);
    for (let i = split; i < values.length; i++) {
      (i === split ? after.moveTo(s.x(i), s.y(values[i])) : after.lineTo(s.x(i), s.y(values[i])));
      area.lineTo(s.x(i), s.y(values[i]));
    }
    area.lineTo(s.x(values.length - 1), height);
    area.close();
    const wash = Skia.PathBuilder.Make();
    wash.moveTo(s.x(0), height);
    for (let i = 0; i <= split; i++) wash.lineTo(s.x(i), s.y(values[i]));
    wash.lineTo(s.x(split), height);
    wash.close();
    return { before: before.detach(), after: after.detach(), area: area.detach(), wash: wash.detach() };
  }, [web, ready, values, split, s, height]);
  if (!ready) return <View style={{ width, height }} />;
  const dot = { x: s.x(split), y: s.y(values[split]) };
  const end = { x: s.x(values.length - 1), y: s.y(values[values.length - 1]) };
  const point = (i: number) => ({ x: s.x(i), y: s.y(values[i]) });
  const quiet = colors.textMuted;
  const ink = colors.text;
  // The latest close gets its own dot only when it stands clear of the buy's.
  const endDot = end.x - dot.x > 16;
  return (
    <View style={{ width, height }} pointerEvents="none">
      {web ? (
        <WebStory values={values} width={width} height={height} split={split} s={s} tone={tone} ink={ink} quiet={quiet} dark={dark} endDot={endDot} drawIn={animate} />
      ) : paths ? (
        <Canvas style={{ width, height }}>
          <Group clip={clip}>
            <Path path={paths.wash}>
              <LinearGradient start={vec(0, pad)} end={vec(0, height)} colors={fadeColors(ink, dark ? 0.1 : 0.07)} positions={FADE_AT} />
            </Path>
            <Path path={paths.area}>
              <LinearGradient start={vec(0, Math.min(dot.y, end.y))} end={vec(0, height)} colors={fadeColors(tone, dark ? 0.32 : 0.22)} positions={FADE_AT} />
            </Path>
            <Path path={paths.before} style="stroke" strokeWidth={1.6} strokeJoin="round" strokeCap="round" color={ink} opacity={dark ? 0.82 : 0.9} />
            {dark ? (
              <Path path={paths.after} style="stroke" strokeWidth={7} strokeJoin="round" color={tone} opacity={0.28}>
                <BlurMask blur={9} style="normal" />
              </Path>
            ) : null}
            <Path path={paths.after} style="stroke" strokeWidth={2.4} strokeJoin="round" strokeCap="round" color={tone} />
          </Group>
          <Group opacity={lateOpacity}>
            <Line p1={vec(dot.x, dot.y)} p2={vec(width, dot.y)} color={quiet} strokeWidth={1} opacity={0.8}>
              <DashPathEffect intervals={[2, 5]} />
            </Line>
            <Line p1={vec(dot.x, dot.y + 9)} p2={vec(dot.x, height)} color={colors.textFaint} strokeWidth={1} opacity={0.7} />
            {endDot ? <Circle cx={end.x} cy={end.y} r={9} color={tone} opacity={0.18} /> : null}
            {endDot ? <Circle cx={end.x} cy={end.y} r={3.5} color={tone} /> : null}
            <TradeDot cx={dot.x} cy={dot.y} r={6} kind="buy" />
          </Group>
        </Canvas>
      ) : null}
      {caption ? (
        <Animated.View style={[StyleSheet.absoluteFill, captionStyle]} pointerEvents="none">
          <CaptionLayer captions={[{ index: split, kind: "buy", label: caption }]} point={point} width={width} height={height} visible edge={captionInset} />
        </Animated.View>
      ) : null}
    </View>
  );
}

/** The story chart on a 2D canvas (web). */
function WebStory({
  values,
  width,
  height,
  split,
  s,
  tone,
  ink,
  quiet,
  dark,
  endDot,
  drawIn,
}: {
  values: number[];
  width: number;
  height: number;
  split: number;
  s: ReturnType<typeof scale>;
  tone: string;
  ink: string;
  quiet: string;
  dark: boolean;
  endDot: boolean;
  drawIn: boolean;
}) {
  const ref = useRef<unknown>(null);
  const drawn = useRef(!drawIn);
  useEffect(() => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const canvas = ref.current as any;
    const ctx = canvas?.getContext?.("2d");
    if (!ctx) return;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const ratio = Math.min(3, (globalThis as any).devicePixelRatio || 1);
    canvas.width = Math.round(width * ratio);
    canvas.height = Math.round(height * ratio);
    const dot = { x: s.x(split), y: s.y(values[split]) };
    const last = values.length - 1;
    const end = { x: s.x(last), y: s.y(values[last]) };
    const trace = (from: number, to: number) => {
      ctx.beginPath();
      for (let i = from; i <= to; i++) (i === from ? ctx.moveTo(s.x(i), s.y(values[i])) : ctx.lineTo(s.x(i), s.y(values[i])));
    };
    const paint = (p: number) => {
      ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
      ctx.clearRect(0, 0, width, height);
      ctx.save();
      ctx.beginPath();
      ctx.rect(0, 0, width * p, height);
      ctx.clip();
      const w = ctx.createLinearGradient(0, 14, 0, height);
      fadeColors(ink, dark ? 0.1 : 0.07).forEach((c, i) => w.addColorStop(FADE_AT[i], c));
      ctx.beginPath();
      ctx.moveTo(0, height);
      for (let i = 0; i <= split; i++) ctx.lineTo(s.x(i), s.y(values[i]));
      ctx.lineTo(dot.x, height);
      ctx.closePath();
      ctx.fillStyle = w;
      ctx.fill();
      const g = ctx.createLinearGradient(0, Math.min(dot.y, end.y), 0, height);
      fadeColors(tone, dark ? 0.32 : 0.22).forEach((c, i) => g.addColorStop(FADE_AT[i], c));
      ctx.beginPath();
      ctx.moveTo(dot.x, height);
      for (let i = split; i <= last; i++) ctx.lineTo(s.x(i), s.y(values[i]));
      ctx.lineTo(end.x, height);
      ctx.closePath();
      ctx.fillStyle = g;
      ctx.fill();
      ctx.lineJoin = "round";
      ctx.lineCap = "round";
      trace(0, split);
      ctx.globalAlpha = dark ? 0.82 : 0.9;
      ctx.lineWidth = 1.6;
      ctx.strokeStyle = ink;
      ctx.stroke();
      ctx.globalAlpha = 1;
      if (dark) {
        ctx.shadowColor = `${tone}${alphaHex(0.7)}`;
        ctx.shadowBlur = 12;
      }
      trace(split, last);
      ctx.lineWidth = 2.4;
      ctx.strokeStyle = tone;
      ctx.stroke();
      ctx.shadowBlur = 0;
      ctx.restore();
      const late = Math.max(0, Math.min(1, (p - 0.7) * 3.4));
      if (late <= 0) return;
      ctx.globalAlpha = late;
      ctx.setLineDash([2, 5]);
      ctx.lineWidth = 1;
      ctx.strokeStyle = quiet;
      ctx.globalAlpha = late * 0.8;
      ctx.beginPath();
      ctx.moveTo(dot.x, dot.y);
      ctx.lineTo(width, dot.y);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.strokeStyle = colors.textFaint;
      ctx.globalAlpha = late * 0.7;
      ctx.beginPath();
      ctx.moveTo(dot.x, dot.y + 9);
      ctx.lineTo(dot.x, height);
      ctx.stroke();
      const disc = (cx: number, cy: number, r: number, color: string, a = 1) => {
        ctx.globalAlpha = late * a;
        ctx.beginPath();
        ctx.arc(cx, cy, r, 0, Math.PI * 2);
        ctx.fillStyle = color;
        ctx.fill();
      };
      if (endDot) {
        disc(end.x, end.y, 9, tone, 0.18);
        disc(end.x, end.y, 3.5, tone);
      }
      disc(dot.x, dot.y, 8.5, colors.background);
      disc(dot.x, dot.y, 6, colors.buy);
      ctx.globalAlpha = 1;
    };
    if (drawn.current) {
      paint(1);
      return;
    }
    drawn.current = true;
    const t0 = Date.now();
    let frame: ReturnType<typeof requestAnimationFrame>;
    const step = () => {
      const t = Math.min(1, (Date.now() - t0) / (motion.chart + 300));
      paint(t >= 1 ? 1 : 1 - Math.pow(2, -10 * t));
      if (t < 1) frame = requestAnimationFrame(step);
    };
    step();
    return () => cancelAnimationFrame(frame);
  }, [values, width, height, split, s, tone, ink, quiet, dark, endDot]);
  return createElement("canvas", { ref, style: { width, height, display: "block", pointerEvents: "none" } });
}

/** A small trend line; `markers` adds dots (e.g. the day an insider bought), `captions` labels them. */
export function Sparkline({
  values,
  width,
  height,
  color,
  markers = [],
  captions = [],
  captionInset = 24,
  strokeWidth,
  wash,
  drawIn = false,
}: {
  values: number[];
  width: number;
  height: number;
  color?: string;
  /** The line draws itself in from the left the first time it appears (leads and panels, not list rows). */
  drawIn?: boolean;
  /** A faint wash of the line's colour under it. On by default when the chart carries captions. */
  wash?: boolean;
  markers?: ChartMarker[];
  captions?: ChartCaption[];
  /** How far captions stay from the left and right edges (the page gutter). */
  captionInset?: number;
  strokeWidth?: number;
}) {
  const stroke = color ?? trendColor(values);
  const big = captions.length > 0;
  const washed = wash ?? big;
  const dark = getScheme() === "dark";
  const reduceMotion = useReducedMotion();
  const animate = drawIn && !reduceMotion;
  // Native: the line's end runs from 0 to 1; dots and captions arrive as it finishes.
  const progress = useSharedValue(animate ? 0 : 1);
  const ready = values.length >= 2 && width > 0;
  useEffect(() => {
    if (!animate || !ready) return;
    progress.value = withTiming(1, { duration: motion.chart, easing: Easing.out(Easing.exp) });
  }, [animate, ready, progress]);
  const lateOpacity = useDerivedValue(() => Math.max(0, (progress.value - 0.75) * 4));
  const captionStyle = useAnimatedStyle(() => ({ opacity: Math.max(0, (progress.value - 0.8) * 5) }));
  const pad = big ? 10 : 3;
  const dotR = big ? 5 : 3.5;
  const lineW = strokeWidth ?? (big ? 2 : 1.5);
  const web = Platform.OS === "web";
  const path = useMemo(() => (!web && values.length >= 2 ? linePath(values, width, height, pad) : null), [web, values, width, height, pad]);
  const area = useMemo(() => (!web && washed && values.length >= 2 ? areaPath(values, width, height, pad) : null), [web, washed, values, width, height, pad]);
  const s = useMemo(() => scale(values, width, height, pad), [values, width, height, pad]);
  const point = useMemo(() => (i: number) => dotAt(values, s, width, i, dotR + 4), [s, values, width, dotR]);
  if (values.length < 2) return <View style={{ width, height }} />;
  const shown = markers.filter((m) => m.index >= 0 && m.index < values.length);
  return (
    <View style={{ width, height }} pointerEvents="none">
      {web ? (
        <WebLine
          values={values}
          width={width}
          height={height}
          pad={pad}
          stroke={stroke}
          strokeWidth={lineW}
          wash={washed}
          drawIn={animate}
          dots={shown.map((m) => ({ ...point(m.index), r: dotR, color: m.kind === "buy" ? colors.buy : colors.sell }))}
        />
      ) : path ? (
        <Canvas style={{ width, height }}>
          {area ? (
            <>
              <Path path={area} opacity={progress}>
                <LinearGradient start={vec(0, pad)} end={vec(0, height)} colors={fadeColors(stroke, dark ? 0.26 : 0.18)} positions={FADE_AT} />
              </Path>
              <Path path={path} style="stroke" strokeWidth={6} strokeJoin="round" color={stroke} opacity={dark ? 0.3 : 0.12} end={progress}>
                <BlurMask blur={8} style="normal" />
              </Path>
            </>
          ) : null}
          <Path path={path} style="stroke" strokeWidth={lineW} strokeJoin="round" strokeCap="round" color={stroke} end={progress} />
          <Group opacity={lateOpacity}>
            {shown.map((m, i) => {
              const d = point(m.index);
              return <TradeDot key={i} cx={d.x} cy={d.y} r={dotR} kind={m.kind} />;
            })}
          </Group>
        </Canvas>
      ) : null}
      {big ? (
        <Animated.View style={[StyleSheet.absoluteFill, captionStyle]} pointerEvents="none">
          <CaptionLayer
            captions={captions.filter((c) => c.index >= 0 && c.index < values.length)}
            point={point}
            width={width}
            height={height}
            visible
            edge={captionInset}
          />
        </Animated.View>
      ) : null}
    </View>
  );
}

/** How close (in points) the finger must be to a trade dot to land on it. */
const SNAP = 14;
/** Width of the date label that rides the crosshair while scrubbing. */
const SCRUB_W = 108;
const SCRUB_H = 24;
/** Width of the label over a two-finger span ("Nov 3, 2025 – Nov 12, 2025"). */
const SPAN_W = 212;
/** The line stops this far short of the right edge, so the latest price's dot and its ring have room. */
const END_ROOM = 16;

/** What the canvas draws: two lines cut at the same places, and the colours to go between. */
interface Geometry {
  ps: number[];
  from: number[];
  to: number[];
  /** This morph runs while the clock goes from `k - 1` to `k`. */
  k: number;
  /** Where the line ends, and the full width the fade runs on to. */
  width: number;
  full: number;
  height: number;
  c0: [number, number, number];
  c1: [number, number, number];
}

function morphAt(clock: number, k: number) {
  "worklet";
  return Math.max(0, Math.min(1, clock - k + 1));
}

/**
 * The big chart on the company page: one thin line, edge to edge, with its
 * colour fading away beneath it. It draws itself in from the left the first
 * time it has prices; after that a new range bends the old line into the new
 * one (`src/lib/chartMorph.ts`), and the trade dots and captions return as it
 * settles. A dotted rule marks where the period opened. The latest price is
 * a dot at the end of the line: still, or sending out a ring while `live`.
 * With Reduce Motion everything lands at once and the dot is still.
 *
 * Drag a finger across it to read any day's close: a crosshair follows with a
 * date label and a tick under the finger, and `onScrub` reports the index (or
 * null when released). Captions hide while scrubbing. `interactive={false}`
 * makes it a still illustration, without the end dot.
 *
 * A second finger measures: the stretch between the two fingers is shaded in
 * the colour of its direction, each end has its own crosshair and dot, one
 * label carries both dates, and `onSpan` reports the two indexes (earlier
 * first). Either finger is drawn to an insider trade like the first. Lifting
 * one finger goes back to reading a single day with the other. On the web,
 * holding Shift while dragging measures from where the drag began.
 *
 * Screen readers get an adjustable: swiping up or down steps through the
 * days, and `valueLabel` says what is under the cursor.
 *
 * `averages` (the 1Y and 2Y views) adds the 50-day and 200-day moving
 * averages as two faint lines under the price, on its scale and drawn only
 * where they are defined: the 50-day solid in the secondary grey, the 200-day
 * dashed in the muted grey, never green or red (those mean insiders' money).
 * They belong to the range, like the trade dots: they leave as a new range
 * bends in and return as it settles. Their paths are built once per range,
 * never per frame of a finger on the chart.
 */
export function PriceChart({
  values,
  height = 220,
  markers = [],
  captions = [],
  onScrub,
  scrubLabel,
  onSpan,
  spanLabel,
  valueLabel,
  captionInset = 24,
  live = false,
  interactive = true,
  averages = null,
}: {
  values: number[];
  height?: number;
  markers?: ChartMarker[];
  captions?: ChartCaption[];
  onScrub?: (index: number | null) => void;
  /** Text for the label above the crosshair (the day under the finger). */
  scrubLabel?: (index: number) => string;
  /** Two fingers on the chart: the earlier and later index between them, or null when it ends. */
  onSpan?: (span: { from: number; to: number } | null) => void;
  /** Text for the label over a two-finger span (both days). */
  spanLabel?: (from: number, to: number) => string;
  /** What a screen reader says for the day under the cursor ("Nov 3, $41.20"). */
  valueLabel?: (index: number) => string;
  /** How far captions stay from the left and right edges (the page gutter). */
  captionInset?: number;
  /** The market is trading and this is today's price: the end dot sends out a ring. */
  live?: boolean;
  interactive?: boolean;
  /** The 50-day and 200-day averages on the same days as `values` (null where not defined). */
  averages?: { fast: (number | null)[]; slow: (number | null)[] } | null;
}) {
  const [width, setWidth] = useState(0);
  const [active, setActive] = useState<number | null>(null);
  const lastIndex = useRef<number | null>(null);
  /** The two points under two fingers, in the order the fingers came down. */
  const [span, setSpan] = useState<[number, number] | null>(null);
  const lastSpan = useRef<string | null>(null);
  /** The page x of the chart's left edge, so a second finger can be placed on it. */
  const origin = useRef(0);
  /** A second finger has been down during this touch: from then on fingers are read from the touch list. */
  const multi = useRef(false);
  /** Web: where a Shift-drag began. */
  const shiftAnchor = useRef<number | null>(null);
  const reduceMotion = useReducedMotion();
  /** The first drawing: the line's end runs from 0 to 1. */
  const progress = useSharedValue(reduceMotion ? 1 : 0);
  /** Counts range changes: morph `k` plays while this goes from `k - 1` to `k`. */
  const clock = useSharedValue(0);
  const geom = useSharedValue<Geometry | null>(null);
  const pulse = useSharedValue(0);
  const stroke = trendColor(values);
  const pad = 26;
  const dark = getScheme() === "dark";

  /** The width the line is drawn across. */
  const plotW = interactive ? Math.max(0, width - END_ROOM) : width;

  const target = useMemo(() => (width > 0 && values.length >= 2 ? polyline(values, height, pad) : null), [values, width, height]);
  /** What is on screen now, kept on the JS side so the next change knows where to start. */
  const drawn0 = useRef<{ pair: MorphPair; k: number; values: number[]; color: [number, number, number] } | null>(null);

  useEffect(() => {
    if (!target) return;
    const color = rgb(stroke);
    const before = drawn0.current;
    if (!before) {
      const pair = morphPair(target, target);
      drawn0.current = { pair, k: 1, values, color };
      geom.value = { ...pair, k: 1, width: plotW, full: width, height, c0: color, c1: color };
      clock.value = 1;
      progress.value = reduceMotion ? 1 : withTiming(1, { duration: motion.chart, easing: Easing.out(Easing.exp) });
      return;
    }
    // Start from the line as it is drawn this instant, also when a morph is still running.
    const now = blend(before.pair, morphAt(clock.value, before.k));
    const pair = morphPair(now, target);
    const k = before.k + 1;
    const resized = before.values === values;
    drawn0.current = { pair, k, values, color };
    cancelAnimation(clock);
    geom.value = { ...pair, k, width: plotW, full: width, height, c0: before.color, c1: color };
    if (reduceMotion || resized) {
      clock.value = k;
    } else {
      clock.value = k - 1;
      clock.value = withTiming(k, { duration: motion.morph, easing: Easing.inOut(Easing.cubic) });
    }
    progress.value = 1;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [target, width, plotW, stroke, reduceMotion]);

  useEffect(() => {
    if (!live || reduceMotion) {
      pulse.value = 0;
      return;
    }
    pulse.value = withRepeat(withTiming(1, { duration: 1800, easing: Easing.out(Easing.quad) }), -1, false);
    return () => cancelAnimation(pulse);
  }, [live, reduceMotion, pulse]);

  const line = useDerivedValue(() => {
    const g = geom.value;
    const b = Skia.PathBuilder.Make();
    if (!g) return b.detach();
    const t = morphAt(clock.value, g.k);
    for (let i = 0; i < g.ps.length; i++) {
      const x = g.ps[i] * g.width;
      const y = g.from[i] + (g.to[i] - g.from[i]) * t;
      if (i === 0) b.moveTo(x, y);
      else b.lineTo(x, y);
    }
    return b.detach();
  });
  const area = useDerivedValue(() => {
    const g = geom.value;
    const b = Skia.PathBuilder.Make();
    if (!g) return b.detach();
    const t = morphAt(clock.value, g.k);
    b.moveTo(0, g.height);
    let y = g.height;
    for (let i = 0; i < g.ps.length; i++) {
      y = g.from[i] + (g.to[i] - g.from[i]) * t;
      b.lineTo(g.ps[i] * g.width, y);
    }
    // Past the latest price the fade carries on level to the edge of the screen.
    b.lineTo(g.full, y);
    b.lineTo(g.full, g.height);
    b.close();
    return b.detach();
  });
  /** The latest price's dot sits on the end of the line. */
  const endX = useDerivedValue(() => geom.value?.width ?? 0);
  const endY = useDerivedValue(() => {
    const g = geom.value;
    if (!g || g.ps.length === 0) return 0;
    const i = g.ps.length - 1;
    return g.from[i] + (g.to[i] - g.from[i]) * morphAt(clock.value, g.k);
  });
  const openY = useDerivedValue(() => {
    const g = geom.value;
    return g ? g.from[0] + (g.to[0] - g.from[0]) * morphAt(clock.value, g.k) : 0;
  });
  const ruleStart = useDerivedValue(() => vec(0, openY.value));
  const ruleEnd = useDerivedValue(() => vec(geom.value?.full ?? 0, openY.value));
  /** Red to green (or back) as the line bends, as plain [r, g, b, a]. */
  const lineColor = useDerivedValue(() => {
    const g = geom.value;
    if (!g) return [0, 0, 0, 0];
    const t = morphAt(clock.value, g.k);
    return [g.c0[0] + (g.c1[0] - g.c0[0]) * t, g.c0[1] + (g.c1[1] - g.c0[1]) * t, g.c0[2] + (g.c1[2] - g.c0[2]) * t, 1];
  });
  const fadeTop = dark ? 0.3 : 0.22;
  const fadeStops = useDerivedValue(() => {
    const c = lineColor.value;
    return FADE_STOPS.map((stop) => [c[0], c[1], c[2], stop.alpha * fadeTop]);
  });

  const ruleOpacity = useDerivedValue(() => progress.value);
  /** Dots and captions belong to the new range: they leave as it starts to bend and return as it settles. */
  const settle = useDerivedValue(() => {
    const g = geom.value;
    const t = g ? morphAt(clock.value, g.k) : 0;
    return Math.max(0, (progress.value - 0.75) * 4) * Math.max(0, (t - 0.7) / 0.3);
  });
  const endOpacity = useDerivedValue(() => Math.max(0, (progress.value - 0.75) * 4));
  const haloRadius = useDerivedValue(() => 4 + pulse.value * 10);
  const haloOpacity = useDerivedValue(() => 0.45 * (1 - pulse.value));
  const captionStyle = useAnimatedStyle(() => ({ opacity: settle.value }));

  /** The finger is magnetic to insider trades: within a thumb's width it lands on the trade, with a firmer tap. */
  const markerIndexes = useMemo(() => markers.map((m) => m.index), [markers]);
  const pick = (x: number) => {
    if (values.length < 2 || plotW <= 0) return;
    const { index: i, snapped: onTrade } = snapIndex(x, plotW, values.length, markerIndexes, SNAP);
    if (i !== lastIndex.current) {
      lastIndex.current = i;
      setActive(i);
      onScrub?.(i);
      if (onTrade) tap();
      else tick();
    }
  };
  /** Two fingers: each is read (and drawn to a trade) like the first, and the stretch between them is the reading. */
  const pickSpan = (x1: number, x2: number) => {
    if (values.length < 2 || plotW <= 0) return;
    const a = snapIndex(x1, plotW, values.length, markerIndexes, SNAP);
    const b = snapIndex(x2, plotW, values.length, markerIndexes, SNAP);
    const key = `${a.index}:${b.index}`;
    if (key === lastSpan.current) return;
    const before = lastSpan.current?.split(":").map(Number);
    lastSpan.current = key;
    setSpan([a.index, b.index]);
    onSpan?.({ from: Math.min(a.index, b.index), to: Math.max(a.index, b.index) });
    // A firmer tap when a finger has just arrived on a trade.
    const arrived = (a.snapped && before?.[0] !== a.index) || (b.snapped && before?.[1] !== b.index);
    if (arrived) tap();
    else tick();
  };
  const endSpan = () => {
    if (lastSpan.current === null) return;
    lastSpan.current = null;
    setSpan(null);
    onSpan?.(null);
  };
  const release = () => {
    multi.current = false;
    shiftAnchor.current = null;
    endSpan();
    lastIndex.current = null;
    setActive(null);
    onScrub?.(null);
  };
  type Touch = { nativeEvent: { locationX: number; pageX: number; shiftKey?: boolean; touches?: readonly { pageX: number }[] } };
  /** Reads whatever fingers are down: two measure a span, one reads a day. */
  const read = (e: Touch) => {
    const touches = e.nativeEvent.touches ?? [];
    if (touches.length >= 2) {
      multi.current = true;
      pickSpan(touches[0].pageX - origin.current, touches[1].pageX - origin.current);
      return;
    }
    if (shiftAnchor.current !== null) {
      pickSpan(shiftAnchor.current, e.nativeEvent.locationX);
      return;
    }
    // Back to one finger: forget the day read before the span, so the remaining finger is read afresh.
    if (lastSpan.current !== null) {
      endSpan();
      lastIndex.current = null;
    }
    // Once a second finger has been down, the event's own position may be the finger that left.
    pick(multi.current && touches.length === 1 ? touches[0].pageX - origin.current : e.nativeEvent.locationX);
  };
  const grant = (e: Touch) => {
    origin.current = e.nativeEvent.pageX - e.nativeEvent.locationX;
    multi.current = false;
    shiftAnchor.current = Platform.OS === "web" && e.nativeEvent.shiftKey ? e.nativeEvent.locationX : null;
    read(e);
  };

  /** Screen readers step through the days: swipe up for a later day, down for an earlier one. */
  const stepBy = (direction: 1 | -1) => {
    if (values.length < 2) return;
    const last = values.length - 1;
    const step = Math.max(1, Math.round(last / 24));
    const next = Math.max(0, Math.min(last, (lastIndex.current ?? last) + direction * step));
    lastIndex.current = next;
    setActive(next);
    onScrub?.(next);
  };

  const s = useMemo(() => (plotW > 0 && values.length >= 2 ? scale(values, plotW, height, pad) : null), [values, plotW, height]);
  /** The averages as paths on the price's scale, broken where a value is missing. */
  const averagePaths = useMemo(() => {
    if (!averages || !s) return null;
    const path = (series: (number | null)[]) => {
      const b = Skia.PathBuilder.Make();
      let open = false;
      let any = false;
      const n = Math.min(series.length, values.length);
      for (let i = 0; i < n; i++) {
        const v = series[i];
        if (v === null || !Number.isFinite(v)) {
          open = false;
          continue;
        }
        if (open) b.lineTo(s.x(i), s.y(v));
        else b.moveTo(s.x(i), s.y(v));
        open = true;
        any = true;
      }
      return any ? b.detach() : null;
    };
    return { fast: path(averages.fast), slow: path(averages.slow) };
  }, [averages, s, values.length]);
  const point = useMemo(() => (i: number) => (s ? dotAt(values, s, plotW, i, 9) : { x: 0, y: 0 }), [s, values, plotW]);
  const shownCaptions = useMemo(() => captions.filter((c) => c.index >= 0 && c.index < values.length), [captions, values.length]);
  const dotIndexes = useMemo(() => markers.map((m) => m.index).filter((i) => i >= 0 && i < values.length), [markers, values.length]);
  // Captioned trades are drawn last, so their dots sit on top of a cluster.
  const drawn = useMemo(() => {
    const captioned = new Set(shownCaptions.map((c) => c.index));
    return markers
      .filter((m) => m.index >= 0 && m.index < values.length)
      .sort((a, b) => Number(captioned.has(a.index)) - Number(captioned.has(b.index)));
  }, [markers, shownCaptions, values.length]);
  const activeKind = active !== null ? markers.find((m) => m.index === active)?.kind : undefined;
  // A scrubbed index can outlive its range for a frame when the range changes under the finger.
  const at = active !== null && active < values.length ? active : null;
  // The span's two ends, earlier first; it takes over from the single crosshair while two fingers are down.
  const sp = span && span[0] < values.length && span[1] < values.length ? ([Math.min(span[0], span[1]), Math.max(span[0], span[1])] as const) : null;
  const spanColor = sp && values[sp[1]] < values[sp[0]] ? colors.sell : colors.buy;
  const kindAt = (i: number) => markers.find((m) => m.index === i)?.kind;
  const responder = interactive
    ? {
        onStartShouldSetResponder: () => true,
        onMoveShouldSetResponder: () => true,
        onResponderTerminationRequest: () => false,
        onResponderGrant: grant,
        // A second finger coming down, and one of two lifting, arrive as start and end.
        onResponderStart: read,
        onResponderMove: read,
        onResponderEnd: read,
        onResponderRelease: release,
        onResponderTerminate: release,
      }
    : null;
  const cursorText = at !== null ? (valueLabel ?? scrubLabel)?.(at) : undefined;
  return (
    <View accessible
      style={[styles.chart, { height }]}
      onLayout={(e: LayoutChangeEvent) => setWidth(e.nativeEvent.layout.width)}
      {...responder}
      pointerEvents={interactive ? "auto" : "none"}
      accessibilityRole={interactive ? "adjustable" : "image"}
      accessibilityLabel={[
        interactive ? "Price chart. Drag to read a day's close. Two fingers measure between two days." : "Price chart.",
        averagePaths ? "Faint lines show the 50-day and 200-day moving averages." : "",
        ...shownCaptions.map((c) => c.label),
      ].filter(Boolean).join(" ")}
      accessibilityHint={interactive ? "Swipe up or down to move through the days" : undefined}
      accessibilityValue={interactive && cursorText ? { text: cursorText } : undefined}
      accessibilityActions={
        interactive ? [{ name: "increment" }, { name: "decrement" }, { name: "activate", label: "Back to the latest price" }] : undefined
      }
      onAccessibilityAction={
        interactive
          ? (e) => {
              const action = e.nativeEvent.actionName;
              if (action === "increment") stepBy(1);
              else if (action === "decrement") stepBy(-1);
              else if (action === "activate") release();
            }
          : undefined
      }
    >
      {target && s ? (
        <Canvas style={StyleSheet.absoluteFill} pointerEvents="none">
          <Line p1={ruleStart} p2={ruleEnd} color={colors.borderStrong} strokeWidth={1.5} strokeCap="round" opacity={ruleOpacity}>
            <DashPathEffect intervals={[0.5, 6]} />
          </Line>
          {/* The fade: the line's colour from its highest point down to nothing at the bottom edge. */}
          <Path path={area} opacity={ruleOpacity}>
            <LinearGradient start={vec(0, pad)} end={vec(0, height)} colors={fadeStops} positions={FADE_AT} />
          </Path>
          {/* A soft light that hugs the underside of the line, so the fade starts at the line and not at the chart's top. */}
          <Group clip={area} opacity={ruleOpacity}>
            <Path path={line} style="stroke" strokeWidth={22} strokeJoin="round" color={lineColor} opacity={dark ? 0.2 : 0.13} end={progress}>
              <BlurMask blur={14} style="normal" />
            </Path>
          </Group>
          {averagePaths ? (
            <Group opacity={settle}>
              {averagePaths.slow ? (
                <Path path={averagePaths.slow} style="stroke" strokeWidth={1.25} strokeJoin="round" color={colors.textMuted} opacity={dark ? 0.85 : 0.75}>
                  <DashPathEffect intervals={[5, 4]} />
                </Path>
              ) : null}
              {averagePaths.fast ? <Path path={averagePaths.fast} style="stroke" strokeWidth={1.25} strokeJoin="round" color={colors.textSecondary} opacity={dark ? 0.7 : 0.6} /> : null}
            </Group>
          ) : null}
          {dark ? (
            <Path path={line} style="stroke" strokeWidth={5} strokeJoin="round" color={lineColor} opacity={0.28} end={progress}>
              <BlurMask blur={7} style="normal" />
            </Path>
          ) : null}
          <Path path={line} style="stroke" strokeWidth={2} strokeJoin="round" strokeCap="round" color={lineColor} end={progress} />
          {interactive ? (
            <Group opacity={endOpacity}>
              {live ? <Circle cx={endX} cy={endY} r={haloRadius} color={lineColor} opacity={haloOpacity} /> : null}
              <Circle cx={endX} cy={endY} r={7.5} color={lineColor} opacity={0.2} />
              <Circle cx={endX} cy={endY} r={3.5} color={lineColor} />
            </Group>
          ) : null}
          <Group opacity={settle}>
            {drawn.map((m) => {
              const d = point(m.index);
              return <TradeDot key={m.index} cx={d.x} cy={d.y} r={5} kind={m.kind} />;
            })}
          </Group>
          {sp ? (
            <>
              {/* Between the fingers: a faint band, and the fade under the line in the colour of the stretch's direction. */}
              <Rect x={s.x(sp[0])} y={spanLabel ? SCRUB_H : 0} width={s.x(sp[1]) - s.x(sp[0])} height={height - (spanLabel ? SCRUB_H : 0)} color={colors.text} opacity={dark ? 0.05 : 0.04} />
              <Group clip={rect(s.x(sp[0]), 0, s.x(sp[1]) - s.x(sp[0]), height)}>
                <Path path={area} color={spanColor} opacity={dark ? 0.2 : 0.16} />
              </Group>
              {sp.map((i, n) => {
                const kind = kindAt(i);
                const cx = s.x(i);
                const cy = s.y(values[i]);
                return (
                  <Group key={n}>
                    <Line p1={vec(cx, spanLabel ? SCRUB_H : 0)} p2={vec(cx, height)} color={colors.textFaint} strokeWidth={1} />
                    {kind ? (
                      <>
                        <Circle cx={cx} cy={cy} r={16} color={kind === "buy" ? colors.buy : colors.sell} opacity={0.22} />
                        <Circle cx={cx} cy={cy} r={9.5} color={colors.background} />
                        <Circle cx={cx} cy={cy} r={7} color={kind === "buy" ? colors.buy : colors.sell} />
                      </>
                    ) : (
                      <>
                        <Circle cx={cx} cy={cy} r={7.5} color={colors.background} />
                        <Circle cx={cx} cy={cy} r={5} color={colors.text} />
                      </>
                    )}
                  </Group>
                );
              })}
            </>
          ) : at !== null ? (
            <>
              <Line p1={vec(s.x(at), scrubLabel ? SCRUB_H : 0)} p2={vec(s.x(at), height)} color={colors.textFaint} strokeWidth={1} />
              {activeKind ? (
                <>
                  <Circle cx={s.x(at)} cy={s.y(values[at])} r={16} color={activeKind === "buy" ? colors.buy : colors.sell} opacity={0.22} />
                  <Circle cx={s.x(at)} cy={s.y(values[at])} r={9.5} color={colors.background} />
                  <Circle cx={s.x(at)} cy={s.y(values[at])} r={7} color={activeKind === "buy" ? colors.buy : colors.sell} />
                </>
              ) : (
                <>
                  <Circle cx={s.x(at)} cy={s.y(values[at])} r={7.5} color={colors.background} />
                  <Circle cx={s.x(at)} cy={s.y(values[at])} r={5} color={colors.text} />
                </>
              )}
            </>
          ) : null}
        </Canvas>
      ) : null}
      {s && sp && spanLabel ? (
        <View
          style={[styles.scrub, styles.scrubSpan, { left: Math.max(4, Math.min(width - SPAN_W - 4, (s.x(sp[0]) + s.x(sp[1])) / 2 - SPAN_W / 2)) }]}
          pointerEvents="none"
          testID="chart-span-label"
        >
          <Text style={styles.scrubText} numberOfLines={1} maxFontSizeMultiplier={1.2}>{spanLabel(sp[0], sp[1])}</Text>
        </View>
      ) : s && at !== null && scrubLabel ? (
        <View style={[styles.scrub, { left: Math.max(4, Math.min(width - SCRUB_W - 4, s.x(at) - SCRUB_W / 2)) }]} pointerEvents="none">
          <Text style={styles.scrubText} numberOfLines={1} maxFontSizeMultiplier={1.2}>{scrubLabel(at)}</Text>
        </View>
      ) : null}
      {s && shownCaptions.length ? (
        <Animated.View style={[StyleSheet.absoluteFill, captionStyle]} pointerEvents="none">
          <CaptionLayer
            captions={shownCaptions}
            point={point}
            width={width}
            height={height}
            visible={at === null && !sp}
            edge={captionInset}
            dots={dotIndexes}
          />
        </Animated.View>
      ) : null}
    </View>
  );
}

const styles = themed(() => StyleSheet.create({
  chart: { width: "100%" },
  pill: {
    position: "absolute",
    height: PILL_H,
    borderRadius: PILL_H / 2,
    paddingHorizontal: 11,
    justifyContent: "center",
    backgroundColor: colors.surfaceRaised,
  },
  measure: { opacity: 0, left: 0, top: 0 },
  pillText: { ...fonts.mono, fontSize: 11, lineHeight: 16, color: colors.text },
  leader: { position: "absolute", width: 1, backgroundColor: colors.textFaint },
  scrub: {
    position: "absolute",
    top: 0,
    width: SCRUB_W,
    height: SCRUB_H,
    borderRadius: SCRUB_H / 2,
    backgroundColor: colors.surfaceRaised,
    alignItems: "center",
    justifyContent: "center",
  },
  scrubSpan: { width: SPAN_W },
  scrubText: { ...fonts.mono, fontSize: 11, color: colors.text },
}));
