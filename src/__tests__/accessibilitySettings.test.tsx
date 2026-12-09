import { act, render, screen } from "@testing-library/react-native";
import { AccessibilityInfo, Platform, StyleSheet, Text, View } from "react-native";
import { FrostedFill } from "../components/Frosted";
import { Divider, RowDivider } from "../components/ui";
import {
  accessibilitySettings,
  hairline,
  HIGH_CONTRAST,
  quietText,
  secondaryText,
  setAccessibilitySettingsForTest,
  useIncreaseContrast,
  useReduceTransparency,
} from "../lib/accessibilitySettings";
import { contrast } from "../lib/contrast";
import { colors, getScheme, type Scheme, setScheme } from "../theme";

const info = AccessibilityInfo as unknown as Record<string, jest.Mock>;

function Probe({ id = "probe" }: { id?: string }) {
  return <Text testID={id}>{`${useReduceTransparency() ? "solid" : "frosted"}/${useIncreaseContrast() ? "more" : "usual"}`}</Text>;
}

/** The listener the store gave the system for an event. */
function listener(event: string): (on: boolean) => void {
  const call = info.addEventListener.mock.calls.find(([name]) => name === event);
  if (!call) throw new Error(`nothing listens for ${event}`);
  return call[1];
}

function inScheme<T>(scheme: Scheme, read: () => T): T {
  const before = getScheme();
  setScheme(scheme);
  try {
    return read();
  } finally {
    setScheme(before);
  }
}

const flatten = (testID: string) => StyleSheet.flatten(screen.getByTestId(testID).props.style) as Record<string, unknown>;

const platform = Platform.OS;
afterEach(() => {
  setAccessibilitySettingsForTest(null);
  Object.defineProperty(Platform, "OS", { value: platform, configurable: true });
  jest.clearAllMocks();
  info.isReduceTransparencyEnabled.mockImplementation(() => Promise.resolve(false));
  info.isDarkerSystemColorsEnabled.mockImplementation(() => Promise.resolve(false));
  info.isHighTextContrastEnabled.mockImplementation(() => Promise.resolve(false));
});

describe("the phone's accessibility settings", () => {
  it("are asked for once, the first time something needs them, and then followed as they change", async () => {
    info.isReduceTransparencyEnabled.mockImplementation(() => Promise.resolve(true));
    expect(info.isReduceTransparencyEnabled).not.toHaveBeenCalled();
    await render(
      <>
        <Probe id="a" />
        <Probe id="b" />
      </>,
    );
    await act(async () => {});
    expect(screen.getByTestId("a").props.children).toBe("solid/usual");
    expect(screen.getByTestId("b").props.children).toBe("solid/usual");
    // Two readers, one question.
    expect(info.isReduceTransparencyEnabled).toHaveBeenCalledTimes(1);
    expect(info.isDarkerSystemColorsEnabled).toHaveBeenCalledTimes(1);

    // Increase Contrast is switched on while the app is open.
    await act(async () => listener("darkerSystemColorsChanged")(true));
    expect(screen.getByTestId("a").props.children).toBe("solid/more");
    // Reduce Transparency is switched off again.
    await act(async () => listener("reduceTransparencyChanged")(false));
    expect(screen.getByTestId("b").props.children).toBe("frosted/more");
    expect(accessibilitySettings()).toEqual({ reduceTransparency: false, increaseContrast: true });
  });

  it("reads High contrast text on Android, where there is no Increase Contrast", async () => {
    Object.defineProperty(Platform, "OS", { value: "android", configurable: true });
    info.isHighTextContrastEnabled.mockImplementation(() => Promise.resolve(true));
    await render(<Probe />);
    await act(async () => {});
    expect(screen.getByTestId("probe").props.children).toBe("frosted/more");
    expect(info.isDarkerSystemColorsEnabled).not.toHaveBeenCalled();
    await act(async () => listener("highTextContrastChanged")(false));
    expect(screen.getByTestId("probe").props.children).toBe("frosted/usual");
  });

  it("stay off, and nothing throws, when the system does not answer", async () => {
    info.isReduceTransparencyEnabled.mockImplementation(() => undefined);
    info.isDarkerSystemColorsEnabled.mockImplementation(() => {
      throw new Error("not on this phone");
    });
    info.addEventListener.mockImplementationOnce(() => {
      throw new Error("no such event");
    });
    await render(<Probe />);
    await act(async () => {});
    expect(screen.getByTestId("probe").props.children).toBe("frosted/usual");
  });
});

