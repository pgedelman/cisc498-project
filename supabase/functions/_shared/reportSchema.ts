/**
 * What the model returns for one section of a 10-K / 10-Q, as a zod schema
 * (sent to the API as structured output, so the reply always parses).
 *
 * Length and count limits are not part of the schema (structured outputs do
 * not enforce them); `cleanItems` applies them after the reply arrives.
 */

import { z } from "zod";

export const CATEGORIES = [
  "demand",
  "competition",
  "regulation",
  "supply_chain",
  "financial",
  "legal",
  "operations",
  "macro",
  "technology",
  "other",
] as const;
export type Category = typeof CATEGORIES[number];

export const SEVERITIES = ["high", "medium", "low"] as const;
export type Severity = typeof SEVERITIES[number];

export const OUTLOOKS = ["improving", "stable", "deteriorating"] as const;
export type Outlook = typeof OUTLOOKS[number];

/** Bump when the prompt or schema changes; stored on every report. */
export const PROMPT_VERSION = "2026-10-29.1";

export const MAX_ITEMS_PER_SECTION = 8;
export const MAX_TITLE = 160;
export const MAX_WHY = 400;
export const MAX_QUOTE = 1500;
export const MAX_SUMMARY = 600;

export const ModelItem = z.object({
  kind: z.enum(["risk", "positive"]),
  title: z.string().describe("Plain-English headline, at most 12 words"),
  why_it_matters: z.string().describe("One or two sentences for an investor, plain English"),
  quote: z.string().describe("One or two sentences copied exactly, character for character, from the filing excerpt"),
  severity: z.enum(SEVERITIES).nullable().describe("For risks: high, medium or low. For positives: null"),
  category: z.enum(CATEGORIES),
});
export type ModelItem = z.infer<typeof ModelItem>;

export const RiskSectionOutput = z.object({
  items: z.array(ModelItem).describe("The most important new or changed risks, most severe first; at most 8"),
});
export type RiskSectionOutput = z.infer<typeof RiskSectionOutput>;

export const MdnaSectionOutput = z.object({
  summary: z.string().describe("Two or three plain-English sentences on how the period went, at most 500 characters"),
  outlook: z.enum(OUTLOOKS).describe("Management's own view of the business, as written"),
  items: z.array(ModelItem).describe("The most important new or changed risks and positives; at most 8"),
});
export type MdnaSectionOutput = z.infer<typeof MdnaSectionOutput>;

const clip = (s: string, max: number) => {
  const t = s.replace(/\s+/g, " ").trim();
  return t.length <= max ? t : `${t.slice(0, max - 1).trimEnd()}\u2026`;
};

/** Applies the limits the database enforces; drops items without a title or quote. */
export function cleanItems(items: ModelItem[]): ModelItem[] {
  return items
    .filter((i) => i.title.trim() && i.quote.trim())
    .slice(0, MAX_ITEMS_PER_SECTION)
    .map((i) => ({
      ...i,
      title: clip(i.title, MAX_TITLE),
      why_it_matters: clip(i.why_it_matters, MAX_WHY),
      quote: i.quote.trim(),
      // A positive never has a severity; a risk always does.
      severity: i.kind === "positive" ? null : (i.severity ?? "medium"),
    }));
}

export function cleanSummary(summary: string | null | undefined): string | null {
  return summary && summary.trim() ? clip(summary, MAX_SUMMARY) : null;
}
