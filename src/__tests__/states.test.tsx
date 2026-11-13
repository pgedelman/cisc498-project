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
