import AsyncStorage from "@react-native-async-storage/async-storage";
import { shouldShowWelcome, WELCOME_SEEN_KEY, welcomeOverride } from "../lib/welcome";
import { useWelcomeStore } from "../store/welcomeStore";

describe("shouldShowWelcome", () => {
  it("shows on the first open without an account", () => {
    expect(shouldShowWelcome({ seen: false, signedIn: false })).toBe(true);
  });

  it("never shows again once it has been answered", () => {
    expect(shouldShowWelcome({ seen: true, signedIn: false })).toBe(false);
  });

  it("never shows to someone who is signed in", () => {
    expect(shouldShowWelcome({ seen: false, signedIn: true })).toBe(false);
  });

  it("does not stop anyone when storage cannot be read", () => {
    expect(shouldShowWelcome({ seen: null, signedIn: false })).toBe(false);
  });

  it("an override in the address wins", () => {
    expect(shouldShowWelcome({ seen: true, signedIn: true, override: "show" })).toBe(true);
    expect(shouldShowWelcome({ seen: false, signedIn: false, override: "skip" })).toBe(false);
    expect(shouldShowWelcome({ seen: false, signedIn: false, override: null })).toBe(true);
  });
});

describe("welcomeOverride", () => {
  it("reads ?welcome=show and ?welcome=skip", () => {
    expect(welcomeOverride("?welcome=show")).toBe("show");
    expect(welcomeOverride("?a=1&welcome=skip&b=2")).toBe("skip");
    expect(welcomeOverride("?welcome=SKIP")).toBe("skip");
  });

  it("ignores anything else", () => {
    expect(welcomeOverride("")).toBeNull();
    expect(welcomeOverride(null)).toBeNull();
    expect(welcomeOverride("?welcome=maybe")).toBeNull();
    expect(welcomeOverride("?unwelcome=show")).toBeNull();
  });
});

describe("the welcome store", () => {
  beforeEach(async () => {
    await AsyncStorage.clear();
    useWelcomeStore.setState({ initialized: false, visible: false, reopened: false });
  });

  it("opens on the welcome the first time, and remembers the answer", async () => {
    await useWelcomeStore.getState().initialize(false);
    expect(useWelcomeStore.getState()).toMatchObject({ initialized: true, visible: true });
    useWelcomeStore.getState().answer();
    expect(useWelcomeStore.getState().visible).toBe(false);
    expect(await AsyncStorage.getItem(WELCOME_SEEN_KEY)).toBe("1");

    useWelcomeStore.setState({ initialized: false });
    await useWelcomeStore.getState().initialize(false);
    expect(useWelcomeStore.getState().visible).toBe(false);
  });

  it("stays out of the way of someone signed in, and records that they are past it", async () => {
    await useWelcomeStore.getState().initialize(true);
    expect(useWelcomeStore.getState().visible).toBe(false);
    expect(await AsyncStorage.getItem(WELCOME_SEEN_KEY)).toBe("1");
  });

  it("can be opened again from Settings, and closing it keeps the answer", async () => {
    await AsyncStorage.setItem(WELCOME_SEEN_KEY, "1");
    await useWelcomeStore.getState().initialize(false);
    useWelcomeStore.getState().open();
    expect(useWelcomeStore.getState()).toMatchObject({ visible: true, reopened: true });
    useWelcomeStore.getState().answer();
    expect(useWelcomeStore.getState()).toMatchObject({ visible: false, reopened: false });
  });

  it("closes when someone signs in while it is open", async () => {
    await useWelcomeStore.getState().initialize(false);
    useWelcomeStore.getState().signedIn();
    expect(useWelcomeStore.getState().visible).toBe(false);
    expect(await AsyncStorage.getItem(WELCOME_SEEN_KEY)).toBe("1");
  });
});
