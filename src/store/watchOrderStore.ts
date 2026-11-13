import AsyncStorage from "@react-native-async-storage/async-storage";
import { create } from "zustand";
import { arrange, EMPTY_ORDER, parseWatchOrder, togglePinned, type WatchOrder } from "../lib/watchOrder";

const key = (userId: string) => `insiderpulse.watch-order.${userId}`;

interface WatchOrderState {
  /** Whose arrangement is loaded (an account on this device). */
  userId: string | null;
  prefs: WatchOrder;
  load: (userId: string) => Promise<void>;
  /** Saves the list as dragged: every company id, top to bottom. */
  setArrangement: (shown: string[]) => void;
  togglePin: (companyId: string, shown: string[]) => void;
}

/** The watchlist's order and pins, kept on this device per account. */
export const useWatchOrderStore = create<WatchOrderState>((set, get) => {
  const save = (prefs: WatchOrder) => {
    set({ prefs });
    const userId = get().userId;
    if (userId) AsyncStorage.setItem(key(userId), JSON.stringify(prefs)).catch(() => {});
  };
  return {
    userId: null,
    prefs: EMPTY_ORDER,
    load: async (userId) => {
      if (get().userId === userId) return;
      set({ userId, prefs: EMPTY_ORDER });
      try {
        const prefs = parseWatchOrder(await AsyncStorage.getItem(key(userId)));
        if (get().userId === userId) set({ prefs });
      } catch {
        // Storage unavailable: the server's order.
      }
    },
    setArrangement: (shown) => save(arrange(get().prefs, shown)),
    togglePin: (companyId, shown) => save(togglePinned(get().prefs, companyId, shown)),
  };
});
