/**
 * The shared visuals (`components/viz`) as every tab uses them: what each draws, what it says to a
 * screen reader, its edge cases, and that it is still with Reduce Motion. Nothing here mocks Skia:
 * a screen that carries a visual must render in a test as it stands (the ring and the strip draw
 * their plain fallback). `vizDrawings.test.tsx` checks what Skia and the browser are asked to draw.
 */
declare const require: (id: string) => { readFileSync(file: string, encoding: "utf8"): string; readdirSync(dir: string): string[] };
const fs = require("fs");
import { act, fireEvent, render, screen } from "@testing-library/react-native";
import { StyleSheet, View, type ViewStyle } from "react-native";
import { getAnimatedStyle } from "react-native-reanimated";
import { LEAD_VISUAL_GAP, LeadSkeleton, LeadText } from "../components/Lead";
import {
  BeatDots,
  beatDotsLabel,
  DELAY_TRACK_HEIGHT,
  delayDays,
  DelayStrip,
  delayStripLabel,
  DelayTrack,
  delayTrackLabel,
  MagnitudeBar,
  magnitudeBarLabel,
  magnitudeShare,
  ringArc,
  ringInner,
  ringOuter,
  ringShare,
  ShareRing,
  SplitBar,
  splitBarLabel,
  StatFigure,
  statFigureLabel,
  StatFigures,
  stripLayout,
} from "../components/viz";
import { restColor, toneColor, VIZ_MS, type VizTone } from "../components/viz/shared";
import { contrast } from "../lib/contrast";
import { colors, elevation, getScheme, motion, type Scheme, setScheme, TYPE_SIZES } from "../theme";

let mockReduceMotion = false;
jest.mock("react-native-reanimated", () => ({
  __esModule: true,
  ...jest.requireActual("react-native-reanimated"),
  useReducedMotion: () => mockReduceMotion,
}));

function inScheme<T>(scheme: Scheme, read: () => T): T {
  const before = getScheme();
  setScheme(scheme);
  try {
    return read();
  } finally {
    setScheme(before);
  }
}

type Node = { props: { style?: unknown; testID?: string; [key: string]: unknown } };
const flat = (node: Node) => StyleSheet.flatten(node.props.style as never) as ViewStyle & { color?: string };
// Reanimated types this for the browser (no arguments); in a test it reads the style a view has been animated to.
const moving = (node: Node) => (getAnimatedStyle as unknown as (node: Node) => ViewStyle)(node);
const scaleX = (style: ViewStyle) => (style.transform as { scaleX?: number }[] | undefined)?.find((t) => t.scaleX !== undefined)?.scaleX;
const hidden = { includeHiddenElements: true } as const;
const run = (ms: number) =>
  act(async () => {
    jest.advanceTimersByTime(ms);
  });

beforeEach(() => {
  mockReduceMotion = true;
});

const BOUGHT_SOLD = [
  { value: 16.7e6, name: "bought", tone: "buy", figure: "$16.7M" },
  { value: 4.2e6, name: "sold", tone: "sell", figure: "$4.2M" },
] as const;

