/** Funds (13F holdings): the list, one fund's quarters and positions, a company's holders, and fund search. */

import { useNavigation } from "@react-navigation/native";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { useCallback, useMemo } from "react";
import { fetchRecentBuyers, queryKeys } from "../lib/api";
import { fundsNotSwitchedOn } from "../lib/funds";
import { fetchCompanyFundHoldings, fetchFund, fetchFundFilings, fetchFundHoldings, fetchFundQuarters, fetchFunds, searchFunds, UUID } from "../lib/fundsApi";

/** 13F data changes when a firm files, a few days a quarter: an hour is fresh enough. */
const ONE_HOUR = 60 * 60_000;

/** A backend without the funds tables will not grow them on a retry: ask once. */
const retry = (failures: number, error: unknown) => !fundsNotSwitchedOn(error) && failures < 2;

/** The funds the app follows, with each one's latest quarter in brief. */
export function useFunds() {
  const query = useQuery({ queryKey: queryKeys.fundList, queryFn: fetchFunds, staleTime: ONE_HOUR, retry });
  return { ...query, notSwitchedOn: fundsNotSwitchedOn(query.error) };
}

/** One fund and its quarters on record. `fundId` is an id or the name in a link. */
export function useFund(fundId: string) {
  const fund = useQuery({ queryKey: queryKeys.fund(fundId), queryFn: () => fetchFund(fundId), enabled: !!fundId, staleTime: ONE_HOUR, retry });
  // Opened from a list, the fund is named by its id: its quarters and filings are asked for with the
  // fund, not after it (a name from a link has to be looked up first).
  const id = fund.data?.id ?? (UUID.test(fundId) ? fundId : "");
  const quarters = useQuery({ queryKey: queryKeys.fundQuarters(id), queryFn: () => fetchFundQuarters(id), enabled: !!id, staleTime: ONE_HOUR, retry });
  const filings = useQuery({ queryKey: queryKeys.fundFilings(id), queryFn: () => fetchFundFilings(id), enabled: !!id, staleTime: ONE_HOUR, retry });
  return { id, fund, quarters, filings, notSwitchedOn: fundsNotSwitchedOn(fund.error) || fundsNotSwitchedOn(quarters.error) };
}

/**
 * One quarter's positions and, for the comparison, the quarter before it
 * (`previousPeriod` null: there is none on record). While another quarter
 * loads the one on screen stays, so the page does not blink.
 */
export function useFundHoldings(fundId: string, period: string | null, previousPeriod: string | null) {
  const current = useQuery({
    queryKey: queryKeys.fundHoldings(fundId, period ?? ""),
    queryFn: () => fetchFundHoldings(fundId, period as string),
    enabled: !!fundId && !!period,
    staleTime: ONE_HOUR,
    placeholderData: keepPreviousData,
    retry,
  });
  const previous = useQuery({
    queryKey: queryKeys.fundHoldings(fundId, previousPeriod ?? ""),
    queryFn: () => fetchFundHoldings(fundId, previousPeriod as string),
    enabled: !!fundId && !!previousPeriod,
    staleTime: ONE_HOUR,
    retry,
  });
  return { current, previous };
}

/** How far back "insiders bought recently" looks. */
export const INSIDER_BUY_DAYS = 90;

/**
 * Which of a fund's holdings also saw their own insiders buy on the open
 * market in the last 90 days: company id to the number of people who bought.
 * From the insider trades the app already holds; quietly empty when it fails.
 */
export function useInsiderBuyers(fundId: string, period: string | null, companyIds: string[]) {
  // The largest positions first (the caller's order), then sorted only for the cache key,
  // which names the companies themselves: another set of the same size is another question.
  const ids = useMemo(() => [...new Set(companyIds)].slice(0, 80), [companyIds]);
  const key = useMemo(() => [...ids].sort().join(","), [ids]);
  const query = useQuery({
    queryKey: [...queryKeys.fundInsiders(fundId, period ?? ""), key],
    queryFn: () => fetchRecentBuyers(ids, INSIDER_BUY_DAYS),
    enabled: !!fundId && !!period && ids.length > 0,
    staleTime: 5 * 60_000,
    retry: false,
  });
  return useMemo(() => {
    const people = new Map<string, Set<string>>();
    for (const t of query.data ?? []) {
      if (!t.company_id) continue;
      const who = t.insider_cik ?? t.reporting_owner_name ?? t.id;
      people.set(t.company_id, (people.get(t.company_id) ?? new Set()).add(String(who)));
    }
    return new Map([...people].map(([company, set]) => [company, set.size]));
  }, [query.data]);
}

/** The followed funds that hold a company. Quietly empty when the feature is not switched on. */
export function useCompanyFunds(companyId: string) {
  const query = useQuery({
    queryKey: queryKeys.companyFunds(companyId),
    queryFn: () => fetchCompanyFundHoldings(companyId),
    enabled: !!companyId,
    staleTime: ONE_HOUR,
    retry,
  });
  return { ...query, notSwitchedOn: fundsNotSwitchedOn(query.error) };
}

export function useFundSearch(term: string, enabled: boolean) {
  return useQuery({
    queryKey: queryKeys.fundSearch(term.toLowerCase()),
    queryFn: () => searchFunds(term),
    enabled: enabled && term.length >= 2,
    staleTime: 30_000,
    meta: { persist: false },
    retry: false,
  });
}

/** Opens a fund's page from any row that names it. */
export function useOpenFund() {
  const navigation = useNavigation();
  return useCallback((fundId: string) => navigation.navigate("Fund", { fundId }), [navigation]);
}
