/**
 * Reads for the Funds screens. Like the rest of the data layer, everything
 * goes through the public, row-level-secured API; the tables are written
 * only by the backend's sync (see supabase/migrations/20261115000100_funds_13f.sql
 * and supabase/functions/sync-funds).
 */

import { sanitizeSearchTerm } from "./api";
import { ApiError, toApiError } from "./errors";
import type { CompanyFundHolding, Fund, FundFiling, FundHolding, FundQuarter, HoldingKind, QuarterHeadline, ShareType, TopHolding } from "./funds";
import { supabase } from "./supabase";

const FUND_COLUMNS =
  "id, cik, slug, name, manager, descriptor, website, logo_url, kind, note, tracked, selection_rank, latest_period, latest_filed, total_value, positions, top10_pct, headline, top_holdings";
const QUARTER_COLUMNS =
  "fund_id, period, filed_date, first_filed, amended, total_value, positions, options_value, options_count, top1_pct, top5_pct, top10_pct, retained_pct, headline";
const HOLDING_COLUMNS = "id, cusip, kind, share_type, value, shares, weight, issuer_name, title_of_class";
const SECURITY_EMBED = "security:securities(ticker, name, sector, security_type, company:companies(id, ticker, company_name, logo_url))";

/** PostgREST answers this many rows at most in one request. */
const PAGE = 1000;
/** The most positions one quarter loads (the broadest list followed is well under this). */
export const HOLDINGS_LIMIT = 5000;
/** How many quarters a fund's page offers. */
export const QUARTERS_SHOWN = 9;

export const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function one<T>(value: T | T[] | null | undefined): T | null {
  if (Array.isArray(value)) return value[0] ?? null;
  return value ?? null;
}

/** numeric columns arrive as numbers or, when very large, as strings: both become numbers. */
const num = (v: unknown): number => (typeof v === "number" ? v : Number(v));
const numOrNull = (v: unknown): number | null => (v === null || v === undefined ? null : num(v));

type FundRow = Omit<Fund, "headline" | "top_holdings" | "total_value" | "top10_pct"> & { headline: unknown; top_holdings: unknown; total_value: unknown; top10_pct: unknown };

function toFund(row: FundRow): Fund {
  return {
    ...row,
    total_value: numOrNull(row.total_value),
    top10_pct: numOrNull(row.top10_pct),
    headline: (row.headline as QuarterHeadline | null) ?? null,
    top_holdings: Array.isArray(row.top_holdings) ? (row.top_holdings as TopHolding[]) : [],
  };
}

/** The funds the app follows, largest first. */
export async function fetchFunds(): Promise<Fund[]> {
  const { data, error, status } = await supabase
    .from("funds")
    .select(FUND_COLUMNS)
    .eq("tracked", true)
    .order("total_value", { ascending: false, nullsFirst: false })
    .order("name")
    .limit(100);
  if (error) throw toApiError(error, status);
  return (data ?? []).map((row) => toFund(row as FundRow));
}

/** One fund, by its id or by the name in a link (insiderpulse://funds/berkshire-hathaway). */
export async function fetchFund(idOrSlug: string): Promise<Fund> {
  const query = supabase.from("funds").select(FUND_COLUMNS);
  const { data, error, status } = await (UUID.test(idOrSlug) ? query.eq("id", idOrSlug) : query.eq("slug", idOrSlug.toLowerCase())).maybeSingle();
  if (error) throw toApiError(error, status);
  if (!data) throw new ApiError("Fund not found", 404);
  return toFund(data as FundRow);
}

/** A fund's quarters on record, newest first. */
export async function fetchFundQuarters(fundId: string): Promise<FundQuarter[]> {
  const { data, error, status } = await supabase
    .from("fund_quarters")
    .select(QUARTER_COLUMNS)
    .eq("fund_id", fundId)
    .order("period", { ascending: false })
    .limit(QUARTERS_SHOWN + 1);
  if (error) throw toApiError(error, status);
  return (data ?? []).map((q) => ({
    ...q,
    total_value: num(q.total_value),
    options_value: num(q.options_value),
    top1_pct: num(q.top1_pct),
    top5_pct: num(q.top5_pct),
    top10_pct: num(q.top10_pct),
    retained_pct: numOrNull(q.retained_pct),
    headline: (q.headline as QuarterHeadline | null) ?? null,
  }));
}

