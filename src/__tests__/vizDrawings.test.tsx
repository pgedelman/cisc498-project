/**
 * What the two drawn visuals ask their canvas for. On a phone Skia draws the ring and the strip; in a
 * browser they are SVG, because a page allows only a few WebGL canvases and a list holds a ring a row.
 * Skia is replaced here by views that record what they were given, the way a screen's own test would.
 */
import { act, fireEvent, render, screen } from "@testing-library/react-native";
import { Platform, type ViewStyle } from "react-native";
import { DelayStrip, ShareRing, StatFigure } from "../components/viz";
import { restColor, VIZ_MS } from "../components/viz/shared";
import { colors } from "../theme";

let mockReduceMotion = false;
jest.mock("react-native-reanimated", () => ({
  __esModule: true,
  ...jest.requireActual("react-native-reanimated"),
  useReducedMotion: () => mockReduceMotion,
}));

jest.mock("@shopify/react-native-skia", () => {
  const React = require("react");
  const { View } = require("react-native");
  const node = (name: string) => (props: { children?: unknown }) => React.createElement(View, { testID: `skia-${name}`, drawn: props }, props.children);
  const builder = () => {
    const ops: unknown[][] = [];
    const b = {
      addArc: (oval: object, start: number, sweep: number) => (ops.push(["arc", oval, start, sweep]), b),
      addCircle: (x: number, y: number, r: number) => (ops.push(["circle", x, y, r]), b),
      detach: () => ({ ops }),
    };
    return b;
  };
  return {
    Canvas: node("canvas"),
    Circle: node("circle"),
    Path: node("path"),
    Line: node("line"),
    DashPathEffect: node("dash"),
    Skia: { PathBuilder: { Make: builder } },
    vec: (x: number, y: number) => ({ x, y }),
  };
});

type Drawn = { props: { drawn: Record<string, unknown> } };
const drawn = (id: string) => screen.getAllByTestId(id, { includeHiddenElements: true }).map((n) => (n as unknown as Drawn).props.drawn);
const run = (ms: number) =>
  act(async () => {
    jest.advanceTimersByTime(ms);
  });
const MEMBER = [9, 12, 12, 14, 18, 21, 21, 21, 24, 26, 28, 30, 31, 33, 33, 34, 35, 35, 35, 36, 36, 38, 38, 40, 41, 41, 43, 44, 47, 49, 52, 52, 58, 64, 97];
const layout = (width: number) => ({ nativeEvent: { layout: { width, height: 62 } } });

/** Every element of a type in the rendered tree (the browser's own elements carry no test id). */
type Json = { type: string; props: Record<string, unknown>; children?: unknown[] };
const all = (type: string, node: unknown = screen.toJSON(), out: Json[] = []): Json[] => {
  if (Array.isArray(node)) node.forEach((n) => all(type, n, out));
  else if (node && typeof node === "object") {
    const n = node as Json;
    if (n.type === type) out.push(n);
    all(type, n.children, out);
  }
  return out;
};

beforeEach(() => {
  mockReduceMotion = true;
});

describe("ShareRing, as Skia draws it", () => {
  it("draws the faint whole and, over it, the share as a round-ended arc from the top in brass", async () => {
    await render(<ShareRing percent={25} size={42} />);
    const [whole] = drawn("skia-circle");
    expect(whole).toMatchObject({ cx: 21, cy: 21, r: 19.5, style: "stroke", strokeWidth: 3, color: restColor() });
    const [arc] = drawn("skia-path");
    expect(arc).toMatchObject({ style: "stroke", strokeWidth: 3, strokeCap: "round", color: colors.accent, end: 1 });
    const [[kind, box, start, sweep]] = (arc.path as { ops: [string, object, number, number][] }).ops;
    const cap = (1.5 / 19.5) * (180 / Math.PI);
    expect(kind).toBe("arc");
    expect(box).toEqual({ x: 1.5, y: 1.5, width: 39, height: 39 });
    expect(start).toBeCloseTo(-90 + cap, 6);
    expect(sweep).toBeCloseTo(90 - 2 * cap, 6);
    expect(screen.queryByTestId("share-ring-plain")).toBeNull();
  });

  it("takes a tone and a thickness; the whole ring is one arc from the top whose round ends close it; nothing known is the empty ring", async () => {
    await render(<ShareRing fraction={1} size={104} thickness={5} tone="ink" />);
    const [arc] = drawn("skia-path");
    expect(arc).toMatchObject({ strokeWidth: 5, strokeCap: "round", color: colors.text });
    expect((arc.path as { ops: unknown[][] }).ops[0].slice(2)).toEqual([-90, 359.99]);
    for (const share of [0, null]) {
      await render(<ShareRing percent={share} />);
      expect(screen.queryByTestId("skia-path")).toBeNull();
      expect(drawn("skia-circle")).toHaveLength(1);
    }
  });

  it("draws its arc once, from nothing to the share, and not at all with Reduce Motion", async () => {
    jest.useFakeTimers();
    mockReduceMotion = false;
    await render(<ShareRing percent={50} />);
    const end = () => (drawn("skia-path")[0].end as { value: number }).value;
    expect(end()).toBe(0);
    await run(VIZ_MS + 50);
    expect(end()).toBe(1);
    jest.useRealTimers();
  });
});

