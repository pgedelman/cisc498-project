/**
 * Global authentication state (Zustand).
 *
 * `initialize()` restores the persisted session from secure storage on app
 * boot and subscribes to Supabase auth events (sign in/out, token refresh),
 * so every screen can read `session` / `user` synchronously.
 */

import type { Session, User } from "@supabase/supabase-js";
import { create } from "zustand";
import { clearPushToken } from "../lib/notifications";
import { addToWatchlist, queryKeys } from "../lib/api";
import { GUEST_ID, readGuestWatchlist, removeGuestWatch } from "../lib/guestWatchlist";
import { clearQueryCache, queryClient } from "../lib/queryClient";
import { secureAuthStorage } from "../lib/secureStorage";
import { supabase } from "../lib/supabase";
import { friendlyAuthError } from "../lib/validation";

export interface AuthState {
  session: Session | null;
  user: User | null;
  /** True once the persisted session has been restored (or found absent). */
  initialized: boolean;
  initialize: () => Promise<void>;
  signIn: (email: string, password: string) => Promise<{ error: string | null }>;
  signUp: (email: string, password: string) => Promise<{ error: string | null; needsEmailConfirmation: boolean }>;
  signOut: () => Promise<void>;
}

let authSubscription: { unsubscribe: () => void } | null = null;

/**
 * Adds every company watched as a guest to the signed-in account, then
 * forgets the guest list. Returns how many were moved. A company that fails
 * (offline) stays in the guest list for the next sign-in.
 */
export async function moveGuestWatchlist(): Promise<number> {
  const entries = await readGuestWatchlist();
  if (entries.length === 0) return 0;
  let moved = 0;
  // Oldest first, so the account's list keeps the order they were added in.
  for (const entry of [...entries].reverse()) {
    try {
      await addToWatchlist(entry.company_id);
      await removeGuestWatch(entry.company_id);
      moved += 1;
    } catch {
      // Left for next time.
    }
  }
  return moved;
}

/** The signed-in user's id, or the guest id: for what is stored per person on this phone. */
export function useOwnerId(): string {
  return useAuthStore((s) => s.user?.id) ?? GUEST_ID;
}

/**
 * The session as Supabase last saved it, read straight from secure storage (no network), or null.
 * Only a complete session counts: tokens and a user with an id.
 */
export async function readSavedSession(): Promise<Session | null> {
  try {
    const key = (supabase.auth as unknown as { storageKey?: string }).storageKey;
    if (!key) return null;
    const raw = await secureAuthStorage.getItem(key);
    if (!raw) return null;
    const session = JSON.parse(raw) as Partial<Session> | null;
    if (!session?.access_token || !session.refresh_token || !session.user?.id) return null;
    return session as Session;
  } catch {
    return null;
  }
}

export const useAuthStore = create<AuthState>()((set, get) => ({
  session: null,
  user: null,
  initialized: false,

  async initialize() {
    if (authSubscription) return;
    const { data } = supabase.auth.onAuthStateChange((event, session) => {
      const previousUserId = get().user?.id;
      const userId = session?.user?.id;
      // Supabase can end the session itself (refresh token revoked or expired),
      // and a different account can sign in: never leave the previous user's
      // watchlist or profile in memory or in the offline copy.
      if (event === "SIGNED_OUT" || (previousUserId && userId && userId !== previousUserId)) {
        clearQueryCache().catch((error) => console.warn("[auth] clearing the cache failed:", error));
      }
      set({ session, user: session?.user ?? null });
      // Someone who built a watchlist as a guest keeps it when they sign in.
      if (userId && userId !== previousUserId) {
        moveGuestWatchlist()
          .then((moved) => {
            if (moved) void queryClient.invalidateQueries({ queryKey: queryKeys.watchlists });
          })
          .catch((error) => console.warn("[auth] moving the guest watchlist failed:", error));
      }
    });
    authSubscription = data.subscription;

    // The session saved on this phone opens the app at once. Supabase's own restore waits for the
    // network when the access token is past its hour (most opens), and offline it retries for some
    // 25 seconds: the app would sit on the splash all that time. Requests still wait for the refresh.
    const saved = await readSavedSession();
    if (saved && !get().initialized) set({ session: saved, user: saved.user, initialized: true });

    try {
      const { data: stored, error } = await supabase.auth.getSession();
      if (error) console.warn("[auth] could not restore session:", error.message);
      set({ session: stored.session, user: stored.session?.user ?? null });
    } catch (error) {
      console.warn("[auth] session restore failed:", error);
    } finally {
      set({ initialized: true });
    }
  },

  async signIn(email, password) {
    try {
      const { error } = await supabase.auth.signInWithPassword({ email: email.trim().toLowerCase(), password });
      return { error: error ? friendlyAuthError(error.message) : null };
    } catch (error) {
      return { error: friendlyAuthError(error instanceof Error ? error.message : String(error)) };
    }
  },

  async signUp(email, password) {
    try {
      const { data, error } = await supabase.auth.signUp({ email: email.trim().toLowerCase(), password });
      if (error) return { error: friendlyAuthError(error.message), needsEmailConfirmation: false };
      // With email confirmation enabled, an existing address comes back as a user without identities.
      if (data.user && data.user.identities?.length === 0) {
        return { error: "An account with this email already exists. Try signing in.", needsEmailConfirmation: false };
      }
      return { error: null, needsEmailConfirmation: !data.session };
    } catch (error) {
      return {
        error: friendlyAuthError(error instanceof Error ? error.message : String(error)),
        needsEmailConfirmation: false,
      };
    }
  },

  async signOut() {
    const userId = get().user?.id;
    if (userId) {
      try {
        await clearPushToken(userId);
      } catch {
        // Offline: whoever signs in next on this device takes the token over.
      }
    }
    try {
      await supabase.auth.signOut({ scope: "local" });
    } finally {
      set({ session: null, user: null });
      await clearQueryCache();
    }
  },
}));
