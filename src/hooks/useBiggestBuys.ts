import { useQuery } from "@tanstack/react-query";
import { type BigBuy, fetchBiggestBuys, queryKeys } from "../lib/api";
import { todayHero } from "../lib/leadStories";

const DAYS = 7;
const WIDE_DAYS = 30;

/**
 * The week's biggest insider purchases: Today's story. A quiet week (holidays,
 * blackout periods before earnings) falls back to the month. One pair of
 * queries, shared by Today and by the Insiders lead (which must know Today's
 * hero so it never leads with the same story).
 */
export function useBiggestBuys() {
  const week = useQuery({
    queryKey: queryKeys.biggestBuys(DAYS),
    queryFn: () => fetchBiggestBuys(DAYS),
    staleTime: 2 * 60_000,
  });
  const quiet = week.isSuccess && week.data.length === 0;
  const month = useQuery({
    queryKey: queryKeys.biggestBuys(WIDE_DAYS),
    queryFn: () => fetchBiggestBuys(WIDE_DAYS),
    staleTime: 2 * 60_000,
    enabled: quiet,
  });
  return { buys: quiet ? month : week, quiet, period: quiet ? "this month" : "this week" };
}

/**
 * Today's hero story, for another tab to stay clear of. `known` is false only
 * while it is still on its way for the first time; offline or failed, the
 * other tab goes ahead without it.
 */
export function useTodayHero(): { hero: BigBuy | null; known: boolean } {
  const { buys } = useBiggestBuys();
  return { hero: todayHero(buys.data), known: !buys.isPending || buys.isPaused || buys.isError };
}
