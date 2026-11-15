/** One insider's filings, the prices behind their track record, and the way to their profile. */

import { useNavigation } from "@react-navigation/native";
import { useQueries, useQuery } from "@tanstack/react-query";
import { useCallback, useMemo } from "react";
import { fetchCompanyTransactions, fetchInsiderTrades, queryKeys } from "../lib/api";
import { type InsiderRef, insiderRef } from "../lib/insider";
import { fetchPriceHistory, RANGE_DAYS, type Sparkline } from "../lib/prices";

const HOUR = 60 * 60_000;

export function useInsiderTrades(ref: InsiderRef) {
  return useQuery({
    queryKey: queryKeys.insider(ref),
    queryFn: () => fetchInsiderTrades(ref),
    enabled: !!ref.cik || !!ref.name,
    staleTime: 5 * 60_000,
  });
}

/** A track record reads prices for this many companies at most; buys anywhere else stay "not yet known". */
export const RECORD_COMPANIES = 8;

/**
 * Two years of closes for each company (the company page's own 2Y query, so
 * the cache is shared). `pending` is true until every line has arrived or
 * failed; a line that failed is simply missing.
 */
export function useCompanyLines(companyIds: string[]): { lines: Record<string, Sparkline>; pending: boolean; refetch: () => void } {
  const ids = useMemo(() => [...new Set(companyIds)].slice(0, RECORD_COMPANIES), [companyIds]);
  const results = useQueries({
    queries: ids.map((id) => ({
      queryKey: ["prices", id, RANGE_DAYS["2Y"]],
      queryFn: () => fetchPriceHistory(id, RANGE_DAYS["2Y"]),
      staleTime: HOUR,
    })),
  });
  const stamp = results.map((r) => r.dataUpdatedAt).join(",");
  const lines = useMemo(() => {
    const out: Record<string, Sparkline> = {};
    results.forEach((r, i) => {
      if (r.data) out[ids[i]] = { days: r.data.map((p) => p.day), closes: r.data.map((p) => p.close) };
    });
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stamp, ids]);
  return { lines, pending: results.some((r) => r.isPending && !r.isPaused), refetch: () => results.forEach((r) => void r.refetch()) };
}

/** How many companies' trades a profile reads to tell whether a trade was part of a group. */
const CONTEXT_COMPANIES = 6;

/** The open-market trades of each company someone files at (the company page's own query), for "one of three who bought". */
export function useCompaniesKeyTrades(companyIds: string[]) {
  const ids = useMemo(() => [...new Set(companyIds)].slice(0, CONTEXT_COMPANIES), [companyIds]);
  const results = useQueries({
    queries: ids.map((id) => ({
      queryKey: [...queryKeys.companyTransactions(id, "key"), 200],
      queryFn: () => fetchCompanyTransactions(id, "key", 200),
    })),
  });
  const stamp = results.map((r) => r.dataUpdatedAt).join(",");
  // eslint-disable-next-line react-hooks/exhaustive-deps
  return useMemo(() => results.flatMap((r) => r.data ?? []), [stamp]);
}

/** Opens someone's profile from any row that names them. */
export function useOpenInsider() {
  const navigation = useNavigation();
  return useCallback(
    (row: { insider_cik?: string | null; reporting_owner_name: string }) => {
      const ref = insiderRef(row);
      navigation.navigate("InsiderProfile", { cik: ref.cik ?? undefined, name: ref.name });
    },
    [navigation],
  );
}
