/**
 * 5% stakes: Schedule 13D and 13G. Anyone who comes to own more than 5% of a
 * listed company's shares must say so within days. A 13D is filed by someone
 * who may try to influence the company (an activist), and says why in its
 * Item 4, "Purpose of Transaction"; a 13G is the short form for passive
 * holders (index funds, most institutions). Amendments (13D/A, 13G/A) report
 * a change, including a drop below 5%. Read from EDGAR by the sync-stakes
 * Edge Function; the app only reads.
 */

import type { CompanySummary } from "./api";
import { ApiError } from "./errors";
import { prettifyName } from "./format";
import { shortOwner } from "./headline";

export type StakeSchedule = "13D" | "13G";

export interface StakeFiler {
  name: string;
  cik: string | null;
  percent: number | null;
  shares: number | null;
}

export interface Stake {
  id: string;
  accession_number: string;
  form: string;
  schedule: StakeSchedule;
  is_amendment: boolean;
  amendment_no: number | null;
  filer_cik: string | null;
  filer_name: string;
  filers: StakeFiler[];
  subject_cik: string;
  subject_name: string;
  company_id: string | null;
  class_title: string | null;
  percent_of_class: number | null;
  shares: number | null;
  event_date: string | null;
  filed_date: string;
  purpose: string | null;
  parse_status: "parsed" | "partial" | "unparsed";
  filing_url: string;
  document_url: string | null;
  company: CompanySummary | null;
}

/** The threshold the schedules are about: at or above it a holder must file. */
export const STAKE_THRESHOLD = 5;

/** True when the backend has no stakes tables yet (the migration is not applied). */
export function stakesNotSwitchedOn(error: unknown): boolean {
  if (!(error instanceof ApiError)) return false;
  if (error.code === "PGRST205" || error.code === "PGRST200" || error.code === "42P01") return true;
  return /stake_/.test(error.message) && /(schema cache|does not exist|could not find)/i.test(error.message);
}

/**
 * A filer's name as people read it. Names typed in capitals come from EDGAR's
 * own records, surname first ("BUFFETT WARREN E": "Warren E Buffett"); mixed
 * case is kept as the filer wrote it on the cover page ("Elliott Investment
 * Management L.P." → "Elliott Investment Management").
 */
export function filerName(name: string | null | undefined): string {
  // A trust's cover-page boilerplate ("222 Capital, U/I dated March 25, 2003") is not part of the name people use.
  const text = (name ?? "").trim().replace(/\s+/g, " ").replace(/,?\s*\b(?:U\/[ADIT]|UAD|U\/D\/T|DTD)\b.*$/i, "").trim();
  if (!text) return "A filer";
  const readable = text === text.toUpperCase() ? prettifyName(text) : text;
  return shortOwner(readable.replace(/\bL\.P\.$/i, "LP").replace(/\bL\.L\.C\.$/i, "LLC"));
}

/** "5.2%", "12.5%", "38.4%"; null when the filing gives none. */
export function stakePercent(p: number | null | undefined): string | null {
  if (p === null || p === undefined || !Number.isFinite(p)) return null;
  return `${p.toFixed(1).replace(/\.0$/, "")}%`;
}

/** "activist (13D)" / "passive (13G)". */
export function scheduleLabel(schedule: StakeSchedule): string {
  return schedule === "13D" ? "activist (13D)" : "passive (13G)";
}

/** The short tag on a row: "13D", "13D/A", "13G", "13G/A". */
export function scheduleTag(s: Pick<Stake, "schedule" | "is_amendment">): string {
  return `${s.schedule}${s.is_amendment ? "/A" : ""}`;
}

/** The company's name as the row says it: the app's short name, or the filing's. */
const subjectOf = (s: Pick<Stake, "company" | "subject_name">) => s.company?.ticker ?? prettifyCompany(s.subject_name);

function prettifyCompany(name: string): string {
  return name === name.toUpperCase() ? name.toLowerCase().replace(/\b\w/g, (c) => c.toUpperCase()) : name;
}

/**
 * How much a filing reports, as the place for "how much" says it (a row's
 * right-hand figure, the ring on the filing's page):
 *
 * - `percent`: the stake as filed, "9.7%"; `below` when it is under the 5% line.
 * - `exited`: an amendment that reports nothing left (0% and no shares): the holder is out. A bare
 *   "0%" would read as a missing number, so it is said in a word.
 * - `below`: a figure that rounds to 0% while shares are still listed: all it says is "under the line".
 * - `unknown`: the app could not read a figure from the filing (the filing itself has it).
 */
