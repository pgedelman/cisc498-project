/**
 * The offline pill: a note that floats just above the floating tab bar while there is no
 * connection, says so when the connection is back, and is not there for anyone when it is unseen.
 */
import { act, render, screen } from "@testing-library/react-native";
import { StyleSheet } from "react-native";

jest.mock("react-native-safe-area-context", () => {
  const React = require("react");
  const insets = { top: 59, bottom: 34, left: 0, right: 0 };
  return { useSafeAreaInsets: () => insets, SafeAreaInsetsContext: React.createContext(insets) };
});
const mockNetwork = { isOnline: true, isKnown: true };
jest.mock("../hooks/useNetworkStatus", () => ({ useNetworkStatus: () => ({ ...mockNetwork }) }));

import { OfflineBanner } from "../components/OfflineBanner";
import { tabBarRoom } from "../lib/chrome";

const hidden = { includeHiddenElements: true } as const;
const banner = () => screen.getByTestId("offline-banner", hidden);

beforeEach(() => {
  jest.useFakeTimers();
  Object.assign(mockNetwork, { isOnline: true, isKnown: true });
});
afterEach(() => jest.useRealTimers());

it("says nothing while the phone is online, and is hidden from a screen reader", async () => {
  await render(<OfflineBanner />);
  expect(banner().props.accessibilityElementsHidden).toBe(true);
  expect(screen.queryByText(/Offline/)).toBeNull();
  expect(screen.queryByText("Back online")).toBeNull();
});

it("floats just above the tab bar while offline, then says the connection is back and leaves", async () => {
  const view = await render(<OfflineBanner />);
  mockNetwork.isOnline = false;
  await view.rerender(<OfflineBanner />);
  expect(screen.getByText("Offline · showing saved data")).toBeTruthy();
  const style = StyleSheet.flatten(banner().props.style as never) as Record<string, unknown>;
  // Above the capsule's top, clear of it, and never in the way of a touch.
  expect(style.bottom).toBe(tabBarRoom(34) + 10);
  expect(style.pointerEvents).toBe("none");
  expect(banner().props.accessibilityLiveRegion).toBe("polite");
  expect(banner().props.accessibilityElementsHidden).toBe(false);

  mockNetwork.isOnline = true;
  await view.rerender(<OfflineBanner />);
  expect(screen.getByText("Back online")).toBeTruthy();
  await act(async () => jest.advanceTimersByTime(2600));
  expect(screen.queryByText("Back online")).toBeNull();
  expect(banner().props.accessibilityElementsHidden).toBe(true);
});

it("waits until the connection is known", async () => {
  Object.assign(mockNetwork, { isOnline: false, isKnown: false });
  await render(<OfflineBanner />);
  expect(screen.queryByText(/Offline/)).toBeNull();
});
