/**
 * Price charts drawn with Skia: a small sparkline for list rows and cards, and
 * the large company chart with a finger-scrub crosshair and dots where
 * insiders bought (green) or sold (red).
 */

import { Canvas, Circle, Line, LinearGradient, Path, Rect, Skia, vec } from "@shopify/react-native-skia";
import * as Haptics from "expo-haptics";
import { useMemo, useRef, useState } from "react";
import { type LayoutChangeEvent, Platform, StyleSheet, View } from "react-native";
import { colors } from "../theme";

/**
 * A soft wash of one colour fading into the page, behind a screen's top. The
 * company page uses the ticker's monogram colour so every company gets its own
 * tint without analysing the logo.
 */
export function HeroBackdrop({ color, height = 280 }: { color: string; height?: number }) {
  return (
    <Canvas style={{ position: "absolute", top: 0, left: 0, right: 0, height }} pointerEvents="none">
      <Rect x={0} y={0} width={4000} height={height}>
        <LinearGradient start={vec(0, 0)} end={vec(0, height)} colors={[`${color}66`, `${color}00`]} />
      </Rect>
    </Canvas>
  );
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

/** A small trend line; `markers` adds dots (e.g. the day an insider bought). */
export function Sparkline({
  values,
  width,
  height,
  color,
  markers = [],
  fill = false,
}: {
  values: number[];
  width: number;
  height: number;
  color?: string;
  markers?: ChartMarker[];
  fill?: boolean;
}) {
  const stroke = color ?? trendColor(values);
  const paths = useMemo(
    () => (values.length >= 2 ? { line: linePath(values, width, height, 3), area: areaPath(values, width, height, 3) } : null),
    [values, width, height],
  );
  if (!paths) return <View style={{ width, height }} />;
  const { x, y } = scale(values, width, height, 3);
  return (
    <Canvas style={{ width, height }} pointerEvents="none">
      {fill ? (
        <Path path={paths.area}>
          <LinearGradient start={vec(0, 0)} end={vec(0, height)} colors={[`${stroke}40`, `${stroke}00`]} />
        </Path>
      ) : null}
      <Path path={paths.line} style="stroke" strokeWidth={1.6} strokeJoin="round" strokeCap="round" color={stroke} />
      {markers.filter((m) => m.index >= 0 && m.index < values.length).map((m, i) => (
        <Circle
          key={i}
          cx={x(m.index)}
          cy={y(values[m.index])}
          r={3.5}
          color={m.kind === "buy" ? colors.buy : colors.sell}
        />
      ))}
    </Canvas>
  );
}

/**
 * The big chart on the company page. Drag a finger across it to read any day's
 * close (`onScrub` reports the index, or null when released).
 */
export function PriceChart({
  values,
  height = 220,
  markers = [],
  onScrub,
}: {
  values: number[];
  height?: number;
  markers?: ChartMarker[];
  onScrub?: (index: number | null) => void;
}) {
  const [width, setWidth] = useState(0);
  const [active, setActive] = useState<number | null>(null);
  const lastIndex = useRef<number | null>(null);
  const stroke = trendColor(values);
  const paths = useMemo(
    () => (width > 0 && values.length >= 2
      ? { line: linePath(values, width, height, 12), area: areaPath(values, width, height, 12) }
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

  const s = width > 0 && values.length >= 2 ? scale(values, width, height, 12) : null;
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
      accessibilityLabel="Price chart. Drag to read a day's close."
    >
      {paths && s ? (
        <Canvas style={StyleSheet.absoluteFill} pointerEvents="none">
          <Path path={paths.area}>
            <LinearGradient start={vec(0, 0)} end={vec(0, height)} colors={[`${stroke}33`, `${stroke}00`]} />
          </Path>
          <Path path={paths.line} style="stroke" strokeWidth={2} strokeJoin="round" strokeCap="round" color={stroke} />
          {markers.filter((m) => m.index >= 0 && m.index < values.length).map((m, i) => (
            <Circle
              key={i}
              cx={s.x(m.index)}
              cy={s.y(values[m.index])}
              r={5}
              color={m.kind === "buy" ? colors.buy : colors.sell}
            />
          ))}
          {active !== null ? (
            <>
              <Line p1={vec(s.x(active), 0)} p2={vec(s.x(active), height)} color={colors.textFaint} strokeWidth={1} />
              <Circle cx={s.x(active)} cy={s.y(values[active])} r={5} color={colors.text} />
            </>
          ) : null}
        </Canvas>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  chart: { width: "100%" },
});
