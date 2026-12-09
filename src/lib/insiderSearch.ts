/**
 * Search by insider name. The SEC files a person surname first and often in
 * capitals ("COHEN RYAN"); people type them given name first ("Ryan Cohen"),
 * in part ("Sternlicht", "ry coh") and in any case. A name matches when every
 * word typed appears somewhere in it, in any order. One result per person
 * (their SEC number, or the filed name when a row has none), ranked: every
 * word a whole word of the name, then every word the start of one, then
 * anywhere; within a rank, the person who filed most recently first.
 */

import { toApiError } from "./errors";
import { type InsiderRef, insiderKey, insiderName } from "./insider";
import { shortRole } from "./signal";
import { supabase } from "./supabase";

/** The shortest word worth searching on its own: two letters match half the filers. */
export const INSIDER_SEARCH_MIN = 3;
/** Rows read per search: enough for a dozen people with a long record each. */
const ROWS = 300;

export interface InsiderSearchRow {
  insider_cik: string | null;
  reporting_owner_name: string;
  owner_title: string | null;
  filing_date: string;
  transaction_date: string;
  signal_direction: number;
  total_value: number;
  company: { id: string; ticker: string; company_name: string; logo_url?: string | null } | null;
}

export interface InsiderHit {
  key: string;
  ref: InsiderRef;
  /** Given name first, title case: "Ryan Cohen". */
  name: string;
  /** "CEO", "Director", "10% owner"; null when no filing gives one. */
  role: string | null;
  /** The company of their newest filing. */
  company: { id: string; ticker: string; company_name: string; logo_url?: string | null };
  /** How many other companies they file at, in what was read. */
  otherCompanies: number;
  /** Their newest filing day (YYYY-MM-DD or a timestamp). */
  latestFiled: string;
  /** Their newest open-market trade, when they have one in what was read. */
  lastTrade: { direction: 1 | -1; value: number; day: string; ticker: string } | null;
  filings: number;
  /** 0 every word is a whole word of the name, 1 each starts one, 2 found inside. */
  rank: 0 | 1 | 2;
}

/** The words of a search, lower case, without characters that mean something to PostgREST. */
export function insiderSearchWords(raw: string): string[] {
  const words = raw
    .toLowerCase()
    .replace(/[^a-z0-9 '.-]/g, " ")
    .split(/\s+/)
    .map((w) => w.replace(/^[.'-]+|[.'-]+$/g, ""))
    .filter(Boolean);
  // Nothing to look for until one word is long enough to narrow it down.
  if (!words.some((w) => w.length >= INSIDER_SEARCH_MIN)) return [];
  return [...new Set(words)].slice(0, 4);
}

/** How well the words match a filed name (see InsiderHit.rank), or null when one of them is missing. */
export function matchRank(name: string, words: string[]): 0 | 1 | 2 | null {
  const lower = name.toLowerCase();
  const parts = lower.split(/[^a-z0-9']+/).filter(Boolean);
  let rank: 0 | 1 | 2 = 0;
  for (const w of words) {
    if (!lower.includes(w)) return null;
    if (parts.includes(w)) continue;
    rank = Math.max(rank, parts.some((p) => p.startsWith(w)) ? 1 : 2) as 0 | 1 | 2;
  }
  return rank;
}

/** One result per person from filing rows (newest first), ranked. */
export function groupInsiderHits(rows: readonly InsiderSearchRow[], words: string[]): InsiderHit[] {
  const byKey = new Map<string, { hit: InsiderHit; companies: Set<string> }>();
  const sorted = [...rows].sort((a, b) => b.filing_date.localeCompare(a.filing_date) || b.transaction_date.localeCompare(a.transaction_date));
  for (const row of sorted) {
    if (!row.company) continue;
    const ref: InsiderRef = { cik: row.insider_cik ?? null, name: row.reporting_owner_name };
    const key = insiderKey(ref);
    let entry = byKey.get(key);
    if (!entry) {
      const rank = matchRank(row.reporting_owner_name, words);
      if (rank === null) continue;
      entry = {
        hit: {
          key,
          ref,
          name: insiderName(row.reporting_owner_name),
          role: shortRole(row.owner_title),
          company: row.company,
          otherCompanies: 0,
          latestFiled: row.filing_date,
          lastTrade: null,
          filings: 0,
          rank,
        },
        companies: new Set([row.company.id]),
      };
      byKey.set(key, entry);
    }
    const { hit } = entry;
    hit.filings++;
    entry.companies.add(row.company.id);
    hit.otherCompanies = entry.companies.size - 1;
    if (!hit.role && row.company.id === hit.company.id) hit.role = shortRole(row.owner_title);
    if (!hit.lastTrade && row.signal_direction !== 0 && row.total_value > 0) {
      hit.lastTrade = { direction: row.signal_direction > 0 ? 1 : -1, value: row.total_value, day: row.transaction_date.slice(0, 10), ticker: row.company.ticker };
    }
  }
  return [...byKey.values()]
    .map((e) => e.hit)
    .sort((a, b) => a.rank - b.rank || b.latestFiled.localeCompare(a.latestFiled) || b.filings - a.filings || a.name.localeCompare(b.name));
}

/**
 * Insiders whose filed name holds every word typed, one per person, best
 * first. Reads filings at the companies the app covers (the profile shows the
 * same ones). With the trigram index (supabase/migrations/*_insider_search.sql)
 * the database finds them through it; without it the same query still works.
 */
export async function searchInsiders(raw: string, limit = 6): Promise<InsiderHit[]> {
  const words = insiderSearchWords(raw);
  if (words.length === 0) return [];
  let query = supabase
    .from("insider_transactions")
    .select("insider_cik, reporting_owner_name, owner_title, filing_date, transaction_date, signal_direction, total_value, company:companies!inner(id, ticker, company_name, logo_url, in_universe)")
    .eq("company.in_universe", true);
  for (const w of words) query = query.ilike("reporting_owner_name", `%${w}%`);
  const { data, error, status } = await query.order("filing_date", { ascending: false }).limit(ROWS);
  if (error) throw toApiError(error, status);
  const rows = (data ?? []).map((r) => {
    const c = Array.isArray(r.company) ? r.company[0] : r.company;
    return { ...r, total_value: Number(r.total_value), company: c ? { id: c.id, ticker: c.ticker, company_name: c.company_name, logo_url: c.logo_url } : null } as InsiderSearchRow;
  });
  return groupInsiderHits(rows, words).slice(0, limit);
}
