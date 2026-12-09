/**
 * TanStack Query client configured for offline-first use:
 *   * cached results are persisted to AsyncStorage and served immediately on
 *     launch (serve-from-cache-first), then refreshed in the background;
 *   * queries pause while offline and refetch when connectivity returns;
 *   * transient failures (network, 408, 429 rate limits, 5xx) are retried with
 *     exponential backoff, other errors fail fast.
 */

import AsyncStorage from "@react-native-async-storage/async-storage";
import { createAsyncStoragePersister } from "@tanstack/query-async-storage-persister";
import { focusManager, onlineManager, QueryClient } from "@tanstack/react-query";
import type { PersistedClient, PersistQueryClientProviderProps } from "@tanstack/react-query-persist-client";
import { AppState, Platform } from "react-native";
import { ApiError } from "./errors";
import { subscribeToConnectivity } from "./network";

export const CACHE_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;

export function isRetryableError(error: unknown): boolean {
  if (error instanceof ApiError) {
    return error.status === 0 || error.status === 408 || error.status === 429 || error.status >= 500;
  }
  return true; // network failures and unexpected errors
}

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      networkMode: "offlineFirst",
      staleTime: 60_000,
      gcTime: CACHE_MAX_AGE_MS,
      retry: (failureCount, error) => failureCount < 3 && isRetryableError(error),
      retryDelay: (attempt) => Math.min(1000 * 2 ** attempt, 15_000),
    },
    mutations: {
      networkMode: "online",
      retry: 0,
    },
  },
});

/** Infinite feeds keep only their first pages in the offline snapshot. */
const MAX_PERSISTED_PAGES = 3;

export function trimPersistedClient(client: PersistedClient): PersistedClient {
  return {
    ...client,
    clientState: {
      ...client.clientState,
      queries: client.clientState.queries.map((query) => {
        const data = query.state.data as { pages?: unknown[]; pageParams?: unknown[] } | undefined;
        if (!data || !Array.isArray(data.pages) || data.pages.length <= MAX_PERSISTED_PAGES) return query;
        return {
          ...query,
          state: {
            ...query.state,
            data: {
              pages: data.pages.slice(0, MAX_PERSISTED_PAGES),
              pageParams: (data.pageParams ?? []).slice(0, MAX_PERSISTED_PAGES),
            },
          },
        };
      }),
    },
  };
}

/**
 * True when `data` comes back from the JSON snapshot exactly as it went in: only plain objects,
 * arrays, strings, finite numbers, booleans and null, at any depth. A Map or Set would return as a
 * plain object, a Date as a string, NaN or Infinity as null, and a hole or `undefined` in an array
 * as null, and a screen reading them on the next open would break, so such data is never saved.
 * (An `undefined` property is fine: it is simply left out, and reads back as undefined.)
 */
export function survivesJson(data: unknown, depth = 0): boolean {
  if (data === null || typeof data === "string" || typeof data === "boolean") return true;
  if (typeof data === "number") return Number.isFinite(data);
  if (typeof data !== "object" || depth > 64) return false;
  // A query's data is never changed in place (a refetch or setQueryData makes a new object), and the
  // cache asks about every query on every cache event: each answer is worked out once per object.
  if (depth === 0) {
    const known = checked.get(data);
    if (known !== undefined) return known;
    const answer = walk(data, depth);
    checked.set(data, answer);
    return answer;
  }
  return walk(data, depth);
}

const checked = new WeakMap<object, boolean>();

function walk(data: object, depth: number): boolean {
  if (Array.isArray(data)) {
    for (let i = 0; i < data.length; i++) if (!(i in data) || data[i] === undefined || !survivesJson(data[i], depth + 1)) return false;
    return true;
  }
  const proto = Object.getPrototypeOf(data);
  if (proto !== Object.prototype && proto !== null) return false;
  for (const value of Object.values(data as Record<string, unknown>)) if (value !== undefined && !survivesJson(value, depth + 1)) return false;
  return true;
}

/**
 * How much of the cache the offline snapshot keeps: the queries updated most recently, up to this many
 * characters of JSON. The snapshot is read before the first screen shows cached data, and every page
 * visited stays in the cache for a week; without a cap it grows with every company opened.
 */
export const PERSIST_BUDGET_CHARS = 2_000_000;

/** Each query's data as JSON, by data object: a save only stringifies what changed since the last one. */
const dataJson = new WeakMap<object, string>();
const DATA_SLOT = "\u0000insiderpulse-data\u0000";
const DATA_SLOT_JSON = JSON.stringify(DATA_SLOT);

/**
 * The snapshot as saved: infinite feeds trimmed to their first pages, the newest queries first while
 * they fit the budget. The same JSON as `JSON.stringify(trimPersistedClient(client))` when everything fits.
 */
export function serializePersistedClient(client: PersistedClient, budget = PERSIST_BUDGET_CHARS): string {
  const trimmed = trimPersistedClient(client);
  const originals = new Map(client.clientState.queries.map((q) => [q.queryHash, q.state.data]));
  const newest = [...trimmed.clientState.queries].sort((a, b) => b.state.dataUpdatedAt - a.state.dataUpdatedAt);
  const parts: string[] = [];
  let used = 0;
  for (const query of newest) {
    const data = query.state.data;
    let json: string;
    if (data !== null && typeof data === "object") {
      // Trimmed feeds are new objects on every save: cache their JSON under the untrimmed data.
      const original = originals.get(query.queryHash);
      const key = original !== null && typeof original === "object" ? (original as object) : data;
      let dataString = dataJson.get(key);
      if (dataString === undefined) {
        dataString = JSON.stringify(data);
        dataJson.set(key, dataString);
      }
      json = JSON.stringify({ ...query, state: { ...query.state, data: DATA_SLOT } }).replace(DATA_SLOT_JSON, () => dataString);
    } else {
      json = JSON.stringify(query);
    }
    if (used + json.length > budget) continue;
    used += json.length;
    parts.push(json);
  }
  const shell = JSON.stringify({ ...trimmed, clientState: { ...trimmed.clientState, queries: DATA_SLOT } });
  return shell.replace(DATA_SLOT_JSON, () => `[${parts.join(",")}]`);
}

const persister = createAsyncStoragePersister({
  storage: AsyncStorage,
  key: "insiderpulse.query-cache.v1",
  throttleTime: 1000,
  serialize: (client) => serializePersistedClient(client),
});

export const persistOptions: PersistQueryClientProviderProps["persistOptions"] = {
  persister,
  maxAge: CACHE_MAX_AGE_MS,
  // Bump when cached data shapes change; older snapshots are discarded (v2: Insider Signal; v3: earnings Maps that were saved as plain objects).
  buster: "v3",
  dehydrateOptions: {
    shouldDehydrateQuery: (query) => query.state.status === "success" && query.meta?.persist !== false && survivesJson(query.state.data),
  },
};

/** Wires React Query to NetInfo (online state) and AppState (focus). Returns a cleanup function. */
export function registerQueryClientListeners(): () => void {
  onlineManager.setEventListener((setOnline) => subscribeToConnectivity(setOnline));

  if (Platform.OS === "web") return () => {};
  const subscription = AppState.addEventListener("change", (status) => {
    focusManager.setFocused(status === "active");
  });
  return () => subscription.remove();
}

/** Removes every cached query (e.g. after signing out) including the persisted copy. */
export async function clearQueryCache(): Promise<void> {
  queryClient.clear();
  await persister.removeClient();
}