describe("the tones of a mark", () => {
  const TONES: VizTone[] = ["buy", "sell", "warning", "accent", "ink", "muted", "quiet", "faint"];

  it("are the theme's own colours, read in the palette in use", () => {
    for (const scheme of ["dark", "light"] as const) {
      inScheme(scheme, () => {
        expect(toneColor("buy")).toBe(colors.buy);
        expect(toneColor("sell")).toBe(colors.sell);
        expect(toneColor("warning")).toBe(colors.warning);
        expect(toneColor("accent")).toBe(colors.accent);
        expect(toneColor("ink")).toBe(colors.text);
        expect(toneColor("muted")).toBe(colors.textMuted);
      });
    }
    expect(inScheme("dark", () => toneColor("accent"))).not.toBe(inScheme("light", () => toneColor("accent")));
  });

  it.each(["dark", "light"] as const)("hold 3:1 as a mark on the page and on a card, and 4.5:1 where they are also set as text (%s)", (scheme) => {
    inScheme(scheme, () => {
      for (const surface of [elevation.canvas, elevation.card]) {
        // "faint" is the one tone under 3:1, on purpose: the last and least part of a whole.
        for (const tone of TONES.filter((t) => t !== "faint")) expect({ tone, ok: contrast(toneColor(tone), surface) >= 3 }).toEqual({ tone, ok: true });
        for (const tone of ["buy", "sell", "warning", "accent", "ink", "muted"] as const) expect({ tone, ok: contrast(toneColor(tone), surface) >= 4.5 }).toEqual({ tone, ok: true });
        // What is left of a whole stays quieter than anything drawn on it.
        for (const tone of TONES) expect(contrast(restColor(), surface)).toBeLessThan(contrast(toneColor(tone), surface));
      }
      // A late report's amber stands apart from the dots in time beside it.
      expect(contrast(toneColor("warning"), toneColor("quiet"))).toBeGreaterThan(1.5);
    });
  });

  it("no visual sets a colour of its own, or a type size off the scale", () => {
    for (const file of fs.readdirSync("src/components/viz")) {
      const source = fs.readFileSync(`src/components/viz/${file}`, "utf8");
      expect({ file, hex: source.match(/#[0-9a-fA-F]{3,8}\b/g) }).toEqual({ file, hex: null });
      expect({ file, rgb: source.match(/rgba?\(/g) }).toEqual({ file, rgb: null });
      for (const m of source.matchAll(/fontSize: (\d+(?:\.\d+)?)/g)) expect({ file, size: Number(m[1]), onScale: TYPE_SIZES.includes(Number(m[1])) }).toEqual({ file, size: Number(m[1]), onScale: true });
    }
  });
});

describe("how a visual arrives", () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());

  it("grows in once, in the app's entrance time, and stays", async () => {
    mockReduceMotion = false;
    expect(VIZ_MS).toBe(motion.enter);
    const view = await render(<MagnitudeBar value={5} max={10} />);
    expect(scaleX(moving(screen.getByTestId("magnitude-fill")))).toBeLessThan(0.01);
    await run(VIZ_MS / 2);
    const half = scaleX(moving(screen.getByTestId("magnitude-fill")))!;
    // Eased out: well past half way at half time.
    expect(half).toBeGreaterThan(0.8);
    await run(VIZ_MS);
    expect(scaleX(moving(screen.getByTestId("magnitude-fill")))).toBe(1);
    // A later render does not play it again.
    await view.rerender(<MagnitudeBar value={8} max={10} />);
    expect(scaleX(moving(screen.getByTestId("magnitude-fill")))).toBe(1);
  });

  it("waits for its delay", async () => {
    mockReduceMotion = false;
    await render(<MagnitudeBar value={5} max={10} delay={300} />);
    await run(250);
    expect(scaleX(moving(screen.getByTestId("magnitude-fill")))).toBeLessThan(0.01);
    await run(300 + VIZ_MS);
    expect(scaleX(moving(screen.getByTestId("magnitude-fill")))).toBe(1);
  });

  it("is simply drawn with Reduce Motion, or when asked not to move", async () => {
    const still = () => {
      const fill = screen.getByTestId("magnitude-fill");
      expect(fill.props.jestAnimatedStyle).toBeUndefined();
      expect(flat(fill).transform).toBeUndefined();
      expect(flat(fill).width).toBe("50%");
    };
    mockReduceMotion = true;
    await render(<MagnitudeBar value={5} max={10} />);
    still();
    mockReduceMotion = false;
    await render(<MagnitudeBar value={5} max={10} animate={false} />);
    still();
  });

  it("decides when it mounts: Reduce Motion switched on later does not cut a visual that is arriving", async () => {
    mockReduceMotion = false;
    const view = await render(<MagnitudeBar value={5} max={10} />);
    mockReduceMotion = true;
    await view.rerender(<MagnitudeBar value={5} max={10} />);
    await run(VIZ_MS + 50);
    expect(scaleX(moving(screen.getByTestId("magnitude-fill")))).toBe(1);
  });
});

describe("SplitBar", () => {
  it("draws the parts in order, each as wide as its share, cut by a gap and round only at the bar's own ends", async () => {
    await render(<SplitBar parts={BOUGHT_SOLD} testID="bar" />);
    const [bought, sold] = screen.getAllByTestId("split-part").map(flat);
    expect(bought.flexGrow).toBeCloseTo(16.7 / 20.9, 5);
    expect(sold.flexGrow).toBeCloseTo(4.2 / 20.9, 5);
    expect(bought.backgroundColor).toBe(colors.buy);
    expect(sold.backgroundColor).toBe(colors.sell);
    expect([bought.height, sold.height]).toEqual([4, 4]);
    expect([bought.borderTopLeftRadius, bought.borderTopRightRadius]).toEqual([2, 1]);
    expect([sold.borderTopLeftRadius, sold.borderTopRightRadius]).toEqual([1, 2]);
    expect(flat((screen.getByTestId("bar").children as unknown as Node[])[0])).toMatchObject({ flexDirection: "row", gap: 2, height: 4 });
  });

  it("does not draw a part worth nothing, and never draws one too thin to see", async () => {
    await render(<SplitBar parts={[{ value: 0, name: "bought", tone: "buy" }, { value: 118.5e6, name: "sold", tone: "sell" }]} height={6} />);
    const only = screen.getAllByTestId("split-part").map(flat);
    expect(only).toHaveLength(1);
    expect(only[0].backgroundColor).toBe(colors.sell);
    // The one part left is the whole bar: round at both ends.
    expect([only[0].borderTopLeftRadius, only[0].borderTopRightRadius]).toEqual([3, 3]);
    expect(only[0].minWidth).toBe(6);
  });

  it("is one faint empty track when there is nothing either way, and ignores what is not a number", async () => {
    await render(<SplitBar parts={[{ value: 0, name: "up", tone: "buy" }, { value: null, name: "down", tone: "sell" }, { value: Number.NaN, name: "flat", tone: "muted" }, { value: -3, name: "odd", tone: "ink" }]} />);
    expect(screen.queryAllByTestId("split-part")).toHaveLength(0);
    expect(flat(screen.getByTestId("split-empty")).backgroundColor).toBe(restColor());
  });

  it("says its parts in one sentence: the figures when it has them, the shares when it has not", async () => {
    expect(splitBarLabel(BOUGHT_SOLD)).toBe("$16.7M bought, $4.2M sold.");
    expect(splitBarLabel([{ value: 2, name: "bought", tone: "buy" }, { value: 98, name: "sold", tone: "sell" }])).toBe("bought 2%, sold 98%.");
    expect(splitBarLabel([{ value: 1, name: "bought", tone: "buy" }, { value: 999, name: "sold", tone: "sell" }])).toBe("bought under 1%, sold 100%.");
    expect(splitBarLabel([{ value: 0, name: "up", tone: "buy" }, { value: 0, name: "down", tone: "sell" }])).toBe("up 0%, down 0%.");
    // A count goes in as it is, and a count of none is still a figure.
    expect(splitBarLabel([{ value: 10, name: "buys", tone: "buy", figure: 10 }, { value: 0, name: "sales", tone: "sell", figure: 0 }])).toBe("10 buys, 0 sales.");
    await render(<SplitBar parts={BOUGHT_SOLD} testID="bar" />);
    const bar = screen.getByLabelText("$16.7M bought, $4.2M sold.");
    expect(bar.props.accessibilityRole).toBe("image");
    expect(bar.props.testID).toBe("bar");
  });

  it("takes other words, or none at all when the sentence beside it says the same", async () => {
    await render(<SplitBar parts={BOUGHT_SOLD} accessibilityLabel="Insiders bought four times what they sold." />);
    expect(screen.getByLabelText("Insiders bought four times what they sold.")).toBeTruthy();
    await render(<SplitBar parts={BOUGHT_SOLD} decorative testID="quiet-bar" />);
    const bar = screen.getByTestId("quiet-bar", hidden);
    expect(bar.props.accessibilityElementsHidden).toBe(true);
    expect(bar.props.importantForAccessibility).toBe("no-hide-descendants");
    expect(bar.props.accessibilityLabel).toBeUndefined();
    expect(screen.queryByTestId("quiet-bar")).toBeNull();
  });

  it("writes the figures and names under the bar only when asked, with a dot of colour once there are three parts", async () => {
    await render(<SplitBar parts={BOUGHT_SOLD} />);
    expect(screen.queryByText(/bought/)).toBeNull();
    await render(<SplitBar parts={BOUGHT_SOLD} labels />);
    expect(screen.getByText("$16.7M")).toBeTruthy();
    expect(screen.getByText(/ bought$/)).toBeTruthy();
    expect(screen.getByText(/ sold$/)).toBeTruthy();
    await render(
      <SplitBar
        labels
        parts={[
          { value: 12, name: "buy", tone: "ink", figure: "12" },
          { value: 2, name: "hold", tone: "muted", figure: "2" },
          { value: 0, name: "sell", tone: "faint", figure: "0" },
        ]}
        testID="analysts"
      />,
    );
    // A part worth nothing has no stretch of bar, but keeps its label.
    expect(screen.getByText(/ sell$/)).toBeTruthy();
    expect(screen.getByLabelText("12 buy, 2 hold, 0 sell.")).toBeTruthy();
  });

  it("grows in from the bar's two ends towards the split, and is still with Reduce Motion", async () => {
    jest.useFakeTimers();
    mockReduceMotion = false;
    await render(<SplitBar parts={[...BOUGHT_SOLD, { value: 1e6, name: "awarded", tone: "muted" }]} />);
    const parts = screen.getAllByTestId("split-part");
    expect(parts.map((p) => moving(p).transformOrigin)).toEqual(["left center", "center", "right center"]);
    for (const p of parts) expect(scaleX(moving(p))).toBeLessThan(0.01);
    await run(VIZ_MS + 50);
    for (const p of screen.getAllByTestId("split-part")) expect(scaleX(moving(p))).toBe(1);
    jest.useRealTimers();
    mockReduceMotion = true;
    await render(<SplitBar parts={BOUGHT_SOLD} testID="still" />);
    for (const p of screen.getAllByTestId("split-part").slice(-2)) expect(flat(p).transform).toBeUndefined();
  });
});

describe("MagnitudeBar", () => {
  it("is as long as its value against the list's largest, and never longer than the width", () => {
    expect(magnitudeShare(595.3, 945.6)).toBeCloseTo(0.6295, 3);
    expect(magnitudeShare(945.6, 945.6)).toBe(1);
    expect(magnitudeShare(2000, 945.6)).toBe(1);
    for (const nothing of [0, -5, null, undefined, Number.NaN, Number.POSITIVE_INFINITY]) expect(magnitudeShare(nothing, 100)).toBe(0);
    expect(magnitudeShare(5, 0)).toBe(0);
    expect(magnitudeShare(5, Number.NaN)).toBe(0);
  });

  it("draws a quiet 3pt bar from the left by default; the smallest value is still a dot; nothing is nothing", async () => {
    await render(<MagnitudeBar value={211.5} max={945.6} testID="bar" />);
    const fill = flat(screen.getByTestId("magnitude-fill"));
    expect(parseFloat(String(fill.width))).toBeCloseTo(22.37, 1);
    expect(fill).toMatchObject({ height: 3, minWidth: 3, borderRadius: 1.5, backgroundColor: colors.holdingTo, alignSelf: "flex-start" });
    expect(flat(screen.getByTestId("bar")).height).toBe(3);
    await render(<MagnitudeBar value={0.001} max={945.6} />);
    expect(flat(screen.getByTestId("magnitude-fill")).minWidth).toBe(3);
    await render(<MagnitudeBar value={0} max={945.6} testID="none" />);
    expect(screen.queryByTestId("magnitude-fill")).toBeNull();
    // Its room is kept, so rows stay level.
    expect(flat(screen.getByTestId("none")).height).toBe(3);
  });

  it("can be thinner, toned, grown from the right, or set on a faint track", async () => {
    await render(<MagnitudeBar value={5} max={10} height={2} tone="buy" align="right" track testID="bar" />);
    expect(flat(screen.getByTestId("magnitude-fill"))).toMatchObject({ height: 2, backgroundColor: colors.buy, alignSelf: "flex-end", transformOrigin: "right center" });
    expect(flat(screen.getByTestId("bar")).backgroundColor).toBe(restColor());
  });

  it("says how it compares, or nothing in a row that already gives the amount", async () => {
    expect(magnitudeBarLabel(595.3, 945.6)).toBe("63% of the largest");
    expect(magnitudeBarLabel(945.6, 945.6)).toBe("The largest");
    expect(magnitudeBarLabel(1, 945.6)).toBe("Under 1% of the largest");
    expect(magnitudeBarLabel(0, 945.6)).toBe("Nothing against the largest");
    await render(<MagnitudeBar value={595.3} max={945.6} />);
    expect(screen.getByLabelText("63% of the largest").props.accessibilityRole).toBe("image");
    await render(<MagnitudeBar value={595.3} max={945.6} decorative testID="row-bar" />);
    expect(screen.queryByTestId("row-bar")).toBeNull();
    expect(screen.getByTestId("row-bar", hidden).props.accessibilityElementsHidden).toBe(true);
  });
});

describe("DelayTrack", () => {
  const TODAY = "2026-11-20";
  const pct = (node: Node, key: "width" | "left") => parseFloat(String(flat(node)[key]));

  it("counts whole days from the trade to its report, and nothing when the dates cannot both be right", () => {
    expect(delayDays("2026-10-02", "2026-10-27")).toBe(25);
    expect(delayDays("2026-10-02", "2026-10-02")).toBe(0);
    expect(delayDays("2025-12-28", "2026-02-03")).toBe(37);
    // A trade dated after its own report: a typing slip in the filing.
    expect(delayDays("2026-10-27", "2026-10-02")).toBeNull();
    for (const bad of [null, undefined, "", "soon", "10/02/2026"]) expect(delayDays(bad, "2026-10-27")).toBeNull();
    expect(delayDays("2026-10-02", null)).toBeNull();
  });

  it("says the wait and the limit in one sentence", () => {
    const say = (traded: string, filed: string, extra: object = {}) => delayTrackLabel({ traded, filed, limit: 45, today: TODAY, ...extra });
    expect(say("2026-10-02", "2026-10-27")).toBe("Traded Oct 2, filed Oct 27: 25 days later, inside the 45-day limit.");
    expect(say("2026-10-02", "2026-10-03")).toBe("Traded Oct 2, filed Oct 3: 1 day later, inside the 45-day limit.");
    expect(say("2026-09-01", "2026-10-16")).toBe("Traded Sep 1, filed Oct 16: 45 days later, inside the 45-day limit.");
    expect(say("2026-09-01", "2026-10-17")).toBe("Traded Sep 1, filed Oct 17: 46 days later, 1 day past the 45-day limit.");
    expect(say("2026-07-01", "2026-10-08")).toBe("Traded Jul 1, filed Oct 8: 99 days later, 54 days past the 45-day limit.");
    expect(say("2026-10-02", "2026-10-02")).toBe("Traded and filed Oct 2, the same day. The limit is 45 days.");
    // A date in another year keeps its year.
    expect(say("2024-12-28", "2026-02-03")).toBe("Traded Dec 28, 2024, filed Feb 3: 402 days later, 357 days past the 45-day limit.");
    expect(say("2026-09-30", "2026-11-13", { startWord: "As of" })).toBe("As of Sep 30, filed Nov 13: 44 days later, inside the 45-day limit.");
    expect(say("2026-10-27", "2026-10-02")).toBeNull();
  });

  it("inside the limit: an ink line to the report, the rest of the allowed time faint as far as the limit's tick", async () => {
    await render(<DelayTrack traded="2026-10-02" filed="2026-10-27" limit={45} today={TODAY} testID="track" />);
    expect(screen.getByLabelText("Traded Oct 2, filed Oct 27: 25 days later, inside the 45-day limit.").props.accessibilityRole).toBe("image");
    expect(pct(screen.getByTestId("delay-elapsed"), "width")).toBeCloseTo((25 / 45) * 100, 4);
    expect(flat(screen.getByTestId("delay-elapsed")).backgroundColor).toBe(colors.text);
    expect(pct(screen.getByTestId("delay-filed"), "width")).toBeCloseTo((25 / 45) * 100, 4);
    expect(flat(screen.getByTestId("delay-filed-dot")).backgroundColor).toBe(colors.text);
    expect(pct(screen.getByTestId("delay-limit"), "left")).toBe(100);
    expect(screen.queryByTestId("delay-over")).toBeNull();
    // The words: the report over its dot, the two ends under the line.
    expect(screen.getByText(/^Filed Oct 27 · /)).toBeTruthy();
    expect(screen.getByText("25 days")).toBeTruthy();
    expect(screen.getByText("Traded Oct 2")).toBeTruthy();
    expect(screen.getByText("45-day limit")).toBeTruthy();
  });

  it("past the limit: the scale stretches to the report, and everything after the limit is amber", async () => {
    await render(<DelayTrack traded="2026-07-01" filed="2026-10-08" limit={45} today={TODAY} />);
    expect(pct(screen.getByTestId("delay-elapsed"), "width")).toBeCloseTo((45 / 99) * 100, 4);
    expect(pct(screen.getByTestId("delay-limit"), "left")).toBeCloseTo((45 / 99) * 100, 4);
    const over = screen.getByTestId("delay-over");
    expect(pct(over, "left")).toBeCloseTo((45 / 99) * 100, 4);
    expect(pct(over, "width")).toBeCloseTo((54 / 99) * 100, 4);
    expect(flat(over).backgroundColor).toBe(colors.warning);
    expect(pct(screen.getByTestId("delay-filed"), "width")).toBe(100);
    expect(flat(screen.getByTestId("delay-filed-dot")).backgroundColor).toBe(colors.warning);
    // The days are amber too; the limit's words move above its tick.
    expect(flat(screen.getByText("99 days")).color).toBe(colors.warning);
    expect(screen.getByText(/^Filed Oct 8 · /)).toBeTruthy();
    expect(screen.getByText("45-day limit")).toBeTruthy();
  });

  it("the same day is one dot at the start; a report on the last day allowed is not late", async () => {
    await render(<DelayTrack traded="2026-10-02" filed="2026-10-02" limit={45} today={TODAY} />);
    expect(screen.queryByTestId("delay-elapsed")).toBeNull();
    expect(pct(screen.getByTestId("delay-filed"), "width")).toBe(0);
    expect(screen.getByText("Filed the same day")).toBeTruthy();
    await render(<DelayTrack traded="2026-09-01" filed="2026-10-16" limit={45} today={TODAY} testID="edge" />);
    expect(screen.queryByTestId("delay-over")).toBeNull();
    expect(flat(screen.getByText("45 days")).color).toBe(colors.text);
  });

  it("draws nothing for dates that cannot both be right, can go without its words, and takes other words for its ends", async () => {
    await render(<DelayTrack traded="2026-10-27" filed="2026-10-02" limit={45} testID="slip" />);
    expect(screen.queryByTestId("slip", hidden)).toBeNull();
    await render(<DelayTrack traded="2026-10-02" filed="2026-10-27" limit={45} today={TODAY} labels={false} decorative testID="bare" />);
    expect(screen.queryByText("Traded Oct 2", hidden)).toBeNull();
    expect(screen.getByTestId("delay-elapsed", hidden)).toBeTruthy();
    expect(screen.queryByTestId("bare")).toBeNull();
    await render(<DelayTrack traded="2026-09-30" filed="2026-11-13" limit={45} today={TODAY} startWord="As of" endWord="Reported" />);
    expect(screen.getByText("As of Sep 30")).toBeTruthy();
    expect(screen.getByText(/^Reported Nov 13 · /)).toBeTruthy();
    // With its words it is 52pt tall at the standard text size: what a skeleton keeps for it.
    expect(DELAY_TRACK_HEIGHT).toBe(52);
  });

  it("draws its line once, the report's dot riding the tip: ink as far as the limit, then amber", async () => {
    jest.useFakeTimers();
    mockReduceMotion = false;
    await render(<DelayTrack traded="2026-07-01" filed="2026-10-08" limit={45} today={TODAY} />);
    expect(scaleX(moving(screen.getByTestId("delay-elapsed")))).toBeLessThan(0.01);
    expect(scaleX(moving(screen.getByTestId("delay-over")))).toBeLessThan(0.01);
    expect((moving(screen.getByTestId("delay-filed")).transform as { translateX: string }[])[0].translateX).toBe("-100%");
    await run(VIZ_MS + 50);
    expect(scaleX(moving(screen.getByTestId("delay-elapsed")))).toBe(1);
    expect(scaleX(moving(screen.getByTestId("delay-over")))).toBe(1);
    expect((moving(screen.getByTestId("delay-filed")).transform as { translateX: string }[])[0].translateX).toBe("0%");
    jest.useRealTimers();
    mockReduceMotion = true;
    await render(<DelayTrack traded="2026-07-01" filed="2026-10-08" limit={45} today={TODAY} testID="still" />);
    for (const id of ["delay-elapsed", "delay-over", "delay-filed"]) expect(flat(screen.getByTestId(id)).transform).toBeUndefined();
  });
});

describe("DelayStrip", () => {
  const MEMBER = [9, 12, 12, 14, 18, 21, 21, 21, 24, 26, 28, 30, 31, 33, 33, 34, 35, 35, 35, 36, 36, 38, 38, 40, 41, 41, 43, 44, 47, 49, 52, 52, 58, 64, 97];

  it("runs its axis to a round number past the limit, and no further than three times it", () => {
    expect(stripLayout([9, 12, 38], 45, 342, 44)!.axisMax).toBe(60);
    expect(stripLayout([9, 12, 61], 45, 342, 44)!.axisMax).toBe(75);
    expect(stripLayout(MEMBER, 45, 342, 44)).toMatchObject({ axisMax: 105, overflow: false });
    expect(stripLayout([10, 400], 45, 342, 44)).toMatchObject({ axisMax: 135, overflow: true });
    // Without a limit there is no rule, and the axis runs to the longest wait.
    expect(stripLayout([10, 70], 0, 342, 44)).toMatchObject({ axisMax: 75, ruleX: null });
  });

  it("puts every report in time left of the rule and every late one right of it, in amber's column, never sharing", () => {
    for (const width of [272, 342, 382]) {
      const layout = stripLayout([...MEMBER, 45, 46], 45, width, 44)!;
      expect(layout.dots).toHaveLength(MEMBER.length + 2);
      const late = layout.dots.filter((d) => d.late);
      const inTime = layout.dots.filter((d) => !d.late);
      expect(late).toHaveLength(8);
      for (const d of inTime) expect(d.x).toBeLessThan(layout.ruleX!);
      for (const d of late) expect(d.x).toBeGreaterThan(layout.ruleX!);
      // Nothing is drawn off either end.
      for (const d of layout.dots) {
        expect(d.x).toBeGreaterThanOrEqual(layout.radius);
        expect(d.x).toBeLessThanOrEqual(width - layout.radius);
        expect(d.order).toBeGreaterThanOrEqual(0);
        expect(d.order).toBeLessThanOrEqual(1);
      }
    }
  });

  it("stacks trades that took the same time, and packs a stack closer rather than let it leave the plot", () => {
    const three = stripLayout([20, 20, 20, 50], 45, 342, 44)!;
    const same = three.dots.filter((d) => !d.late);
    expect(new Set(same.map((d) => d.x)).size).toBe(1);
    expect(same.map((d) => d.y)).toEqual([39, 32, 25]);
    expect(three.baseline).toBe(43.5);
    const tall = stripLayout(Array.from({ length: 40 }, () => 20), 45, 342, 44)!;
    const ys = tall.dots.map((d) => d.y);
    expect(Math.min(...ys)).toBeGreaterThanOrEqual(tall.radius - 0.001);
    expect(Math.max(...ys)).toBe(39);
  });

  it("gathers reports far past the limit in the last column, and leaves out what is not a number of days", () => {
    const layout = stripLayout([10, 200, 400, null, undefined, Number.NaN, -3], 45, 342, 44)!;
    expect(layout.dots).toHaveLength(3);
    const late = layout.dots.filter((d) => d.late);
    expect(late.map((d) => d.x)).toEqual([339, 339]);
    expect(stripLayout([null, undefined], 45, 342, 44)).toBeNull();
    expect(stripLayout([10], 45, 0, 44)).toBeNull();
  });

  it("says the record in one sentence", () => {
    expect(delayStripLabel(MEMBER, 45)).toBe("35 trades by how long each took to report: typically 35 days, from 9 to 97. 7 past the 45-day limit.");
    expect(delayStripLabel([2, 3, 3, 5], 45)).toBe("4 trades by how long each took to report: typically 3 days, from 2 to 5. None past the 45-day limit.");
    expect(delayStripLabel([71], 45)).toBe("One trade, reported 71 days later. 1 past the 45-day limit.");
    expect(delayStripLabel([0], 45)).toBe("One trade, reported the same day. None past the 45-day limit.");
    expect(delayStripLabel([7, 7, null], 0)).toBe("2 trades by how long each took to report: typically 7 days.");
    expect(delayStripLabel([null], 45)).toBeNull();
  });

  it("measures its own width, then labels its axis: 0, the limit, and where it ends", async () => {
    await render(<DelayStrip days={MEMBER} limit={45} testID="strip" />);
    const strip = screen.getByLabelText(/^35 trades by how long each took to report/);
    expect(strip.props.accessibilityRole).toBe("image");
    expect(screen.queryByText("45-day limit")).toBeNull();
    await fireEvent(strip, "layout", { nativeEvent: { layout: { width: 342, height: 62 } } });
    expect(screen.getByText("0")).toBeTruthy();
    expect(screen.getByText("45-day limit")).toBeTruthy();
    expect(screen.getByText("105")).toBeTruthy();
    await render(<DelayStrip days={[10, 400]} limit={45} testID="far" />);
    await fireEvent(screen.getByTestId("far"), "layout", { nativeEvent: { layout: { width: 272, height: 62 } } });
    expect(screen.getByText("135+")).toBeTruthy();
  });

  it("draws nothing with no usable delay, and can be hidden from a screen reader", async () => {
    await render(<DelayStrip days={[null, undefined]} limit={45} testID="empty" />);
    expect(screen.queryByTestId("empty", hidden)).toBeNull();
    await render(<DelayStrip days={MEMBER} limit={45} decorative testID="quiet-strip" />);
    expect(screen.queryByTestId("quiet-strip")).toBeNull();
    expect(screen.getByTestId("quiet-strip", hidden).props.accessibilityElementsHidden).toBe(true);
  });
});

describe("ShareRing", () => {
  it("takes a stake as a percentage or a weight as a fraction, and keeps to the whole", () => {
    expect(ringShare({ percent: 9.7 })).toBeCloseTo(0.097, 6);
    expect(ringShare({ fraction: 0.274 })).toBeCloseTo(0.274, 6);
    expect(ringShare({ percent: 140 })).toBe(1);
    expect(ringShare({ percent: -2 })).toBe(0);
    expect(ringShare({ percent: 0 })).toBe(0);
    for (const unknown of [null, undefined, Number.NaN]) {
      expect(ringShare({ percent: unknown })).toBeNull();
      expect(ringShare({ fraction: unknown })).toBeNull();
    }
  });

  it("draws the arc from twelve o'clock, its round ends inside the true share", () => {
    expect(ringArc(null, 42, 3)).toBeNull();
    expect(ringArc(0, 42, 3)).toBeNull();
    expect(ringArc(1, 42, 3)).toBe("full");
    const quarter = ringArc(0.25, 42, 3) as { start: number; sweep: number };
    const cap = (1.5 / 19.5) * (180 / Math.PI);
    expect(quarter.start).toBeCloseTo(-90 + cap, 6);
    expect(quarter.sweep).toBeCloseTo(90 - 2 * cap, 6);
    // What is seen, ends included, spans exactly a quarter of the ring.
    expect(quarter.start - cap).toBeCloseTo(-90, 6);
    expect(quarter.start + quarter.sweep + cap).toBeCloseTo(0, 6);
    // Too small for that: the smallest mark, a dot at the top.
    const sliver = ringArc(0.003, 42, 3) as { start: number; sweep: number };
    expect(sliver.sweep).toBe(0.5);
    expect(sliver.start).toBeCloseTo(-90 + cap, 6);
  });

  it("leaves room in the middle for a logo, or is sized around one that keeps its size", () => {
    expect(ringInner(42)).toBe(30);
    expect(ringInner(56)).toBe(44);
    expect(ringInner(104, 5)).toBe(88);
    expect(ringInner(4)).toBe(0);
    // A row's 42pt logo sits in a 54pt ring, as the fund rows' ring did.
    expect(ringOuter(42)).toBe(54);
    expect(ringInner(ringOuter(42, 4), 4)).toBe(42);
  });

  it("says the percentage, or what it is told to, or nothing; an unknown share is an empty ring that says nothing", async () => {
    await render(
      <ShareRing percent={9.7} size={56} testID="ring">
        <View testID="logo" />
      </ShareRing>,
    );
    const ring = screen.getByLabelText("9.7%");
    expect(ring.props.accessibilityRole).toBe("image");
    expect(flat(ring)).toMatchObject({ width: 56, height: 56 });
    expect(screen.getByTestId("logo")).toBeTruthy();
    await render(<ShareRing fraction={0.05} />);
    expect(screen.getByLabelText("5%")).toBeTruthy();
    await render(<ShareRing percent={9.7} accessibilityLabel="9.7% of FutureFuel's common stock" />);
    expect(screen.getByLabelText("9.7% of FutureFuel's common stock")).toBeTruthy();
    await render(<ShareRing percent={9.7} decorative testID="row-ring" />);
    expect(screen.queryByTestId("row-ring")).toBeNull();
    await render(<ShareRing percent={null} testID="unknown" />);
    expect(screen.getByTestId("unknown", hidden).props.accessibilityLabel).toBeUndefined();
    expect(flat(screen.getByTestId("unknown", hidden))).toMatchObject({ width: 42, height: 42 });
  });

  it("without Skia (as in a test) keeps its room and draws the faint whole, so a screen that carries one still renders", async () => {
    await render(<ShareRing percent={27.4} thickness={4} testID="ring" />);
    expect(flat(screen.getByTestId("share-ring-plain"))).toMatchObject({ borderRadius: 21, borderWidth: 4, borderColor: restColor() });
  });
});

describe("BeatDots", () => {
  it("draws one mark a quarter, oldest first: full for a beat, half for in line, hollow for a miss, a dash for no estimate", async () => {
    await render(<BeatDots marks={["beat", "inline", "miss", "unknown", "beat"]} testID="dots" />);
    const row = screen.getByTestId("dots");
    expect(flat(row)).toMatchObject({ flexDirection: "row", gap: 4, height: 8 });
    const beat = flat(screen.getAllByTestId("beat-beat")[0]);
    expect(beat).toMatchObject({ width: 8, height: 8, borderRadius: 4, backgroundColor: colors.textMuted });
    const miss = flat(screen.getByTestId("beat-miss"));
    expect(miss).toMatchObject({ borderWidth: 1.5, borderColor: colors.textMuted });
    expect(miss.backgroundColor).toBeUndefined();
    expect(flat(screen.getByTestId("beat-inline"))).toMatchObject({ borderWidth: 1.5, overflow: "hidden" });
    expect(screen.getByTestId("beat-unknown")).toBeTruthy();
    expect(screen.getAllByTestId(/^beat-/).map((n) => n.props.testID)).toEqual(["beat-beat", "beat-inline", "beat-miss", "beat-unknown", "beat-beat"]);
  });

  it("draws the newest eight, nothing for no quarters, and takes a size and a tone", async () => {
    await render(<BeatDots marks={["miss", "miss", "beat", "beat", "beat", "beat", "beat", "beat", "beat", "beat"]} />);
    expect(screen.getAllByTestId(/^beat-/)).toHaveLength(8);
    expect(screen.queryByTestId("beat-miss")).toBeNull();
    await render(<BeatDots marks={[]} testID="none" />);
    expect(screen.queryByTestId("none", hidden)).toBeNull();
    await render(<BeatDots marks={["beat"]} size={6} tone="ink" testID="small" />);
    expect(flat(screen.getByTestId("small"))).toMatchObject({ gap: 3, height: 6 });
    expect(flat(screen.getAllByTestId("beat-beat").slice(-1)[0])).toMatchObject({ width: 6, backgroundColor: colors.text });
  });

  it("says the record in one sentence", async () => {
    expect(beatDotsLabel(["beat", "beat", "miss", "beat"])).toBe("Last 4 quarters against estimates: 3 beat, 1 missed. Most recent: beat.");
    expect(beatDotsLabel(["miss", "inline", "unknown", "miss"])).toBe("Last 4 quarters against estimates: 0 beat, 1 in line, 2 missed, 1 with no estimate. Most recent: missed.");
    expect(beatDotsLabel(["inline"])).toBe("Last quarter against estimates: in line.");
    expect(beatDotsLabel([])).toBeNull();
    await render(<BeatDots marks={["beat", "beat", "miss", "beat"]} />);
    expect(screen.getByLabelText("Last 4 quarters against estimates: 3 beat, 1 missed. Most recent: beat.").props.accessibilityRole).toBe("image");
    await render(<BeatDots marks={["beat"]} decorative testID="row-dots" />);
    expect(screen.queryByTestId("row-dots")).toBeNull();
  });

  it("settles its marks one after another, oldest first, and is still with Reduce Motion", async () => {
    jest.useFakeTimers();
    mockReduceMotion = false;
    await render(<BeatDots marks={["beat", "miss", "beat", "beat"]} testID="dots" />);
    const wrappers = () => screen.getByTestId("dots").children as unknown as Node[];
    expect(wrappers().map((w) => moving(w).opacity)).toEqual([0, 0, 0, 0]);
    await run(100);
    const early = wrappers().map((w) => moving(w).opacity as number);
    // The oldest is ahead of the newest.
    expect(early[0]).toBeGreaterThan(early[3]);
    await run(VIZ_MS);
    expect(wrappers().map((w) => moving(w).opacity)).toEqual([1, 1, 1, 1]);
    jest.useRealTimers();
    mockReduceMotion = true;
    await render(<BeatDots marks={["beat", "miss"]} testID="still" />);
    expect((screen.getByTestId("still").children as unknown as Node[]).map((n) => n.props.testID)).toEqual(["beat-beat", "beat-miss"]);
  });
});

describe("StatFigure", () => {
  it("is a figure in the serif over a small label, with its unit small beside it, read as one thing", async () => {
    await render(<StatFigure value="7" unit="of 35" label="Filed after 45 days" tone="warning" testID="late" />);
    const figure = screen.getByLabelText("Filed after 45 days: 7 of 35");
    expect(figure.props.accessibilityRole).toBe("text");
    const value = screen.getByTestId("stat-figure-value");
    expect(StyleSheet.flatten(value.props.style)).toMatchObject({ fontFamily: "InstrumentSerif-Regular", fontSize: 24, lineHeight: 28, color: colors.warning });
    // One line, shrunk to fit rather than broken in the middle of a number.
    expect(value.props).toMatchObject({ numberOfLines: 1, adjustsFontSizeToFit: true, minimumFontScale: 0.5 });
    expect(StyleSheet.flatten(screen.getByText(" of 35").props.style)).toMatchObject({ fontFamily: "Geist-Regular", fontSize: 13, color: colors.textMuted });
    expect(StyleSheet.flatten(screen.getByText("Filed after 45 days").props.style)).toMatchObject({ fontSize: 12, color: colors.textMuted });
  });

  it("is ink unless told what it means, may carry a note, and holds its place while loading", async () => {
    expect(statFigureLabel({ label: "Reported value", value: "$305.7B" })).toBe("Reported value: $305.7B");
    expect(statFigureLabel({ label: "Of the class", value: "4.8%", note: "common stock" })).toBe("Of the class: 4.8%, common stock");
    await render(<StatFigure value="$305.7B" label="Reported value" />);
    expect(StyleSheet.flatten(screen.getByTestId("stat-figure-value").props.style).color).toBe(colors.text);
    await render(<StatFigure value="4.8%" label="Of the class" note="common stock" />);
    expect(screen.getByText("common stock")).toBeTruthy();
    await render(<StatFigure value="" label="Filed" loading testID="loading" />);
    expect(screen.queryByTestId("stat-figure-value")).toBeNull();
    expect(screen.getByText("Filed")).toBeTruthy();
    await render(<StatFigure value="17" label="Positions" decorative testID="quiet-figure" />);
    expect(screen.queryByTestId("quiet-figure")).toBeNull();
    // A count goes in as it is.
    await render(<StatFigure value={17} label="Positions" />);
    expect(screen.getByLabelText("Positions: 17")).toBeTruthy();
    expect(screen.getByText("17")).toBeTruthy();
  });

  it("is laid out two or three across: three or fewer on one line, four as two rows of two", async () => {
    const widths = () => (screen.getByTestId("stat-figures").children as unknown as Node[]).map((cell) => flat(cell).width);
    const figure = (n: number) => <StatFigure key={n} value={String(n)} label={`Figure ${n}`} />;
    await render(<StatFigures>{[1, 2, 3].map(figure)}</StatFigures>);
    expect(widths().map((w) => parseFloat(String(w)))).toEqual([expect.closeTo(33.333, 2), expect.closeTo(33.333, 2), expect.closeTo(33.333, 2)]);
    await render(<StatFigures>{[1, 2].map(figure)}</StatFigures>);
    expect(widths()).toEqual(["50%", "50%"]);
    await render(<StatFigures>{[1, 2, 3, 4].map(figure)}</StatFigures>);
    expect(widths()).toEqual(["50%", "50%", "50%", "50%"]);
    await render(<StatFigures columns={2}>{[1, 2, 3].map(figure)}</StatFigures>);
    expect(widths()).toEqual(["50%", "50%", "50%"]);
    // A figure a page leaves out (no data) leaves no hole.
    await render(
      <StatFigures>
        {figure(1)}
        {null}
        {false}
        {figure(2)}
      </StatFigures>,
    );
    expect(widths()).toEqual(["50%", "50%"]);
    await render(<StatFigures>{null}</StatFigures>);
    expect(screen.queryByTestId("stat-figures")).toBeNull();
  });

  it("lands its figures one after another, and is still with Reduce Motion", async () => {
    jest.useFakeTimers();
    mockReduceMotion = false;
    await render(
      <StatFigures>
        <StatFigure value="35" label="First" />
        <StatFigure value="7" label="Second" />
        <StatFigure value="8" label="Third" />
      </StatFigures>,
    );
    const landing = () => screen.getAllByTestId("stat-figure-value").map((v) => moving(v.parent as unknown as Node).opacity as number);
    expect(landing()).toEqual([0, 0, 0]);
    await run(motion.stagger + 10);
    const early = landing();
    expect(early[0]).toBeGreaterThan(early[1]);
    expect(early[2]).toBe(0);
    await run(VIZ_MS + motion.stagger * 3);
    expect(landing()).toEqual([1, 1, 1]);
    jest.useRealTimers();
  });
});

describe("the hero's one picture (LeadText's visual slot)", () => {
  /** Test ids and words of the rendered tree, in reading order. */
  const order = (node: unknown, out: string[] = []): string[] => {
    if (typeof node === "string") out.push(node);
    else if (Array.isArray(node)) node.forEach((n) => order(n, out));
    else if (node && typeof node === "object") {
      const n = node as { props?: { testID?: string }; children?: unknown };
      if (n.props?.testID) out.push(`#${n.props.testID}`);
      order(n.children, out);
    }
    return out;
  };

  it("sits under the supporting line, the same distance below the words on every tab, before anything else the lead holds", async () => {
    const view = await render(
      <LeadText label="Largest recent sale" phrase={[{ text: "Pete Sessions sold Apple." }]} byline="Republican · Texas" visual={<View testID="picture" />}>
        <View testID="after" />
      </LeadText>,
    );
    const seen = order(view.toJSON());
    expect(seen.slice(seen.indexOf("#lead-visual"))).toEqual(["#lead-visual", "#picture", "#after"]);
    expect(seen.indexOf("#lead-visual")).toBeGreaterThan(seen.findIndex((s) => s.startsWith("Republican")));
    expect(flat(screen.getByTestId("lead-visual"))).toEqual({ marginTop: LEAD_VISUAL_GAP });
    expect(LEAD_VISUAL_GAP).toBe(14);
  });

  it("changes nothing for a lead without one", async () => {
    const view = await render(<LeadText label="Most bought" phrase={[{ text: "One insider bought." }]} byline="Last buy Nov 2." />);
    expect(screen.queryByTestId("lead-visual")).toBeNull();
    expect(order(view.toJSON())).toEqual(["Most bought", "One insider bought.", "Last buy Nov 2."]);
  });

  it("its skeleton keeps the picture's room, and only when asked", async () => {
    await render(<LeadSkeleton chart={false} visual={DELAY_TRACK_HEIGHT} />);
    expect(flat(screen.getByTestId("lead-skeleton-visual", hidden))).toMatchObject({ marginTop: LEAD_VISUAL_GAP, height: 52 });
    await render(<LeadSkeleton chart={false} />);
    expect(screen.queryByTestId("lead-skeleton-visual", hidden)).toBeNull();
  });
});