describe("DelayStrip, as Skia draws it", () => {
  it("draws the baseline, the limit as a dotted rule, and the dots in two paths: in time and, in amber, late", async () => {
    await render(<DelayStrip days={MEMBER} limit={45} testID="strip" />);
    expect(screen.queryByTestId("skia-canvas")).toBeNull();
    await fireEvent(screen.getByTestId("strip"), "layout", layout(342));
    expect(drawn("skia-canvas")[0].style).toEqual({ width: 342, height: 44 });
    const [baseline, rule] = drawn("skia-line");
    expect(baseline).toMatchObject({ p1: { x: 0, y: 43.5 }, p2: { x: 342, y: 43.5 }, color: colors.border, strokeWidth: 1 });
    expect(rule).toMatchObject({ color: colors.textMuted, strokeWidth: 1 });
    expect((rule.p1 as { x: number }).x).toBe((rule.p2 as { x: number }).x);
    expect(drawn("skia-dash")[0].intervals).toEqual([2, 3]);
    const [inTime, late] = drawn("skia-path");
    const circles = (path: unknown) => (path as { value: { ops: [string, number, number, number][] } }).value.ops;
    expect(inTime.color).toBe(colors.holdingTo);
    expect(late.color).toBe(colors.warning);
    expect(circles(inTime.path)).toHaveLength(28);
    expect(circles(late.path)).toHaveLength(7);
    const ruleX = (rule.p1 as { x: number }).x;
    for (const [, x, , r] of circles(inTime.path)) {
      expect(x).toBeLessThan(ruleX);
      expect(r).toBe(3);
    }
    for (const [, x] of circles(late.path)) expect(x).toBeGreaterThan(ruleX);
  });

  it("settles its dots left to right once it knows its width, and is still with Reduce Motion", async () => {
    jest.useFakeTimers();
    mockReduceMotion = false;
    await render(<DelayStrip days={MEMBER} limit={45} testID="strip" />);
    await fireEvent(screen.getByTestId("strip"), "layout", layout(342));
    const radii = (i: number) => (drawn("skia-path")[i].path as { value: { ops: [string, number, number, number][] } }).value.ops.map((op) => op[3]);
    expect(radii(0)).toEqual([]);
    expect(radii(1)).toEqual([]);
    await run(32);
    // Each dot grows from nothing, and the left of the axis is ahead of the right.
    const early = [...radii(0), ...radii(1)];
    expect(early.length).toBeGreaterThan(0);
    expect(early[0]).toBeGreaterThan(early[early.length - 1]);
    expect(Math.max(...early)).toBeLessThan(3);
    await run(VIZ_MS);
    expect(radii(0)).toEqual(Array.from({ length: 28 }, () => 3));
    expect(radii(1)).toEqual(Array.from({ length: 7 }, () => 3));
    jest.useRealTimers();
  });
});

