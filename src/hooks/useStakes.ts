/** 5% stakes (Schedule 13D / 13G): the feed, one filing, a company's holders, a filer's history, and search. */

import { useNavigation } from "@react-navigation/native";
import { useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { useCallback, useMemo } from "react";
import { stakesNotSwitchedOn } from "../lib/stakes";
import { fetchCompanyStakes, fetchFilerStakes, fetchStake, fetchStakeFeed, searchStakes, STAKES_PAGE_SIZE, type StakeFilter } from "../lib/stakesApi";

/** Filings arrive through the day: a few minutes is fresh enough. */
const FRESH = 10 * 60_000;

/** A backend without the stakes table will not grow one on a retry: ask once. */
const retry = (failures: number, error: unknown) => !stakesNotSwitchedOn(error) && failures < 2;

export const stakeKeys = {
  feed: (filter: StakeFilter) => ["stakes", "feed", filter] as const,
  one: (id: string) => ["stakes", "one", id] as const,
  company: (companyId: string) => ["stakes", "company", companyId] as const,
  filer: (cik: string) => ["stakes", "filer", cik] as const,
  search: (term: string) => ["stakes", "search", term] as const,
};

export function useStakeFeed(filter: StakeFilter) {
  const query = useInfiniteQuery({
    queryKey: stakeKeys.feed(filter),
    queryFn: ({ pageParam }) => fetchStakeFeed(filter, pageParam),
    initialPageParam: 0,
    getNextPageParam: (last, pages) => (last.length < STAKES_PAGE_SIZE ? undefined : pages.length),
    staleTime: FRESH,
    retry,
  });
  // Pages are read by offset: a filing that arrives between two pages could repeat. Once each.
  const rows = useMemo(() => {
    const seen = new Set<string>();
    return (query.data?.pages.flat() ?? []).filter((s) => (seen.has(s.id) ? false : (seen.add(s.id), true)));
  }, [query.data]);
  return { ...query, rows, notSwitchedOn: stakesNotSwitchedOn(query.error) };
}

export function useStake(id: string) {
  const query = useQuery({ queryKey: stakeKeys.one(id), queryFn: () => fetchStake(id), enabled: !!id, staleTime: FRESH, retry });
  return { ...query, notSwitchedOn: stakesNotSwitchedOn(query.error) };
}

/** Quietly empty while the feature is not switched on. */
export function useCompanyStakes(companyId: string) {
  const query = useQuery({ queryKey: stakeKeys.company(companyId), queryFn: () => fetchCompanyStakes(companyId), enabled: !!companyId, staleTime: FRESH, retry });
  return { ...query, notSwitchedOn: stakesNotSwitchedOn(query.error) };
}

export function useFilerStakes(filerCik: string | null | undefined) {
  return useQuery({ queryKey: stakeKeys.filer(filerCik ?? ""), queryFn: () => fetchFilerStakes(filerCik as string), enabled: !!filerCik, staleTime: FRESH, retry });
}

export function useStakeSearch(term: string, enabled: boolean) {
  return useQuery({
    queryKey: stakeKeys.search(term.toLowerCase()),
    queryFn: () => searchStakes(term),
    enabled: enabled && term.length >= 3,
    staleTime: 60_000,
    meta: { persist: false },
    retry: false,
  });
}

/** Opens a stake's page from any row that names it. */
export function useOpenStake() {
  const navigation = useNavigation();
  return useCallback((stakeId: string) => navigation.navigate("Stake", { stakeId }), [navigation]);
}
