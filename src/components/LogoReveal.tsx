/**
 * The Keyhole P arriving, drawn with Skia: the welcome's opening.
 *
 * 1. The outline of the P draws itself, then fills with ink.
 * 2. A pulse (a heartbeat on a level line, the app's green) crosses the
 *    screen. It passes behind the P and shows through the keyhole.
 * 3. As it crosses the keyhole the green dot lights, lets go of one ring,
 *    and light blooms out behind the mark and settles to a faint glow.
 *
 * Everything is derived on the UI thread from one clock (`progress`, 0 to
 * 1), which the screen also uses to bring in the name and the buttons, so
 * the whole opening is one movement. At `progress` 1 it is the finished
 * logo: that is what Reduce Motion shows from the start. `idle` (0 to 1,
 * repeating) lets the dot send out a quiet ring afterwards.
 *
 * Proportions are the logo's own, on its 420 by 557 grid (see `KeyholeMark`).
 */

import { Canvas, Circle, Group, Path, RadialGradient, Skia, vec } from "@shopify/react-native-skia";
import { useMemo } from "react";
import { type SharedValue, useDerivedValue } from "react-native-reanimated";
import { alphaHex } from "../lib/chartMorph";
import { colors, getScheme, logoGreen } from "../theme";

/** Height of the mark, and the room around it for the bloom. */
export const LOGO_MARK = 156;
const ROOM = 88;
export const LOGO_REVEAL_HEIGHT = LOGO_MARK + ROOM * 2;
/** How long the opening runs. */
export const LOGO_REVEAL_MS = 2600;

const P_OUTLINE =
  "M18 0 H223.5 A196.5 196.5 0 0 1 420 196.5 A196.5 196.5 0 0 1 223.5 393 H186 V539 A18 18 0 0 1 168 557 H18 A18 18 0 0 1 0 539 V18 A18 18 0 0 1 18 0 Z";
const SLOT = "M189 178 L265 178 L290.5 324 L163.5 324 Z";
const HOLE = { cx: 227, cy: 142, r: 66, dot: 41 };

function span(t: number, from: number, to: number) {
  "worklet";
  return Math.max(0, Math.min(1, (t - from) / (to - from)));
}
function easeOut(x: number) {
  "worklet";
  return 1 - Math.pow(1 - x, 3);
}
function easeInOut(x: number) {
  "worklet";
  return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
}

/** When each part of the opening happens, as fractions of the clock. The screen reads the last three. */
export const LOGO_BEATS = {
  outline: [0, 0.34],
  fill: [0.26, 0.42],
  pulse: [0.4, 0.76],
  dot: [0.55, 0.68],
  bloom: [0.56, 0.96],
  name: [0.68, 0.9],
  line: [0.76, 0.96],
  actions: [0.6, 0.86],
} as const;

