/**
 * 10-K / 10-Q filing reports: types, reads (public RPCs, RLS-protected) and
 * the small pure helpers the screens share. Model-written text (summary,
 * titles, explanations) is shown as plain text only.
 */

import type { Tone } from "./signal";
import { toApiError } from "./errors";
import { supabase } from "./supabase";

export type ScoreLabel = "Strong" | "Mixed" | "Weak" | "Concerning";
export type ItemChange = "new" | "changed" | "unchanged" | "removed";
export type Severity = "high" | "medium" | "low";

export interface ScoreComponent {
  key: "revenue_growth" | "cash_flow" | "profitability" | "risk_changes" | "language_stability";
  label: string;
  max: number;
  points: number;
  available: boolean;
  value: unknown;
}

export interface ReportItem {
  id: string;
  kind: "risk" | "positive";
  change: ItemChange;
  severity: Severity | null;
  category: string;
  title: string;
  why_it_matters: string | null;
  quote: string | null;
  section: "risk_factors" | "mdna";
  page: number | null;
}

export interface ReportMetric {
  metric: string;
  value: number;
  unit: "USD" | "USD/shares" | "shares";
  period_start: string | null;
  period_end: string;
  prior_value: number | null;
  prior_period_end: string | null;
  yoy_value: number | null;
  yoy_period_end: string | null;
}

export interface FilingReport {
  id: string;
  company_id: string;
  filing: {
    id: string;
    accession_number: string;
    form: string;
    fiscal_year: number | null;
    fiscal_period: string | null;
    period_end: string | null;
    filed_at: string;
    url: string;
  };
  report_score: number | null;
  score_label: ScoreLabel | null;
  score_components: ScoreComponent[];
  prior: {
    id: string;
    report_score: number | null;
    score_label: ScoreLabel | null;
    fiscal_year: number | null;
    fiscal_period: string | null;
    form: string;
  } | null;
  summary: string | null;
  outlook: "improving" | "stable" | "deteriorating" | null;
  risk_factors_unchanged: boolean;
  risk_similarity: number | null;
  risk_changed_share: number | null;
  counts: { new_risks: number; changed_risks: number; removed_risks: number; unchanged_risks: number; positives: number };
  items: ReportItem[];
  metrics: ReportMetric[];
  created_at: string;
}

export interface ReportFeedRow {
  report_id: string;
  company_id: string;
  ticker: string;
  company_name: string;
  form: string;
  fiscal_year: number | null;
  fiscal_period: string | null;
  filed_at: string;
  report_score: number | null;
  score_label: ScoreLabel | null;
  prior_score: number | null;
  new_risks: number;
  biggest_change: string | null;
  revenue_yoy: number | null;
}

const num = (v: unknown): number | null => (v === null || v === undefined || v === "" ? null : Number(v));

/** Numeric columns arrive as strings from PostgREST; normalise once here. */
function normalizeReport(raw: FilingReport): FilingReport {
  return {
    ...raw,
    risk_similarity: num(raw.risk_similarity),
    risk_changed_share: num(raw.risk_changed_share),
    score_components: (raw.score_components ?? []).map((c) => ({ ...c, points: Number(c.points), max: Number(c.max) })),
    items: raw.items ?? [],
    metrics: (raw.metrics ?? []).map((m) => ({
      ...m,
      value: Number(m.value),
      prior_value: num(m.prior_value),
      yoy_value: num(m.yoy_value),
    })),
  };
}

export async function fetchReportFeed(maxRows = 40, before?: string): Promise<ReportFeedRow[]> {
  const { data, error, status } = await supabase.rpc("get_report_feed", { max_rows: maxRows, before });
  if (error) throw toApiError(error, status);
  return (data ?? []).map((r) => ({
    ...r,
    revenue_yoy: num(r.revenue_yoy),
  })) as ReportFeedRow[];
}

