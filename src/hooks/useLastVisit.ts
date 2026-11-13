import AsyncStorage from "@react-native-async-storage/async-storage";
import { useEffect, useState } from "react";
import { AppState } from "react-native";
import { openVisit, parseVisit, type VisitState } from "../lib/lastVisit";
import { useAuthStore } from "../store/authStore";

const key = (userId: string) => `insiderpulse.last-visit.${userId}`;

/**
 * When this account last used the app on this phone, for "Since you were
 * last here". Returns the time to compare with (null on the first run and
 * until storage has been read). Kept locally; nothing is sent anywhere.
 */
export function useLastVisit(): number | null {
  const userId = useAuthStore((s) => s.user?.id);
  const [since, setSince] = useState<number | null>(null);

  useEffect(() => {
    if (!userId) return;
    let active = true;
    let current: VisitState | null = null;
    const save = (state: VisitState) => {
      current = state;
      AsyncStorage.setItem(key(userId), JSON.stringify(state)).catch(() => {});
    };
    const open = async () => {
      let stored = current;
      if (!stored) {
        try {
          stored = parseVisit(await AsyncStorage.getItem(key(userId)));
        } catch {
          stored = null;
        }
      }
      if (!active) return;
      const next = openVisit(stored, Date.now());
      save(next);
      setSince(next.since);
    };
    open();
    // Leaving stamps the time; coming back after a real absence starts a new visit.
    const subscription = AppState.addEventListener("change", (state) => {
      if (state === "active") open();
      else if (current) save({ ...current, seenAt: Date.now() });
    });
    return () => {
      active = false;
      subscription.remove();
    };
  }, [userId]);

  return since;
}