describe("with Increase Contrast", () => {
  it.each(["dark", "light"] as const)("quiet text steps up to 7:1 on the page and every surface a row sits on (%s)", (scheme) => {
    inScheme(scheme, () => {
      expect(quietText(false)).toBe(colors.textMuted);
      expect(secondaryText(false)).toBe(colors.textSecondary);
      for (const ground of [colors.background, colors.surface]) {
        expect(contrast(quietText(true), ground)).toBeGreaterThanOrEqual(HIGH_CONTRAST);
        expect(contrast(secondaryText(true), ground)).toBeGreaterThanOrEqual(HIGH_CONTRAST);
        // A step up, never down.
        expect(contrast(quietText(true), ground)).toBeGreaterThan(contrast(quietText(false), ground));
      }
    });
  });

  it.each(["dark", "light"] as const)("a hairline is a full point of a stronger grey (%s)", (scheme) => {
    inScheme(scheme, () => {
      const usual = hairline(false);
      const strong = hairline(true);
      expect(usual).toEqual({ color: colors.border, width: StyleSheet.hairlineWidth });
      expect(strong.width).toBe(1);
      expect(contrast(strong.color, colors.background)).toBeGreaterThan(contrast(usual.color, colors.background) * 1.3);
    });
  });

  it("the dividers between rows and inside a card are drawn that way", async () => {
    function Lines() {
      return (
        <View testID="lines">
          <RowDivider />
          <Divider inset={12} />
        </View>
      );
    }
    await render(<Lines />);
    const lines = () => (screen.getByTestId("lines").children as unknown as { props: { style: unknown } }[]).map((node) => StyleSheet.flatten(node.props.style as never) as Record<string, unknown>);
    expect(lines().map((l) => [l.height, l.backgroundColor])).toEqual([
      [StyleSheet.hairlineWidth, colors.border],
      [StyleSheet.hairlineWidth, colors.border],
    ]);
    await act(async () => setAccessibilitySettingsForTest({ increaseContrast: true }));
    expect(lines().map((l) => [l.height, l.backgroundColor])).toEqual([
      [1, colors.textFaint],
      [1, colors.textFaint],
    ]);
    // The row divider keeps the gutter; the card's keeps its inset.
    expect(lines()[1].marginLeft).toBe(12);
  });
});

describe("with Reduce Transparency", () => {
  it("a frosted bar is drawn solid, in its own colour, with its edge", async () => {
    await render(<FrostedFill edge="bottom" />);
    // On an iPhone a pushed page's header is a blur behind a tint.
    expect(screen.getByTestId("frosted-blur")).toBeTruthy();
    expect(screen.queryByTestId("frosted-solid")).toBeNull();
    await act(async () => setAccessibilitySettingsForTest({ reduceTransparency: true }));
    expect(screen.queryByTestId("frosted-blur")).toBeNull();
    expect(flatten("frosted-solid").backgroundColor).toBe(colors.frost);
  });

  it("the floating tab bar's fill is solid too, in the card colour, and keeps its shape", async () => {
    await act(async () => setAccessibilitySettingsForTest({ reduceTransparency: true }));
    await render(<FrostedFill edge="none" tint={colors.surface} radius={30} blur glass />);
    const fill = flatten("frosted-solid");
    expect(fill.backgroundColor).toBe(colors.surface);
    expect(fill.borderRadius).toBe(30);
    expect(screen.queryByTestId("frosted-glass")).toBeNull();
  });

  it("a bar that does not blur here (Android) is solid whatever the setting", async () => {
    await render(<FrostedFill edge="none" tint={colors.surface} radius={30} blur={false} />);
    expect(flatten("frosted-solid").backgroundColor).toBe(colors.surface);
  });
});
