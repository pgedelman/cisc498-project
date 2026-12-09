/**
 * When each person (account or guest) last opened the inbox on this phone, for
 * its unread badge. Kept in AsyncStorage as JSON ({at, ids}); nothing is sent anywhere.
 */
import AsyncStorage from "@react-native-async-storage/async-storage";
import { create } from "zustand";
import { type InboxSeen, parseSeen } from "../lib/inbox";

const key = (owner: string) => `insiderpulse.inbox-seen.v1.${owner}`;

/** Before the inbox was ever opened, what is newer than this counts as new: not a month of history at once. */
export const FIRST_RUN_LOOKBACK_MS = 3 * 86_400_000;

interface InboxState {
  /** Per owner: undefined until storage has been read. */
  seen: Record<string, InboxSeen | undefined>;
  load: (owner: string) => Promise<void>;
  markSeen: (owner: string, seen: InboxSeen) => void;
}

export const useInboxStore = create<InboxState>((set, get) => ({
  seen: {},
  load: async (owner) => {
    if (get().seen[owner]) return;
    let stored: InboxSeen | null = null;
    try {
      stored = parseSeen(await AsyncStorage.getItem(key(owner)));
    } catch {
      stored = null;
    }
    if (get().seen[owner]) return;
    set((s) => ({ seen: { ...s.seen, [owner]: stored ?? { at: Date.now() - FIRST_RUN_LOOKBACK_MS, ids: [] } } }));
  },
  markSeen: (owner, seen) => {
    set((s) => ({ seen: { ...s.seen, [owner]: seen } }));
    AsyncStorage.setItem(key(owner), JSON.stringify(seen)).catch(() => {});
  },
}));
