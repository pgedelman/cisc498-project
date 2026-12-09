import { act, render, screen } from "@testing-library/react-native";
import { StyleSheet } from "react-native";
import { LiveFigures } from "../components/LiveFigures";
import { TickingNumber } from "../components/TickingNumber";
import { changedCount, livePrice, nextTick, odometerSlots, tickDirection, tickSlots, cellWidth, digitCell } from "../lib/ticking";
import { HERO } from "../components/AppText";
import { colors, motion } from "../theme";

let mockReduceMotion = false;
jest.mock("react-native-reanimated", () => ({
  __esModule: true,
  ...jest.requireActual("react-native-reanimated"),
  useReducedMotion: () => mockReduceMotion,
}));

const seen = (symbol: string, value: number | null, armed = true) => ({ symbol, value, armed, text: value === null ? "" : value.toFixed(2) });

describe("which way a price moved", () => {
  it("is up, down or nothing", () => {
    expect(tickDirection(10, 10.01)).toBe("up");
    expect(tickDirection(10, 9.99)).toBe("down");
    expect(tickDirection(10, 10)).toBeNull();
    expect(tickDirection(null, 10)).toBeNull();
    expect(tickDirection(10, undefined)).toBeNull();
    expect(tickDirection(10, Number.NaN)).toBeNull();
  });
});

describe("which digits changed", () => {
  it("marks only the characters that differ", () => {
    const slots = tickSlots("$192.57", "$192.64");
    expect(slots.map((s) => s.to).join("")).toBe("$192.64");
    expect(slots.filter((s) => s.changed).map((s) => `${s.from}>${s.to}`)).toEqual(["5>6", "7>4"]);
    expect(changedCount("$192.57", "$192.57")).toBe(0);
  });

  it("lines the two numbers up from the right when one is longer", () => {
    const grew = tickSlots("$99.98", "$100.02");
    // The point stays where it was; every digit and the "$" are new in their place.
    expect(grew.map((s) => s.changed)).toEqual([true, true, true, true, false, true, true]);
    expect(grew[0]).toMatchObject({ from: "", to: "$" });
    expect(grew[1]).toMatchObject({ from: "$", to: "1" });
    const shrank = tickSlots("$100.02", "$99.98");
    expect(shrank).toHaveLength(6);
    expect(shrank[0]).toMatchObject({ from: "1", to: "$", changed: true });
  });

  it("keys a character by its place from the right, so cents keep their slots", () => {
    expect(tickSlots("9.99", "10.01").map((s) => s.key)).toEqual(["r4", "r3", "r2", "r1", "r0"]);
  });

  it("handles a sign that flips", () => {
    expect(tickSlots("+0.02%", "−0.01%").filter((s) => s.changed).map((s) => s.to)).toEqual(["−", "1"]);
  });
});

describe("when a change is a tick", () => {
  it("is one for a real move of the same symbol", () => {
    expect(nextTick(seen("NVDA", 192.57), seen("NVDA", 192.64))).toEqual({ direction: "up", from: "192.57" });
    expect(nextTick(seen("NVDA", 192.57), seen("NVDA", 192.5))).toEqual({ direction: "down", from: "192.57" });
  });

  it("never is on first sight or when a row is reused for another symbol", () => {
    expect(nextTick(null, seen("NVDA", 192.57))).toBeNull();
    expect(nextTick(seen("NVDA", 192.57), seen("KO", 71.2))).toBeNull();
  });

  it("is not one when the number only just became live, or stopped being live", () => {
    expect(nextTick(seen("NVDA", 190, false), seen("NVDA", 192.57))).toBeNull();
    expect(nextTick(seen("NVDA", 192.57), seen("NVDA", 190, false))).toBeNull();
  });

  it("is not one when the writing does not change or a value is unknown", () => {
    expect(nextTick(seen("NVDA", 192.571), seen("NVDA", 192.572))).toBeNull();
    expect(nextTick(seen("NVDA", null), seen("NVDA", 192.57))).toBeNull();
  });
});

describe("the last trade over the quote", () => {
  it("measures a streamed trade against the quote's previous close", () => {
    expect(livePrice({ current: 101, previousClose: 100 }, undefined)).toEqual({ price: 101, change: expect.closeTo(0.01, 6) });
    expect(livePrice({ current: 101, previousClose: 100 }, 102)).toEqual({ price: 102, change: expect.closeTo(0.02, 6) });
  });

  it("has no move without a previous close, and nothing without a price", () => {
    expect(livePrice({ current: 101, previousClose: null }, 102)).toEqual({ price: 102, change: null });
    expect(livePrice(null, undefined)).toBeNull();
    expect(livePrice({ current: 0, previousClose: 100 }, 0)).toBeNull();
  });
});

