/**
 * Schedule 13D and 13G (5% stakes), read from EDGAR.
 *
 * Whoever comes to own more than 5% of a class of a listed company's shares
 * files one: a 13D (within days; the filer may seek to influence the company,
 * and says why in Item 4, "Purpose of Transaction") or a 13G (the short form
 * for passive holders). Amendments (/A) report changes, including a fall
 * below 5%.
 *
 * Two formats:
 *   - Since December 2024 the cover pages are structured XML (form types
 *     "SCHEDULE 13D", "SCHEDULE 13D/A", "SCHEDULE 13G", "SCHEDULE 13G/A";
 *     namespaces http://www.sec.gov/edgar/schedule13D and .../schedule13g).
 *     Everything is read from the XML.
 *   - Before that ("SC 13D", "SC 13G", ...) the filing is an HTML or text
 *     document. The cover's labelled rows ("PERCENT OF CLASS REPRESENTED BY
 *     AMOUNT IN ROW (11)", "AGGREGATE AMOUNT BENEFICIALLY OWNED") and Item 4
 *     are found by their labels. What cannot be found is left empty and the
 *     filing is stored as "partial" or "unparsed", with its link: nothing is
 *     guessed.
 *
 * The SEC header of the full submission names the subject company and the
 * filer by CIK in every format.
 */

import { xmlText } from "./form13f.ts";

/** Bump when the parser changes what it stores; older rows are read again. */
export const STAKE_PARSER_VERSION = 1;

/** Form types in EDGAR's daily index, old and new. */
export const STAKE_FORMS = new Set([
  "SCHEDULE 13D", "SCHEDULE 13D/A", "SCHEDULE 13G", "SCHEDULE 13G/A",
  "SC 13D", "SC 13D/A", "SC 13G", "SC 13G/A",
]);

/** The longest purpose kept: an excerpt, ending at a sentence. */
export const PURPOSE_MAX = 1500;

export interface StakeIndexEntry {
  accession: string;
  form: string;
  filedDate: string;
  /** Every CIK the index lists the filing under (the subject company and the filers). */
  ciks: string[];
  /** A folder that holds it (any of the CIKs). */
  folderCik: string;
}

export interface StakeFilerRow {
  name: string;
  cik: string | null;
  percent: number | null;
  shares: number | null;
}

export interface StakeRecord {
  accession_number: string;
  form: string;
  schedule: "13D" | "13G";
  is_amendment: boolean;
  amendment_no: number | null;
  filer_cik: string | null;
  filer_name: string;
  filers: StakeFilerRow[];
  subject_cik: string;
  subject_name: string;
  cusip: string | null;
  class_title: string | null;
  percent_of_class: number | null;
  shares: number | null;
  event_date: string | null;
  filed_date: string;
  accepted_at: string | null;
  purpose: string | null;
  source_format: "xml" | "html" | "text";
  parse_status: "parsed" | "partial" | "unparsed";
  parse_note: string | null;
  filing_url: string;
  document_url: string | null;
  parser_version: number;
}

const pad10 = (cik: string | number) => String(cik).replace(/\D/g, "").padStart(10, "0");

/** 13D or 13G, and whether it is an amendment, from a form type. Null for anything else. */
export function scheduleOf(form: string): { schedule: "13D" | "13G"; amendment: boolean } | null {
  const f = form.trim().toUpperCase().replace(/\s+/g, " ");
  if (!STAKE_FORMS.has(f)) return null;
  return { schedule: f.includes("13D") ? "13D" : "13G", amendment: f.endsWith("/A") };
}

/**
 * The 13D and 13G filings in an EDGAR daily form index (form.YYYYMMDD.idx).
 * Each filing is listed once per party (the subject company and every
 * filer); they are folded into one entry with all the CIKs.
 */