/** Every position a fund reported for one quarter, largest first, options included (marked by `kind`). */
export async function fetchFundHoldings(fundId: string, period: string): Promise<FundHolding[]> {
  const out: FundHolding[] = [];
  for (let from = 0; from < HOLDINGS_LIMIT; from += PAGE) {
    const { data, error, status } = await supabase
      .from("fund_holdings")
      .select(`${HOLDING_COLUMNS}, ${SECURITY_EMBED}`)
      .eq("fund_id", fundId)
      .eq("period", period)
      .order("value", { ascending: false })
      .order("id")
      .range(from, from + PAGE - 1);
    if (error) throw toApiError(error, status);
    for (const row of data ?? []) {
      const security = one(row.security);
      out.push({
        ...row,
        kind: row.kind as HoldingKind,
        share_type: row.share_type as ShareType,
        value: num(row.value),
        shares: num(row.shares),
        weight: numOrNull(row.weight),
        security: security ? { ...security, company: one(security.company) } : null,
      });
    }
    if (!data || data.length < PAGE) break;
  }
  return out;
}

/** A fund's 13F filings, newest first: the links to the originals on EDGAR. */
export async function fetchFundFilings(fundId: string): Promise<FundFiling[]> {
  const { data, error, status } = await supabase
    .from("fund_filings")
    .select("id, accession, form, amendment_type, period, filed_date, source_url, in_effect")
    .eq("fund_id", fundId)
    .order("period", { ascending: false })
    .order("filed_date", { ascending: false })
    .limit(60);
  if (error) throw toApiError(error, status);
  return data ?? [];
}

/**
 * Every row the followed funds reported for one company, newest quarter
 * first: enough to say who holds it now and what they did since the quarter
 * before (`companyHolders`).
 */
export async function fetchCompanyFundHoldings(companyId: string): Promise<CompanyFundHolding[]> {
  const { data, error, status } = await supabase
    .from("fund_holdings")
    .select(
      `${HOLDING_COLUMNS}, period, security:securities!inner(company_id), fund:funds!inner(id, slug, name, manager, logo_url, latest_period, latest_filed, total_value, tracked, headline)`,
    )
    .eq("security.company_id", companyId)
    .eq("fund.tracked", true)
    .eq("kind", "long")
    .order("period", { ascending: false })
    .order("value", { ascending: false })
    .limit(400);
  if (error) throw toApiError(error, status);
  const out: CompanyFundHolding[] = [];
  for (const row of data ?? []) {
    const fund = one(row.fund);
    if (!fund) continue;
    const { security: _security, fund: _fund, ...rest } = row;
    out.push({
      ...rest,
      kind: rest.kind as HoldingKind,
      share_type: rest.share_type as ShareType,
      value: num(rest.value),
      shares: num(rest.shares),
      weight: numOrNull(rest.weight),
      fund: {
        id: fund.id, slug: fund.slug, name: fund.name, manager: fund.manager, logo_url: fund.logo_url,
        latest_period: fund.latest_period, latest_filed: fund.latest_filed, total_value: numOrNull(fund.total_value),
        // A fund's row carries its latest quarter's changes only when there was a quarter before it.
        has_previous: fund.headline !== null,
      },
    });
  }
  return out;
}

/** Followed funds whose name or manager contains the term, largest first. */
export async function searchFunds(rawTerm: string, limit = 5): Promise<Fund[]> {
  const term = sanitizeSearchTerm(rawTerm);
  if (term.length < 2) return [];
  const { data, error, status } = await supabase
    .from("funds")
    .select(FUND_COLUMNS)
    .eq("tracked", true)
    .or(`name.ilike.%${term}%,manager.ilike.%${term}%`)
    .order("total_value", { ascending: false, nullsFirst: false })
    .limit(limit);
  if (error) throw toApiError(error, status);
  return (data ?? []).map((row) => toFund(row as FundRow));
}