const flat = (node: { props: { style?: unknown } }) => StyleSheet.flatten(node.props.style as never) as { color?: string; opacity?: number };
const price = (value: number, symbol = "NVDA", extra: object = {}) => (
  <TickingNumber value={value} text={`$${value.toFixed(2)}`} symbol={symbol} testID="price" {...extra} />
);
/** The slots in mid-roll. They are hidden from screen readers, so they are asked for explicitly. */
const rolls = () => screen.queryAllByTestId("tick-roll", { includeHiddenElements: true });
const settle = () =>
  act(async () => {
    jest.advanceTimersByTime(motion.tickHold + motion.tickFade + 60);
  });

describe("TickingNumber", () => {
  beforeEach(() => {
    jest.useFakeTimers();
    mockReduceMotion = false;
  });
  afterEach(() => {
    jest.useRealTimers();
  });

  it("shows the number plainly the first time, with nothing rolling", async () => {
    await render(price(192.57));
    expect(screen.getByText("$192.57")).toBeTruthy();
    expect(rolls()).toHaveLength(0);
  });

  it("rolls only the digits that changed, then goes back to one piece of text", async () => {
    const view = await render(price(192.57));
    await view.rerender(price(192.64));
    // "5" to "6" and "7" to "4": two rolling slots, each with the old and the new digit.
    expect(rolls()).toHaveLength(2);
    expect(flat(screen.getByText("$192.64")).opacity).toBe(0);
    await settle();
    expect(rolls()).toHaveLength(0);
    expect(flat(screen.getByText("$192.64")).opacity).toBeUndefined();
  });

  it("starts a new roll when a tick interrupts another, and the first one's timer does not end it early", async () => {
    const view = await render(price(192.57));
    await view.rerender(price(192.64));
    await act(async () => {
      jest.advanceTimersByTime(120);
    });
    await view.rerender(price(193.64));
    expect(rolls()).toHaveLength(1);
    await act(async () => {
      jest.advanceTimersByTime(motion.tickHold + motion.tickFade - 100);
    });
    expect(rolls()).toHaveLength(1);
    await act(async () => {
      jest.advanceTimersByTime(200);
    });
    expect(rolls()).toHaveLength(0);
  });

  it("does not tick when the row is reused for another symbol", async () => {
    const view = await render(price(192.57, "NVDA"));
    await view.rerender(price(71.2, "KO"));
    expect(screen.getByText("$71.20")).toBeTruthy();
    expect(rolls()).toHaveLength(0);
    // The reused row ticks normally afterwards.
    await view.rerender(price(71.25, "KO"));
    expect(rolls()).toHaveLength(1);
  });

  it("stays quiet while it is not live, and when it first becomes live", async () => {
    const view = await render(price(190, "NVDA", { armed: false }));
    await view.rerender(price(191, "NVDA", { armed: false }));
    expect(rolls()).toHaveLength(0);
    await view.rerender(price(192.57, "NVDA", { armed: true }));
    expect(rolls()).toHaveLength(0);
    await view.rerender(price(192.58, "NVDA", { armed: true }));
    expect(rolls()).toHaveLength(1);
  });

  it("reads out the plain number, never digit by digit", async () => {
    const view = await render(price(192.57));
    expect(screen.getByLabelText("$192.57")).toBeTruthy();
    await view.rerender(price(192.64));
    expect(screen.getByTestId("price").props.accessibilityLabel).toBe("$192.64");
    expect(screen.getByTestId("price").props.accessibilityRole).toBe("text");
  });

  it("with Reduce Motion nothing rolls: the colour changes, then goes back", async () => {
    mockReduceMotion = true;
    const view = await render(price(192.57));
    const resting = flat(screen.getByText("$192.57")).color;
    await view.rerender(price(192.5));
    expect(rolls()).toHaveLength(0);
    expect(flat(screen.getByText("$192.50")).color).toBe(colors.sell);
    expect(flat(screen.getByText("$192.50")).opacity).toBeUndefined();
    await settle();
    expect(flat(screen.getByText("$192.50")).color).toBe(resting);
  });

  it("a split number (the serif price) is drawn digit by digit and rolls in place", async () => {
    const view = await render(price(192.57, "NVDA", { split: true, variant: "hero" }));
    expect(screen.getByLabelText("$192.57")).toBeTruthy();
    expect(rolls()).toHaveLength(0);
    await view.rerender(price(192.67, "NVDA", { split: true, variant: "hero" }));
    expect(rolls()).toHaveLength(1);
    await settle();
    expect(rolls()).toHaveLength(0);
  });
});

describe("LiveFigures", () => {
  it("outside a live list shows the stored close and its move, as before", async () => {
    await render(<LiveFigures ticker="KO" closes={[70, 71.4]} />);
    expect(screen.getByText("$71.40")).toBeTruthy();
    expect(screen.getByText("+2.00%")).toBeTruthy();
  });

  it("shows nothing without a price", async () => {
    await render(<LiveFigures ticker="KO" closes={[]} />);
    expect(screen.queryByTestId("price-KO")).toBeNull();
  });
});

