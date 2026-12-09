import { createElement, type ReactNode, useEffect, useMemo, useState } from "react";
import { Platform, StyleSheet, View } from "react-native";
import type { SharedValue } from "react-native-reanimated";
import { avatarSize } from "../../theme";
import { loadSkia, percentText, restColor, spoken, toneColor, useArrival, VIZ_CSS_EASING, VIZ_MS, type VizCommonProps, type VizTone } from "./shared";

interface RingProps extends VizCommonProps {
  /** The ring's outer diameter in points: 42 around a row's logo (the default), 56 for a lead's mark, 96 or more with a figure inside. */
  size?: number;
  /** The ring's thickness: 3 by default; 4 or 5 from about 96 points across. */
  thickness?: number;
  /** The arc's colour. Brass (`accent`) by default: a stake or a weight is a share of a whole, not money moving. */
  tone?: VizTone;
  /**
   * What sits inside the ring, centred: a logo (give it `ringInner(size)` so
   * it clears the ring, or size the ring with `ringOuter(logoSize)`) or a
   * figure in words. Nothing by default.
   */
  children?: ReactNode;
}

/**
 * The share, given one of two ways so no caller has to convert: `percent` as
 * a stake is stored (9.7 means 9.7%), or `fraction` as a weight is stored
 * (0.097 means 9.7%). Null or missing draws the empty ring: a stake the
 * filing did not state.
 */
export type ShareRingProps = RingProps &
  ({ percent: number | null | undefined; fraction?: never } | { fraction: number | null | undefined; percent?: never });

/** Clear space between the ring and what it holds. */
const INSET = 3;
const DEFAULT_THICKNESS = 3;

/** The diameter that fits inside a ring of `size`: what to give the logo at its centre. */
export function ringInner(size: number, thickness: number = DEFAULT_THICKNESS): number {
  return Math.max(0, size - 2 * (thickness + INSET));
}

/** The other way round: the size of the ring that frames a logo of `inner` points, for a logo that must keep its size (42 gives 54). */
export function ringOuter(inner: number, thickness: number = DEFAULT_THICKNESS): number {
  return inner + 2 * (thickness + INSET);
}

/** The share as a part of the whole, 0 to 1 (anything over is the whole); null when it is not known. */
export function ringShare(share: { percent?: number | null; fraction?: number | null }): number | null {
  const value = share.percent !== undefined && share.percent !== null ? share.percent / 100 : share.fraction;
  if (typeof value !== "number" || !Number.isFinite(value)) return null;
  return Math.max(0, Math.min(1, value));
}

/** The whole ring, or the stretch of it to draw (degrees, clockwise, 0 at three o'clock), or nothing. */
export type RingArc = "full" | { start: number; sweep: number } | null;

/**
 * The arc for a share: from twelve o'clock, clockwise. The arc has round
 * ends, which reach half the ring's thickness past the stroke at each end,
 * so the stroke is drawn that much shorter: what is seen spans exactly the
 * share. A share too small for that is the smallest mark there is, one dot
 * at twelve o'clock.
 */
export function ringArc(share: number | null, size: number, thickness: number): RingArc {
  if (share === null || share <= 0) return null;
  if (share >= 0.9995) return "full";
  const radius = (size - thickness) / 2;
  if (radius <= 0) return null;
  const cap = (thickness / 2 / radius) * (180 / Math.PI);
  return { start: -90 + cap, sweep: Math.max(SMALLEST_SWEEP, share * 360 - 2 * cap) };
}

/** Half a degree: short enough to read as a dot under its round ends, long enough that Skia still strokes it (it drops an arc it takes for a point). */
const SMALLEST_SWEEP = 0.5;

interface Art {
  size: number;
  thickness: number;
  arc: RingArc;
  color: string;
  rest: string;
  moving: boolean;
  delay: number;
  progress: SharedValue<number>;
}

/**
 * Just short of all the way round, so a full ring is still an arc that starts
 * at the top (and can draw itself from there). Its two round ends overlap
 * where they meet, so the ring closes without a seam.
 */
const ALL_ROUND = 359.99;

function SkiaRing({ S, size, thickness, arc, color, rest, moving, progress }: Art & { S: NonNullable<ReturnType<typeof loadSkia>> }) {
  const { Canvas, Circle, Path, Skia } = S;
  const c = size / 2;
  const r = (size - thickness) / 2;
  const path = useMemo(() => {
    if (!arc) return null;
    const box = { x: c - r, y: c - r, width: r * 2, height: r * 2 };
    return Skia.PathBuilder.Make().addArc(box, arc === "full" ? -90 : arc.start, arc === "full" ? ALL_ROUND : arc.sweep).detach();
  }, [Skia, arc, c, r]);
  return (
    <Canvas style={StyleSheet.absoluteFill} pointerEvents="none">
      <Circle cx={c} cy={c} r={r} style="stroke" strokeWidth={thickness} color={rest} />
      {path ? <Path path={path} style="stroke" strokeWidth={thickness} strokeCap="round" color={color} end={moving ? progress : 1} /> : null}
    </Canvas>
  );
}

