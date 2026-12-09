import AsyncStorage from "@react-native-async-storage/async-storage";
import { fireEvent, render, screen } from "@testing-library/react-native";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { WELCOME_SEEN_KEY } from "../lib/welcome";
import { navigationRef } from "../navigation/navigationRef";
import { WelcomeCover } from "../screens/auth/WelcomeCover";
import { useWelcomeStore } from "../store/welcomeStore";

jest.mock("../navigation/navigationRef", () => ({ navigationRef: { isReady: jest.fn(() => true), navigate: jest.fn() } }));

const metrics = { frame: { x: 0, y: 0, width: 390, height: 844 }, insets: { top: 47, left: 0, right: 0, bottom: 34 } };
const show = () => render(<SafeAreaProvider initialMetrics={metrics}><WelcomeCover /></SafeAreaProvider>);

describe("the first-open welcome", () => {
  beforeEach(async () => {
    await AsyncStorage.clear();
    jest.clearAllMocks();
    useWelcomeStore.setState({ initialized: true, visible: true, reopened: false });
  });

  it("offers an account or carrying on without one, each a labelled button", async () => {
    await show();
    expect(screen.getByRole("header", { name: "InsiderPulse" })).toBeTruthy();
    for (const name of ["Sign up", "Log in", "Continue without signing up"]) expect(screen.getByRole("button", { name })).toBeTruthy();
    // On the first open there is nothing to go back to, so no close button.
    expect(screen.queryByTestId("welcome-cover-close")).toBeNull();
  });

  it("carrying on without an account goes straight into the app and is remembered", async () => {
    await show();
    await fireEvent.press(screen.getByTestId("welcome-continue"));
    expect(useWelcomeStore.getState().visible).toBe(false);
    expect(navigationRef.navigate).not.toHaveBeenCalled();
    expect(await AsyncStorage.getItem(WELCOME_SEEN_KEY)).toBe("1");
  });

  it("sign up and log in open their forms, and are remembered too", async () => {
    await show();
    await fireEvent.press(screen.getByTestId("welcome-sign-up"));
    expect(navigationRef.navigate).toHaveBeenCalledWith("Register");
    expect(useWelcomeStore.getState().visible).toBe(false);

    useWelcomeStore.setState({ visible: true });
    await show();
    await fireEvent.press(screen.getAllByTestId("welcome-log-in")[0]);
    expect(navigationRef.navigate).toHaveBeenCalledWith("Login");
    expect(await AsyncStorage.getItem(WELCOME_SEEN_KEY)).toBe("1");
  });

  it("opened again from Settings, it can be closed", async () => {
    useWelcomeStore.getState().open();
    await show();
    await fireEvent.press(screen.getByTestId("welcome-cover-close"));
    expect(useWelcomeStore.getState()).toMatchObject({ visible: false, reopened: false });
  });

  it("draws nothing once it has been answered", async () => {
    useWelcomeStore.setState({ visible: false });
    await show();
    expect(screen.queryByTestId("welcome-cover")).toBeNull();
  });
});
