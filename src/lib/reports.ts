/**
 * 10-K / 10-Q filing reports: types, reads (public RPCs, RLS-protected) and
 * the small pure helpers the screens share. Model-written text (summary,
 * titles, explanations) is shown as plain text only.
 */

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
  removed_risks: number;
  logo_url: string | null;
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

export type FilingsSort = "newest" | "risks" | "growth" | "decline";

export function sortReports(rows: ReportFeedRow[], sort: FilingsSort): ReportFeedRow[] {
  switch (sort) {
    case "risks":
      return rows.filter((r) => r.new_risks > 0).sort((a, b) => b.new_risks - a.new_risks);
    case "growth":
      return rows.filter((r) => r.revenue_yoy !== null && r.revenue_yoy > 0).sort((a, b) => b.revenue_yoy! - a.revenue_yoy!);
    case "decline":
      return rows.filter((r) => r.revenue_yoy !== null && r.revenue_yoy < 0).sort((a, b) => a.revenue_yoy! - b.revenue_yoy!);
    default:
      return rows;
  }
}

export interface FinancialPeriod {
  form: string;
  fiscal_year: number | null;
  fiscal_period: string | null;
  period_end: string | null;
  revenue: number | null;
  net_income: number | null;
}

/** Revenue and net income of the company's analysed filings, oldest first. */
export async function fetchCompanyFinancials(companyId: string): Promise<FinancialPeriod[]> {
  const { data, error, status } = await supabase.rpc("get_company_financials", { target_company_id: companyId, max_rows: 8 });
  if (error) throw toApiError(error, status);
  return (data ?? []).map((r) => ({ ...r, revenue: num(r.revenue), net_income: num(r.net_income) }));
}


// ---------------------------------------------------------------------------
// The one-word description of a filing, and the parts of its reading view.

export type VerdictTone = "risk" | "buy" | "sell" | "neutral";

export interface FilingVerdict {
  /** "More risk", "Growing", "Shrinking", "Fewer risks", "Steady". */
  word: string;
  tone: VerdictTone;
  /** The fact behind the word, for screen readers: "7 new risks, 2 dropped". */
  because: string;
}

/**
 * One plain word for what a filing reported, from its own counts. Not a
 * rating: each word restates a fact. More risks were added than dropped:
 * "More risk". Otherwise revenue against a year earlier: "Shrinking" or
 * "Growing". Otherwise more risks dropped than added: "Fewer risks". When
 * none of that is known or anything moved: "Steady".
 */
export function filingVerdict(row: { new_risks: number; removed_risks?: number | null; revenue_yoy: number | null }): FilingVerdict {
  const added = row.new_risks ?? 0;
  const dropped = row.removed_risks ?? 0;
  const risks = [added > 0 ? `${added} new risk${added === 1 ? "" : "s"}` : null, dropped > 0 ? `${dropped} dropped` : null].filter(Boolean).join(", ");
  const pct = row.revenue_yoy === null ? null : `${Math.abs(row.revenue_yoy * 100).toFixed(1)}%`;
  if (added > dropped) return { word: "More risk", tone: "risk", because: risks };
  if (row.revenue_yoy !== null && row.revenue_yoy < 0) return { word: "Shrinking", tone: "sell", because: `revenue fell ${pct} from a year earlier` };
  if (row.revenue_yoy !== null && row.revenue_yoy > 0) return { word: "Growing", tone: "buy", because: `revenue grew ${pct} from a year earlier` };
  if (dropped > added) return { word: "Fewer risks", tone: "neutral", because: risks };
  return { word: "Steady", tone: "neutral", because: "no change in the number of risks, and revenue was flat or not reported" };
}

/**
 * A summary as a standfirst (its first sentence, set large) and the rest.
 * A full stop only ends the standfirst when a new sentence follows it, so
 * "$28.1B" and "U.S. sales" stay whole.
 */
export function splitStandfirst(summary: string | null | undefined): { standfirst: string; rest: string } {
  const text = (summary ?? "").trim();
  const cut = /^(.{40,}?[.!?])\s+(?=[A-Z][a-z])/s.exec(text);
  if (!cut || /\b(U\.S|Inc|Corp|Co|Mr|Ms|Dr|vs|No)\.$/.test(cut[1])) return { standfirst: text, rest: "" };
  return { standfirst: cut[1], rest: text.slice(cut[0].length).trim() };
}

/** Long enough to say something, short enough to set large. */
export const PULL_MAX = 190;

/**
 * The words of a pull quote: the quote itself when it is short, otherwise
 * its opening sentence (still word for word from the filing).
 */
export function pullText(quote: string): string {
  const text = quote.trim().replace(/\s+/g, " ");
  if (text.length <= PULL_MAX) return text;
  const cut = /^(.{50,}?[.;])\s/.exec(text);
  return cut && cut[1].length <= PULL_MAX ? cut[1].replace(/;$/, ".") : text;
}

/**
 * The passages set large in the reading view: the most severe new (then
 * reworded) risk, and the first positive, each only if the filing was quoted.
 */
export function pullQuotes(report: Pick<FilingReport, "items">, max = 2): ReportItem[] {
  const quoted = report.items.filter((i) => i.quote && i.quote.trim() && i.change !== "removed");
  const severity = { high: 0, medium: 1, low: 2 } as const;
  const rank = (i: ReportItem) => (i.change === "new" ? 0 : i.change === "changed" ? 10 : 20) + (i.severity ? severity[i.severity] : 3);
  // Among equals, a passage short enough to set large goes first.
  const fits = (i: ReportItem) => (pullText(i.quote ?? "").length <= PULL_MAX ? 0 : 1);
  const risks = quoted.filter((i) => i.kind === "risk").sort((a, b) => rank(a) - rank(b) || fits(a) - fits(b));
  const positives = quoted.filter((i) => i.kind === "positive").sort((a, b) => fits(a) - fits(b));
  const picks = [risks[0], positives[0] ?? risks[1], risks[1]].filter((i): i is ReportItem => !!i);
  return [...new Set(picks)].slice(0, max);
}