export function parseStakeIndex(index: string): StakeIndexEntry[] {
  const byAccession = new Map<string, StakeIndexEntry>();
  for (const line of index.split(/\r?\n/)) {
    if (!/^(SC 13[DG]|SCHEDULE 13[DG])/.test(line)) continue;
    const form = /^(SCHEDULE 13[DG](?:\/A)?|SC 13[DG](?:\/A)?)\s/.exec(line)?.[1];
    const m = /\s(\d{1,10})\s+(\d{8})\s+edgar\/data\/(\d+)\/(\d{10}-\d{2}-\d{6})\.txt/.exec(line);
    if (!form || !m) continue;
    const [, cik, date, folder, accession] = m;
    const filedDate = `${date.slice(0, 4)}-${date.slice(4, 6)}-${date.slice(6, 8)}`;
    const entry = byAccession.get(accession) ?? { accession, form, filedDate, ciks: [], folderCik: pad10(folder) };
    const padded = pad10(cik);
    if (!entry.ciks.includes(padded)) entry.ciks.push(padded);
    byAccession.set(accession, entry);
  }
  return [...byAccession.values()];
}

/** https://www.sec.gov/Archives/edgar/data/<cik>/<accession without dashes>/<accession>-index.htm */
export function stakeFilingUrl(cik: string, accession: string): string {
  return `https://www.sec.gov/Archives/edgar/data/${Number(cik)}/${accession.replace(/-/g, "")}/${accession}-index.htm`;
}

function documentUrl(cik: string, accession: string, filename: string | null): string | null {
  return filename ? `https://www.sec.gov/Archives/edgar/data/${Number(cik)}/${accession.replace(/-/g, "")}/${filename}` : null;
}

// ---------------------------------------------------------------------------
// The SEC header

interface HeaderParty {
  cik: string;
  name: string;
}

export interface SubmissionHeader {
  form: string | null;
  filedDate: string | null;
  acceptedAt: string | null;
  subject: HeaderParty | null;
  filedBy: HeaderParty | null;
}

function party(block: string | undefined): HeaderParty | null {
  if (!block) return null;
  const name = /COMPANY CONFORMED NAME:\s*(.+)/.exec(block)?.[1]?.trim();
  const cik = /CENTRAL INDEX KEY:\s*(\d+)/.exec(block)?.[1];
  return name && cik ? { name, cik: pad10(cik) } : null;
}

/** The SGML header of a full submission: form, dates, subject company and filer. */
export function parseSubmissionHeader(text: string): SubmissionHeader {
  const header = /<SEC-HEADER>([\s\S]*?)<\/SEC-HEADER>/.exec(text)?.[1] ?? text.slice(0, 20_000);
  const filed = /FILED AS OF DATE:\s*(\d{8})/.exec(header)?.[1];
  const accepted = /<ACCEPTANCE-DATETIME>(\d{14})/.exec(text)?.[1];
  const subjectBlock = /SUBJECT COMPANY:([\s\S]*?)(?=\n(?:FILED BY|FILER|<\/SEC-HEADER>)|$)/.exec(header)?.[1];
  const filedByBlock = /FILED BY:([\s\S]*?)(?=\n(?:SUBJECT COMPANY|FILER)|$)/.exec(header)?.[1];
  return {
    form: /CONFORMED SUBMISSION TYPE:\s*(.+)/.exec(header)?.[1]?.trim() ?? null,
    filedDate: filed ? `${filed.slice(0, 4)}-${filed.slice(4, 6)}-${filed.slice(6, 8)}` : null,
    acceptedAt: accepted ? easternIso(accepted) : null,
    subject: party(subjectBlock),
    filedBy: party(filedByBlock),
  };
}

/** "20261117163006" (Eastern) as a UTC timestamp. */
function easternIso(stamp: string): string {
  const [y, mo, d, h, mi, s] = [stamp.slice(0, 4), stamp.slice(4, 6), stamp.slice(6, 8), stamp.slice(8, 10), stamp.slice(10, 12), stamp.slice(12, 14)].map(Number);
  const guess = Date.UTC(y, mo - 1, d, h, mi, s);
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit" })
      .formatToParts(new Date(guess))
      .map((p) => [p.type, p.value]),
  );
  const asEastern = Date.UTC(+parts.year, +parts.month - 1, +parts.day, +parts.hour, +parts.minute, +parts.second);
  return new Date(guess + (guess - asEastern)).toISOString();
}

// ---------------------------------------------------------------------------
// Documents

interface Doc {
  type: string;
  filename: string | null;
  body: string;
}

