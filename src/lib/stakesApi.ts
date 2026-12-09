/** Reads for the 5% stakes screens. The table is written only by the sync-stakes Edge Function. */

import { sanitizeSearchTerm } from "./api";
import { toApiError } from "./errors";
import type { Stake, StakeFiler, StakeSchedule } from "./stakes";
import { supabase } from "./supabase";

export const STAKES_PAGE_SIZE = 25;
/** The most filings a company page reads for its 5% holders. */
export const COMPANY_STAKES_LIMIT = 120;

export type StakeFilter = "all" | "13D" | "13G";

const COLUMNS =
  "id, accession_number, form, schedule, is_amendment, amendment_no, filer_cik, filer_name, filers, subject_cik, subject_name, company_id, class_title, percent_of_class, shares, event_date, filed_date, purpose, parse_status, filing_url, document_url";
const COMPANY = "id, ticker, company_name, cik, logo_url, in_universe";

type Row = Omit<Stake, "company" | "filers" | "schedule" | "parse_status" | "percent_of_class" | "shares"> & {
  schedule: string;
  parse_status: string;
  percent_of_class: number | string | null;
  shares: number | string | null;
  filers: unknown;
  company?: unknown;
};

const numOrNull = (v: number | string | null | undefined) => (v === null || v === undefined || v === "" ? null : Number.isFinite(Number(v)) ? Number(v) : null);

function filersOf(raw: unknown): StakeFiler[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((f): f is Record<string, unknown> => !!f && typeof f === "object")
    .map((f) => ({ name: String(f.name ?? ""), cik: typeof f.cik === "string" ? f.cik : null, percent: numOrNull(f.percent as never), shares: numOrNull(f.shares as never) }))
    .filter((f) => f.name);
}

/** A row as the screens use it: numbers as numbers, the company embed as one object (plain JSON: saved for a return visit). */
export function toStake(row: Row): Stake {
  const c = Array.isArray(row.company) ? row.company[0] : row.company;
  return {
    ...row,
    schedule: row.schedule === "13D" ? "13D" : "13G",
    parse_status: row.parse_status === "parsed" || row.parse_status === "partial" ? row.parse_status : "unparsed",
    percent_of_class: numOrNull(row.percent_of_class),
    shares: numOrNull(row.shares),
    filers: filersOf(row.filers),
    company: c && typeof c === "object" ? (c as Stake["company"]) : null,
  } as Stake;
}

/** The newest filings about companies the app has, by the day filed. */
export async function fetchStakeFeed(filter: StakeFilter, page: number): Promise<Stake[]> {
  let query = supabase.from("stake_filings").select(`${COLUMNS}, company:companies!inner(${COMPANY})`);
  if (filter !== "all") query = query.eq("schedule", filter as StakeSchedule);
  const from = page * STAKES_PAGE_SIZE;
  const { data, error, status } = await query
    .order("filed_date", { ascending: false })
    .order("accession_number", { ascending: false })
    .range(from, from + STAKES_PAGE_SIZE - 1);
  if (error) throw toApiError(error, status);
  return (data ?? []).map((r) => toStake(r as unknown as Row));
}

export async function fetchStake(id: string): Promise<Stake | null> {
  const { data, error, status } = await supabase.from("stake_filings").select(`${COLUMNS}, company:companies(${COMPANY})`).eq("id", id).maybeSingle();
  if (error) throw toApiError(error, status);
  return data ? toStake(data as unknown as Row) : null;
}

/** Every stake filed about one company (newest first): the company page works out its current holders. */
export async function fetchCompanyStakes(companyId: string): Promise<Stake[]> {
  const { data, error, status } = await supabase
    .from("stake_filings")
    .select(COLUMNS)
    .eq("company_id", companyId)
    .order("filed_date", { ascending: false })
    .limit(COMPANY_STAKES_LIMIT);
  if (error) throw toApiError(error, status);
  return (data ?? []).map((r) => toStake(r as unknown as Row));
}

/** One filer's other stakes (their history on the stake page). */
export async function fetchFilerStakes(filerCik: string, limit = 30): Promise<Stake[]> {
  const { data, error, status } = await supabase
    .from("stake_filings")
    .select(`${COLUMNS}, company:companies!inner(${COMPANY})`)
    .eq("filer_cik", filerCik)
    .order("filed_date", { ascending: false })
    .limit(limit);
  if (error) throw toApiError(error, status);
  return (data ?? []).map((r) => toStake(r as unknown as Row));
}

/** Stakes whose filer's name holds every word typed (header search), newest first, one per filer and company. */
export async function searchStakes(rawTerm: string, limit = 5): Promise<Stake[]> {
  const words = sanitizeSearchTerm(rawTerm).toLowerCase().split(" ").filter((w) => w.length >= 2);
  if (!words.some((w) => w.length >= 3)) return [];
  let query = supabase.from("stake_filings").select(`${COLUMNS}, company:companies!inner(${COMPANY})`);
  for (const w of words.slice(0, 4)) query = query.ilike("filer_name", `%${w.replace(/[%_]/g, "")}%`);
  const { data, error, status } = await query.order("filed_date", { ascending: false }).limit(40);
  if (error) throw toApiError(error, status);
  const seen = new Set<string>();
  const out: Stake[] = [];
  for (const r of (data ?? []).map((x) => toStake(x as unknown as Row))) {
    const key = `${r.filer_cik ?? r.filer_name}|${r.company_id}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(r);
    if (out.length >= limit) break;
  }
  return out;
}
