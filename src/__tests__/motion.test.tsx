/**
 * One language for touch and motion in the pieces every screen shares: an entrance plays once (on
 * the web too), placeholders take the room of the rows they stand in for, and a row of tabs, ranges
 * or segments answers a finger the same way.
 */
import { act, fireEvent, render, screen } from "@testing-library/react-native";
import { StyleSheet, Text } from "react-native";

jest.mock("../lib/haptics", () => ({ tick: jest.fn(), tap: jest.fn(), success: jest.fn() }));

import { Button } from "../components/Button";
import { keepEntrancesOnce } from "../components/Rise";
import { SegmentedControl } from "../components/SegmentedControl";
import { Touchable } from "../components/Touchable";
import { feedRow, IconButton, SkeletonRows } from "../components/ui";
import { quietText, setAccessibilitySettingsForTest } from "../lib/accessibilitySettings";
import { tap, tick } from "../lib/haptics";
import { avatarGap, avatarSize, colors, gutter, rowPad } from "../theme";

const flat = (node: { props: { style?: unknown } }) => StyleSheet.flatten(node.props.style as never) as Record<string, unknown>;

afterEach(() => {
  setAccessibilitySettingsForTest(null);
  jest.clearAllMocks();
});

describe("an entrance on the web", () => {
  it("has its animation taken off the element when it ends, so showing the page again cannot replay it", () => {
    const listeners: [string, (e: unknown) => void, unknown][] = [];
    keepEntrancesOnce({ addEventListener: (type: string, listener: unknown, options: unknown) => void listeners.push([type, listener as (e: unknown) => void, options]) } as never);
    expect(listeners).toHaveLength(1);
    const [type, onEnd, capture] = listeners[0];
    expect(type).toBe("animationend");
    // Before the element's own handler runs.
    expect(capture).toBe(true);
    const row = { style: { animationName: "FadeInDown", animationDuration: "0.46s" } };
    onEnd({ target: row });
    expect(row.style.animationName).toBe("");
    // Animations that are not set on the element itself (a spinner's class) are left alone, and odd targets are survived.
    const spinner = { style: { animationName: "" } };
    onEnd({ target: spinner });
    expect(spinner.style.animationName).toBe("");
    expect(() => onEnd({ target: null })).not.toThrow();
    expect(() => onEnd({ target: {} })).not.toThrow();
  });

  it("is not set up where there is no document", () => {
    expect(() => keepEntrancesOnce(undefined)).not.toThrow();
  });
});

describe("placeholder rows", () => {
  it("stand in the frame of the two-line row they are replaced by, hairlines included", async () => {
    await render(<SkeletonRows rows={4} />);
    const list = screen.getByLabelText("Loading");
    expect(list.props.accessibilityRole).toBe("progressbar");
    const rows = list.children as { children: { props: { style?: unknown }; children: { props: { style?: unknown } }[] }[] }[];
    expect(rows).toHaveLength(4);
    // A hairline between rows, none above the first.
    expect(rows.map((r) => r.children.length)).toEqual([1, 2, 2, 2]);
    const real = flat({ props: { style: feedRow.row } });
    for (const row of rows) {
      const frame = row.children[row.children.length - 1];
      expect(flat(frame)).toMatchObject({ paddingHorizontal: gutter, paddingVertical: rowPad, minHeight: real.minHeight, gap: avatarGap, flexDirection: "row", alignItems: "center" });
      // The logo first, at a row's logo size.
      expect(flat(frame.children[0])).toMatchObject({ width: avatarSize, height: avatarSize, borderRadius: avatarSize / 2 });
    }
    expect(real).toMatchObject({ paddingHorizontal: gutter, paddingVertical: rowPad, gap: avatarGap });
  });
});

describe("a row of tabs, ranges or segments", () => {
  const options = [
    { value: "feed", label: "Trades", accessibilityLabel: "Live trades" },
    { value: "leaders", label: "Top" },
    { value: "congress", label: "Congress" },
  ];

  it.each(["tabs", "pills", "segmented"] as const)("selects with a tick, and says nothing for the one already chosen (%s)", async (variant) => {
    const onChange = jest.fn();
    await render(<SegmentedControl options={options} value="feed" onChange={onChange} variant={variant} />);
    const tabs = screen.getAllByRole("tab");
    expect(tabs.map((t) => t.props.accessibilityState.selected)).toEqual([true, false, false]);
    expect(screen.getByLabelText("Live trades")).toBeTruthy();
    await fireEvent.press(screen.getByText("Congress"));
    expect(tick).toHaveBeenCalledTimes(1);
    expect(onChange).toHaveBeenCalledWith("congress");
    await fireEvent.press(screen.getByText("Trades"));
    expect(tick).toHaveBeenCalledTimes(1);
    expect(onChange).toHaveBeenCalledTimes(1);
  });

  it("steps its resting words up with Increase Contrast", async () => {
    await render(<SegmentedControl options={options} value="feed" onChange={() => {}} variant="tabs" />);
    expect(flat(screen.getByText("Top")).color).toBe(colors.textMuted);
    await act(async () => setAccessibilitySettingsForTest({ increaseContrast: true }));
    expect(flat(screen.getByText("Top")).color).toBe(quietText(true));
    // The chosen one stays ink.
    expect(flat(screen.getByText("Trades")).color).toBe(colors.text);
  });
});

describe("press feedback", () => {
  it("ticks for a selection and taps for a committed action, once per press", async () => {
    const onPress = jest.fn();
    await render(
      <>
        <Touchable onPress={onPress} haptic="tick" testID="chip">
          <Text>chip</Text>
        </Touchable>
        <IconButton icon="search" label="Search" onPress={onPress} testID="icon" />
        <Button title="Follow" onPress={onPress} testID="button" />
        <Touchable onPress={onPress} testID="silent">
          <Text>row of a card</Text>
        </Touchable>
      </>,
    );
    await fireEvent.press(screen.getByTestId("chip"));
    await fireEvent.press(screen.getByTestId("icon"));
    expect(tick).toHaveBeenCalledTimes(2);
    expect(tap).not.toHaveBeenCalled();
    await fireEvent.press(screen.getByTestId("button"));
    expect(tap).toHaveBeenCalledTimes(1);
    await fireEvent.press(screen.getByTestId("silent"));
    expect(tick).toHaveBeenCalledTimes(2);
    expect(tap).toHaveBeenCalledTimes(1);
    expect(onPress).toHaveBeenCalledTimes(4);
  });

  it("a disabled button does nothing and says so", async () => {
    const onPress = jest.fn();
    await render(<Button title="Follow" onPress={onPress} disabled testID="button" />);
    const button = screen.getByTestId("button");
    expect(button.props.accessibilityState).toMatchObject({ disabled: true });
    await fireEvent.press(button);
    expect(onPress).not.toHaveBeenCalled();
    expect(tap).not.toHaveBeenCalled();
  });

  it("every icon button is a 44pt target", async () => {
    await render(<IconButton icon="close" label="Close" onPress={() => {}} testID="icon" />);
    expect(flat(screen.getByTestId("icon"))).toMatchObject({ width: 44, height: 44 });
  });
});
