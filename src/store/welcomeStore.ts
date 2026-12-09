import AsyncStorage from "@react-native-async-storage/async-storage";
import { Platform } from "react-native";
import { create } from "zustand";
import { shouldShowWelcome, WELCOME_SEEN_KEY, welcomeOverride } from "../lib/welcome";

interface WelcomeState {
  /** True once storage has been read: the app waits for it, so the welcome never flashes in late. */
  initialized: boolean;
  /** The welcome is covering the app. */
  visible: boolean;
  /** It was opened again from Settings (it then carries a close button). */
  reopened: boolean;
  /** Decides whether this open starts on the welcome. Call once the session has been restored. */
  initialize: (signedIn: boolean) => Promise<void>;
  /** Any answer (sign up, log in, carry on without): the welcome closes and is not shown on later opens. */
  answer: () => void;
  /** Settings › "Sign up or log in". */
  open: () => void;
  /** A session arrived: nothing to ask any more. */
  signedIn: () => void;
}

const remember = () => AsyncStorage.setItem(WELCOME_SEEN_KEY, "1").catch(() => {});

/** `?welcome=show|skip` in the address, or `globalThis.__INSIDERPULSE_WELCOME` for a host page that cannot set one (web only). */
function addressOverride() {
  if (Platform.OS !== "web") return null;
  const hosted = (globalThis as { __INSIDERPULSE_WELCOME?: unknown }).__INSIDERPULSE_WELCOME;
  if (hosted === "show" || hosted === "skip") return hosted;
  return welcomeOverride((globalThis as { location?: { search?: string } }).location?.search);
}

/** The welcome was asked for outright (a demo): it stays until answered, also when a session is already there. */
let forced = false;

export const useWelcomeStore = create<WelcomeState>((set, get) => ({
  initialized: false,
  visible: false,
  reopened: false,
  initialize: async (signedIn) => {
    if (get().initialized) return;
    let seen: boolean | null;
    try {
      seen = (await AsyncStorage.getItem(WELCOME_SEEN_KEY)) === "1";
    } catch {
      seen = null;
    }
    const override = addressOverride();
    const visible = shouldShowWelcome({ seen, signedIn, override });
    forced = override === "show";
    // Someone already signed in is past the welcome for good, also after they sign out.
    if (signedIn && seen === false) void remember();
    set({ initialized: true, visible, reopened: false });
  },
  answer: () => {
    forced = false;
    void remember();
    set({ visible: false, reopened: false });
  },
  open: () => set({ visible: true, reopened: true }),
  signedIn: () => {
    void remember();
    if (get().visible && !forced) set({ visible: false, reopened: false });
  },
}));