/** A point on the ring's centre line, for the browser's arc. */
function at(c: number, r: number, degrees: number): string {
  const a = (degrees * Math.PI) / 180;
  return `${(c + r * Math.cos(a)).toFixed(3)} ${(c + r * Math.sin(a)).toFixed(3)}`;
}

/**
 * The same ring drawn by the browser (web only). A page allows only a few
 * WebGL canvases and a list holds a ring a row, so on the web the ring is
 * two SVG strokes, and it draws itself with a CSS transition.
 */
function SvgRing({ size, thickness, arc, color, rest, moving, delay }: Art) {
  const [drawn, setDrawn] = useState(!moving);
  useEffect(() => {
    if (drawn) return;
    const frame = requestAnimationFrame(() => setDrawn(true));
    return () => cancelAnimationFrame(frame);
  }, [drawn]);
  const c = size / 2;
  const r = (size - thickness) / 2;
  const start = arc === "full" ? -90 : arc ? arc.start : 0;
  const sweep = arc === "full" ? ALL_ROUND : arc ? arc.sweep : 0;
  return createElement(
    "svg",
    { width: size, height: size, viewBox: `0 0 ${size} ${size}`, "aria-hidden": true, style: { position: "absolute", left: 0, top: 0, display: "block", pointerEvents: "none" } },
    createElement("circle", { cx: c, cy: c, r, fill: "none", stroke: rest, strokeWidth: thickness }),
    arc
      ? createElement("path", {
          d: `M ${at(c, r, start)} A ${r} ${r} 0 ${sweep > 180 ? 1 : 0} 1 ${at(c, r, start + sweep)}`,
          fill: "none",
          stroke: color,
          strokeWidth: thickness,
          strokeLinecap: "round",
          // The path counts as one unit long: a dash of one is all of it, and sliding the dash on draws the arc from its start.
          pathLength: 1,
          strokeDasharray: "1 2",
          strokeDashoffset: drawn ? 0 : 1,
          style: moving ? { transition: `stroke-dashoffset ${VIZ_MS}ms ${VIZ_CSS_EASING} ${Math.max(0, delay)}ms` } : undefined,
        })
      : null,
  );
}

/**
 * A percentage as an arc on a ring, from twelve o'clock clockwise, over the
 * faint rest of the whole: a 5% stake is a short arc at the top, half the
 * company is half the ring. Optional content sits in the middle (a logo, a
 * figure).
 *
 * Use it for a share of one whole: a stake in a company (the Stakes hero
 * and rows, the stake page), a holding's weight in a fund. Not for a score,
 * a progress or a rating, and not to compare rows with each other (that is
 * `MagnitudeBar`).
 *
 * Nothing known draws the empty ring; zero the empty ring too; anything
 * above zero at least a dot; 100% or more the whole ring. The arc draws
 * itself once (still with Reduce Motion). On a phone Skia draws it; in a
 * browser it is SVG. A screen reader hears the percentage ("9.7%"): pass
 * `accessibilityLabel` to say what it is a share of, or `decorative` where
 * the row or sentence around it already says so.
 */
export function ShareRing({
  size = avatarSize,
  thickness = DEFAULT_THICKNESS,
  tone = "accent",
  children,
  accessibilityLabel,
  decorative,
  animate = true,
  delay = 0,
  style,
  testID,
  ...value
}: ShareRingProps) {
  const { progress, moving } = useArrival(animate, delay);
  const share = ringShare(value);
  const arc = useMemo(() => ringArc(share, size, thickness), [share, size, thickness]);
  const art: Art = { size, thickness, arc, color: toneColor(tone), rest: restColor(), moving, delay, progress };
  const S = Platform.OS === "web" ? null : loadSkia();
  return (
    <View
      style={[styles.root, { width: size, height: size }, style]}
      {...spoken(accessibilityLabel ?? (share === null ? null : percentText(share * 100)), decorative)}
      testID={testID}
    >
      {Platform.OS === "web" ? (
        <SvgRing {...art} />
      ) : S ? (
        <SkiaRing S={S} {...art} />
      ) : (
        // Without Skia (a unit test): the ring's room and its faint whole, no arc.
        <View style={[StyleSheet.absoluteFill, { borderRadius: size / 2, borderWidth: thickness, borderColor: art.rest }]} testID="share-ring-plain" />
      )}
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { alignItems: "center", justifyContent: "center" },
});
