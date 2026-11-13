/**
 * What search shows before anything is typed (recent searches, companies
 * insiders are buying) and the first-run step that offers three companies to
 * follow. Recent searches and the "already offered" mark live on the phone.
 */

export interface RecentCompany {
  id: string;
  ticker: string;
  company_name: string;
  logo_url?: string | null;
}

export const RECENT_MAX = 6;

export function parseRecents(raw: string | null | undefined): RecentCompany[] {
  try {
    const list = JSON.parse(raw ?? "") as unknown;
    if (!Array.isArray(list)) return [];
    return list
      .filter((c): c is RecentCompany => !!c && typeof c.id === "string" && typeof c.ticker === "string" && typeof c.company_name === "string")
      .map((c) => ({ id: c.id, ticker: c.ticker, company_name: c.company_name, logo_url: typeof c.logo_url === "string" ? c.logo_url : null }))
      .slice(0, RECENT_MAX);
  } catch {
    return [];
  }
}

/** The company just opened or added goes first; an earlier mention of it is dropped; the list stays short. */
export function addRecent(list: RecentCompany[], company: RecentCompany): RecentCompany[] {
  const entry = { id: company.id, ticker: company.ticker, company_name: company.company_name, logo_url: company.logo_url ?? null };
  return [entry, ...list.filter((c) => c.id !== company.id)].slice(0, RECENT_MAX);
}

/** Companies to suggest: the most bought by insiders, leaving out any already shown above or already watched. */
export function pickSuggestions<T extends { company_id: string }>(leaders: T[], exclude: Iterable<string>, count: number): T[] {
  const skip = new Set(exclude);
  return leaders.filter((row) => !skip.has(row.company_id)).slice(0, count);
}

/** How many companies the first-run step asks for. */
export const FIRST_RUN_PICKS = 3;

/**
 * Whether to offer the first-run step: only once the watchlist has loaded
 * and is empty, and only if it has not been offered (or skipped) on this
 * phone before. Someone who already follows companies is never asked.
 */
export function shouldOfferFirstRun(input: { watchlistLoaded: boolean; watching: number; offered: boolean | null }): boolean {
  return input.watchlistLoaded && input.watching === 0 && input.offered === false;
}

/** "Follow 3 companies", "Follow 1 company", "Choose up to 3". */
export function firstRunAction(picked: number): string {
  return picked === 0 ? `Choose up to ${FIRST_RUN_PICKS}` : `Follow ${picked} ${picked === 1 ? "company" : "companies"}`;
}
