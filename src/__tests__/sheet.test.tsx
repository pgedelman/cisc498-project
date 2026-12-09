/**
 * Every sheet is built the same way: the same grabber at the top, the same corners, the same ways
 * out. The system's page sheet on an iPhone carries the grabber too.
 */
import { act, fireEvent, render, screen } from "@testing-library/react-native";
import { Platform, StyleSheet, Text } from "react-native";

jest.mock("react-native-safe-area-context", () => {
  const React = require("react");
  const insets = { top: 59, bottom: 34, left: 0, right: 0 };
  return { useSafeAreaInsets: () => insets, SafeAreaInsetsContext: React.createContext(insets) };
});

import { Sheet } from "../components/Sheet";
import { quietText, setAccessibilitySettingsForTest } from "../lib/accessibilitySettings";
import { colors, radius } from "../theme";

const platform = Platform.OS;
beforeEach(() => jest.useFakeTimers());
afterEach(() => {
  jest.useRealTimers();
  Object.defineProperty(Platform, "OS", { value: platform, configurable: true });
  setAccessibilitySettingsForTest(null);
});

const flat = (node: { props: { style?: unknown } }) => StyleSheet.flatten(node.props.style as never) as Record<string, unknown>;

describe.each([
  ["a short content sheet", "ios", "content"],
  ["a page sheet where the app draws it", "android", "page"],
  ["the system's page sheet on an iPhone", "ios", "page"],
] as const)("%s", (_, os, detent) => {
  it("carries the grabber, which a tap or a screen reader can close it with", async () => {
    Object.defineProperty(Platform, "OS", { value: os, configurable: true });
    const onClose = jest.fn();
    await render(
      <Sheet visible onClose={onClose} detent={detent} header={<Text>Search</Text>}>
        <Text>inside</Text>
      </Sheet>,
    );
    expect(screen.getByText("inside")).toBeTruthy();
    expect(screen.getByText("Search")).toBeTruthy();
    const grabber = screen.getByTestId("sheet-grabber");
    expect(grabber.props.accessibilityRole).toBe("button");
    expect(grabber.props.accessibilityLabel).toBe("Close");
    // One grabber, one size, on every sheet.
    const handle = grabber.children[0] as { props: { style?: unknown } };
    expect(flat(handle)).toMatchObject({ width: 36, height: 5, borderRadius: 2.5, backgroundColor: colors.borderStrong });
    await fireEvent.press(grabber);
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});

describe("a sheet the app draws", () => {
  it("has the sheet's corners at its top, on both kinds", async () => {
    Object.defineProperty(Platform, "OS", { value: "android", configurable: true });
    for (const detent of ["content", "page"] as const) {
      const view = await render(
        <Sheet visible onClose={() => {}} detent={detent} testID="sheet">
          <Text testID="inside">inside</Text>
        </Sheet>,
      );
      const sheet = screen.getByTestId("sheet-surface");
      // It keeps a screen reader inside it.
      expect(sheet.props.accessibilityViewIsModal).toBe(true);
      expect(flat(sheet)).toMatchObject({ borderTopLeftRadius: radius.sheet, borderTopRightRadius: radius.sheet, overflow: "hidden" });
      await view.unmount();
    }
  });

  it("closes on a tap outside, and on a screen reader's escape gesture", async () => {
    const onClose = jest.fn();
    await render(
      <Sheet visible onClose={onClose} detent="content">
        <Text>inside</Text>
      </Sheet>,
    );
    // The dimmed page behind it is one big "Close" for a finger. A screen reader is kept inside the sheet and
    // cannot reach it: the grabber is the "Close" it finds.
    expect(screen.getAllByLabelText("Close")).toHaveLength(1);
    expect(screen.getByLabelText("Close").props.testID).toBe("sheet-grabber");
    const everyClose = screen.getAllByLabelText("Close", { includeHiddenElements: true });
    expect(everyClose).toHaveLength(2);
    await fireEvent.press(everyClose[0]);
    expect(onClose).toHaveBeenCalledTimes(1);
    const sheet = screen.getByTestId("sheet-surface");
    await act(async () => sheet.props.onAccessibilityEscape());
    expect(onClose).toHaveBeenCalledTimes(2);
  });

  it("stays until it has left, then is gone", async () => {
    const view = await render(
      <Sheet visible onClose={() => {}} detent="content">
        <Text>inside</Text>
      </Sheet>,
    );
    await view.rerender(
      <Sheet visible={false} onClose={() => {}} detent="content">
        <Text>inside</Text>
      </Sheet>,
    );
    // Still there while it slides away.
    expect(screen.getByText("inside")).toBeTruthy();
    await act(async () => jest.advanceTimersByTime(600));
    expect(screen.queryByText("inside")).toBeNull();
  });

  it("draws a stronger grabber with Increase Contrast", async () => {
    await render(
      <Sheet visible onClose={() => {}} detent="content">
        <Text>inside</Text>
      </Sheet>,
    );
    await act(async () => setAccessibilitySettingsForTest({ increaseContrast: true }));
    const handle = screen.getByTestId("sheet-grabber").children[0] as { props: { style?: unknown } };
    expect(flat(handle).backgroundColor).toBe(quietText(true));
  });
});
