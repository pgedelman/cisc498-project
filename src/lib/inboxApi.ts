/** Reads for the inbox: a handful of small queries over the watched companies, in parallel. */

import { congressNotSwitchedOn } from "./congress";
import { toApiError } from "./errors";
import { INBOX_DAYS, type InboxData } from "./inbox";
import { stakesNotSwitchedOn } from "./stakes";
import { supabase } from "./supabase";

const sinceIso = (now: number) => new Date(now - INBOX_DAYS * 86_400_000).toISOString();
const sinceDay = (now: number) => sinceIso(now).slice(0, 10);

/** The rows behind the inbox for these companies (plain JSON, saved for a return visit). */
export async function fetchInboxData(companyIds: string[], now = Date.now()): Promise<InboxData> {
  if (companyIds.length === 0) return { trades: [], congress: [], earnings: [], reports: [], stakes: [] };
  const [trades, earnings, reports, congress, stakes] = await Promise.all([
    supabase
      .from("insider_transactions")
      .select("id, company_id, accession_number, filing_date, transaction_date, reporting_owner_name, owner_title, insider_cik, signal_direction, total_value")
      .in("company_id", companyIds)
      .neq("signal_direction", 0)
      .gte("filing_date", sinceIso(now))
      .order("filing_date", { ascending: false })
      .limit(500),
    supabase
      .from("earnings_events")
      .select("company_id, fiscal_year, fiscal_quarter, report_date, eps_actual, eps_estimate")
      .in("company_id", companyIds)
      .gte("report_date", sinceDay(now))
      .not("eps_actual", "is", null)
      .order("report_date", { ascending: false })
      .limit(200),
    supabase
      .from("filing_reports")
      .select("id, company_id, created_at")
      .in("company_id", companyIds)
      .gte("created_at", sinceIso(now))
      .order("created_at", { ascending: false })
      .limit(100),
    supabase
      .from("congress_transactions")
      .select("id, member_id, company_id, action, owner, amount_min, amount_max, transaction_date, filed_date, member:congress_members(full_name, chamber)")
      .in("company_id", companyIds)
      .gte("filed_date", sinceDay(now))
      .order("filed_date", { ascending: false })
      .limit(200),
    supabase
      .from("stake_filings")
      .select("id, company_id, filer_name, schedule, is_amendment, percent_of_class, event_date, filed_date")
      .in("company_id", companyIds)
      .gte("filed_date", sinceDay(now))
      .order("filed_date", { ascending: false })
      .limit(100),
  ]);
  if (trades.error) throw toApiError(trades.error, trades.status);
  if (earnings.error) throw toApiError(earnings.error, earnings.status);
  if (reports.error) throw toApiError(reports.error, reports.status);
  // Congress and stakes may not be switched on yet: the inbox goes on without them.
  const congressError = congress.error ? toApiError(congress.error, congress.status) : null;
  if (congressError && !congressNotSwitchedOn(congressError)) throw congressError;
  const stakesError = stakes.error ? toApiError(stakes.error, stakes.status) : null;
  if (stakesError && !stakesNotSwitchedOn(stakesError)) throw stakesError;
  return {
    trades: (trades.data ?? []).map((t) => ({ ...t, total_value: Number(t.total_value) })),
    earnings: (earnings.data ?? []).filter((e) => !!e.report_date).map((e) => ({ ...e, report_date: e.report_date as string, eps_actual: e.eps_actual === null ? null : Number(e.eps_actual), eps_estimate: e.eps_estimate === null ? null : Number(e.eps_estimate) })),
    reports: reports.data ?? [],
    congress: congressError
      ? null
      : (congress.data ?? []).map((t) => {
          const m = Array.isArray(t.member) ? t.member[0] : t.member;
          return { ...t, amount_min: Number(t.amount_min), amount_max: t.amount_max === null ? null : Number(t.amount_max), member: m ? { full_name: m.full_name, chamber: m.chamber } : null };
        }),
    stakes: stakesError ? null : ((stakes.data ?? []) as InboxData["stakes"]),
  };
}
