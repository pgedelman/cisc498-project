/**
 * Builds one filing report from parsed filings: change detection against the
 * prior filing, one model call per section, quote checking, and the rows the
 * database stores. No I/O apart from the model: the caller fetches filings
 * and saves the result, which keeps this testable against fixture filings.
 */

import {
  buildExcerpt,
  type FilingContext,
  financialsTable,
  MDNA_SYSTEM,
  type ModelCall,
  retryNote,
  RISK_SYSTEM,
  type SectionModel,
  type SectionOutput,
  userPrompt,
} from "./analyze.ts";
import { diffParagraphs, riskCounts, type SectionDiff } from "./changeDetector.ts";
import { type Category, cleanItems, cleanSummary, MAX_QUOTE, MAX_TITLE, type ModelItem, type Outlook } from "./reportSchema.ts";
import {
  type FilingForm,
  type FilingSections,
  findSections,
  type Paragraph,
  parseFilingHtml,
  type Section,
  type SectionKey,
  splitParagraphs,
} from "./sectioner.ts";
import { findQuote, normalizeWithMap, paragraphAt } from "./verify.ts";
import type { FilingFinancials } from "./xbrl.ts";

/** Share of quotes that must pass the check, per section and for the report. */
export const MIN_VERIFIED_SHARE = 0.7;

export interface ParsedFiling {
  sections: FilingSections;
  risk: Paragraph[];
  mdna: Paragraph[];
}

/** "10-K/A" -> "10-K": amendments are sectioned like the original form. */
export function baseForm(form: string): FilingForm {
  return form.startsWith("10-K") ? "10-K" : "10-Q";
}

export function parseFiling(html: string, form: string): ParsedFiling {
  const doc = parseFilingHtml(html);
  const sections = findSections(doc.text, baseForm(form));
  const paragraphs = (s: Section | null) => (s ? splitParagraphs(s, doc.emphasized) : []);
  return { sections, risk: paragraphs(sections.risk_factors), mdna: paragraphs(sections.mdna) };
}

export type ItemChange = "new" | "changed" | "unchanged" | "removed";

export interface ItemDraft {
  kind: "risk" | "positive";
  change: ItemChange;
  severity: "high" | "medium" | "low" | null;
  category: Category;
  title: string;
  why_it_matters: string | null;
  quote: string | null;
  section: SectionKey;
  quote_start: number | null;
  quote_end: number | null;
  page: number | null;
  verified: boolean;
  sort_order: number;
}

export interface CallRecord extends ModelCall {
  section: SectionKey;
}

export interface ReportDraft {
  status: "published" | "needs_review";
  summary: string | null;
  outlook: Outlook | null;
  risk_factors_unchanged: boolean;
  risk_similarity: number | null;
  risk_changed_share: number | null;
  mdna_similarity: number | null;
  new_risks: number;
  changed_risks: number;
  removed_risks: number;
  unchanged_risks: number;
  model: string | null;
  input_tokens: number;
  output_tokens: number;
  cost_usd: number;
  items: ItemDraft[];
  calls: CallRecord[];
  /** For logs and the evaluation: how many quotes were checked and found. */
  quotes: { checked: number; verified: number };
  /** Sections whose excerpt hit the size budget. */
  truncated: SectionKey[];
}

export interface BuildReportInput {
  context: FilingContext;
  current: ParsedFiling;
  /** Prior filing of the same form (null when none was found). */
  prior: ParsedFiling | null;
  /**
   * Risk Factors to compare a 10-Q with when the prior 10-Q only refers back
   * to the annual report: the latest 10-K's.
   */
  priorRiskFallback?: Paragraph[] | null;
  financials: FilingFinancials | null;
}

export interface BuildReportOptions {
  /** Asked before every model call; false stops further calls (daily cost cap). */
  mayCall: () => boolean;
}

