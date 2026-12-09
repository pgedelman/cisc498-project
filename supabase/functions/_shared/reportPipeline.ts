/**
 * One analyze-filings run:
 *   1. discover  new 10-K / 10-Q filings of companies in scope (one SEC request each)
 *   2. analyse   queued filings, newest first: fetch, section, compare with the
 *                prior filing (fetched again; section text is not stored), read
 *                the XBRL numbers, ask the model, check quotes, save, score
 *   3. alert     watchlist holders of a company whose new report was published
 *
 * The daily cost cap is checked before every model call.
 */

import type { SectionModel } from "./analyze.ts";
import { type EdgarClient, padCik, type SubmissionsResponse } from "./edgar.ts";
import { baseForm, buildReport, parseFiling, type ParsedFiling, type ReportDraft } from "./filingReport.ts";
import { archiveUrl, periodicFilings, previousFiling } from "./periodic.ts";
import type { PendingFiling, ReportRepository, SavedReport, ScopeCompany } from "./reportRepository.ts";
import { PROMPT_VERSION } from "./reportSchema.ts";
import { type CompanyFacts, extractFinancials, type FilingFinancials } from "./xbrl.ts";

export interface AnalysisOptions {
  /** Companies to look at; omitted: the scope (watchlists + recent insider buys). */
  companies?: ScopeCompany[];
  /** Scope companies checked per run. */
  maxCompanies: number;
  /** Re-check a scope company after this many hours. */
  staleHours: number;
  /** Only filings filed within this many days are queued. */
  lookbackDays: number;
  /** Filings analysed per run. */
  maxFilings: number;
  /** Put already analysed filings of `companies` back in the queue first. */
  reanalyze: boolean;
  /** Stop starting new work after this time (ms since epoch). */
  deadline: number;
  dailyMaxCalls: number;
  dailyMaxCostUsd: number;
  now?: Date;
}

export interface FilingOutcome {
  accession: string;
  ticker: string;
  form: string;
  status: "analyzed" | "no_sections" | "failed" | "deferred";
  report?: SavedReport & { status: ReportDraft["status"] };
  quotes?: ReportDraft["quotes"];
  costUsd?: number;
  error?: string;
}

export interface AnalysisReport {
  companiesChecked: number;
  filingsQueued: number;
  filings: FilingOutcome[];
  /** Published reports filed recently enough to alert about. */
  published: { companyId: string; ticker: string; companyName: string; form: string; reportId: string; score: number | null; label: string | null }[];
  usage: { calls: number; costUsd: number; capReached: boolean };
  deadlineReached: boolean;
  secRequests: number;
}

/** Alerts only for filings this recent (a backfill must not notify anyone). */
const ALERT_MAX_AGE_DAYS = 7;

export function daysAgo(now: Date, days: number): string {
  return new Date(now.getTime() - days * 86_400_000).toISOString().slice(0, 10);
}

export async function runAnalysis(
  deps: { edgar: EdgarClient; repo: ReportRepository; model: SectionModel },
  options: AnalysisOptions,
): Promise<AnalysisReport> {
  const { edgar, repo } = deps;
  const now = options.now ?? new Date();
  const since = daysAgo(now, options.lookbackDays);
  const subsCache = new Map<string, SubmissionsResponse>();
  const submissions = async (cik: string) => {
    const key = padCik(cik);
    if (!subsCache.has(key)) subsCache.set(key, await edgar.getSubmissions(key));
    return subsCache.get(key)!;
  };
  const report: AnalysisReport = {
    companiesChecked: 0,
    filingsQueued: 0,
    filings: [],
    published: [],
    usage: { calls: 0, costUsd: 0, capReached: false },
    deadlineReached: false,
    secRequests: 0,
  };
  const startRequests = edgar.requestCount;
  const pastDeadline = () => Date.now() >= options.deadline;

  // 1. Discover.
  const targets = options.companies ?? await repo.scopeCompanies(options.maxCompanies, options.staleHours);
  if (options.companies && options.reanalyze) await repo.requeue(options.companies.map((c) => c.id), since);
  const checked: string[] = [];
  for (const company of targets) {
    if (pastDeadline()) {
      report.deadlineReached = true;
      break;
    }
    try {
      const subs = await submissions(company.cik);
      const rows = periodicFilings(subs, since).map((f) => ({
        ...f,
        companyId: company.id,
        url: archiveUrl(company.cik, f.accession, f.primaryDocument),
      }));
      report.filingsQueued += await repo.insertFilings(rows);
      checked.push(company.id);
    } catch (err) {
      console.warn(`[analyze-filings] discovery for ${company.ticker} failed: ${(err as Error).message}`);
    }
  }
  await repo.markChecked(checked, now);
  report.companiesChecked = checked.length;

  // 2. Analyse.
  const usage = await repo.usageToday();
  let calls = usage.calls;
  let cost = usage.costUsd;
  const mayCall = () => {
    const ok = calls < options.dailyMaxCalls && cost < options.dailyMaxCostUsd;
    if (!ok) report.usage.capReached = true;
    return ok;
  };
  const model: SectionModel = {
    run: async (request) => {
      const result = await deps.model.run(request);
      calls += 1;
      cost += result.call.costUsd;
      report.usage.calls += 1;
      report.usage.costUsd = Math.round((report.usage.costUsd + result.call.costUsd) * 1e6) / 1e6;
      return result;
    },
  };

  const pending = await repo.pendingFilings(options.maxFilings, options.companies?.map((c) => c.id));
  for (const filing of pending) {
    if (pastDeadline()) {
      report.deadlineReached = true;
      break;
    }
    if (!mayCall()) break;
    report.filings.push(await analyseOne(filing, { edgar, repo, model, submissions, mayCall, now, report }));
  }
  report.secRequests = edgar.requestCount - startRequests;
  return report;
}

