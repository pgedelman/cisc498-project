import { act, fireEvent, render, screen } from "@testing-library/react-native";
import { useState } from "react";
import { ChoiceMenu, ControlLine, type FilterGroup, FilterMenu, filterMenuLabel } from "../components/FilterMenu";
import { tick } from "../lib/haptics";

jest.mock("react-native-safe-area-context", () => {
  const React = require("react");
  const insets = { top: 0, bottom: 0, left: 0, right: 0 };
  return { useSafeAreaInsets: () => insets, SafeAreaInsetsContext: React.createContext(insets) };
});
jest.mock("../lib/haptics", () => ({ tick: jest.fn(), tap: jest.fn(), success: jest.fn() }));

type Key = "side" | "party";
const GROUPS: FilterGroup<Key>[] = [
  { key: "side", label: "Direction", allLabel: "All trades", options: [{ value: "buys", label: "Buys" }, { value: "sells", label: "Sells" }] },
  { key: "party", label: "Party", allLabel: "All parties", options: [{ value: "D", label: "Democrats" }, { value: "R", label: "Republicans" }] },
];
const TRADES = [
  { value: "key", label: "Key trades" },
  { value: "buys", label: "Buys" },
  { value: "whales", label: "$1M+", accessibilityLabel: "Over 1 million dollars" },
];

/** Lets the closing sheet finish leaving. */
const settle = () => act(() => jest.advanceTimersByTime(600));

beforeEach(() => jest.useFakeTimers());
afterEach(() => jest.useRealTimers());

describe("the filter menu", () => {
  it("names the current choice, opens a sheet of rows with a check on it, and closes on a choice", async () => {
    function Trades() {
      const [value, setValue] = useState("key");
      return <ChoiceMenu title="Show trades" options={TRADES} value={value} onChange={setValue} testID="menu" />;
    }
    await render(<Trades />);
    // Closed: one quiet button that says what is on.
    const button = screen.getByTestId("menu");
    expect(button.props.accessibilityRole).toBe("button");
    expect(button.props.accessibilityLabel).toBe("Filter: Key trades");
    expect(button.props.accessibilityHint).toBe("Double tap to change.");
    expect(screen.getByTestId("menu-label").props.children).toBe("Key trades");
    expect(screen.queryByTestId("filter-choice-buys")).toBeNull();

    await fireEvent.press(button);
    expect(tick).toHaveBeenCalled();
    expect(screen.getByText("Show trades")).toBeTruthy();
    // Every option is a row; the current one is selected and carries the check.
    expect(screen.getByTestId("filter-choice-key").props.accessibilityState).toEqual({ selected: true });
    expect(screen.getByTestId("filter-choice-buys").props.accessibilityState).toEqual({ selected: false });
    expect(screen.getAllByTestId("filter-choice-check")).toHaveLength(1);
    expect(screen.getByLabelText("Over 1 million dollars")).toBeTruthy();

    await fireEvent.press(screen.getByTestId("filter-choice-buys"));
    await settle();
    expect(screen.queryByTestId("filter-choice-buys")).toBeNull();
    expect(screen.getByTestId("menu").props.accessibilityLabel).toBe("Filter: Buys");
    expect(screen.getByTestId("menu-label").props.children).toBe("Buys");

    // Open again: the check has moved.
    await fireEvent.press(screen.getByTestId("menu"));
    expect(screen.getByTestId("filter-choice-buys").props.accessibilityState).toEqual({ selected: true });
    expect(screen.getByTestId("filter-choice-key").props.accessibilityState).toEqual({ selected: false });
  });

  it("tapping the current row only closes the menu", async () => {
    const onChange = jest.fn();
    await render(<ChoiceMenu title="Order funds by" kind="Sort" options={[{ value: "size", label: "Largest" }, { value: "changed", label: "Most changed" }]} value="size" onChange={onChange} testID="menu" />);
    expect(screen.getByLabelText("Sort: Largest")).toBeTruthy();
    await fireEvent.press(screen.getByTestId("menu"));
    await fireEvent.press(screen.getByTestId("filter-choice-size"));
    await settle();
    expect(onChange).not.toHaveBeenCalled();
    expect(screen.queryByTestId("filter-choice-size")).toBeNull();
  });

  it("combines groups that may each be left at All, one choice per group", async () => {
    const onChange = jest.fn();
    const view = await render(<FilterMenu title="Show trades" groups={GROUPS} value={{ side: "buys", party: null }} onChange={onChange} testID="menu" />);
    expect(screen.getByLabelText("Filter: Buys")).toBeTruthy();
    await fireEvent.press(screen.getByTestId("menu"));
    // A heading for each group, an All row first, and a check in each group.
    expect(screen.getByText("Direction")).toBeTruthy();
    expect(screen.getByText("Party")).toBeTruthy();
    expect(screen.getByTestId("filter-side-buys").props.accessibilityState).toEqual({ selected: true });
    expect(screen.getByTestId("filter-party-all").props.accessibilityState).toEqual({ selected: true });
    expect(screen.getAllByTestId("filter-side-check")).toHaveLength(1);
    expect(screen.getAllByTestId("filter-party-check")).toHaveLength(1);
    await fireEvent.press(screen.getByTestId("filter-side-sells"));
    expect(onChange).toHaveBeenLastCalledWith("side", "sells");
    await settle();
    await fireEvent.press(screen.getByTestId("menu"));
    await fireEvent.press(screen.getByTestId("filter-party-D"));
    expect(onChange).toHaveBeenLastCalledWith("party", "D");
    await settle();
    // The All row turns a group off again.
    await fireEvent.press(screen.getByTestId("menu"));
    await fireEvent.press(screen.getByTestId("filter-side-all"));
    expect(onChange).toHaveBeenLastCalledWith("side", null);
    await settle();
    await view.rerender(<FilterMenu title="Show trades" groups={GROUPS} value={{ side: "sells", party: "D" }} onChange={onChange} testID="menu" />);
    expect(screen.getByLabelText("Filter: Sells · Democrats")).toBeTruthy();
  });

  it("reads like the choice: the default by name, anything else by what is chosen", () => {
    expect(filterMenuLabel(GROUPS, { side: null, party: null })).toBe("All");
    expect(filterMenuLabel(GROUPS, { side: null, party: "R" })).toBe("Republicans");
    expect(filterMenuLabel(GROUPS, { side: "buys", party: "D" })).toBe("Buys · Democrats");
    expect(filterMenuLabel([{ key: "choice", label: "Show", options: TRADES }], { choice: "key" })).toBe("Key trades");
    expect(filterMenuLabel([{ key: "choice", label: "Show", options: TRADES }], { choice: "whales" })).toBe("$1M+");
  });
});

