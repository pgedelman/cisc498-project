import { Canvas, Path, Skia } from "@shopify/react-native-skia";
import { useMemo } from "react";
import { Platform, StyleSheet, View } from "react-native";
import { colors } from "../theme";

export interface MiniSlice {
  /** Share of the whole, 0 to 1. */
  weight: number;
  color: string;
}

/** Degrees left empty between two slices, so neighbours read as two. */
const GAP = 5;

/**
 * A small ring that frames a logo: a fund's largest positions as slices from
 * the top, clockwise, and the rest of the portfolio as the faint remainder.
 * The same colours as the fund page's donut (brass for the largest), so the
 * glyph is a thumbnail of it. Decoration with a meaning: whatever uses it
 * says the same in words beside it, and screen readers skip it.
 */
export function MiniDonut({ size, thickness = 3, slices, children }: { size: number; thickness?: number; slices: MiniSlice[]; children?: React.ReactNode }) {
  const parts = useMemo(() => {
    const shown = slices.filter((s) => s.weight > 0);
    const used = Math.min(1, shown.reduce((sum, s) => sum + s.weight, 0));
    const out: { from: number; sweep: number; color: string }[] = [];
    let at = 0;
    for (const s of shown) {
      const sweep = Math.max(0, s.weight * 360 - GAP);
      out.push({ from: at, sweep, color: s.color });
      at += s.weight * 360;
    }
    if (used < 1) out.push({ from: at, sweep: Math.max(0, (1 - used) * 360 - GAP), color: colors.holdingRest });
    return out;
  }, [slices]);

  const ring =
    Platform.OS === "web" ? (
      <View
        style={[
          StyleSheet.absoluteFill,
          {
            borderRadius: size / 2,
            backgroundImage: `conic-gradient(${parts
              .flatMap((p) => [`${p.color} ${p.from}deg ${p.from + p.sweep}deg`, `transparent ${p.from + p.sweep}deg ${p.from + p.sweep + GAP}deg`])
              .join(", ")})`,
            maskImage: `radial-gradient(circle, transparent ${size / 2 - thickness}px, black ${size / 2 - thickness + 0.5}px)`,
            WebkitMaskImage: `radial-gradient(circle, transparent ${size / 2 - thickness}px, black ${size / 2 - thickness + 0.5}px)`,
          } as object,
        ]}
      />
    ) : (
      <Canvas style={StyleSheet.absoluteFill}>
        {parts.map((p, i) => {
          const r = size / 2 - thickness / 2;
          const path = Skia.PathBuilder.Make().addArc({ x: size / 2 - r, y: size / 2 - r, width: r * 2, height: r * 2 }, p.from - 90, p.sweep).detach();
          return <Path key={i} path={path} style="stroke" strokeWidth={thickness} color={p.color} />;
        })}
      </Canvas>
    );

  return (
    <View style={{ width: size, height: size, alignItems: "center", justifyContent: "center" }} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      {ring}
      {children}
    </View>
  );
}