async function fetchParsed(edgar: EdgarClient, url: string, form: string): Promise<ParsedFiling> {
  return parseFiling(await edgar.getText(url), form);
}

async function analyseOne(
  filing: PendingFiling,
  ctx: {
    edgar: EdgarClient;
    repo: ReportRepository;
    model: SectionModel;
    submissions: (cik: string) => Promise<SubmissionsResponse>;
    mayCall: () => boolean;
    now: Date;
    report: AnalysisReport;
  },
): Promise<FilingOutcome> {
  const { edgar, repo, company } = { ...ctx, company: filing.company };
  const outcome: FilingOutcome = {
    accession: filing.accession_number,
    ticker: company.ticker,
    form: filing.form,
    status: "failed",
  };
  let draft: ReportDraft | null = null;
  try {
    const form = baseForm(filing.form);
    const current = await fetchParsed(edgar, filing.primary_doc_url, filing.form);
    if (current.risk.length === 0 && current.mdna.length === 0) {
      // E.g. a 10-K/A that only adds Part III (executive pay, directors).
      await repo.setStatus(filing.id, "no_sections");
      return { ...outcome, status: "no_sections" };
    }

    const all = periodicFilings(await ctx.submissions(company.cik));
    const self = all.find((f) => f.accession === filing.accession_number);
    const ref = {
      accession: filing.accession_number,
      reportDate: self?.reportDate ?? filing.period_end,
      filingDate: (self?.filingDate ?? filing.filed_at).slice(0, 10),
    };
    const priorRef = previousFiling(all, ref, form);
    const prior = priorRef
      ? await fetchParsed(edgar, archiveUrl(company.cik, priorRef.accession, priorRef.primaryDocument), priorRef.form)
      : null;
    // A 10-Q with full Risk Factors after one that only pointed to the 10-K:
    // compare with the latest 10-K's.
    let priorRiskFallback = null;
    if (form === "10-Q" && current.risk.length > 0 && !prior?.risk.length) {
      const annual = previousFiling(all, ref, "10-K");
      if (annual) {
        priorRiskFallback = (await fetchParsed(
          edgar,
          archiveUrl(company.cik, annual.accession, annual.primaryDocument),
          annual.form,
        )).risk;
      }
    }

    let financials: FilingFinancials | null = null;
    try {
      const facts = await edgar.getJson<CompanyFacts>(
        `https://data.sec.gov/api/xbrl/companyfacts/CIK${padCik(company.cik)}.json`,
      );
      financials = extractFinancials(facts, filing.accession_number, form, ref.reportDate);
    } catch (err) {
      console.warn(`[analyze-filings] XBRL for ${company.ticker} unavailable: ${(err as Error).message}`);
    }

    draft = await buildReport({
      context: {
        ticker: company.ticker,
        companyName: company.company_name,
        form: filing.form,
        fiscalYear: financials?.fiscalYear ?? null,
        fiscalPeriod: financials?.fiscalPeriod ?? null,
        periodEnd: financials?.periodEnd ?? ref.reportDate,
      },
      current,
      prior,
      priorRiskFallback,
      financials,
    }, ctx.model, { mayCall: ctx.mayCall });
    await repo.logCalls(filing.id, draft.calls);

    if (draft.calls.length > 0 && draft.calls.every((c) => !c.ok)) {
      throw new Error(`model calls failed: ${draft.calls.map((c) => c.error).join("; ")}`);
    }
    if (ctx.report.usage.capReached && draft.status === "needs_review") {
      // Stopped by the daily cap part-way: try again tomorrow rather than saving half a report.
      return { ...outcome, status: "deferred", costUsd: draft.cost_usd };
    }

    const saved = await repo.saveReport(filing.id, draft, financials, PROMPT_VERSION);
    const result: FilingOutcome = {
      ...outcome,
      status: "analyzed",
      report: { ...saved, status: draft.status },
      quotes: draft.quotes,
      costUsd: draft.cost_usd,
    };
    if (draft.status === "published" && filing.filed_at.slice(0, 10) >= daysAgo(ctx.now, ALERT_MAX_AGE_DAYS)) {
      ctx.report.published.push({
        companyId: company.id,
        ticker: company.ticker,
        companyName: company.company_name,
        form: filing.form,
        reportId: saved.report_id,
        score: saved.report_score,
        label: saved.score_label,
      });
    }
    console.log(
      `[analyze-filings] ${company.ticker} ${filing.form} ${filing.accession_number}: score=${saved.report_score} ` +
        `status=${draft.status} items=${draft.items.length} quotes=${draft.quotes.verified}/${draft.quotes.checked} ` +
        `risks new=${draft.new_risks} changed=${draft.changed_risks} removed=${draft.removed_risks} ` +
        `tokens=${draft.input_tokens}/${draft.output_tokens} cost=$${draft.cost_usd}` +
        (draft.truncated.length ? ` truncated=${draft.truncated.join(",")}` : ""),
    );
    return result;
  } catch (err) {
    const message = (err as Error)?.message ?? String(err);
    console.error(`[analyze-filings] ${company.ticker} ${filing.accession_number} failed: ${message}`);
    const status = await repo.recordFailure(filing.id, message).catch(() => null);
    return { ...outcome, status: status === "failed" ? "failed" : "deferred", error: message, costUsd: draft?.cost_usd };
  }
}
