/**
 * The floating tab bar: five labelled tabs in a capsule that stands clear of the home indicator,
 * the tick and the navigation on a press, the first read started as the finger lands, and the room
 * every tab's list leaves for it.
 */
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, fireEvent, render, screen } from "@testing-library/react-native";
import { Dimensions, StyleSheet, Text } from "react-native";

// An iPhone with a home indicator.
const mockInsets = { top: 59, bottom: 34, left: 0, right: 0 };
jest.mock("react-native-safe-area-context", () => {
  const React = require("react");
  // Built here: the factory runs before this file's own constants exist.
  const insets = { top: 59, bottom: 34, left: 0, right: 0 };
  return { useSafeAreaInsets: () => insets, SafeAreaInsetsContext: React.createContext(insets) };
});
jest.mock("../lib/haptics", () => ({ tick: jest.fn(), tap: jest.fn(), success: jest.fn() }));
const mockPrefetch = jest.fn();
jest.mock("../lib/prefetch", () => ({ prefetchTab: (client: unknown, name: string) => mockPrefetch(client, name) }));

import { useTabBarSpace } from "../components/Frosted";
import { quietText, secondaryText, setAccessibilitySettingsForTest } from "../lib/accessibilitySettings";
import { TAB_BAR, TAB_LABEL, tabBarFadeHeight, tabBarFrame, tabBarRoom, tabLabelScale, tabWidth } from "../lib/chrome";
import { tick } from "../lib/haptics";
import { TabBar } from "../navigation/TabBar";
import { colors, TYPE_SIZES } from "../theme";

const TABS = [
  ["Home", "Today"],
  ["Insiders", "Insiders"],
  ["Filings", "Filings"],
  ["Earnings", "Earnings"],
  ["Watchlist", "Watchlist"],
] as const;
const routes = TABS.map(([name]) => ({ key: `${name}-key`, name }));
const descriptors = Object.fromEntries(TABS.map(([name, title]) => [`${name}-key`, { options: { title } }]));

function setup(index = 0) {
  const navigation = { emit: jest.fn(() => ({ defaultPrevented: false })), navigate: jest.fn() };
  const client = new QueryClient();
  const props = { state: { index, routes }, descriptors, navigation, insets: mockInsets } as never;
  return { navigation, client, ui: <QueryClientProvider client={client}><TabBar {...(props as object as Parameters<typeof TabBar>[0])} /></QueryClientProvider> };
}

const style = (testID: string) => StyleSheet.flatten(screen.getByTestId(testID).props.style) as Record<string, number | string>;

afterEach(() => {
  setAccessibilitySettingsForTest(null);
  jest.clearAllMocks();
});

