import { act, render, renderHook } from "@testing-library/react-native";
import { Platform } from "react-native";
import { KeyholeMark } from "../components/KeyholeMark";
import {
  contentShift,
  dotScale,
  holdOffset,
  MARK_HEIGHT,
  markOpacity,
  markTop,
  MIN_SHOWN_MS,
  NEVER_STARTED_MS,
  PULL_HOLD,
  PULL_TRIGGER,
  pullProgress,
  settleDelay,
} from "../lib/pullRefresh";

describe("pull-to-refresh geometry", () => {
  it("measures the pull against the trigger", () => {
    expect(pullProgress(0)).toBe(0);
    expect(pullProgress(PULL_TRIGGER / 2)).toBe(0.5);
    expect(pullProgress(PULL_TRIGGER * 3)).toBe(1);
    expect(pullProgress(-20)).toBe(0);
  });

  it("holds the page open while loading without adding to the pull", () => {
    // At the moment of release the pull is past the held room: nothing is added.
    expect(holdOffset(PULL_TRIGGER, 1)).toBe(0);
    // As the pull springs back, the offset makes up the difference, so the page rests at the held room.
    expect(holdOffset(20, 1)).toBe(PULL_HOLD - 20);
    expect(holdOffset(0, 1)).toBe(PULL_HOLD);
    for (const pull of [0, 10, 40, PULL_HOLD, 90]) {
      expect(Math.max(0, pull) + holdOffset(pull, 1)).toBe(contentShift(pull, 1));
      expect(contentShift(pull, 1)).toBeGreaterThanOrEqual(PULL_HOLD);
    }
    // Not loading: the page is exactly where the finger put it.
    expect(holdOffset(30, 0)).toBe(0);
    expect(contentShift(30, 0)).toBe(30);
    // Closing: the room shrinks with `hold`.
    expect(contentShift(0, 0.5)).toBe(PULL_HOLD / 2);
  });

  it("shows the mark only once the gap can hold it, centred below the status bar", () => {
    expect(markOpacity(0)).toBe(0);
    expect(markOpacity(16)).toBe(0);
    expect(markOpacity(PULL_HOLD)).toBe(1);
    // Held open under a 59pt status bar: centred between it and the page's first line (12pt of padding).
    expect(markTop(PULL_HOLD, 59)).toBe(59 + (PULL_HOLD + 12 - MARK_HEIGHT) / 2);
    // Never above the status bar.
    expect(markTop(0, 59)).toBeGreaterThanOrEqual(59);
  });

  it("grows the dot with the pull, swells it at the trigger and beats it while loading", () => {
    expect(dotScale(0, 0, 0, 0)).toBe(0);
    expect(dotScale(1, 0, 0, 0)).toBeCloseTo(1);
    expect(dotScale(0.5, 0, 0, 0)).toBeLessThan(0.5);
    expect(dotScale(1, 0, 1, 0)).toBeCloseTo(1.28);
    const low = dotScale(0, 1, 0, 0);
    const high = dotScale(0, 1, 0, 1);
    expect(low).toBeCloseTo(0.82);
    expect(high).toBeCloseTo(1.32);
    // The dot must stay inside the keyhole: the hole is 66/41 of the dot.
    expect(high * 1.0).toBeLessThan(66 / 41);
    expect(dotScale(1, 0, 1, 0)).toBeLessThan(66 / 41);
  });

  it("keeps the mark long enough to be seen, and gives up if loading never starts", () => {
    expect(settleDelay(true, 100)).toBe(MIN_SHOWN_MS - 100);
    expect(settleDelay(true, 5000)).toBe(0);
    expect(settleDelay(false, 0)).toBe(NEVER_STARTED_MS);
    expect(settleDelay(false, 5000)).toBe(0);
  });
});

it("draws the Keyhole P at the logo's proportions", async () => {
  const view = await render(<KeyholeMark height={557} style={{ margin: 0 }} />);
  const root = view.toJSON() as unknown as { props: { style: { width?: number; height?: number }[] } };
  const size = Object.assign({}, ...root.props.style.flat());
  expect(size).toMatchObject({ width: 420, height: 557 });
});

describe("useBrandRefresh", () => {
  const original = Platform.OS;
  afterEach(() => {
    Object.defineProperty(Platform, "OS", { value: original, configurable: true });
  });

  it("keeps the platform control on Android, in the app's colours", async () => {
    Object.defineProperty(Platform, "OS", { value: "android", configurable: true });
    const { useBrandRefresh, brandRefresh } = require("../components/BrandRefresh");
    expect(brandRefresh()).toBe(false);
    const onRefresh = jest.fn();
    const hook = await renderHook(() => useBrandRefresh(true, onRefresh));
    expect(hook.result.current.state).toBeNull();
    const control = hook.result.current.scroll.refreshControl;
    expect(control.props.refreshing).toBe(true);
    control.props.onRefresh();
    expect(onRefresh).toHaveBeenCalled();
    // The list's position is still read there: it is what settles the tab's header, on every platform.
    expect(hook.result.current.scroll.onScroll).toBeDefined();
    expect(hook.result.current.scroll.scrollEventThrottle).toBe(16);
    expect(hook.result.current.frame.scrollY.value).toBe(0);
    // No pull of its own: the platform's control does the pulling.
    const listeners = hook.result.current.scroll.onScroll.workletEventHandler.listeners;
    await act(async () => listeners.onScroll({ nativeEvent: { contentOffset: { x: 0, y: -90 } } }));
    expect(hook.result.current.frame.scrollY.value).toBe(-90);
    expect(hook.result.current.frame.shift.value).toBe(0);
  });

  it("draws its own on the iPhone: a scroll handler and no platform control", async () => {
    Object.defineProperty(Platform, "OS", { value: "ios", configurable: true });
    const { useBrandRefresh, brandRefresh } = require("../components/BrandRefresh");
    expect(brandRefresh()).toBe(true);
    const hook = await renderHook(() => useBrandRefresh(false, () => {}));
    expect(hook.result.current.state).not.toBeNull();
    expect(hook.result.current.scroll.refreshControl).toBeUndefined();
    expect(hook.result.current.scroll.onScroll).toBeDefined();
    expect(hook.result.current.scroll.alwaysBounceVertical).toBe(true);
    await act(async () => {});
    // One handler reads both: how far the page is pulled down, and how far it has scrolled under its header.
    const listeners = hook.result.current.scroll.onScroll.workletEventHandler.listeners;
    await act(async () => listeners.onScroll({ nativeEvent: { contentOffset: { x: 0, y: -30 }, contentInset: { top: 0 } } }));
    expect(hook.result.current.state.pull.value).toBe(30);
    expect(hook.result.current.frame.scrollY.value).toBe(-30);
    await act(async () => listeners.onScroll({ nativeEvent: { contentOffset: { x: 0, y: 200 }, contentInset: { top: 0 } } }));
    expect(hook.result.current.state.pull.value).toBe(0);
    expect(hook.result.current.frame.scrollY.value).toBe(200);
  });
});
