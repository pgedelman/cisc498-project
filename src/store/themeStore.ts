import AsyncStorage from "@react-native-async-storage/async-storage";
import { Appearance } from "react-native";
import { create } from "zustand";
import { type Scheme, setScheme } from "../theme";

/** "system" follows the phone's setting; "dark" and "light" pin the app. */
export type Appearance3 = "system" | "dark" | "light";

const KEY = "insiderpulse.appearance";

function resolve(preference: Appearance3): Scheme {
  if (preference !== "system") return preference;
  return Appearance.getColorScheme() === "light" ? "light" : "dark";
}

interface ThemeState {
  preference: Appearance3;
  /** The palette in use. App keys the whole tree on it, so a change repaints every screen. */
  scheme: Scheme;
  initialized: boolean;
  initialize: () => Promise<void>;
  setPreference: (preference: Appearance3) => void;
  /** The phone switched between light and dark. */
  systemChanged: () => void;
}

export const useThemeStore = create<ThemeState>((set, get) => ({
  preference: "system",
  scheme: "dark",
  initialized: false,
  initialize: async () => {
    let preference: Appearance3 = "system";
    try {
      const saved = await AsyncStorage.getItem(KEY);
      if (saved === "dark" || saved === "light" || saved === "system") preference = saved;
    } catch {
      // Storage unavailable: follow the phone.
    }
    const scheme = resolve(preference);
    setScheme(scheme);
    set({ preference, scheme, initialized: true });
  },
  setPreference: (preference) => {
    const scheme = resolve(preference);
    setScheme(scheme);
    set({ preference, scheme });
    AsyncStorage.setItem(KEY, preference).catch(() => {});
  },
  systemChanged: () => {
    const scheme = resolve(get().preference);
    if (scheme === get().scheme) return;
    setScheme(scheme);
    set({ scheme });
  },
}));
