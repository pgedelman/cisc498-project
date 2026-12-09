/**
 * Two soft fills of colour fading to nothing, for the few places the app
 * draws light instead of a surface: the glow behind the top of Today and the
 * one pass of brass across a notable row. On a phone Skia draws them; in a
 * browser the page does (a page allows only a few WebGL canvases, and lists
 * hold many rows).
 */

import { Canvas, Group, LinearGradient, RadialGradient, Rect, vec } from "@shopify/react-native-skia";
import { Platform, StyleSheet, View } from "react-native";

/**
 * An elliptical light centred at (`width / 2`, `centerY`), `radiusX` wide and
 * `radiusY` tall, running through `colors` at `positions` (0 at the centre,
 * 1 at the rim). Fills its parent.
 */
export function RadialFill({ width, centerY, radiusX, radiusY, colors, positions }: { width: number; centerY: number; radiusX: number; radiusY: number; colors: string[]; positions: number[] }) {
  if (Platform.OS === "web") {
    const stops = colors.map((c, i) => `${c} ${positions[i] * 100}%`).join(", ");
    return <View style={[StyleSheet.absoluteFill, { backgroundImage: `radial-gradient(ellipse ${radiusX}px ${radiusY}px at 50% ${centerY}px, ${stops})` } as object]} />;
  }
  if (!(width > 0)) return null;
  return (
    <Canvas style={StyleSheet.absoluteFill}>
      {/* A round light, flattened into an ellipse around its centre. */}
      <Group transform={[{ translateY: centerY }, { scaleY: radiusY / radiusX }, { translateY: -centerY }]}>
        <Rect x={0} y={centerY - radiusX} width={width} height={radiusX * 2}>
          <RadialGradient c={vec(width / 2, centerY)} r={radiusX} colors={colors} positions={positions} />
        </Rect>
      </Group>
    </Canvas>
  );
}

/** A band `width` wide whose colour runs through `colors` from its left edge to its right. Fills its parent. */
export function BandFill({ width, colors }: { width: number; colors: string[] }) {
  if (Platform.OS === "web") {
    return <View style={[StyleSheet.absoluteFill, { backgroundImage: `linear-gradient(90deg, ${colors.join(", ")})` } as object]} />;
  }
  return (
    <Canvas style={StyleSheet.absoluteFill}>
      <Rect x={0} y={0} width={width} height={600}>
        <LinearGradient start={vec(0, 0)} end={vec(width, 0)} colors={colors} />
      </Rect>
    </Canvas>
  );
}
