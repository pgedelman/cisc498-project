import AsyncStorage from "@react-native-async-storage/async-storage";
import { useCallback, useEffect, useState } from "react";
import { addRecent, parseRecents, type RecentCompany } from "../lib/discover";
import { useAuthStore } from "../store/authStore";

const recentKey = (userId: string) => `insiderpulse.recent-searches.${userId}`;
const firstRunKey = (userId: string) => `insiderpulse.first-run-offered.${userId}`;

/** Companies recently opened or added from search, on this phone, newest first. `active` re-reads them (a sheet opening). */
export function useRecentSearches(active: boolean) {
  const userId = useAuthStore((s) => s.user?.id);
  const [recents, setRecents] = useState<RecentCompany[]>([]);
  useEffect(() => {
    if (!userId || !active) return;
    let live = true;
    AsyncStorage.getItem(recentKey(userId))
      .then((raw) => live && setRecents(parseRecents(raw)))
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [userId, active]);
  const remember = useCallback(
    (company: RecentCompany) => {
      setRecents((list) => {
        const next = addRecent(list, company);
        if (userId) AsyncStorage.setItem(recentKey(userId), JSON.stringify(next)).catch(() => {});
        return next;
      });
    },
    [userId],
  );
  const clear = useCallback(() => {
    setRecents([]);
    if (userId) AsyncStorage.removeItem(recentKey(userId)).catch(() => {});
  }, [userId]);
  return { recents, remember, clear };
}

/**
 * Whether the first-run step has been offered to this account on this phone:
 * null until storage has been read. `markOffered` records it, whether the
 * person followed companies or skipped.
 */
export function useFirstRunOffered() {
  const userId = useAuthStore((s) => s.user?.id);
  const [offered, setOffered] = useState<boolean | null>(null);
  useEffect(() => {
    if (!userId) return;
    let live = true;
    setOffered(null);
    AsyncStorage.getItem(firstRunKey(userId))
      .then((raw) => live && setOffered(raw === "1"))
      // If storage cannot be read, do not interrupt anyone.
      .catch(() => live && setOffered(true));
    return () => {
      live = false;
    };
  }, [userId]);
  const markOffered = useCallback(() => {
    setOffered(true);
    if (userId) AsyncStorage.setItem(firstRunKey(userId), "1").catch(() => {});
  }, [userId]);
  return { offered, markOffered };
}