/** The company's latest published report, or null when none has been analysed yet. */
export async function fetchCompanyReport(companyId: string): Promise<FilingReport | null> {
  const { data, error, status } = await supabase.rpc("get_company_report", { target_company_id: companyId });
  if (error) throw toApiError(error, status);
  return data ? normalizeReport(data as unknown as FilingReport) : null;
}

export async function fetchFilingReport(reportId: string): Promise<FilingReport | null> {
  const { data, error, status } = await supabase.rpc("get_filing_report", { target_report_id: reportId });
  if (error) throw toApiError(error, status);
  return data ? normalizeReport(data as unknown as FilingReport) : null;
}

// ---------------------------------------------------------------------------
// Presentation helpers

export function scoreTone(label: ScoreLabel | null | undefined): Tone {
  if (label === "Strong") return "buy";
  if (label === "Weak" || label === "Concerning") return "sell";
  return "neutral";
}

/** "10-Q \u00b7 Q2 2026", "10-K \u00b7 FY 2025". */
export function filingTitle(f: { form: string; fiscal_period: string | null; fiscal_year: number | null }): string {
  const period = [f.fiscal_period, f.fiscal_year].filter((x) => x !== null && x !== undefined).join(" ");
  return period ? `${f.form} \u00b7 ${period}` : f.form;
}

export const CHANGE_LABEL: Record<ItemChange, string> = {
  new: "New",
  changed: "Reworded",
  unchanged: "",
  removed: "Dropped",
};

/** Score movement against the prior period's report, e.g. "+6 vs Q1". */
export function scoreDelta(score: number | null, prior: number | null): number | null {
  return score === null || prior === null ? null : score - prior;
}

/** Plain-English line for the change detector's numbers. */
export function riskChangeSummary(r: Pick<FilingReport, "risk_factors_unchanged" | "risk_similarity" | "counts">): string {
  if (r.risk_factors_unchanged) return "Risk factors unchanged from the annual report.";
  if (r.risk_similarity === null) return "First report for this company: nothing to compare with yet.";
  const { new_risks: n, changed_risks: c, removed_risks: d } = r.counts;
  if (n + c + d === 0) return "No risk factor was added, reworded or dropped.";
  const parts = [
    n ? `${n} new risk${n === 1 ? "" : "s"}` : null,
    c ? `${c} reworded` : null,
    d ? `${d} dropped` : null,
  ].filter(Boolean);
  return `${parts.join(", ")} since the previous filing.`;
}

export const METRIC_LABEL: Record<string, string> = {
  revenue: "Revenue",
  operating_income: "Operating income",
  net_income: "Net income",
  operating_cash_flow: "Operating cash flow",
  eps_diluted: "EPS (diluted)",
  cash: "Cash",
  total_debt: "Total debt",
  shares_outstanding: "Shares outstanding",
};

/** Year-over-year change of a metric (e.g. 0.12 for +12%), or null. */
export function metricChange(m: Pick<ReportMetric, "value" | "yoy_value">): number | null {
  if (m.yoy_value === null || m.yoy_value === 0) return null;
  return (m.value - m.yoy_value) / Math.abs(m.yoy_value);
}

export type FilingsSort = "newest" | "best" | "worst" | "risks";

export function sortReports(rows: ReportFeedRow[], sort: FilingsSort): ReportFeedRow[] {
  const scored = (r: ReportFeedRow) => r.report_score ?? -1;
  switch (sort) {
    case "best":
      return [...rows].sort((a, b) => scored(b) - scored(a));
    case "worst":
      return rows.filter((r) => r.report_score !== null).sort((a, b) => scored(a) - scored(b));
    case "risks":
      return rows.filter((r) => r.new_risks > 0).sort((a, b) => b.new_risks - a.new_risks);
    default:
      return rows;
  }
}

/** Do insiders and the filing point the same way? Null when either is neutral. */
export function alignment(insiderTone: Tone, reportTone: Tone): "aligned" | "split" | null {
  if (insiderTone === "neutral" || reportTone === "neutral") return null;
  return insiderTone === reportTone ? "aligned" : "split";
}
