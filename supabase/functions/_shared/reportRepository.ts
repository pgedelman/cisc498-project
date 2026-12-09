/** Supabase (PostgREST) access for the analyze-filings pipeline. */

import type { SupabaseClient } from "@supabase/supabase-js";
import type { CallRecord, ReportDraft } from "./filingReport.ts";
import type { PeriodicFiling } from "./periodic.ts";
import type { PushRecipient } from "./repository.ts";
import type { FilingFinancials } from "./xbrl.ts";

function check<T>(result: { data: T | null; error: { message: string } | null }, what: string): T {
  if (result.error) throw new Error(`${what}: ${result.error.message}`);
  return result.data as T;
}

export interface ScopeCompany {
  id: string;
  ticker: string;
  cik: string;
  company_name: string;
}

export interface PendingFiling {
  id: string;
  accession_number: string;
  form: string;
  filed_at: string;
  period_end: string | null;
  primary_doc_url: string;
  attempts: number;
  company: ScopeCompany;
}

export interface NewFiling extends PeriodicFiling {
  companyId: string;
  url: string;
}

export interface SavedReport {
  report_id: string;
  prior_report_id: string | null;
  report_score: number | null;
  score_label: string | null;
}

export interface ReportRepository {
  claimLease(holder: string, seconds: number): Promise<boolean>;
  releaseLease(holder: string): Promise<void>;
  scopeCompanies(limit: number, staleHours: number): Promise<ScopeCompany[]>;
  companiesByTicker(tickers: string[]): Promise<ScopeCompany[]>;
  markChecked(companyIds: string[], at: Date): Promise<void>;
  insertFilings(rows: NewFiling[]): Promise<number>;
  /** Puts a company's filings since `since` back in the queue (re-analysis). */
  requeue(companyIds: string[], since: string): Promise<void>;
  pendingFilings(limit: number, companyIds?: string[]): Promise<PendingFiling[]>;
  setStatus(filingId: string, status: "no_sections" | "skipped", error?: string): Promise<void>;
  recordFailure(filingId: string, error: string): Promise<string | null>;
  usageToday(): Promise<{ calls: number; costUsd: number }>;
  logCalls(filingId: string, calls: CallRecord[]): Promise<void>;
  saveReport(
    filingId: string,
    draft: ReportDraft,
    financials: FilingFinancials | null,
    promptVersion: string,
  ): Promise<SavedReport>;
  alertRecipients(companyId: string): Promise<PushRecipient[]>;
  clearPushTokens(tokens: string[]): Promise<void>;
}

const LEASE_NAME = "analyze-filings";
const COMPANY = "id, ticker, cik, company_name";

export class SupabaseReportRepository implements ReportRepository {
  constructor(private readonly db: SupabaseClient) {}

  async claimLease(holder: string, seconds: number): Promise<boolean> {
    const claimed = check(
      await this.db.rpc("claim_ingestion_lease", { p_name: LEASE_NAME, p_holder: holder, p_seconds: seconds }),
      "Claiming the analysis lease",
    );
    return claimed === true;
  }

  async releaseLease(holder: string): Promise<void> {
    check(
      await this.db.rpc("release_ingestion_lease", { p_name: LEASE_NAME, p_holder: holder }),
      "Releasing the analysis lease",
    );
  }

  async scopeCompanies(limit: number, staleHours: number): Promise<ScopeCompany[]> {
    return check(
      await this.db.rpc("analysis_scope_companies", { p_limit: limit, p_stale_hours: staleHours }),
      "Loading companies in scope",
    ) as ScopeCompany[];
  }

  async companiesByTicker(tickers: string[]): Promise<ScopeCompany[]> {
    if (tickers.length === 0) return [];
    return check(
      await this.db.from("companies").select(COMPANY).in("ticker", tickers),
      "Loading companies by ticker",
    ) as ScopeCompany[];
  }

  async markChecked(companyIds: string[], at: Date): Promise<void> {
    if (companyIds.length === 0) return;
    check(
      await this.db.from("companies").update({ filings_checked_at: at.toISOString() }).in("id", companyIds),
      "Updating filings_checked_at",
    );
  }