function documents(text: string): Doc[] {
  const out: Doc[] = [];
  for (const m of text.matchAll(/<DOCUMENT>([\s\S]*?)<\/DOCUMENT>/g)) {
    const raw = m[1];
    out.push({
      type: /<TYPE>([^\n<]+)/.exec(raw)?.[1]?.trim() ?? "",
      filename: /<FILENAME>([^\n<]+)/.exec(raw)?.[1]?.trim() ?? null,
      body: /<TEXT>([\s\S]*?)<\/TEXT>/.exec(raw)?.[1] ?? raw,
    });
  }
  return out;
}

// ---------------------------------------------------------------------------
// XML (since December 2024)

const stripNs = (xml: string) => xml.replace(/<(\/?)[A-Za-z0-9_-]+:/g, "<$1").replace(/\sxmlns(:\w+)?="[^"]*"/g, "");
const tagOf = (xml: string, name: string): string | null => new RegExp(`<${name}(?:\\s[^>]*)?>([\\s\\S]*?)</${name}>`, "i").exec(xml)?.[1] ?? null;
const tagsOf = (xml: string, name: string): string[] => [...xml.matchAll(new RegExp(`<${name}(?:\\s[^>]*)?>([\\s\\S]*?)</${name}>`, "gi"))].map((m) => m[1]);
const num = (raw: string | null | undefined): number | null => {
  const t = xmlText(raw).replace(/[,$\s]/g, "");
  if (!t) return null;
  const n = Number(t);
  return Number.isFinite(n) ? n : null;
};
/** "11/13/2026" or "2026-11-13" → "2026-11-13". */
function usDay(raw: string | null | undefined): string | null {
  const t = xmlText(raw);
  let m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(t);
  if (m) return `${m[3]}-${m[1].padStart(2, "0")}-${m[2].padStart(2, "0")}`;
  m = /^(\d{4})-(\d{2})-(\d{2})/.exec(t);
  return m ? `${m[1]}-${m[2]}-${m[3]}` : null;
}

/** A percent that can be one: 0 to 100. */
const pct = (n: number | null) => (n !== null && n >= 0 && n <= 100 ? n : null);

interface XmlCover {
  issuerCik: string | null;
  issuerName: string | null;
  cusip: string | null;
  classTitle: string | null;
  eventDate: string | null;
  amendmentNo: number | null;
  filerCik: string | null;
  filers: StakeFilerRow[];
  purpose: string | null;
}

export function parseScheduleXml(xmlRaw: string): XmlCover {
  const xml = stripNs(xmlRaw);
  const cover = tagOf(xml, "coverPageHeader") ?? "";
  const issuer = tagOf(cover, "issuerInfo") ?? "";
  const cusip = xmlText(tagOf(issuer, "issuerCusipNumber"));
  // 13D: reportingPersonInfo; 13G: coverPageHeaderReportingPersonDetails.
  const d = tagsOf(xml, "reportingPersonInfo").map((p) => ({
    name: xmlText(tagOf(p, "reportingPersonName")),
    cik: xmlText(tagOf(p, "reportingPersonCIK")) || null,
    percent: pct(num(tagOf(p, "percentOfClass"))),
    shares: num(tagOf(p, "aggregateAmountOwned")),
  }));
  const g = tagsOf(xml, "coverPageHeaderReportingPersonDetails").map((p) => ({
    name: xmlText(tagOf(p, "reportingPersonName")),
    cik: xmlText(tagOf(p, "reportingPersonCIK")) || null,
    percent: pct(num(tagOf(p, "classPercent"))),
    shares: num(tagOf(p, "reportingPersonBeneficiallyOwnedAggregateNumberOfShares")),
  }));
  const filers = [...d, ...g].filter((f) => f.name).map((f) => ({ ...f, cik: f.cik && /^\d+$/.test(f.cik) ? pad10(f.cik) : null }));
  const purpose = xmlText(tagOf(xml, "transactionPurpose"));
  const amendment = num(tagOf(cover, "amendmentNo"));
  return {
    issuerCik: (() => {
      const c = xmlText(tagOf(issuer, "issuerCIK") ?? tagOf(issuer, "issuerCik"));
      return /^\d+$/.test(c) ? pad10(c) : null;
    })(),
    issuerName: xmlText(tagOf(issuer, "issuerName")) || null,
    // A CUSIP of zeros is a placeholder (several classes on one cover).
    cusip: cusip && !/^0+$/.test(cusip) ? cusip : null,
    classTitle: xmlText(tagOf(cover, "securitiesClassTitle")) || null,
    eventDate: usDay(tagOf(cover, "dateOfEvent") ?? tagOf(cover, "eventDateRequiresFilingThisStatement")),
    amendmentNo: amendment !== null && Number.isInteger(amendment) ? amendment : null,
    filerCik: (() => {
      const c = xmlText(tagOf(tagOf(xml, "filerCredentials") ?? "", "cik"));
      return /^\d+$/.test(c) ? pad10(c) : null;
    })(),
    filers,
    purpose: purpose ? excerpt(purpose) : null,
  };
}

