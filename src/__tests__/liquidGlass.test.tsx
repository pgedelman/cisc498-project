/**
 * The tab bar's material on iOS 26 and later: the system's Liquid Glass (expo-glass-effect), behind
 * one switch, and only where the phone has it. The package is stood in for here, so each answer it
 * can give is covered whether or not it is installed in this checkout.
 */
import { act, render, screen } from "@testing-library/react-native";
import { Platform, StyleSheet } from "react-native";

const mockGlass = { liquid: true, api: true, throws: false };
jest.mock(
  "expo-glass-effect",
  () => {
    const { View } = require("react-native");
    const React = require("react");
    return {
      GlassView: (props: object) => React.createElement(View, { testID: "glass-view", ...props }),
      isLiquidGlassAvailable: () => {
        if (mockGlass.throws) throw new Error("Cannot find native module 'ExpoGlassEffect'");
        return mockGlass.liquid;
      },
      isGlassEffectAPIAvailable: () => mockGlass.api,
    };
  },
  { virtual: true },
);

import { FrostedFill, LIQUID_GLASS, liquidGlass, resetLiquidGlassForTest } from "../components/Frosted";
import { setAccessibilitySettingsForTest } from "../lib/accessibilitySettings";
import { colors, getScheme } from "../theme";

const platform = Platform.OS;
beforeEach(() => {
  Object.assign(mockGlass, { liquid: true, api: true, throws: false });
  resetLiquidGlassForTest();
});
afterEach(() => {
  Object.defineProperty(Platform, "OS", { value: platform, configurable: true });
  setAccessibilitySettingsForTest(null);
  resetLiquidGlassForTest();
});

const bar = <FrostedFill edge="none" tint={colors.surface} radius={30} blur glass />;

describe("Liquid Glass", () => {
  it("is on by default, behind one switch", () => {
    expect(LIQUID_GLASS).toBe(true);
  });

  it("is the tab bar's material where the system has it: the app's mode, the bar's corners, a tint of its colour", async () => {
    expect(liquidGlass()).toBe(true);
    await render(bar);
    expect(screen.getByTestId("frosted-glass")).toBeTruthy();
    expect(screen.queryByTestId("frosted-blur")).toBeNull();
    const glass = screen.getByTestId("glass-view");
    expect(glass.props.glassEffectStyle).toBe("regular");
    // The app's own mode, which Settings can pin apart from the phone's.
    expect(glass.props.colorScheme).toBe(getScheme());
    expect(StyleSheet.flatten(glass.props.style).borderRadius).toBe(30);
    expect(glass.props.tintColor).toMatch(/^rgba\(25,23,20,0\.\d+\)$/);
  });

  it("gives way to a solid bar with Reduce Transparency", async () => {
    await render(bar);
    await act(async () => setAccessibilitySettingsForTest({ reduceTransparency: true }));
    expect(screen.queryByTestId("frosted-glass")).toBeNull();
    expect(StyleSheet.flatten(screen.getByTestId("frosted-solid").props.style).backgroundColor).toBe(colors.surface);
  });

  it("is never used for a bar that did not ask for it (a pushed page's header)", async () => {
    await render(<FrostedFill edge="bottom" />);
    expect(screen.queryByTestId("frosted-glass")).toBeNull();
    expect(screen.getByTestId("frosted-blur")).toBeTruthy();
  });

  it.each([
    ["an iPhone before iOS 26", { liquid: false }],
    ["an iOS 26 beta without the glass API", { api: false }],
    ["a build without the native half", { throws: true }],
  ])("falls back to the frosted bar on %s", async (_, answer) => {
    Object.assign(mockGlass, answer);
    expect(liquidGlass()).toBe(false);
    await render(bar);
    expect(screen.queryByTestId("frosted-glass")).toBeNull();
    expect(screen.getByTestId("frosted-blur")).toBeTruthy();
  });

  it("is not looked for off the iPhone", async () => {
    Object.defineProperty(Platform, "OS", { value: "android", configurable: true });
    expect(liquidGlass()).toBe(false);
  });

  it("asks the system once", () => {
    expect(liquidGlass()).toBe(true);
    mockGlass.liquid = false;
    // The answer cannot change while the app runs.
    expect(liquidGlass()).toBe(true);
  });
});