describe("the line of controls", () => {
  const NOW = new Date(2026, 10, 20, 12).getTime();
  it("puts how fresh the list is beside the filter, and keeps a live dot on the live list", async () => {
    const view = await render(<ControlLine latest={new Date(2026, 10, 16, 9).toISOString()} kind="insiders" now={NOW} live={{ label: "Live", tone: "live" }} />);
    expect(screen.getByTestId("updated-line").props.children).toBe("Updated Nov 16, 4 days ago");
    expect(screen.getByTestId("status-dot-live")).toBeTruthy();
    expect(screen.getByLabelText("Live. Updated Nov 16, 4 days ago. Newer data has not arrived yet.")).toBeTruthy();
    // Fresh: the dot and "Live".
    await view.rerender(<ControlLine latest={new Date(2026, 10, 20, 9).toISOString()} kind="insiders" now={NOW} live={{ label: "Live", tone: "live" }} />);
    expect(screen.queryByTestId("updated-line")).toBeNull();
    expect(screen.getByTestId("live-status").props.children).toBe("Live");
    expect(screen.getByLabelText("Live.")).toBeTruthy();
    // No live list and fresh data: only the filter, on a line that keeps its height.
    await view.rerender(<ControlLine latest={new Date(2026, 10, 20, 9).toISOString()} kind="insiders" now={NOW} />);
    expect(screen.queryByTestId("updated-line")).toBeNull();
    expect(screen.queryByTestId("live-status")).toBeNull();
    expect(screen.getByTestId("control-line")).toBeTruthy();
  });
});
