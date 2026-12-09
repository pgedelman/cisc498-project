/** The inbox: notable events at the watched companies, and how many are new since it was last opened. */

import { useQuery } from "@tanstack/react-query";
import { useEffect, useMemo } from "react";
import { queryKeys } from "../lib/api";
import { ALL_SWITCHES, inboxItems, type InboxCompany, type InboxSwitches, isUnread } from "../lib/inbox";
import { fetchInboxData } from "../lib/inboxApi";
import { useAuthStore, useOwnerId } from "../store/authStore";
import { useInboxStore } from "../store/inboxStore";
import { DEFAULT_ALERT_PREFERENCES, useAlertPreferences } from "./useAlerts";
import { useWatchlist } from "./useWatchlist";

/** The rows behind the inbox for the watched companies (shared by the bell on every tab and the screen). */
export function useInboxData() {
  const watchlist = useWatchlist();
  const companies = useMemo<InboxCompany[]>(
    () =>
      (watchlist.data ?? [])
        .filter((w) => w.company)
        .map((w) => ({ id: w.company!.id, ticker: w.company!.ticker, company_name: w.company!.company_name, logo_url: w.company!.logo_url ?? null, muted: w.muted })),
    [watchlist.data],
  );
  const ids = useMemo(() => companies.map((c) => c.id).sort(), [companies]);
  const query = useQuery({
    queryKey: queryKeys.inbox(ids.join(",")),
    queryFn: () => fetchInboxData(ids),
    enabled: ids.length > 0,
    staleTime: 5 * 60_000,
  });
  return { watchlist, companies, query };
}

/** The account's alert switches decide what shows; a guest has none and sees every kind. */
function useSwitches(): InboxSwitches {
  const signedIn = !!useAuthStore((s) => s.user?.id);
  const prefs = useAlertPreferences();
  return useMemo(() => {
    if (!signedIn) return ALL_SWITCHES;
    const p = prefs.data ?? DEFAULT_ALERT_PREFERENCES;
    return { buys: p.watched_buys, clusters: p.cluster_buys, earnings: p.earnings_results, reports: p.filing_reports };
  }, [signedIn, prefs.data]);
}

export function useInbox() {
  const { watchlist, companies, query } = useInboxData();
  const switches = useSwitches();
  const owner = useOwnerId();
  const seen = useInboxStore((s) => s.seen[owner]);
  const load = useInboxStore((s) => s.load);
  useEffect(() => {
    void load(owner);
  }, [load, owner]);
  // The window moves with the data, not with every render.
  const items = useMemo(() => inboxItems(query.data, companies, switches, query.dataUpdatedAt || Date.now()), [query.data, query.dataUpdatedAt, companies, switches]);
  const unread = useMemo(() => (seen ? items.filter((i) => isUnread(i, seen)).length : 0), [items, seen]);
  return { items, unread, seen, owner, companies, watchlist, query, switches };
}

/** Only the count, for the bell. */
export function useInboxUnread(): number {
  return useInbox().unread;
}
