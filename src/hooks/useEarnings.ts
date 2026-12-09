import { useQuery } from "@tanstack/react-query";
import { useMemo } from "react";
import { fetchWatchlistExtras, queryKeys } from "../lib/api";
import { fetchCompanyEarnings, fetchEarningsHistory, fetchPurchasesSince, localDay } from "../lib/earnings";
import {
  byCompany,
  insidersBefore,
  insiderWindowStart,
  measurableCompanies,
  oldestDatedReport,
  type PastResult,
  sessionsSince,
  type UsualMove,
  usualMove,
} from "../lib/earningsInsight";
import { useSparklines } from "./usePrices";
import { fetchLiveEarningsCalendar } from "../lib/earningsLive";

/** Earnings between `fromOffset` and `toOffset` days from today. */
export function useEarningsCalendar(fromOffset: number, toOffset: number) {
  const from = localDay(fromOffset);
  const to = localDay(toOffset);
  return useQuery({
    queryKey: queryKeys.earningsCalendar(from, to),
    queryFn: () => fetchLiveEarningsCalendar(from, to),
    staleTime: 15 * 60_000,
  });
}

export function useCompanyEarnings(companyId: string) {
  return useQuery({ queryKey: queryKeys.companyEarnings(companyId), queryFn: () => fetchCompanyEarnings(companyId) });
}

export function useWatchlistExtras(companyIds: string[]) {
  const key = [...companyIds].sort().join(",");
  return useQuery({
    queryKey: queryKeys.watchlistExtras(key),
    queryFn: () => fetchWatchlistExtras(companyIds, localDay(0)),
    enabled: companyIds.length > 0,
  });
}

const HOUR_MS = 60 * 60_000;

/**
 * Reported quarters of the companies on screen, grouped by company, in one
 * cached query per set of companies (see fetchEarningsHistory).
 */
export function useEarningsHistory(companyIds: string[]) {
  const ids = [...new Set(companyIds)].sort();
  return useQuery({
    queryKey: ["earnings-history", ids.join(",")],
    queryFn: async () => byCompany(await fetchEarningsHistory(ids)),
    enabled: ids.length > 0,
    staleTime: 6 * HOUR_MS,
    // A Map does not survive the JSON snapshot on the phone: keep it in memory only.
    meta: { persist: false },
  });
}

/**
 * How far each measurable company has moved after its reports. Only companies
 * with enough dated reports ask for closes, in one batch (get_sparklines,
 * 200 companies at most), reaching back just far enough for their oldest
 * dated report.
 */
export function useUsualMoves(history: Map<string, PastResult[]> | undefined) {
  const ids = history ? measurableCompanies(history).slice(0, 200) : [];
  const oldest = history ? ids.map((id) => oldestDatedReport(history.get(id) ?? [])).filter((d): d is string => !!d).sort()[0] : undefined;
  const points = oldest ? sessionsSince(oldest, localDay(0)) : 0;
  const sparks = useSparklines(ids, points || 30);
  const idsKey = ids.join(",");
  return useMemo(() => {
    const moves = new Map<string, UsualMove | null>();
    if (history && sparks.data) {
      for (const id of idsKey ? idsKey.split(",") : []) {
        const line = sparks.data[id];
        moves.set(id, line ? usualMove(history.get(id) ?? [], line.days, line.closes) : null);
      }
    }
    return moves;
  }, [history, sparks.data, idsKey]);
}

/** Open-market purchases in the 90 days before each report, per company. */
export function useInsidersBefore(reports: { company_id: string; report_date: string }[]) {
  const key = reports.map((r) => `${r.company_id}:${r.report_date}`).sort().join(",");
  const since = insiderWindowStart(reports);
  return useQuery({
    queryKey: ["earnings-insiders", key],
    queryFn: async () => insidersBefore(reports, await fetchPurchasesSince(reports.map((r) => r.company_id), since!)),
    enabled: reports.length > 0 && since !== null,
    staleTime: HOUR_MS,
    meta: { persist: false },
  });
}