  async insertFilings(rows: NewFiling[]): Promise<number> {
    if (rows.length === 0) return 0;
    const { error, count } = await this.db.from("filings").upsert(
      rows.map((f) => ({
        company_id: f.companyId,
        accession_number: f.accession,
        form: f.form,
        period_end: f.reportDate,
        filed_at: f.acceptedAt,
        primary_doc_url: f.url,
      })),
      { onConflict: "accession_number", ignoreDuplicates: true, count: "exact" },
    );
    if (error) throw new Error(`Recording filings: ${error.message}`);
    return count ?? 0;
  }

  async requeue(companyIds: string[], since: string): Promise<void> {
    if (companyIds.length === 0) return;
    check(
      await this.db.from("filings")
        .update({ status: "discovered", attempts: 0, error: null })
        .in("company_id", companyIds)
        .gte("filed_at", since),
      "Re-queueing filings",
    );
  }

  async pendingFilings(limit: number, companyIds?: string[]): Promise<PendingFiling[]> {
    let query = this.db
      .from("filings")
      .select(`id, accession_number, form, filed_at, period_end, primary_doc_url, attempts, company:companies(${COMPANY})`)
      .eq("status", "discovered")
      .order("filed_at", { ascending: false })
      .limit(limit);
    if (companyIds) query = query.in("company_id", companyIds);
    return check(await query, "Loading filings to analyse") as unknown as PendingFiling[];
  }

  async setStatus(filingId: string, status: "no_sections" | "skipped", error?: string): Promise<void> {
    check(
      await this.db.from("filings").update({ status, error: error ?? null }).eq("id", filingId),
      "Updating filing status",
    );
  }

  async recordFailure(filingId: string, error: string): Promise<string | null> {
    return check(
      await this.db.rpc("record_filing_failure", { p_filing_id: filingId, p_error: error }),
      "Recording a failed analysis",
    ) as string | null;
  }

  async usageToday(): Promise<{ calls: number; costUsd: number }> {
    const rows = check(await this.db.rpc("analysis_usage_today"), "Loading today's model usage") as {
      calls: number;
      cost_usd: number | string;
    }[];
    const row = rows?.[0];
    return { calls: Number(row?.calls ?? 0), costUsd: Number(row?.cost_usd ?? 0) };
  }

  async logCalls(filingId: string, calls: CallRecord[]): Promise<void> {
    if (calls.length === 0) return;
    check(
      await this.db.from("analysis_calls").insert(calls.map((c) => ({
        filing_id: filingId,
        section: c.section,
        model: c.model,
        input_tokens: c.inputTokens,
        output_tokens: c.outputTokens,
        cost_usd: c.costUsd,
        ok: c.ok,
        error: c.error,
      }))),
      "Logging model calls",
    );
  }

  async saveReport(
    filingId: string,
    draft: ReportDraft,
    financials: FilingFinancials | null,
    promptVersion: string,
  ): Promise<SavedReport> {
    const { items, calls: _calls, quotes: _quotes, truncated: _truncated, ...report } = draft;
    return check(
      await this.db.rpc("save_filing_report", {
        p_filing_id: filingId,
        p_filing: {
          fiscal_year: financials?.fiscalYear ?? null,
          fiscal_period: financials?.fiscalPeriod ?? null,
          period_end: financials?.periodEnd ?? null,
        },
        p_report: { ...report, prompt_version: promptVersion },
        p_items: items,
        p_metrics: (financials?.metrics ?? []).map((m) => ({
          metric: m.metric,
          value: m.value,
          unit: m.unit,
          period_start: m.periodStart,
          period_end: m.periodEnd,
          prior_value: m.priorValue,
          prior_period_end: m.priorPeriodEnd,
          yoy_value: m.yoyValue,
          yoy_period_end: m.yoyPeriodEnd,
          concept: m.concept,
        })),
      }),
      "Saving the report",
    ) as SavedReport;
  }

  async alertRecipients(companyId: string): Promise<PushRecipient[]> {
    const rows = check(
      await this.db.rpc("report_alert_recipients", { p_company_id: companyId }),
      "Loading report alert recipients",
    ) as { user_id: string; token: string }[];
    return rows.map((r) => ({ userId: r.user_id, token: r.token }));
  }

  async clearPushTokens(tokens: string[]): Promise<void> {
    if (tokens.length === 0) return;
    check(
      await this.db.from("profiles").update({ expo_push_token: null }).in("expo_push_token", tokens),
      "Clearing invalid push tokens",
    );
  }
}
