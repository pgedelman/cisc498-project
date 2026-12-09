import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react-native";
import type { ReactNode } from "react";
import { DEFAULT_ALERT_PREFERENCES, hourLabel } from "../hooks/useAlerts";
import { AlertsScreen } from "../screens/AlertsScreen";
import { useAuthStore } from "../store/authStore";

const mockApi = {
  fetchAlertPreferences: jest.fn(),
  updateAlertPreferences: jest.fn(),
  sendTestAlert: jest.fn(),
};
jest.mock("../lib/api", () => ({
  ...jest.requireActual("../lib/api"),
  fetchAlertPreferences: (...a: unknown[]) => mockApi.fetchAlertPreferences(...a),
  updateAlertPreferences: (...a: unknown[]) => mockApi.updateAlertPreferences(...a),
  sendTestAlert: (...a: unknown[]) => mockApi.sendTestAlert(...a),
}));
const mockNavigate = jest.fn();
jest.mock("@react-navigation/native", () => ({ ...jest.requireActual("@react-navigation/native"), useNavigation: () => ({ navigate: mockNavigate }) }));
jest.mock("../lib/notifications", () => ({
  getPushPermission: () => Promise.resolve("granted"),
  syncPushToken: jest.fn(),
}));

function wrap(children: ReactNode) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}

beforeEach(() => {
  jest.clearAllMocks();
  useAuthStore.setState({ user: { id: "u1", email: "a@b.c" } as never, session: {} as never, initialized: true });
  mockApi.fetchAlertPreferences.mockResolvedValue({ ...DEFAULT_ALERT_PREFERENCES });
  mockApi.updateAlertPreferences.mockImplementation((patch: Record<string, unknown>) =>
    Promise.resolve({ ...DEFAULT_ALERT_PREFERENCES, ...patch })
  );
});

describe("AlertsScreen", () => {
  it("shows all six switches with the backend's values and saves a change", async () => {
    await render(wrap(<AlertsScreen />));
    await waitFor(() => expect(mockApi.fetchAlertPreferences).toHaveBeenCalled());
    expect(screen.getByText("Insider buys")).toBeTruthy();
    expect(screen.getByText("Earnings tomorrow")).toBeTruthy();
    expect(screen.getByText("Earnings results")).toBeTruthy();
    expect(screen.getByText("Filing reports")).toBeTruthy();
    expect(screen.getByText("Whale buys")).toBeTruthy();
    expect(screen.getByText("Cluster buys")).toBeTruthy();
    await waitFor(() => expect(screen.getByTestId("alerts-cluster-buys").props.value).toBe(false));

    fireEvent(screen.getByTestId("alerts-cluster-buys"), "valueChange", true);
    await waitFor(() => expect(mockApi.updateAlertPreferences).toHaveBeenCalledWith({ cluster_buys: true }));
    expect(screen.getByTestId("alerts-cluster-buys").props.value).toBe(true);
  });

  it("explains quiet hours and the cap in plain words", async () => {
    await render(wrap(<AlertsScreen />));
    await waitFor(() => expect(screen.getByText("Nothing between 10 PM and 7 AM.")).toBeTruthy());
    expect(screen.getByText("At most 10 alerts a day. Times are America/New York.")).toBeTruthy();
  });

  it("sends a test alert and reports the outcome", async () => {
    mockApi.sendTestAlert.mockResolvedValue({ sent: 1, devices: 1 });
    await render(wrap(<AlertsScreen />));
    await waitFor(() => expect(mockApi.fetchAlertPreferences).toHaveBeenCalled());
    fireEvent.press(screen.getByText("Send a test alert"));
    await waitFor(() => expect(screen.getByText("Sent. It should arrive in a few seconds.")).toBeTruthy());
  });

  it("asks someone without an account to create one instead of showing switches", async () => {
    useAuthStore.setState({ user: null, session: null, initialized: true });
    await render(wrap(<AlertsScreen />));
    expect(screen.getByText("Alerts need an account.")).toBeTruthy();
    expect(screen.queryByText("Insider buys")).toBeNull();
    expect(mockApi.fetchAlertPreferences).not.toHaveBeenCalled();
    fireEvent.press(screen.getByText("Create an account"));
    expect(mockNavigate).toHaveBeenCalledWith("Register");
    fireEvent.press(screen.getByTestId("alerts-sign-in"));
    expect(mockNavigate).toHaveBeenCalledWith("Login");
  });
});

describe("hourLabel", () => {
  it("formats 12-hour labels", () => {
    expect(hourLabel(0)).toBe("12 AM");
    expect(hourLabel(7)).toBe("7 AM");
    expect(hourLabel(12)).toBe("12 PM");
    expect(hourLabel(22)).toBe("10 PM");
  });
});