describe("numbers that roll in like an odometer (the company price, a buy story's amount)", () => {
  beforeEach(() => {
    jest.useFakeTimers();
    mockReduceMotion = false;
  });
  afterEach(() => jest.useRealTimers());
  const run = (ms: number) =>
    act(async () => {
      jest.advanceTimersByTime(ms);
    });

  it("turns each digit's wheel through every digit on the way, up for a rise, down for a fall, wrapping like a counter", () => {
    // Arriving: every digit rolls up from 0; zeros, the "$" and the point stand still.
    const arriving = odometerSlots("", "$11.60");
    expect(arriving.filter((s) => s.strip).map((s) => s.strip!.join(""))).toEqual(["01", "01", "0123456"]);
    expect(arriving.filter((s) => s.strip).map((s) => s.order)).toEqual([0, 1, 2]);
    // A close giving way to the quote: only the digits that differ turn.
    const up = odometerSlots("$11.58", "$11.61", "up");
    expect(up.filter((s) => s.strip).map((s) => s.strip!.join(""))).toEqual(["56", "8901"]);
    const down = odometerSlots("$11.61", "$11.58", "down");
    expect(down.filter((s) => s.strip).map((s) => s.strip!.join(""))).toEqual(["65", "1098"]);
  });

  it("rolls in on the UI thread the first time, then is one piece of text again", async () => {
    await render(<TickingNumber value={11.61} text="$11.61" symbol="STWD" rollIn split digitWidth={HERO.digit} variant="hero" testID="price" />);
    // One wheel per digit that is not 0.
    expect(screen.getAllByTestId("odometer-wheel", { includeHiddenElements: true }).length).toBe(4);
    await run(2000);
    expect(screen.queryAllByTestId("odometer-wheel", { includeHiddenElements: true })).toHaveLength(0);
    expect(screen.getByLabelText("$11.61")).toBeTruthy();
  });

  it("rolls the digits that differ when what it stands for changes, and never while scrubbing", async () => {
    const view = await render(<TickingNumber value={11.58} text="$11.58" symbol="STWD" settle="close" split variant="hero" />);
    expect(screen.queryAllByTestId("odometer-wheel", { includeHiddenElements: true })).toHaveLength(0);
    await view.rerender(<TickingNumber value={11.61} text="$11.61" symbol="STWD" settle="live" split variant="hero" />);
    expect(screen.getAllByTestId("odometer-wheel", { includeHiddenElements: true }).length).toBe(2);
    await run(2000);
    await view.rerender(<TickingNumber value={11.2} text="$11.20" symbol="STWD" settle="scrub" instant split variant="hero" />);
    expect(screen.queryAllByTestId("odometer-wheel", { includeHiddenElements: true })).toHaveLength(0);
  });

  it("with Reduce Motion simply shows the value", async () => {
    mockReduceMotion = true;
    await render(<TickingNumber value={11.61} text="$11.61" symbol="STWD" rollIn split variant="hero" />);
    expect(screen.queryAllByTestId("odometer-wheel", { includeHiddenElements: true })).toHaveLength(0);
    expect(screen.getByLabelText("$11.61")).toBeTruthy();
  });
});

describe("the hero price in cells of one width", () => {
  // Instrument Serif's advances, as fractions of the type size (read from the font file).
  const ADVANCE: Record<string, number> = { $: 0.417, ".": 0.213, ",": 0.217, "0": 0.46, "1": 0.249, "8": 0.433 };
  const advance = (char: string) => ADVANCE[char] ?? 0.4;

  it("gives every digit the same cell and leaves everything else alone", () => {
    const widths = [..."0123456789"].map((d) => digitCell(d, HERO.size, HERO.digit));
    expect(new Set(widths).size).toBe(1);
    expect(widths[0]).toBeCloseTo(HERO.size * HERO.digit, 2);
    for (const char of ["$", ".", ",", "+", "−", "%", " "]) expect(digitCell(char, HERO.size, HERO.digit)).toBeNull();
    expect(digitCell("7", HERO.size, undefined)).toBeNull();
  });

  it("keeps a price the same width whatever its digits are, so a tick never moves its neighbours", () => {
    const width = (text: string) => cellWidth(text, HERO.size, HERO.digit, advance, HERO.tracking);
    expect(width("$111.11")).toBe(width("$888.08"));
    expect(width("$4,238.57")).toBe(width("$1,111.11"));
  });

  it("leaves room between two of the widest digits", () => {
    // A zero's ink is 0.388 of the type size wide (36 to 424 of 1000 units).
    expect(HERO.digit).toBeGreaterThan(0.388 + 0.03);
  });

  it("fits a four-digit price with cents on an iPhone's line without shrinking", () => {
    const line = 390 - 24 * 2;
    expect(cellWidth("$4,238.57", HERO.size, HERO.digit, advance, HERO.tracking)).toBeLessThanOrEqual(line);
    expect(cellWidth("$38.42", HERO.size, HERO.digit, advance, HERO.tracking)).toBeLessThan(line * 0.75);
  });
});
