/**
 * Reads for the Congress trades screens. Like the rest of the data layer,
 * everything goes through the public, row-level-secured API; the tables are
 * written only by the backend's sync (see supabase/migrations and
 * scripts/congress-sync.mjs).
 */

import { sanitizeSearchTerm } from "./api";
import type { CongressFilers, CongressFilters, CongressFiling, CongressMember, CongressTrade } from "./congress";
import { ApiError, toApiError } from "./errors";
import { supabase } from "./supabase";

export const CONGRESS_PAGE_SIZE = 25;
/** The most trades one member page loads; the page says so when someone has more. */
export const MEMBER_TRADES_LIMIT = 400;
/** The most trades a company page lists. */
export const COMPANY_CONGRESS_LIMIT = 300;

const TRADE_COLUMNS =
  "id, filing_id, member_id, company_id, ticker, asset_name, asset_type, asset_class, owner, action, partial, transaction_date, notification_date, filed_date, amount_min, amount_max, is_amendment, description, flags";
const MEMBER_COLUMNS = "id, chamber, bioguide_id, first_name, last_name, full_name, party, state, district, trade_count, last_filed";
const COMPANY_COLUMNS = "id, ticker, company_name, cik, logo_url, in_universe";

function one<T>(value: T | T[] | null | undefined): T | null {
  if (Array.isArray(value)) return value[0] ?? null;
  return value ?? null;
}

/** The newest stock trades reported by members of Congress, by the day the report was filed. */
export async function fetchCongressFeedPage(filters: CongressFilters, page: number): Promise<CongressTrade[]> {
  let query = supabase
    .from("congress_transactions")
    .select(`${TRADE_COLUMNS}, member:congress_members!inner(${MEMBER_COLUMNS}), company:companies(${COMPANY_COLUMNS})`)
    .eq("asset_class", "stock")
    .eq("superseded", false);
  query = filters.side === "buys" ? query.eq("action", "purchase") : filters.side === "sells" ? query.eq("action", "sale") : query.in("action", ["purchase", "sale"]);
  if (filters.party) query = query.eq("member.party", filters.party);
  if (filters.size) query = query.gte("amount_min", filters.size);

  const from = page * CONGRESS_PAGE_SIZE;
  const { data, error, status } = await query
    .order("filed_date", { ascending: false })
    .order("transaction_date", { ascending: false })
    .order("id", { ascending: false })
    .range(from, from + CONGRESS_PAGE_SIZE - 1);
  if (error) throw toApiError(error, status);
  return (data ?? []).map((row) => ({ ...row, member: one(row.member), company: one(row.company) }));
}

/** How far back from the newest report the lead looks for the largest trade. */
export const CONGRESS_LEAD_DAYS = 30;

/**
 * The trades the lead is chosen from: the stock trades in the highest
 * ranges among the reports filed in the 30 days up to the newest one, in
 * companies the app covers (the lead draws the stock's line).
 */
export async function fetchCongressLeadCandidates(filters: CongressFilters, newestFiled: string): Promise<CongressTrade[]> {
  const since = new Date(Date.parse(`${newestFiled}T12:00:00Z`) - CONGRESS_LEAD_DAYS * 86_400_000).toISOString().slice(0, 10);
  let query = supabase
    .from("congress_transactions")
    .select(`${TRADE_COLUMNS}, member:congress_members!inner(${MEMBER_COLUMNS}), company:companies!inner(${COMPANY_COLUMNS})`)
    .eq("asset_class", "stock")
    .eq("superseded", false)
    .gte("filed_date", since);
  query = filters.side === "buys" ? query.eq("action", "purchase") : filters.side === "sells" ? query.eq("action", "sale") : query.in("action", ["purchase", "sale"]);
  if (filters.party) query = query.eq("member.party", filters.party);
  if (filters.size) query = query.gte("amount_min", filters.size);
  const { data, error, status } = await query
    .order("amount_min", { ascending: false })
    .order("filed_date", { ascending: false })
    .order("transaction_date", { ascending: false })
    .limit(12);
  if (error) throw toApiError(error, status);
  return (data ?? []).map((row) => ({ ...row, member: one(row.member), company: one(row.company) }));
}

export async function fetchCongressMember(memberId: string): Promise<CongressMember> {
  const { data, error, status } = await supabase.from("congress_members").select(MEMBER_COLUMNS).eq("id", memberId).maybeSingle();
  if (error) throw toApiError(error, status);
  if (!data) throw new ApiError("Member not found", 404);
  return data;
}

/** Every trade one member reported (all asset kinds), newest trade first. */
export async function fetchMemberTrades(memberId: string, limit = MEMBER_TRADES_LIMIT): Promise<CongressTrade[]> {
  const { data, error, status } = await supabase
    .from("congress_transactions")
    .select(`${TRADE_COLUMNS}, company:companies(${COMPANY_COLUMNS})`)
    .eq("member_id", memberId)
    .eq("superseded", false)
    .order("transaction_date", { ascending: false })
    .order("id", { ascending: false })
    .limit(limit);
  if (error) throw toApiError(error, status);
  return (data ?? []).map((row) => ({ ...row, member: null, company: one(row.company) }));
}

/** One member's reports, read or not, newest first: the links to the originals. */
export async function fetchMemberFilings(memberId: string): Promise<CongressFiling[]> {
  const { data, error, status } = await supabase
    .from("congress_filings")
    .select("id, doc_id, filed_date, source_url, status, unparsed_reason, transaction_count")
    .eq("member_id", memberId)
    .order("filed_date", { ascending: false })
    .order("doc_id", { ascending: false })
    .limit(200);
  if (error) throw toApiError(error, status);
  return data ?? [];
}

/** Stock trades in one company by members of Congress, newest trade first. */
export async function fetchCompanyCongressTrades(companyId: string, limit = COMPANY_CONGRESS_LIMIT): Promise<CongressTrade[]> {
  const { data, error, status } = await supabase
    .from("congress_transactions")
    .select(`${TRADE_COLUMNS}, member:congress_members!inner(${MEMBER_COLUMNS})`)
    .eq("company_id", companyId)
    .eq("asset_class", "stock")
    .eq("superseded", false)
    .order("transaction_date", { ascending: false })
    .order("id", { ascending: false })
    .limit(limit);
  if (error) throw toApiError(error, status);
  return (data ?? []).map((row) => ({ ...row, member: one(row.member), company: null }));
}

/** Members whose name contains the term, those with the most trades first. */
export async function searchCongressMembers(rawTerm: string, limit = 6): Promise<CongressMember[]> {
  const term = sanitizeSearchTerm(rawTerm);
  if (term.length < 2) return [];
  const { data, error, status } = await supabase
    .from("congress_members")
    .select(MEMBER_COLUMNS)
    .ilike("full_name", `%${term}%`)
    .order("trade_count", { ascending: false })
    .order("last_name")
    .limit(limit);
  if (error) throw toApiError(error, status);
  return data ?? [];
}

/** How many reports are stored and how many of them could not be read (paper filings). */
export async function fetchCongressCoverage(): Promise<CongressFilers> {
  const count = async (unparsed: boolean) => {
    let query = supabase.from("congress_filings").select("id", { count: "exact", head: true });
    if (unparsed) query = query.eq("status", "unparsed");
    const { count: n, error, status } = await query;
    if (error) throw toApiError(error, status);
    return n ?? 0;
  };
  const [filings, unparsed] = await Promise.all([count(false), count(true)]);
  return { filings, unparsed };
}
