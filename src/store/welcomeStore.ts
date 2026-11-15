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

/** `?welcome=show|skip` in the address (web only; a phone has no address). */
function addressOverride() {
  if (Platform.OS !== "web") return null;
  return welcomeOverride((globalThis as { location?: { search?: string } }).location?.search);
}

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
    const visible = shouldShowWelcome({ seen, signedIn, override: addressOverride() });
    // Someone already signed in is past the welcome for good, also after they sign out.
    if (signedIn && seen === false) void remember();
    set({ initialized: true, visible, reopened: false });
  },
  answer: () => {
    void remember();
    set({ visible: false, reopened: false });
  },
  open: () => set({ visible: true, reopened: true }),
  signedIn: () => {
    void remember();
    if (get().visible) set({ visible: false, reopened: false });
  },
}));