export function LogoReveal({ width, progress, idle }: { width: number; progress: SharedValue<number>; idle: SharedValue<number> }) {
  const dark = getScheme() === "dark";
  const u = LOGO_MARK / 557;
  const ox = (width - 420 * u) / 2;
  const oy = ROOM;
  const cx = ox + HOLE.cx * u;
  const cy = oy + HOLE.cy * u;
  const dotR = HOLE.dot * u;

  const body = useMemo(() => Skia.Path.MakeFromSVGString(P_OUTLINE), []);
  const slot = useMemo(() => Skia.Path.MakeFromSVGString(SLOT), []);
  /** The keyhole's circle on the logo's grid, for its outline. */
  const hole = useMemo(() => {
    const b = Skia.PathBuilder.Make();
    b.addCircle(HOLE.cx, HOLE.cy, HOLE.r);
    return b.detach();
  }, []);
  /** The pulse: level from the left edge, one heartbeat before the mark, level through the keyhole and on to the right edge. */
  const pulse = useMemo(() => {
    const beat = ox - 58;
    const d = [
      `M0 ${cy}`,
      `H${beat - 30}`,
      `L${beat - 20} ${cy - 8}`,
      `L${beat - 11} ${cy + 14}`,
      `L${beat} ${cy - 48}`,
      `L${beat + 12} ${cy + 32}`,
      `L${beat + 21} ${cy - 10}`,
      `L${beat + 29} ${cy}`,
      `H${width}`,
    ].join(" ");
    return Skia.Path.MakeFromSVGString(d);
  }, [ox, cy, width]);
  /** The keyhole's circle in canvas space: the pulse is drawn again inside it, over the P. */
  const window = useMemo(() => {
    const b = Skia.PathBuilder.Make();
    b.addCircle(cx, cy, HOLE.r * u);
    return b.detach();
  }, [cx, cy, u]);

  const outlineEnd = useDerivedValue(() => easeInOut(span(progress.value, LOGO_BEATS.outline[0], LOGO_BEATS.outline[1])));
  const outlineOpacity = useDerivedValue(() => 1 - span(progress.value, 0.34, 0.46));
  const fill = useDerivedValue(() => span(progress.value, LOGO_BEATS.fill[0], LOGO_BEATS.fill[1]));
  // The lit stretch of the line: its head runs ahead, its tail follows a third of the screen behind, and both run off the right edge.
  const head = useDerivedValue(() => easeInOut(span(progress.value, LOGO_BEATS.pulse[0], LOGO_BEATS.pulse[1])) * 1.36);
  const pulseEnd = useDerivedValue(() => Math.min(1, head.value));
  const pulseStart = useDerivedValue(() => Math.max(0, Math.min(1, head.value - 0.36)));
  const pulseOpacity = useDerivedValue(() => (pulseEnd.value > pulseStart.value ? 1 : 0));
  const dotScale = useDerivedValue(() => easeOut(span(progress.value, LOGO_BEATS.dot[0], LOGO_BEATS.dot[1])));
  const dotRadius = useDerivedValue(() => dotR * dotScale.value);
  // One ring as the dot lights, then a quiet one now and then while the screen is open.
  const ring = useDerivedValue(() => {
    const first = span(progress.value, 0.57, 0.84);
    return first > 0 && first < 1 ? first : progress.value >= 1 ? idle.value : 0;
  });
  const ringRadius = useDerivedValue(() => dotR + ring.value * 44);
  const ringOpacity = useDerivedValue(() => (ring.value > 0 ? 0.5 * (1 - ring.value) : 0));
  const bloomRadius = useDerivedValue(() => 26 + easeOut(span(progress.value, LOGO_BEATS.bloom[0], LOGO_BEATS.bloom[1])) * (ROOM + LOGO_MARK * 0.62));
  const peak = dark ? 0.36 : 0.26;
  const rest = dark ? 0.13 : 0.1;
  const bloomOpacity = useDerivedValue(() => {
    const b = span(progress.value, LOGO_BEATS.bloom[0], LOGO_BEATS.bloom[1]);
    // Up quickly, then down to the glow it keeps.
    const flash = Math.sin(Math.PI * Math.min(1, b * 1.15));
    return Math.max(flash * peak, easeOut(b) * rest);
  });
  const bloomColors = [`${logoGreen}${alphaHex(1)}`, `${logoGreen}${alphaHex(0.42)}`, `${logoGreen}${alphaHex(0.1)}`, `${logoGreen}00`];
  const mark = [{ translateX: ox }, { translateY: oy }, { scale: u }];

  if (!body || !slot || !pulse || !(width > 0)) return null;
  return (
    <Canvas style={{ width, height: LOGO_REVEAL_HEIGHT }}>
      {/* The light behind the mark. */}
      <Circle cx={cx} cy={cy} r={bloomRadius} opacity={bloomOpacity}>
        <RadialGradient c={vec(cx, cy)} r={bloomRadius} colors={bloomColors} positions={[0, 0.35, 0.72, 1]} />
      </Circle>
      {/* The pulse, behind the P. */}
      <Group opacity={pulseOpacity}>
        <Path path={pulse} style="stroke" strokeWidth={6} strokeJoin="round" strokeCap="round" color={logoGreen} opacity={dark ? 0.3 : 0.16} start={pulseStart} end={pulseEnd} />
        <Path path={pulse} style="stroke" strokeWidth={2.5} strokeJoin="round" strokeCap="round" color={logoGreen} start={pulseStart} end={pulseEnd} />
      </Group>
      {/* The P and its keyhole. */}
      <Group transform={mark}>
        <Path path={body} color={colors.text} opacity={fill} />
        <Circle cx={HOLE.cx} cy={HOLE.cy} r={HOLE.r} color={colors.background} opacity={fill} />
        <Path path={slot} color={colors.background} opacity={fill} />
        <Path path={body} style="stroke" strokeWidth={1.5 / u} strokeJoin="round" color={colors.text} opacity={outlineOpacity} end={outlineEnd} />
        <Path path={hole} style="stroke" strokeWidth={1.5 / u} color={colors.text} opacity={outlineOpacity} end={outlineEnd} />
      </Group>
      {/* The pulse again, seen through the keyhole. */}
      <Group clip={window} opacity={pulseOpacity}>
        <Path path={pulse} style="stroke" strokeWidth={2.5} strokeCap="round" color={logoGreen} start={pulseStart} end={pulseEnd} />
      </Group>
      {/* The dot of the i: it lights as the pulse reaches it. */}
      <Circle cx={cx} cy={cy} r={ringRadius} style="stroke" strokeWidth={1.5} color={logoGreen} opacity={ringOpacity} />
      <Circle cx={cx} cy={cy} r={dotRadius} color={logoGreen} />
    </Canvas>
  );
}