const SEVERITY_RANK = { high: 0, medium: 1, low: 2 } as const;
const round4 = (x: number | null) => (x === null ? null : Math.round(x * 1e4) / 1e4);

/** The change label of an item, from where its quote sits. */
function changeOf(key: SectionKey, paragraph: Paragraph | null, diff: SectionDiff | null): ItemChange {
  if (!diff || !paragraph) return "unchanged";
  if (key === "risk_factors") {
    const risk = diff.risks.find((r) => r.paragraphs.includes(paragraph.index));
    if (risk && risk.status !== "removed") return risk.status;
  }
  const status = diff.matches.find((m) => m.index === paragraph.index)?.status;
  return status ?? "unchanged";
}

interface CheckedItem {
  item: ModelItem;
  match: ReturnType<typeof findQuote>;
}

function checkItems(items: ModelItem[], section: Section): CheckedItem[] {
  const normalized = normalizeWithMap(section.text);
  return items.map((item) => ({ item, match: findQuote(normalized, section.text, item.quote) }));
}

const verifiedShare = (checked: CheckedItem[]) =>
  checked.length === 0 ? 1 : checked.filter((c) => c.match).length / checked.length;

export async function buildReport(
  input: BuildReportInput,
  model: SectionModel,
  options: BuildReportOptions,
): Promise<ReportDraft> {
  const { current, prior, context } = input;
  const numbers = financialsTable(input.financials);
  const calls: CallRecord[] = [];
  const items: ItemDraft[] = [];
  const truncated: SectionKey[] = [];
  let summary: string | null = null;
  let outlook: Outlook | null = null;
  let checkedCount = 0;
  let verifiedCount = 0;
  let sectionFailed = false;

  // Change detection (code only).
  const priorRisk = prior?.risk.length ? prior.risk : input.priorRiskFallback?.length ? input.priorRiskFallback : null;
  const riskDiff = current.risk.length && priorRisk ? diffParagraphs(priorRisk, current.risk) : null;
  const mdnaDiff = current.mdna.length && prior?.mdna.length ? diffParagraphs(prior.mdna, current.mdna) : null;
  const counts = riskDiff ? riskCounts(riskDiff) : { new: 0, changed: 0, unchanged: 0, removed: 0 };

  const runSection = async (key: SectionKey, section: Section, paragraphs: Paragraph[], diff: SectionDiff | null) => {
    const excerpt = buildExcerpt(key, paragraphs, diff);
    if (excerpt.truncated) truncated.push(key);
    // Nothing new or reworded: nothing to ask (an MD&A without changes still gets a summary).
    if (excerpt.paragraphs.length === 0 && key === "risk_factors") return;
    if (!options.mayCall()) {
      sectionFailed = true;
      return;
    }
    const request = {
      section: key,
      system: key === "risk_factors" ? RISK_SYSTEM : MDNA_SYSTEM,
      user: userPrompt(context, key, excerpt, numbers),
    };
    let result = await model.run(request);
    calls.push({ ...result.call, section: key });
    let output: SectionOutput | null = result.output;
    let checked = output ? checkItems(cleanItems(output.data.items), section) : [];

    // One retry when too many quotes are not in the filing (or the call failed).
    if ((!output || verifiedShare(checked) < MIN_VERIFIED_SHARE) && options.mayCall()) {
      const failed = checked.filter((c) => !c.match).map((c) => c.item.quote);
      const retry = output
        ? { previous: result.raw, note: retryNote(failed) }
        : undefined;
      result = await model.run({ ...request, retry });
      calls.push({ ...result.call, section: key });
      if (result.output) {
        const again = checkItems(cleanItems(result.output.data.items), section);
        if (!output || verifiedShare(again) >= verifiedShare(checked)) {
          output = result.output;
          checked = again;
        }
      }
    }
    if (!output) {
      sectionFailed = true;
      return;
    }
    if (output.section === "mdna") {
      summary = cleanSummary(output.data.summary);
      outlook = output.data.outlook;
    }
    checkedCount += checked.length;
    verifiedCount += checked.filter((c) => c.match).length;
    for (const { item, match } of checked) {
      let quote = match ? match.text : item.quote;
      let end = match ? match.end : null;
      if (quote.length > MAX_QUOTE) {
        quote = quote.slice(0, MAX_QUOTE).replace(/\s+\S*$/, "");
        if (match) end = match.start + quote.length;
      }
      const paragraph = match ? paragraphAt(paragraphs, match.start) : null;
      items.push({
        kind: item.kind,
        change: changeOf(key, paragraph, diff),
        severity: item.severity,
        category: item.category,
        title: item.title,
        why_it_matters: item.why_it_matters || null,
        quote,
        section: key,
        quote_start: match ? match.start : null,
        quote_end: end,
        page: paragraph?.page ?? null,
        verified: match !== null,
        sort_order: 0,
      });
    }
  };

  if (current.sections.risk_factors && current.risk.length) {
    await runSection("risk_factors", current.sections.risk_factors, current.risk, riskDiff);
  }
  if (current.sections.mdna && current.mdna.length) {
    await runSection("mdna", current.sections.mdna, current.mdna, mdnaDiff);
  }

  // Risks the company dropped (from the change detector; nothing to quote).
  for (const risk of riskDiff?.risks.filter((r) => r.status === "removed") ?? []) {
    const title = risk.title.length > MAX_TITLE ? `${risk.title.slice(0, MAX_TITLE - 1).trimEnd()}\u2026` : risk.title;
    items.push({
      kind: "risk",
      change: "removed",
      severity: "low",
      category: "other",
      title,
      why_it_matters: "The company no longer lists this risk.",
      quote: null,
      section: "risk_factors",
      quote_start: null,
      quote_end: null,
      page: null,
      verified: false,
      sort_order: 0,
    });
  }

  // Risks before positives; most severe and newest first; removed risks last.
  const changeRank: Record<ItemChange, number> = { new: 0, changed: 1, unchanged: 2, removed: 3 };
  items.sort((a, b) =>
    (a.change === "removed" ? 1 : 0) - (b.change === "removed" ? 1 : 0) ||
    (a.kind === "risk" ? 0 : 1) - (b.kind === "risk" ? 0 : 1) ||
    (a.severity ? SEVERITY_RANK[a.severity] : 3) - (b.severity ? SEVERITY_RANK[b.severity] : 3) ||
    changeRank[a.change] - changeRank[b.change]
  );
  items.forEach((item, i) => (item.sort_order = i));

  const okCalls = calls.filter((c) => c.ok);
  const inputTokens = calls.reduce((s, c) => s + c.inputTokens, 0);
  const outputTokens = calls.reduce((s, c) => s + c.outputTokens, 0);
  const cost = Math.round(calls.reduce((s, c) => s + c.costUsd, 0) * 1e6) / 1e6;
  const share = checkedCount === 0 ? 1 : verifiedCount / checkedCount;

  return {
    status: sectionFailed || share < MIN_VERIFIED_SHARE ? "needs_review" : "published",
    summary,
    outlook,
    risk_factors_unchanged: current.sections.riskFactorsUnchanged,
    risk_similarity: round4(riskDiff?.similarity ?? null),
    risk_changed_share: round4(riskDiff?.changedShare ?? null),
    mdna_similarity: round4(mdnaDiff?.similarity ?? null),
    new_risks: counts.new,
    changed_risks: counts.changed,
    removed_risks: counts.removed,
    unchanged_risks: counts.unchanged,
    model: okCalls[0]?.model ?? calls[0]?.model ?? null,
    input_tokens: inputTokens,
    output_tokens: outputTokens,
    cost_usd: cost,
    items,
    calls,
    quotes: { checked: checkedCount, verified: verifiedCount },
    truncated,
  };
}