export type StakeFigure =
  | { kind: "percent"; text: string; below: boolean }
  | { kind: "exited"; text: "Exited" }
  | { kind: "below"; text: "Below 5%" }
  | { kind: "unknown"; text: "No figure" };

export function stakeFigure(s: Pick<Stake, "percent_of_class" | "is_amendment"> & { /** Left out by a caller that does not have the count: nothing is then claimed about an exit. */ shares?: number | null }): StakeFigure {
  const p = s.percent_of_class;
  if (p === null || p === undefined || !Number.isFinite(p)) return { kind: "unknown", text: "No figure" };
  // Under 0.05% is written "0%": not a stake any more. Out altogether only when the filing lists no shares either.
  if (p < 0.05) return s.is_amendment && (s.shares === null || s.shares === 0) ? { kind: "exited", text: "Exited" } : { kind: "below", text: "Below 5%" };
  return { kind: "percent", text: stakePercent(p) as string, below: p < STAKE_THRESHOLD };
}

/**
 * The row's sentence. A first filing "took a stake"; an amendment "now
 * holds" (or "is below 5% of" when it fell under the line, often a sale, and
 * "no longer holds any" when it reports nothing left).
 */
export function stakeHeadline(s: Pick<Stake, "filer_name" | "is_amendment" | "percent_of_class" | "company" | "subject_name"> & Partial<Pick<Stake, "shares">>): string {
  const who = filerName(s.filer_name);
  const what = subjectOf(s);
  const pct = stakePercent(s.percent_of_class);
  if (!s.is_amendment) return pct ? `${who} took a ${pct} stake in ${what}` : `${who} reported a stake of 5% or more in ${what}`;
  const figure = stakeFigure({ percent_of_class: s.percent_of_class, shares: s.shares, is_amendment: true });
  if (figure.kind === "exited") return `${who} no longer holds any ${what} shares`;
  if (figure.kind === "below") return `${who} is now below 5% of ${what}`;
  if (s.percent_of_class !== null && s.percent_of_class < STAKE_THRESHOLD) return `${who} is now below 5% of ${what} (${pct})`;
  return pct ? `${who} now holds ${pct} of ${what}` : `${who} updated its stake in ${what}`;
}

/** At most `max` characters of the purpose, ending at a sentence where one ends close enough. */
export function purposeExcerpt(text: string | null | undefined, max = 420): string | null {
  const clean = (text ?? "").replace(/\s+/g, " ").trim();
  if (!clean) return null;
  if (clean.length <= max) return clean;
  const cut = clean.slice(0, max);
  const end = Math.max(cut.lastIndexOf(". "), cut.lastIndexOf("; "));
  return end > max * 0.5 ? cut.slice(0, end + 1) : `${cut.replace(/\s+\S*$/, "")}…`;
}

/** A pull-quote is at most this long; a longer first sentence is cut at a clause. */
export const PURPOSE_QUOTE_MAX = 230;

/**
 * Words that are never anyone's point: the legal frame of an Item 4. An
 * amendment opens "Item 4 of the Original Schedule 13D is hereby amended and
 * supplemented as follows:", many filings "incorporate by reference" another
 * item, and most end with reserving every right to change their mind.
 */
const LEADING_FRAME = [
  // "Item 4 of the (Original) Schedule 13D is hereby amended (and supplemented / restated in its entirety) (as follows / to add the following / by adding ...):",
  // also "The ninth and tenth paragraphs of Item 4 of Amendment No. 3 are amended and restated as follows:".
  /^[^:]{0,120}?\bitem\s*4\b[^:]{0,160}?\b(?:is|are)\s+(?:hereby\s+)?(?:amended|supplemented|restated)[^:]{0,120}?\b(?:follows|following|thereof)\s*[:.]\s*/i,
  /^this\s+amendment\s+no\.\s*\d+[^.]{0,40}?\bamends\s+and\s+supplements\b[^.]*?\.\s*/i,
  // A heading left in the text by the filing's layout.
  // Only before the usual opening words, so "General Atlantic acquired ..." keeps its name.
  /^(?:[Gg]eneral|[Bb]ackground|[Oo]verview|Purpose\s+of\s+(?:the\s+)?Transaction)\.?\s+(?=(?:The|This|As|On|In|Each|Since|Except)\b)/,
];

