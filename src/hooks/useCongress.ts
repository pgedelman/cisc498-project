/** Congress trades: the feed, one member, one company's trades, and member search. */

import { useNavigation } from "@react-navigation/native";
import { useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { useCallback, useMemo } from "react";
import { queryKeys } from "../lib/api";
import { congressFilterKey, type CongressFilters, congressNotSwitchedOn, type CongressTrade } from "../lib/congress";
import {
  CONGRESS_PAGE_SIZE,
  fetchCompanyCongressTrades,
  fetchCongressCoverage,
  fetchCongressFeedPage,
  fetchCongressLeadCandidates,
  fetchCongressMember,
  fetchMemberFilings,
  fetchMemberTrades,
  searchCongressMembers,
} from "../lib/congressApi";

const FIVE_MINUTES = 5 * 60_000;

/** A backend without the Congress tables will not grow them on a retry: ask once. */
const retry = (failures: number, error: unknown) => !congressNotSwitchedOn(error) && failures < 2;

export function useCongressFeed(filters: CongressFilters) {
  const query = useInfiniteQuery({
    queryKey: queryKeys.congressFeed(congressFilterKey(filters)),
    queryFn: ({ pageParam }) => fetchCongressFeedPage(filters, pageParam),
    initialPageParam: 0,
    getNextPageParam: (lastPage, allPages) => (lastPage.length < CONGRESS_PAGE_SIZE ? undefined : allPages.length),
    staleTime: FIVE_MINUTES,
    retry,
  });
  const items = useMemo(() => {
    const seen = new Set<string>();
    const out: CongressTrade[] = [];
    for (const item of query.data?.pages.flat() ?? []) {
      if (seen.has(item.id)) continue;
      seen.add(item.id);
      out.push(item);
    }
    return out;
  }, [query.data]);
  return { ...query, items, notSwitchedOn: congressNotSwitchedOn(query.error) };
}

/** The trades the Congress view's lead is chosen from (see `pickCongressLead`). Waits for the list's newest report day. */
export function useCongressLead(filters: CongressFilters, newestFiled: string | null) {
  return useQuery({
    queryKey: [...queryKeys.congressFeed(congressFilterKey(filters)), "lead", newestFiled],
    queryFn: () => fetchCongressLeadCandidates(filters, newestFiled as string),
    enabled: !!newestFiled,
    staleTime: FIVE_MINUTES,
    retry,
  });
}

/** How many reports are stored and how many are unreadable paper filings (for the note under the list). */
export function useCongressCoverage(enabled = true) {
  return useQuery({ queryKey: [...queryKeys.congress, "coverage"], queryFn: fetchCongressCoverage, enabled, staleTime: FIVE_MINUTES, retry });
}

export function useCongressMember(memberId: string) {
  const member = useQuery({ queryKey: queryKeys.congressMember(memberId), queryFn: () => fetchCongressMember(memberId), enabled: !!memberId, staleTime: FIVE_MINUTES, retry });
  const trades = useQuery({ queryKey: queryKeys.congressMemberTrades(memberId), queryFn: () => fetchMemberTrades(memberId), enabled: !!memberId, staleTime: FIVE_MINUTES, retry });
  const filings = useQuery({ queryKey: queryKeys.congressMemberFilings(memberId), queryFn: () => fetchMemberFilings(memberId), enabled: !!memberId, staleTime: FIVE_MINUTES, retry });
  return { member, trades, filings, notSwitchedOn: congressNotSwitchedOn(member.error) || congressNotSwitchedOn(trades.error) };
}

/** Members of Congress who traded this company's stock. Quietly empty when the feature is not switched on. */
export function useCompanyCongress(companyId: string) {
  const query = useQuery({
    queryKey: queryKeys.companyCongress(companyId),
    queryFn: () => fetchCompanyCongressTrades(companyId),
    enabled: !!companyId,
    staleTime: FIVE_MINUTES,
    retry,
  });
  return { ...query, notSwitchedOn: congressNotSwitchedOn(query.error) };
}

export function useCongressSearch(term: string, enabled: boolean) {
  return useQuery({
    queryKey: queryKeys.congressSearch(term.toLowerCase()),
    queryFn: () => searchCongressMembers(term),
    enabled: enabled && term.length >= 2,
    staleTime: 30_000,
    meta: { persist: false },
    retry: false,
  });
}

/** Opens a member's page from any row that names them. */
export function useOpenMember() {
  const navigation = useNavigation();
  return useCallback((memberId: string) => navigation.navigate("CongressMember", { memberId }), [navigation]);
}
