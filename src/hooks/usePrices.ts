import { useQueries, useQuery } from "@tanstack/react-query";
import { useCallback, useMemo, useRef, useState } from "react";
import { fetchMarketHistory, fetchMarketLine, fetchPriceHistory, fetchSparklines, type Sparkline } from "../lib/prices";

const HOUR = 60 * 60_000;

/**
 * A company's closes for a chart range (end-of-day data: fresh for an hour).
 * With `keepRange`, the same company's previous range stays as placeholder
 * data while another loads, so a chart can bend from one into the next
 * instead of going blank in between (`isPlaceholderData` says when).
 */
export function usePriceHistory(companyId: string, days: number, { keepRange = false }: { keepRange?: boolean } = {}) {
  return useQuery({
    queryKey: ["prices", companyId, days],
    queryFn: () => fetchPriceHistory(companyId, days),
    staleTime: HOUR,
    placeholderData: keepRange ? (previous, query) => (query?.queryKey[1] === companyId ? previous : undefined) : undefined,
  });
}

/** The last `points` closes of each listed company (for list sparklines). */
export function useSparklines(companyIds: string[], points = 30) {
  const ids = [...new Set(companyIds)].sort();
  return useQuery({
    queryKey: ["sparklines", points, ids.join(",")],
    queryFn: () => fetchSparklines(ids, points),
    enabled: ids.length > 0,
    staleTime: HOUR,
  });
}

/** SPY / QQQ / DIA closes, for the indexes on Today's tape. */
export function useMarketHistory(days = 30) {
  return useQuery({ queryKey: ["market-lines", days], queryFn: () => fetchMarketHistory(days), staleTime: HOUR });
}

/** The S&P 500's dated closes (through SPY), for setting insider results against the market. One request, shared by every screen. */
export function useMarketLine(enabled = true) {
  return useQuery({ queryKey: ["market-line", "SPY"], queryFn: () => fetchMarketLine("SPY"), staleTime: HOUR, enabled });
}

/** How many companies one lazy request asks for. */
const LAZY_BATCH = 40;

/**
 * Sparklines for a long list, asked for as rows come into view. `want(ids)`
 * queues the companies not asked for yet (call it from the list's
 * viewability callback); `lines` holds every line that has arrived. Each
 * batch is its own cached query, so scrolling back costs nothing.
 */
export function useLazySparklines(points = 30) {
  const [batches, setBatches] = useState<string[][]>([]);
  const asked = useRef(new Set<string>());
  const want = useCallback((companyIds: string[]) => {
    const fresh = [...new Set(companyIds)].filter((id) => id && !asked.current.has(id)).sort();
    if (fresh.length === 0) return;
    fresh.forEach((id) => asked.current.add(id));
    const chunks: string[][] = [];
    for (let i = 0; i < fresh.length; i += LAZY_BATCH) chunks.push(fresh.slice(i, i + LAZY_BATCH));
    setBatches((prev) => [...prev, ...chunks]);
  }, []);
  const results = useQueries({
    queries: batches.map((ids) => ({
      queryKey: ["sparklines", points, ids.join(",")],
      queryFn: () => fetchSparklines(ids, points),
      staleTime: HOUR,
    })),
  });
  const stamp = results.map((r) => r.dataUpdatedAt).join(",");
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const lines = useMemo(() => Object.assign({}, ...results.map((r) => r.data ?? {})) as Record<string, Sparkline>, [stamp]);
  return { lines, want };
}