const BOILERPLATE = [
  /incorporated\s+(?:herein\s+)?by\s+reference/i,
  /\bhereby\s+(?:amended|supplemented|restated)\b/i,
  /paragraphs?\s+\(a\)\s+through\s+\(j\)/i,
  /\bmay\s+at\s+any\s+time\b.*\b(?:modify|change|abandon|reconsider)/i,
  /\breserves?\s+the\s+right\b/i,
  /^notwithstanding\b/i,
  /^except\s+as\s+(?:set\s+forth|described|otherwise)/i,
  /\bon\s+a\s+continuing\s+basis\b/i,
  /\bdepend(?:ent|ing)?\s+(?:up)?on\b.*\bfactors\b/i,
  /^any\s+(?:such\s+)?actions?\s+the\s+reporting\s+persons?\b/i,
  /\bmay\s+(?:acquire|purchase)\s+additional\s+(?:securities|shares)\b/i,
  /\bmay\s+(?:also\s+)?(?:engage\s+in|have)\s+(?:discussions|communications)\b/i,
  /\bmay\s+(?:also\s+)?enter\s+into\s+financial\s+instruments\b/i,
];

/** The few HTML entities a filing's text keeps after it is read. */
const ENTITIES: Record<string, string> = { amp: "&", quot: '"', apos: "'", rsquo: "’", lsquo: "‘", rdquo: "”", ldquo: "“", ndash: "–", mdash: "—", nbsp: " ", sect: "§" };
/** Windows quotation marks and dashes that reach the text as control characters. */
const CP1252: Record<string, string> = { "\u0091": "‘", "\u0092": "’", "\u0093": "“", "\u0094": "”", "\u0096": "–", "\u0097": "—" };
function decode(text: string): string {
  return text
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)))
    .replace(/&([a-z]+);/gi, (m, name) => ENTITIES[name.toLowerCase()] ?? m)
    .replace(/[\u0080-\u009f]/g, (c) => CP1252[c] ?? "");
}

/**
 * Text this long may have been cut by the reader of the filing (it keeps at
 * most 1,500 characters, ending at the last ". " after 900), so its last
 * "sentence" may be a fragment.
 */
const CUT_LENGTH = 900;

/** Words that end in a point without ending a sentence. */
const ABBREVIATION = /(?:\b(?:Mr|Mrs|Ms|Dr|Jr|Sr|St|No|Nos|Inc|Corp|Co|Ltd|LLC|L\.P|LP|U\.S|U\.K|S\.A|N\.V|P\.A|e\.g|i\.e|etc|vs|approx|Rev|Sec|Reg|Ex|Exh|Art|Para)|\b[A-Z])\.$/;