// ---------------------------------------------------------------------------
// HTML / text (before December 2024)

/** An HTML or text document as plain lines of text. */
export function plainText(body: string): string {
  return body
    .replace(/<(script|style)[\s\S]*?<\/\1>/gi, " ")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/(p|div|tr|li|h\d|table)>/gi, "\n")
    .replace(/<\/t[dh]>/gi, " | ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;|&#160;|&#xa0;/gi, " ")
    .replace(/&(#x?[0-9a-fA-F]+|[a-z]+);/g, (w) => xmlText(w) || " ")
    .replace(/[  -​]/g, " ")
    .replace(/[ \t|]+\n/g, "\n")
    .replace(/[ \t]+/g, " ")
    .replace(/\n\s*\n+/g, "\n");
}

const MONTHS = ["january", "february", "march", "april", "may", "june", "july", "august", "september", "october", "november", "december"];

/** "November 13, 2024", "Nov. 13, 2024", "11/13/2024" → "2024-11-13". */
export function textDay(raw: string): string | null {
  const m = /\b([A-Za-z]{3,9})\.?\s+(\d{1,2}),?\s+(\d{4})\b/.exec(raw);
  if (m) {
    const i = MONTHS.findIndex((name) => name.startsWith(m[1].toLowerCase().slice(0, 3)));
    if (i >= 0) return `${m[3]}-${String(i + 1).padStart(2, "0")}-${m[2].padStart(2, "0")}`;
  }
  const n = /\b(\d{1,2})\/(\d{1,2})\/(\d{4})\b/.exec(raw);
  return n ? `${n[3]}-${n[1].padStart(2, "0")}-${n[2].padStart(2, "0")}` : null;
}

interface TextCover {
  percent: number | null;
  shares: number | null;
  eventDate: string | null;
  purpose: string | null;
}

/** Reads the labelled rows of the old cover pages and Item 4. */
export function parseScheduleText(text: string, schedule: "13D" | "13G"): TextCover {
  const flat = text.replace(/\s+/g, " ");
  // The largest percent any cover page gives: a group's shared stake is on every member's page.
  const percents: number[] = [];
  for (const m of flat.matchAll(/PERCENT\s+OF\s+CLASS\s+REPRESENTED\s+BY\s+AMOUNT\s+IN\s+ROW\s*\(?\s*(?:9|11)\s*\)?[^%]{0,80}?(\d{1,3}(?:\.\d+)?)\s*%/gi)) {
    const p = pct(Number(m[1]));
    if (p !== null) percents.push(p);
  }
  if (percents.length === 0) {
    // Item 4 of a 13G: "(b) Percent of Class: 4.31", with or without the sign.
    for (const m of flat.matchAll(/Percent\s+of\s+[Cc]lass(?!\s+[Rr]epresented)\s*:?\s*(\d{1,3}(?:\.\d+)?)\s*%?/g)) {
      const p = pct(Number(m[1]));
      if (p !== null) percents.push(p);
    }
  }
  const shares: number[] = [];
  for (const m of flat.matchAll(/AGGREGATE\s+AMOUNT\s+BENEFICIALLY\s+OWNED\s+BY\s+EACH\s+REPORTING\s+PERSON:?\s*\|?\s*([\d,]+(?:\.\d+)?)/gi)) {
    const n = Number(m[1].replace(/,/g, ""));
    if (Number.isFinite(n)) shares.push(n);
  }
  // The event date is written just above "(Date of Event Which Requires Filing of this Statement)".
  let eventDate: string | null = null;
  const label = /\(\s*Date\s+of\s+Event\s+Which\s+Requires\s+Filing/i.exec(flat);
  if (label) {
    const before = flat.slice(Math.max(0, label.index - 120), label.index);
    const dates = [...before.matchAll(/([A-Za-z]{3,9}\.?\s+\d{1,2},?\s+\d{4}|\d{1,2}\/\d{1,2}\/\d{4})/g)];
    if (dates.length) eventDate = textDay(dates[dates.length - 1][1]);
  }
  let purpose: string | null = null;
  if (schedule === "13D") {
    const item4 = /Item\s*4\.?\s*[-–—:]?\s*Purpose\s+of\s+(?:the\s+)?Transaction\.?\s*([\s\S]*?)(?=Item\s*5\.?\s*[-–—:]?\s*Interest\s+in|$)/i.exec(flat);
    const body = item4?.[1]?.trim();
    if (body && body.length > 20) purpose = excerpt(body);
  }
  return {
    percent: percents.length ? Math.max(...percents) : null,
    shares: shares.length ? Math.max(...shares) : null,
    eventDate,
    purpose,
  };
}

/** At most PURPOSE_MAX characters, ending at a sentence when one ends near the cut. */
export function excerpt(text: string, max = PURPOSE_MAX): string {
  const clean = text.replace(/\s+/g, " ").trim();
  if (clean.length <= max) return clean;
  const cut = clean.slice(0, max);
  const end = cut.lastIndexOf(". ");
  return end > max * 0.6 ? cut.slice(0, end + 1) : `${cut.replace(/\s+\S*$/, "")}…`;
}

// ---------------------------------------------------------------------------
// Names

const FIRM_WORD = /\b(llc|l\.l\.c|lp|l\.p|llp|inc|corp|corporation|co|company|ltd|limited|plc|sa|ag|nv|bv|gmbh|trust|trustee|fund|funds|capital|partners|partnership|holdings?|group|management|investments?|advisors?|advisers?|ventures?|foundation|bank|associates|equity|securities|financial|master|offshore|global|international|family|estate|series|u\/i|dated)\b/i;
const words = (name: string) => name.toLowerCase().replace(/[^a-z0-9 ]/g, " ").split(/\s+/).filter(Boolean);

/**
 * A person's name on the cover page is usually typed as people write it
 * ("Kevin Tang", "Warren E. Buffett"), but some filers copy EDGAR's own
 * record, which is surname first ("LeBeau Justin Michael"). When the cover's
 * name is word for word EDGAR's conformed name for the filer, it is returned
 * in capitals, as EDGAR writes such names, so the app turns it round the way
 * it does every SEC-order name. Null: keep the cover's name as it is.
 */
export function personInSecOrder(name: string | null | undefined, header: SubmissionHeader): string | null {
  if (!name || !header.filedBy || FIRM_WORD.test(name)) return null;
  const a = words(name);
  const b = words(header.filedBy.name);
  if (a.length < 2 || a.length !== b.length || a.some((w, i) => w !== b[i])) return null;
  return name.toUpperCase();
}

// ---------------------------------------------------------------------------
// One filing

/**
 * One filing from its full submission text. Null when it is not a 13D or 13G
 * or names no subject company (nothing to link it to). A filing whose figures
 * cannot be read is still returned, as "partial" or "unparsed", so it is
 * stored with its link.
 */
export function parseStakeSubmission(text: string, entry: Pick<StakeIndexEntry, "accession" | "form" | "filedDate" | "folderCik">): StakeRecord | null {
  const header = parseSubmissionHeader(text);
  const form = (header.form ?? entry.form).toUpperCase().replace(/\s+/g, " ");
  const kind = scheduleOf(form) ?? scheduleOf(entry.form);
  if (!kind) return null;
  const docs = documents(text);
  const xmlDoc = docs.find((d) => /<edgarSubmission[\s>]/.test(d.body) && /schedule13[dg]/i.test(d.body));
  const filingUrl = stakeFilingUrl(header.subject?.cik ?? entry.folderCik, entry.accession);
  const base = {
    accession_number: entry.accession,
    form,
    schedule: kind.schedule,
    is_amendment: kind.amendment,
    filed_date: header.filedDate ?? entry.filedDate,
    accepted_at: header.acceptedAt,
    filing_url: filingUrl,
    parser_version: STAKE_PARSER_VERSION,
  };

  if (xmlDoc) {
    const x = parseScheduleXml(xmlDoc.body.replace(/^[\s\S]*?(<\?xml|<edgarSubmission)/, "$1").replace(/<\/XML>[\s\S]*$/i, ""));
    const subjectCik = x.issuerCik ?? header.subject?.cik ?? null;
    if (!subjectCik) return null;
    // The XML's own filer is often the filing agent: the filer is the reporting person who sent it, else the first one.
    const sender = x.filerCik ?? header.filedBy?.cik ?? null;
    const lead = x.filers.find((f) => f.cik && f.cik === sender) ?? x.filers.find((f) => f.cik && f.cik === header.filedBy?.cik) ?? x.filers[0] ?? null;
    const filerCik = lead?.cik ?? header.filedBy?.cik ?? null;
    const filerNameAsFiled = personInSecOrder(lead?.name, header) ?? lead?.name ?? null;
    const percents = x.filers.map((f) => f.percent).filter((p): p is number => p !== null);
    const shares = x.filers.map((f) => f.shares).filter((s): s is number => s !== null);
    const percent = percents.length ? Math.max(...percents) : null;
    const missing = [percent === null ? "percent of class" : null, x.eventDate === null ? "event date" : null].filter(Boolean);
    return {
      ...base,
      amendment_no: x.amendmentNo,
      filer_cik: filerCik,
      filer_name: filerNameAsFiled || header.filedBy?.name || "Unknown filer",
      filers: x.filers,
      subject_cik: subjectCik,
      subject_name: x.issuerName ?? header.subject?.name ?? "",
      cusip: x.cusip,
      class_title: x.classTitle,
      percent_of_class: percent,
      shares: shares.length ? Math.max(...shares) : null,
      event_date: x.eventDate,
      purpose: kind.schedule === "13D" ? x.purpose : null,
      source_format: "xml",
      parse_status: missing.length === 0 ? "parsed" : percent === null && x.filers.length === 0 ? "unparsed" : "partial",
      parse_note: missing.length ? `not found in the XML: ${missing.join(", ")}` : null,
      document_url: documentUrl(header.subject?.cik ?? entry.folderCik, entry.accession, xmlDoc.filename),
    };
  }

  // Before December 2024: the first document of the schedule's own type, as text.
  const subject = header.subject;
  if (!subject) return null;
  const main = docs.find((d) => scheduleOf(d.type)) ?? docs[0];
  if (!main) {
    return { ...base, ...emptyText(header, subject), source_format: "text", parse_status: "unparsed", parse_note: "no document in the submission", document_url: null };
  }
  const isHtml = /<(html|body|table|p|div)[\s>]/i.test(main.body);
  const t = parseScheduleText(plainText(main.body), kind.schedule);
  const found = [t.percent, t.eventDate].filter((v) => v !== null).length;
  // An amendment restates only what changed: no Item 4 is not something missing.
  const missing = [t.percent === null ? "percent of class" : null, t.eventDate === null ? "event date" : null, kind.schedule === "13D" && !kind.amendment && t.purpose === null ? "Item 4" : null].filter(Boolean);
  return {
    ...base,
    ...emptyText(header, subject),
    percent_of_class: t.percent,
    shares: t.shares,
    event_date: t.eventDate,
    purpose: t.purpose,
    source_format: isHtml ? "html" : "text",
    parse_status: found === 0 && !t.purpose ? "unparsed" : missing.length ? "partial" : "parsed",
    parse_note: missing.length ? `not found in the document: ${missing.join(", ")}` : null,
    document_url: documentUrl(subject.cik, entry.accession, main.filename),
  };
}

function emptyText(header: SubmissionHeader, subject: HeaderParty) {
  return {
    amendment_no: null,
    filer_cik: header.filedBy?.cik ?? null,
    filer_name: header.filedBy?.name ?? "Unknown filer",
    filers: header.filedBy ? [{ name: header.filedBy.name, cik: header.filedBy.cik, percent: null, shares: null }] : [],
    subject_cik: subject.cik,
    subject_name: subject.name,
    cusip: null,
    class_title: null,
    percent_of_class: null as number | null,
    shares: null as number | null,
    event_date: null as string | null,
    purpose: null as string | null,
  };
}
