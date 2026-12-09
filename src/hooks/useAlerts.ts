/** Alert preferences (optimistic) and the per-company mute flag. */

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  type AlertPreferences,
  fetchAlertPreferences,
  queryKeys,
  sendTestAlert,
  setWatchlistMuted,
  updateAlertPreferences,
  type WatchlistItem,
} from "../lib/api";
import { GUEST_ID } from "../lib/guestWatchlist";
import { useAuthStore } from "../store/authStore";

export const DEFAULT_ALERT_PREFERENCES: AlertPreferences = {
  whale_alerts: true,
  filing_reports: true,
  watched_buys: true,
  earnings_tomorrow: true,
  earnings_results: true,
  cluster_buys: false,
  quiet_hours: true,
  quiet_start: 22,
  quiet_end: 7,
  timezone: "America/New_York",
  daily_cap: 10,
};

function useAlertKey() {
  const userId = useAuthStore((s) => s.user?.id);
  return { userId, key: queryKeys.alertPreferences(userId ?? "signed-out") };
}

export function useAlertPreferences() {
  const { userId, key } = useAlertKey();
  return useQuery({ queryKey: key, queryFn: fetchAlertPreferences, enabled: !!userId, staleTime: 60_000 });
}

export function useUpdateAlertPreferences() {
  const queryClient = useQueryClient();
  const { key } = useAlertKey();
  return useMutation({
    mutationFn: (patch: Partial<AlertPreferences>) => updateAlertPreferences(patch),
    onMutate: async (patch) => {
      await queryClient.cancelQueries({ queryKey: key });
      const previous = queryClient.getQueryData<AlertPreferences>(key);
      queryClient.setQueryData<AlertPreferences>(key, (old) => ({ ...(old ?? DEFAULT_ALERT_PREFERENCES), ...patch }));
      return { previous };
    },
    onError: (_error, _patch, context) => {
      if (context?.previous) queryClient.setQueryData(key, context.previous);
    },
    onSuccess: (fresh) => queryClient.setQueryData(key, fresh),
  });
}

export function useSetWatchlistMuted() {
  const queryClient = useQueryClient();
  const userId = useAuthStore((s) => s.user?.id);
  const key = queryKeys.watchlist(userId ?? GUEST_ID);
  return useMutation({
    mutationFn: ({ item, muted }: { item: WatchlistItem; muted: boolean }) => setWatchlistMuted(item.id, muted),
    onMutate: async ({ item, muted }) => {
      await queryClient.cancelQueries({ queryKey: key });
      const previous = queryClient.getQueryData<WatchlistItem[]>(key);
      queryClient.setQueryData<WatchlistItem[]>(key, (old) => old?.map((i) => (i.id === item.id ? { ...i, muted } : i)));
      return { previous };
    },
    onError: (_error, _vars, context) => {
      if (context?.previous) queryClient.setQueryData(key, context.previous);
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: queryKeys.watchlists }),
  });
}

export function useSendTestAlert() {
  return useMutation({ mutationFn: sendTestAlert });
}

/** "10 PM" for 22, "7 AM" for 7. */
export function hourLabel(hour: number): string {
  const h = ((hour % 24) + 24) % 24;
  if (h === 0) return "12 AM";
  if (h === 12) return "12 PM";
  return h < 12 ? `${h} AM` : `${h - 12} PM`;
}