describe("in a browser", () => {
  const original = Platform.OS;
  beforeEach(() => Object.defineProperty(Platform, "OS", { value: "web", configurable: true }));
  afterEach(() => Object.defineProperty(Platform, "OS", { value: original, configurable: true }));

  it("the ring is two SVG strokes, not a canvas", async () => {
    await render(<ShareRing percent={25} size={42} accessibilityLabel="A quarter of the company" />);
    expect(screen.queryByTestId("skia-canvas")).toBeNull();
    expect(screen.getByLabelText("A quarter of the company")).toBeTruthy();
    const [svg] = all("svg");
    expect(svg.props).toMatchObject({ width: 42, height: 42, viewBox: "0 0 42 42", "aria-hidden": true });
    expect(all("circle")[0].props).toMatchObject({ cx: 21, cy: 21, r: 19.5, fill: "none", stroke: restColor(), strokeWidth: 3 });
    const [arc] = all("path");
    expect(arc.props).toMatchObject({ fill: "none", stroke: colors.accent, strokeWidth: 3, strokeLinecap: "round", pathLength: 1, strokeDashoffset: 0 });
    // From just right of the top, clockwise, the short way round.
    expect(String(arc.props.d)).toMatch(/^M 22\.\d+ 1\.\d+ A 19\.5 19\.5 0 0 1 40\.\d+ 19\.\d+$/);
    await render(<ShareRing percent={0} />);
    expect(all("path")).toHaveLength(0);
    expect(all("circle")).toHaveLength(1);
  });

  it("the ring draws itself with a transition, and not with Reduce Motion", async () => {
    jest.useFakeTimers();
    mockReduceMotion = false;
    await render(<ShareRing percent={75} delay={80} />);
    const arc = () => all("path")[0].props as { strokeDashoffset: number; style?: { transition: string }; d: string };
    expect(arc().strokeDashoffset).toBe(1);
    expect(arc().style?.transition).toBe(`stroke-dashoffset ${VIZ_MS}ms cubic-bezier(0.16, 1, 0.3, 1) 80ms`);
    // More than half the ring: the long way round.
    expect(arc().d).toMatch(/ 0 1 1 /);
    await run(40);
    expect(arc().strokeDashoffset).toBe(0);
    jest.useRealTimers();
    mockReduceMotion = true;
    await render(<ShareRing percent={75} />);
    expect(arc().strokeDashoffset).toBe(0);
    expect(arc().style).toBeUndefined();
  });

  it("the strip is SVG too: a baseline, a dotted rule and a circle a trade", async () => {
    await render(<DelayStrip days={MEMBER} limit={45} testID="strip" />);
    await fireEvent(screen.getByTestId("strip"), "layout", layout(272));
    expect(screen.queryByTestId("skia-canvas")).toBeNull();
    expect(all("svg")[0].props).toMatchObject({ width: 272, height: 44 });
    const [baseline, rule] = all("line");
    expect(baseline.props).toMatchObject({ x1: 0, x2: 272, y1: 43.5, y2: 43.5, stroke: colors.border });
    expect(rule.props).toMatchObject({ stroke: colors.textMuted, strokeDasharray: "2 3" });
    const dots = all("circle");
    expect(dots).toHaveLength(35);
    expect(dots.filter((d) => d.props.fill === colors.warning)).toHaveLength(7);
    expect(dots.filter((d) => d.props.fill === colors.holdingTo)).toHaveLength(28);
    for (const d of dots) expect(d.props).toMatchObject({ r: 3 });
  });

  it("a figure too long for its column is scaled down whole, never broken in the middle of a number", async () => {
    await render(<StatFigure value="November 2026" label="On record since" />);
    const text = screen.getByTestId("stat-figure-value");
    const scaled = text.parent!;
    const natural = scaled.parent!;
    const room = natural.parent!;
    const scale = () => ((screen.getByTestId("stat-figure-value").parent!.props.style as ViewStyle[] | null)?.flat().find((s) => s && "transform" in s)?.transform as { scale: number }[] | undefined)?.[0].scale;
    expect(scale()).toBeUndefined();
    await fireEvent(room, "layout", layout(79));
    await fireEvent(natural, "layout", layout(150));
    expect(scale()).toBeCloseTo(79 / 150, 4);
    // No smaller than half its size, and back to full size when it fits.
    await fireEvent(natural, "layout", layout(400));
    expect(scale()).toBe(0.5);
    await fireEvent(natural, "layout", layout(60));
    expect(scale()).toBeUndefined();
  });
});