describe("the floating tab bar", () => {
  it("keeps five labelled tabs and says which one is current", async () => {
    await render(setup(1).ui);
    const tabs = screen.getAllByRole("tab");
    expect(tabs.map((t) => t.props.accessibilityLabel)).toEqual(["Today", "Insiders", "Filings", "Earnings", "Watchlist"]);
    expect(tabs.map((t) => t.props.accessibilityState.selected)).toEqual([false, true, false, false, false]);
    for (const [, title] of TABS) expect(screen.getByText(title)).toBeTruthy();
    // The current tab's word is ink; the rest are the muted grey.
    expect(StyleSheet.flatten(screen.getByText("Insiders").props.style).color).toBe(colors.text);
    expect(StyleSheet.flatten(screen.getByText("Today").props.style).color).toBe(colors.textMuted);
    expect(screen.getByTestId("tab-bar").props.accessibilityRole).toBe("tablist");
  });

  it("is a capsule inset from the screen's edges, above the home indicator, with the page fading out under it", async () => {
    await render(setup().ui);
    const window = Dimensions.get("window");
    const frame = tabBarFrame(window.width, mockInsets.bottom);
    const capsule = style("tab-bar");
    expect(capsule).toMatchObject({ position: "absolute", left: frame.left, width: frame.width, bottom: frame.bottom, height: TAB_BAR.height });
    // Fully rounded, floating over the page (it is not in the layout: the page runs on beneath it).
    expect(capsule.borderRadius).toBe(TAB_BAR.height / 2);
    expect(capsule.bottom).toBeGreaterThanOrEqual(13 + 8);
    expect(typeof capsule.boxShadow).toBe("string");
    // The fade reaches from above the capsule to the bottom of the screen and never takes a touch.
    const edge = screen.getByTestId("tab-bar-edge", { includeHiddenElements: true });
    expect(StyleSheet.flatten(edge.props.style)).toMatchObject({ position: "absolute", bottom: 0, height: tabBarFadeHeight(mockInsets.bottom), pointerEvents: "none" });
    expect(tabBarFadeHeight(mockInsets.bottom)).toBeGreaterThan(frame.bottom + frame.height);
  });

  it("opens a tab on a press, with a selection tick, and does nothing on the current one", async () => {
    const { ui, navigation } = setup(0);
    await render(ui);
    await fireEvent.press(screen.getByText("Filings"));
    expect(navigation.emit).toHaveBeenCalledWith({ type: "tabPress", target: "Filings-key", canPreventDefault: true });
    expect(tick).toHaveBeenCalledTimes(1);
    expect(navigation.navigate).toHaveBeenCalledWith("Filings", undefined);
    // The current tab: the event still goes out (a screen may scroll to its top), nothing else.
    await fireEvent.press(screen.getByText("Today"));
    expect(navigation.emit).toHaveBeenCalledTimes(2);
    expect(tick).toHaveBeenCalledTimes(1);
    expect(navigation.navigate).toHaveBeenCalledTimes(1);
  });

  it("starts the tab's first read the moment a finger lands on it", async () => {
    const { ui, client } = setup(0);
    await render(ui);
    await fireEvent(screen.getByLabelText("Insiders"), "pressIn");
    expect(mockPrefetch).toHaveBeenCalledWith(client, "Insiders");
    // Not for the tab already open.
    await fireEvent(screen.getByLabelText("Today"), "pressIn");
    expect(mockPrefetch).toHaveBeenCalledTimes(1);
    await fireEvent(screen.getByLabelText("Insiders"), "pressOut");
  });

  it("passes a long press on", async () => {
    const { ui, navigation } = setup(0);
    await render(ui);
    await fireEvent(screen.getByLabelText("Earnings"), "longPress");
    expect(navigation.emit).toHaveBeenCalledWith({ type: "tabLongPress", target: "Earnings-key" });
  });

  it("sets its words on the type scale and lets them grow only as far as the longest fits", async () => {
    await render(setup().ui);
    const word = screen.getByText("Watchlist");
    expect(StyleSheet.flatten(word.props.style)).toMatchObject({ fontSize: TAB_LABEL.fontSize, fontFamily: "Geist-Medium" });
    expect(TYPE_SIZES).toContain(TAB_LABEL.fontSize);
    const tab = tabWidth(tabBarFrame(Dimensions.get("window").width, mockInsets.bottom).width, TABS.length);
    expect(word.props.maxFontSizeMultiplier).toBe(tabLabelScale(tab));
    expect(word.props.numberOfLines).toBe(1);
  });

  it("steps the resting words up and gets a definite edge with Increase Contrast", async () => {
    await render(setup().ui);
    expect(style("tab-bar").borderWidth).toBeUndefined();
    await act(async () => setAccessibilitySettingsForTest({ increaseContrast: true }));
    expect(StyleSheet.flatten(screen.getByText("Earnings").props.style).color).toBe(quietText(true));
    expect(quietText(true)).not.toBe(colors.textMuted);
    expect(secondaryText(true)).toBe(colors.text);
    expect(style("tab-bar").borderWidth).toBe(1);
  });

  it("is solid with Reduce Transparency", async () => {
    await render(setup().ui);
    expect(screen.getByTestId("frosted-blur")).toBeTruthy();
    await act(async () => setAccessibilitySettingsForTest({ reduceTransparency: true }));
    expect(screen.queryByTestId("frosted-blur")).toBeNull();
    expect(StyleSheet.flatten(screen.getByTestId("frosted-solid").props.style)).toMatchObject({ backgroundColor: colors.surface, borderRadius: TAB_BAR.height / 2 });
  });
});

describe("the room a tab leaves for the bar", () => {
  it("reaches from the bottom of the screen to the bar's top, on every platform", async () => {
    function Probe() {
      return <Text testID="space">{String(useTabBarSpace())}</Text>;
    }
    await render(<Probe />);
    const space = Number(screen.getByTestId("space").props.children);
    expect(space).toBe(tabBarRoom(mockInsets.bottom));
    // The capsule's own bottom edge plus its height: a list padded by this ends above the bar.
    expect(space).toBe(tabBarFrame(390, mockInsets.bottom).bottom + TAB_BAR.height);
  });
});
