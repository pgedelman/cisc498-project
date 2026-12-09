/**
 * A company's market value, only when it is a real one.
 *
 * The backend's `companies.market_cap` column has a default of $1,000,000,000 (the WISI score's
 * fallback denominator), and every company is created with it. The value is replaced when the
 * market-cap job reaches the company and stamps `market_cap_updated_at`; companies the job has
 * never reached (it only picks those with open-market trades) keep the placeholder, which is how
 * Lowe's and TJX came to read "$1.0B". So:
 *
 *   - with the refresh stamp known: a value that was never refreshed is no value at all;
 *   - without it (an RPC that returns the value alone): exactly $1,000,000,000 is the placeholder.
 *     A refreshed value is the provider's figure in millions with decimals; landing on exactly one
 *     billion dollars is not a thing a real company does.
 *
 * Unknown is shown as nothing, never as a size; ranking puts it last.
 */

/** The schema's default for `companies.market_cap`. */
export const PLACEHOLDER_MARKET_CAP = 1_000_000_000;

export function knownMarketCap(value: number | string | null | undefined, refreshedAt?: string | null): number | null {
  const cap = value === null || value === undefined || value === "" ? NaN : Number(value);
  if (!Number.isFinite(cap) || cap <= 0) return null;
  if (refreshedAt === null) return null; // never refreshed: still the column's default
  if (refreshedAt === undefined && cap === PLACEHOLDER_MARKET_CAP) return null;
  return cap;
}

/**
 * The market value a company page shows: the database's when it is real, otherwise the price
 * provider's (Finnhub's `marketCapitalization`, already in dollars), so a company still carrying the
 * placeholder (Comcast, Lowe's and some 350 others) shows its real size. Null when neither is known.
 */
export function marketCapFor(value: number | string | null | undefined, refreshedAt: string | null | undefined, providerCap: number | null | undefined): number | null {
  const known = knownMarketCap(value, refreshedAt);
  if (known !== null) return known;
  return typeof providerCap === "number" && Number.isFinite(providerCap) && providerCap > 0 ? providerCap : null;
}