/** The text, split into sentences without breaking "Mr. Lim", "Thomas C. Chesterman", "$1.097" or "No. 4". */
export function splitSentences(text: string): string[] {
  const out: string[] = [];
  let start = 0;
  const re = /[.!?][”"’')\]]*\s+(?=[“"(]?[A-Z0-9])/g;
  for (let m = re.exec(text); m; m = re.exec(text)) {
    const end = m.index + m[0].trimEnd().length;
    const piece = text.slice(start, end);
    if (ABBREVIATION.test(piece.replace(/[”"’')\]]+$/, ""))) continue;
    out.push(piece.trim());
    start = m.index + m[0].length;
  }
  const rest = text.slice(start).trim();
  if (rest) out.push(rest);
  return out.filter(Boolean);
}

/** A sentence cut at a clause near `max` characters, ending in "…", for a first sentence that runs on. */
function clip(sentence: string, max: number): string {
  if (sentence.length <= max) return sentence;
  // Never inside brackets or quotation marks: a cut there leaves "(the “Board" hanging.
  let depth = 0;
  let clause = -1;
  let word = -1;
  for (let i = 0; i < Math.min(sentence.length, max); i++) {
    const c = sentence[i];
    if (c === "(" || c === "“") depth++;
    else if ((c === ")" || c === "”") && depth > 0) depth--;
    if (depth > 0) continue;
    if (c === " ") {
      word = i;
      if (/[,;:–—]/.test(sentence[i - 1] ?? "") || /^[–—] /.test(sentence.slice(i + 1, i + 3))) clause = i;
    }
  }
  const end = clause > max * 0.45 ? clause : word > 0 ? word : max;
  return `${sentence.slice(0, end).replace(/[\s,;:–—]+$/, "")}…`;
}

export interface PurposeQuote {
  /** The first sentence or two that say something, in the filer's own words. */
  quote: string;
  /** The whole Item 4 as stored, whitespace tidied. */
  full: string;
  /** True when the quote leaves something out, so "Read the full filing text" has more to show. */
  more: boolean;
}

/**
 * A 13D's Item 4 as a pull-quote: the first one or two sentences that say
 * what the filer means to do, with the legal frame taken off ("Item 4 of the
 * Original Schedule 13D is hereby amended and supplemented as follows:",
 * "incorporated herein by reference", headings, reserving every right).
 * Sentences are kept word for word, never summarised; a first sentence that
 * runs on is cut at a clause and ends in "…". When every sentence is legal
 * frame, the first one after the frame stands (some filings say nothing
 * more). Null when there is no text.
 */
export function purposeQuote(text: string | null | undefined, max = PURPOSE_QUOTE_MAX): PurposeQuote | null {
  // One space everywhere, and none inside quotation marks: “ Cooperation Agreement ” reads “Cooperation Agreement”.
  const full = decode(text ?? "").replace(/\s+/g, " ").replace(/“\s+/g, "“").replace(/\s+”/g, "”").replace(/\(\s+/g, "(").replace(/\s+\)/g, ")").trim();
  if (!full) return null;
  let body = full;
  for (let changed = true; changed; ) {
    changed = false;
    for (const frame of LEADING_FRAME) {
      const next = body.replace(frame, "");
      if (next !== body && next.length > 0) {
        body = next;
        changed = true;
      }
    }
  }
  const heading = LEADING_FRAME[LEADING_FRAME.length - 1];
  const sentences = splitSentences(body).map((s) => s.replace(heading, ""));
  // A text cut by the reader may end mid-sentence ("In addition, the Reporting Persons, as well as P.A."): never quote that.
  if (full.length >= CUT_LENGTH && sentences.length > 1) sentences.pop();
  const meaningful = sentences.filter((s) => s.length >= 25 && !BOILERPLATE.some((b) => b.test(s)));
  const pool = meaningful.length ? meaningful : sentences.filter((s) => !/incorporated\s+(?:herein\s+)?by\s+reference/i.test(s));
  let first = pool[0] ?? sentences[0];
  if (!first) return null;
  const next = sentences[sentences.indexOf(first) + 1];
  // "... regarding the following matters: Costs." is a list's lead-in with its first heading: the lead-in and the point after it.
  const lead = /^(.{40,}:)\s+[A-Z][\w-]*(?:\s+[A-Za-z&][\w-]*){0,3}\.$/.exec(first);
  if (lead && next) first = `${lead[1]} … ${next}`;
  let quote = clip(first, max);
  // A short first sentence takes the next one with it when the two still make a short quote.
  const second = pool[1];
  if (!lead && quote === first && second && first.length < max * 0.45 && first.length + 1 + second.length <= max && sentences.indexOf(second) === sentences.indexOf(first) + 1) {
    quote = `${first} ${second}`;
  }
  return { quote, full, more: quote.replace(/…$/, "").length < full.length - 2 };
}

/**
 * The company's 5% holders: each filer's latest filing (by filing day), with
 * those who fell below 5% left out. Largest stake first.
 */
export function currentHolders<T extends Pick<Stake, "filer_cik" | "filer_name" | "filed_date" | "percent_of_class" | "accession_number">>(rows: readonly T[]): T[] {
  const latest = new Map<string, T>();
  for (const r of [...rows].sort((a, b) => b.filed_date.localeCompare(a.filed_date) || b.accession_number.localeCompare(a.accession_number))) {
    const key = r.filer_cik ?? r.filer_name.trim().toLowerCase();
    if (!latest.has(key)) latest.set(key, r);
  }
  return [...latest.values()]
    .filter((r) => r.percent_of_class === null || r.percent_of_class >= STAKE_THRESHOLD)
    .sort((a, b) => (b.percent_of_class ?? 0) - (a.percent_of_class ?? 0) || b.filed_date.localeCompare(a.filed_date));
}
