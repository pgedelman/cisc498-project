/**
 * Which story each tab leads with, chosen in one place so two tabs never
 * open on the same story. Today leads with the week's biggest open-market
 * buy (the first page of its story); the Insiders tab's Live trades leads
 * with the biggest trade among the latest filings that is not that story,
 * so someone moving from Today to Insiders reads something new. Pure.
 */

export interface StoryTrade {
  company_id: string;
  /** 1 an open-market buy, -1 an open-market sale, 0 anything else (see `signal_direction`). */
  signal_direction: number;
  total_value: number;
}

/** Today's hero: the first of the week's biggest buys (they arrive largest first), or null while there is none. */
export function todayHero<T>(buys: readonly T[] | null | undefined): T | null {
  return buys && buys.length > 0 ? buys[0] : null;
}

/**
 * True when a trade tells the same story as Today's hero: the same company,
 * money moving the same way. A second insider buying the same stock the same
 * week is the same story to a reader; a sale there is a different one.
 */
export function sameStory(trade: StoryTrade, hero: StoryTrade | null | undefined): boolean {
  if (!hero) return false;
  return trade.company_id === hero.company_id && Math.sign(trade.signal_direction) === Math.sign(hero.signal_direction);
}

/**
 * The Insiders lead: the biggest open-market trade (sales included) among
 * `items` that is not Today's hero story. `skipped` says whether the hero
 * was passed over, so the label can say "Next biggest" instead of "Biggest".
 */
export function insidersLead<T extends StoryTrade>(items: readonly T[], hero: StoryTrade | null | undefined): { lead: T | null; skipped: boolean } {
  let best: T | null = null;
  let skipped = false;
  for (const item of items) {
    if (item.signal_direction === 0 || !(item.total_value > 0)) continue;
    if (sameStory(item, hero)) {
      skipped = true;
      continue;
    }
    if (!best || item.total_value > best.total_value) best = item;
  }
  // Only say "next" when the hero would otherwise have led.
  return { lead: best, skipped: skipped && !!best && !!hero && hero.total_value >= best.total_value };
}
