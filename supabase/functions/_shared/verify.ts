/**
 * Quote checker: every quote the model returns must be found in the filing's
 * section text, or the item is not shown. Matching ignores case, runs of
 * whitespace and typographic variants (curly quotes, dashes), the same folding
 * as `normalizeForMatch`, and maps the hit back to offsets in the original text.
 */

import type { Paragraph } from "./sectioner.ts";

/** Normalised text plus, for each of its characters, the offset it came from. */
export interface NormalizedText {
  text: string;
  origin: number[];
}

const FOLD: Record<string, string> = {
  "\u2018": "'", "\u2019": "'", "\u201a": "'", "\u201b": "'", "\u2032": "'", "`": "'",
  "\u201c": '"', "\u201d": '"', "\u201e": '"', "\u201f": '"', "\u2033": '"',
  "\u2010": "-", "\u2011": "-", "\u2012": "-", "\u2013": "-", "\u2014": "-", "\u2015": "-", "\u2212": "-",
  "\u2026": "...",
};

export function normalizeWithMap(source: string): NormalizedText {
  let text = "";
  const origin: number[] = [];
  let space = true; // drops leading whitespace and collapses runs
  for (let i = 0; i < source.length; i++) {
    const ch = source[i];
    if (/[\s\u00a0\f]/.test(ch)) {
      if (!space) {
        text += " ";
        origin.push(i);
        space = true;
      }
      continue;
    }
    space = false;
    const folded = (FOLD[ch] ?? ch).toLowerCase();
    for (const c of folded) {
      text += c;
      origin.push(i);
    }
  }
  if (text.endsWith(" ")) {
    text = text.slice(0, -1);
    origin.pop();
  }
  return { text, origin };
}

export interface QuoteMatch {
  /** Offsets of the matched span in the section text. */
  start: number;
  end: number;
  /** The filing's own text for the span (replaces the model's copy when it was only a near match). */
  text: string;
  /**
   * "exact": the whole quote; "anchors": its first and last words, within a sensible
   * distance; "sentences": the longest run of its consecutive sentences found in the
   * filing (the model sometimes joins two sentences that are not next to each other).
   */
  how: "exact" | "anchors" | "sentences";
}

/** Words the fallback anchors on at each end of the quote. */
export const ANCHOR_WORDS = 12;

/** Removes wrapping quotation marks and ellipses the model sometimes adds. */
function trimQuote(q: string): string {
  return q.trim().replace(/^["'\u201c\u2018]+|["'\u201d\u2019]+$/g, "").replace(/^(\.\.\.|\u2026)\s*|\s*(\.\.\.|\u2026)$/g, "")
    .trim();
}

/**
 * Finds `quote` in the section. Tries the whole quote, then (for quotes of
 * more than 12 words) its first and last 12 words, which tolerates a changed
 * word or an elision in the middle, then its sentences (see QuoteMatch.how).
 * Returns null when none is found.
 */
export function findQuote(section: NormalizedText, source: string, quote: string): QuoteMatch | null {
  const q = normalizeWithMap(trimQuote(quote)).text;
  if (q.length < 20) return null; // too short to prove anything
  const span = (from: number, to: number, how: QuoteMatch["how"]): QuoteMatch => {
    const start = section.origin[from];
    const end = section.origin[to - 1] + 1;
    return { start, end, text: source.slice(start, end), how };
  };

  const at = section.text.indexOf(q);
  if (at >= 0) return span(at, at + q.length, "exact");

  const words = q.split(" ");
  if (words.length <= ANCHOR_WORDS) return null;
  const head = words.slice(0, ANCHOR_WORDS).join(" ");
  const tail = words.slice(-ANCHOR_WORDS).join(" ");
  for (let from = section.text.indexOf(head); from >= 0; from = section.text.indexOf(head, from + 1)) {
    const tailAt = section.text.indexOf(tail, from + head.length);
    if (tailAt < 0) break;
    const to = tailAt + tail.length;
    // The matched span may not be much longer or shorter than the quote.
    if (to - from <= q.length * 1.5 && to - from >= q.length * 0.5) return span(from, to, "anchors");
  }

  const sentences = q.split(/(?<=[.!?]["']?) (?=["'(]?[a-z0-9$])/);
  if (sentences.length < 2) return null;
  for (let i = 0; i < sentences.length; i++) {
    for (let j = sentences.length; j > i; j--) {
      const run = sentences.slice(i, j).join(" ");
      if (run.split(" ").length < MIN_SENTENCE_WORDS) continue;
      const hit = section.text.indexOf(run);
      if (hit >= 0) return span(hit, hit + run.length, "sentences");
    }
  }
  return null;
}

/** A partial quote must still be a real sentence, not a fragment. */
export const MIN_SENTENCE_WORDS = 8;

/** The paragraph containing a section offset (paragraphs are sorted by start). */
export function paragraphAt(paragraphs: Paragraph[], offset: number): Paragraph | null {
  let found: Paragraph | null = null;
  for (const p of paragraphs) {
    if (p.start > offset) break;
    found = p;
  }
  return found;
}
