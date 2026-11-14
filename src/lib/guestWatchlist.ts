/**
 * The watchlist of someone using the app without an account: kept on this
 * phone only. Signing in moves it into the account (see authStore).
 */

import AsyncStorage from "@react-native-async-storage/async-storage";

/** Stands in for a user id in everything stored per person on this phone. */
export const GUEST_ID = "guest";
const KEY = "insiderpulse.guest-watchlist";
const ID_PREFIX = "guest:";
/** A sensible ceiling for a list that lives in local storage. */
export const GUEST_WATCH_MAX = 100;

export interface GuestWatch {
  company_id: string;
  created_at: string;
}

/** The id a guest's watchlist row carries in place of a database id. */
export const guestRowId = (companyId: string) => `${ID_PREFIX}${companyId}`;
export const isGuestRowId = (id: string) => id.startsWith(ID_PREFIX);

/** Stored text to a clean list: bad entries and repeats dropped, newest first. */
export function parseGuestWatchlist(raw: string | null | undefined): GuestWatch[] {
  if (!raw) return [];
  let value: unknown;
  try {
    value = JSON.parse(raw);
  } catch {
    return [];
  }
  if (!Array.isArray(value)) return [];
  const seen = new Set<string>();
  const out: GuestWatch[] = [];
  for (const v of value) {
    const id = (v as GuestWatch | null)?.company_id;
    const at = (v as GuestWatch | null)?.created_at;
    if (typeof id !== "string" || !id || seen.has(id)) continue;
    seen.add(id);
    out.push({ company_id: id, created_at: typeof at === "string" && at ? at : new Date(0).toISOString() });
  }
  return out.sort((a, b) => b.created_at.localeCompare(a.created_at)).slice(0, GUEST_WATCH_MAX);
}

export function withGuestWatch(list: GuestWatch[], companyId: string, now: Date = new Date()): GuestWatch[] {
  if (list.some((w) => w.company_id === companyId)) return list;
  return [{ company_id: companyId, created_at: now.toISOString() }, ...list].slice(0, GUEST_WATCH_MAX);
}

export const withoutGuestWatch = (list: GuestWatch[], companyId: string) => list.filter((w) => w.company_id !== companyId);

export async function readGuestWatchlist(): Promise<GuestWatch[]> {
  return parseGuestWatchlist(await AsyncStorage.getItem(KEY));
}

export async function addGuestWatch(companyId: string): Promise<void> {
  await AsyncStorage.setItem(KEY, JSON.stringify(withGuestWatch(await readGuestWatchlist(), companyId)));
}

export async function removeGuestWatch(companyId: string): Promise<void> {
  await AsyncStorage.setItem(KEY, JSON.stringify(withoutGuestWatch(await readGuestWatchlist(), companyId)));
}

export async function clearGuestWatchlist(): Promise<void> {
  await AsyncStorage.removeItem(KEY);
}
