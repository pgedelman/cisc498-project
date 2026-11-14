import { dashGlow, drawn, emptyMark, errorMark, STATE_MARK_MAX_LOOP, STATE_MARK_MOTION } from "../lib/stateMark";
import { fireEvent, render, screen } from "@testing-library/react-native";
import { Text } from "react-native";
import { EmptyState, ErrorBoundary, ErrorState } from "../components/StateViews";
import { ApiError, errorMessage, OFFLINE_MESSAGE, waitingForConnection } from "../lib/errors";

describe("empty, error and broken states", () => {
  it("sets an empty state as a sentence with one quiet line and one action", async () => {
    const onAction = jest.fn();
    await render(<EmptyState title="No reports yet" message="Reports appear as companies file." actionLabel="Show every company" onAction={onAction} />);
    expect(screen.getByText("No reports yet.")).toBeTruthy();
    expect(screen.getByText("Nothing yet")).toBeTruthy();
    expect(screen.getByText("Reports appear as companies file.")).toBeTruthy();
    fireEvent.press(screen.getByLabelText("Show every company"));
    expect(onAction).toHaveBeenCalledTimes(1);
  });

  it("does not add a second full stop", async () => {
    await render(<EmptyState title="Nothing on your list yet." message="Add a company." />);
    expect(screen.getByText("Nothing on your list yet.")).toBeTruthy();
  });

  it("says when the phone is offline, and retries", async () => {
    const onRetry = jest.fn();
    await render(<ErrorState message={errorMessage(new ApiError("Network unavailable", 0))} onRetry={onRetry} />);
    expect(screen.getByText("You're offline.")).toBeTruthy();
    expect(screen.getByText("No connection")).toBeTruthy();
    fireEvent.press(screen.getByLabelText("Try again"));
    expect(onRetry).toHaveBeenCalledTimes(1);
  });

  it("shows the server's own message when it answered badly", async () => {
    await render(<ErrorState message={errorMessage(new ApiError("Internal server error", 500))} />);
    expect(screen.getByText("This didn't load.")).toBeTruthy();
    expect(screen.getByText("Internal server error")).toBeTruthy();
    expect(screen.queryByLabelText("Try again")).toBeNull(); // no handler, no button
  });

  it("knows a first load that is waiting for a connection from one that is running", () => {
    expect(waitingForConnection({ isPending: true, isPaused: true })).toBe(true);
    expect(waitingForConnection({ isPending: true, isPaused: false })).toBe(false);
    // Saved data on screen and a paused refresh: nothing to say, the offline pill covers it.
    expect(waitingForConnection({ isPending: false, isPaused: true })).toBe(false);
    expect(errorMessage(new ApiError("Network unavailable", 0))).toBe(OFFLINE_MESSAGE);
  });

  it("catches a screen that throws and starts again", async () => {
    const quiet = jest.spyOn(console, "error").mockImplementation(() => {});
    let broken = true;
    const Screen = () => {
      if (broken) throw new Error("boom");
      return <Text>Today</Text>;
    };
    const onReset = jest.fn(() => {
      broken = false;
    });
    await render(<ErrorBoundary onReset={onReset}><Screen /></ErrorBoundary>);
    expect(await screen.findByText("This screen couldn't be shown.")).toBeTruthy();
    fireEvent.press(screen.getByLabelText("Start again"));
    expect(onReset).toHaveBeenCalledTimes(1);
    expect(await screen.findByText("Today")).toBeTruthy();
    quiet.mockRestore();
  });
});

describe("the small drawing above a state", () => {
  it("picks the drawing from what kind of moment it is", () => {
    expect(emptyMark("Nothing yet")).toBe("empty");
    expect(emptyMark("No match")).toBe("nomatch");
    expect(emptyMark("Not published")).toBe("empty");
    expect(errorMark(true)).toBe("offline");
    expect(errorMark(false)).toBe("error");
  });

  it("keeps every loop at 1.2 seconds or under, and the others to one short pass", () => {
    for (const { duration, loops } of Object.values(STATE_MARK_MOTION)) {
      expect(duration).toBeGreaterThan(0);
      expect(duration).toBeLessThanOrEqual(STATE_MARK_MAX_LOOP);
      if (!loops) expect(duration).toBeLessThanOrEqual(800);
    }
    expect(STATE_MARK_MOTION.empty.loops).toBe(true);
    expect(STATE_MARK_MOTION.offline.loops).toBe(true);
    expect(STATE_MARK_MOTION.nomatch.loops).toBe(false);
    expect(STATE_MARK_MOTION.error.loops).toBe(false);
  });

  it("lights the offline dashes one after another, never dark, and loops without a jump", () => {
    for (const i of [0, 1, 2]) {
      expect(dashGlow(i / 3, i, 3)).toBeCloseTo(1, 5);
      for (const t of [0, 0.1, 0.37, 0.5, 0.82, 0.999]) {
        expect(dashGlow(t, i, 3)).toBeGreaterThanOrEqual(0.28);
        expect(dashGlow(t, i, 3)).toBeLessThanOrEqual(1);
      }
    }
    expect(dashGlow(0, 0, 3)).toBeCloseTo(dashGlow(1, 0, 3), 5);
    expect(drawn(0.25, 0, 0.5)).toBe(0.5);
    expect(drawn(0.2, 0.5, 1)).toBe(0);
    expect(drawn(2, 0.5, 1)).toBe(1);
  });

  it("draws one above each state and keeps the words and the action", async () => {
    const onAction = jest.fn();
    await render(<EmptyState title="No insider trades yet" message="They appear here as they are filed." actionLabel="Show every company" onAction={onAction} />);
    expect(screen.getByTestId("state-mark-empty", { includeHiddenElements: true })).toBeTruthy();
    expect(screen.getByText("Nothing yet")).toBeTruthy();
    expect(screen.getByText("No insider trades yet.")).toBeTruthy();
    expect(screen.getByText("They appear here as they are filed.")).toBeTruthy();
    expect(screen.getByText("Show every company")).toBeTruthy();
  });

  it("uses the not-found drawing for a search with no results, also in a compact row", async () => {
    await render(<EmptyState compact flush label="No match" title="Nothing matches zzqx" message="Try the ticker." />);
    expect(screen.getByTestId("state-mark-nomatch", { includeHiddenElements: true })).toBeTruthy();
    expect(screen.getByText("Nothing matches zzqx.")).toBeTruthy();
  });

  it("tells offline from a server error by its drawing too, and both keep Try again", async () => {
    const retry = jest.fn();
    const offline = await render(<ErrorState message="You're offline. The server can't be reached." onRetry={retry} />);
    expect(screen.getByTestId("state-mark-offline", { includeHiddenElements: true })).toBeTruthy();
    expect(screen.getByText("You're offline.")).toBeTruthy();
    expect(screen.getByText("Try again")).toBeTruthy();
    await offline.unmount();
    await render(<ErrorState message="Internal server error" onRetry={retry} />);
    expect(screen.getByTestId("state-mark-error", { includeHiddenElements: true })).toBeTruthy();
    expect(screen.getByText("This didn't load.")).toBeTruthy();
    expect(screen.getByText("Try again")).toBeTruthy();
  });

  it("hides the drawing from screen readers", async () => {
    await render(<EmptyState title="Nothing" message="Nothing at all." />);
    const mark = screen.getByTestId("state-mark-empty", { includeHiddenElements: true });
    expect(mark.props.accessibilityElementsHidden).toBe(true);
    expect(mark.props.importantForAccessibility).toBe("no-hide-descendants");
  });
});
