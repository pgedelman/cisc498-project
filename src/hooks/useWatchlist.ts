/**
 * The watchlist with optimistic add/remove: the account's when signed in,
 * and one kept on this phone for someone browsing without an account.
 */

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  addToWatchlist,
  fetchGuestWatchlist,
  fetchWatchlist,
  fetchWatchlistTrades,
  queryKeys,
  removeFromWatchlist,
  type WatchlistItem,
} from "../lib/api";
import { addGuestWatch, GUEST_ID, removeGuestWatch } from "../lib/guestWatchlist";
import { useAuthStore } from "../store/authStore";

/** Keyed by user (or guest), so a different account on the same device never sees it. */
function useWatchlistKey() {
  const userId = useAuthStore((s) => s.user?.id);
  return { userId, key: queryKeys.watchlist(userId ?? GUEST_ID) };
}

export function useWatchlist() {
  const { userId, key } = useWatchlistKey();
  return useQuery({ queryKey: key, queryFn: userId ? fetchWatchlist : fetchGuestWatchlist });
}

export function useWatchlistEntry(companyId: string | undefined): WatchlistItem | undefined {
  const { data } = useWatchlist();
  return companyId ? data?.find((item) => item.company?.id === companyId) : undefined;
}

export function useAddToWatchlist() {
  const queryClient = useQueryClient();
  const { userId } = useWatchlistKey();
  return useMutation({
    mutationFn: (companyId: string) => (userId ? addToWatchlist(companyId) : addGuestWatch(companyId)),
    onSettled: () => queryClient.invalidateQueries({ queryKey: queryKeys.watchlists }),
  });
}

export function useRemoveFromWatchlist() {
  const queryClient = useQueryClient();
  const { userId, key } = useWatchlistKey();
  return useMutation({
    mutationFn: (item: WatchlistItem) =>
      userId ? removeFromWatchlist(item.id) : item.company ? removeGuestWatch(item.company.id) : Promise.resolve(),
    onMutate: async (item) => {
      await queryClient.cancelQueries({ queryKey: key });
      const previous = queryClient.getQueryData<WatchlistItem[]>(key);
      queryClient.setQueryData<WatchlistItem[]>(key, (old) => old?.filter((i) => i.id !== item.id));
      return { previous };
    },
    onError: (_error, _item, context) => {
      if (context?.previous) queryClient.setQueryData(key, context.previous);
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: queryKeys.watchlists }),
  });
}

/** Recent open-market insider trades at the watched companies (for the dots and notes on the Watchlist tab). */
export function useWatchlistTrades(companyIds: string[]) {
  const ids = [...companyIds].sort();
  return useQuery({
    queryKey: queryKeys.watchlistTrades(ids.join(",")),
    queryFn: () => fetchWatchlistTrades(ids),
    enabled: ids.length > 0,
    staleTime: 5 * 60_000,
  });
}
