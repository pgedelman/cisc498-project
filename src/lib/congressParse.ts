/**
 * Reads the House of Representatives' public stock-trade disclosures
 * (Periodic Transaction Reports) into rows.
 *
 * Two inputs, both published by the Clerk of the House:
 *   - the yearly index (`<year>FD.txt` inside `<year>FD.zip`): one line per
 *     filing with the member's name, state and district, filing type and
 *     document number. Type "P" is a Periodic Transaction Report.
 *   - a report's PDF, turned into text with `pdftotext -layout` (poppler).
 *     Reports filed electronically carry a text layer; reports filed on paper
 *     are scanned images with none, and are recorded as unparsed, never guessed.
 *
 * This file is pure and imports nothing, so the sync script (plain Node) and
 * the tests read the same code. Amounts are the legal ranges as filed
 * ("$15,001 - $50,000"): a minimum and a maximum, never a point value.
 */

export const CONGRESS_PARSER_VERSION = 1;

// ---------------------------------------------------------------------------
// The yearly index

export interface HouseIndexEntry {
  docId: string;
  prefix: string;
  first: string;
  last: string;
  suffix: string;
  /** "P" periodic transaction report, "A" annual, "C" candidate, ... as published. */
  filingType: string;
  /** "PA11"; "AK00" for an at-large seat. */
  stateDistrict: string;
  state: string;
  district: string;
  year: number;
  /** YYYY-MM-DD, or null when the index's date cannot be read. */
  filingDate: string | null;
  /** Numbers the Clerk gives to paper filings, which are scanned images. */
  paper: boolean;
}

/** "4/15/2026" or "04/15/2026" → "2026-04-15"; null for anything that is not a real day. */
export function isoFromUsDate(text: string): string | null {
  const m = /^\s*(\d{1,2})\/(\d{1,2})\/(\d{4})\s*$/.exec(text);
  if (!m) return null;
  const month = Number(m[1]);
  const day = Number(m[2]);
  const year = Number(m[3]);
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;
  const date = new Date(Date.UTC(year, month - 1, day));
  if (date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) return null;
  return `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

/** Electronic filings are numbered 2xxxxxxx; paper ones get other, shorter numbers. */
export function isPaperDocId(docId: string): boolean {
  return !/^2\d{7}$/.test(docId);
}

/** The tab-separated index. Lines that are not filings (the heading, blanks, broken rows) are skipped. */
export function parseHouseIndex(tsv: string): HouseIndexEntry[] {
  const out: HouseIndexEntry[] = [];
  for (const raw of tsv.replace(/^\uFEFF/, "").split(/\r?\n/)) {
    if (!raw.trim()) continue;
    const cols = raw.split("\t").map((c) => c.trim());
    if (cols.length < 9) continue;
    const [prefix, last, first, suffix, filingType, stateDistrict, year, filingDate, docId] = cols;
    if (!/^\d+$/.test(docId) || !/^\d{4}$/.test(year)) continue;
    const sd = stateDistrict.toUpperCase();
    out.push({
      docId,
      prefix,
      first,
      last,
      suffix,
      filingType: filingType.toUpperCase(),
      stateDistrict: sd,
      state: sd.slice(0, 2),
      district: sd.slice(2),
      year: Number(year),
      filingDate: isoFromUsDate(filingDate),
      paper: isPaperDocId(docId),
    });
  }
  return out;
}

/** Only the periodic transaction reports, newest first. */
export function periodicReports(entries: HouseIndexEntry[]): HouseIndexEntry[] {
  return entries
    .filter((e) => e.filingType === "P")
    .sort((a, b) => (b.filingDate ?? "").localeCompare(a.filingDate ?? "") || b.docId.localeCompare(a.docId));
}

/** Where the Clerk serves a report's PDF. */
export function housePtrUrl(year: number, docId: string): string {
  return `https://disclosures-clerk.house.gov/public_disc/ptr-pdfs/${year}/${docId}.pdf`;
}

/**
 * A stable key for the person behind an index line, for when the official
 * member list has no match (a former member, a candidate): chamber, state
 * and the name without punctuation. District is left out because it changes
 * with redistricting.
 */
export function memberKey(entry: Pick<HouseIndexEntry, "first" | "last" | "state">, chamber = "house"): string {
  const clean = (s: string) =>
    s
      .normalize("NFKD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLowerCase()
      .replace(/[^a-z ]/g, "")
      .trim();
  // The first given name only: "William P." and "William" are the same person.
  const first = clean(entry.first).split(/\s+/)[0] ?? "";
  return `${chamber}:${entry.state.toLowerCase()}:${clean(entry.last).replace(/\s+/g, "-")}:${first}`;
}

// ---------------------------------------------------------------------------
// One report

export type PtrOwner = "self" | "spouse" | "joint" | "dependent";
export type PtrAction = "purchase" | "sale" | "exchange";
/** What kind of thing was traded. Only "stock" counts as a stock trade in the app. */
export type AssetClass = "stock" | "option" | "bond" | "fund" | "crypto" | "other";

export interface PtrTransaction {
  /** 1-based position in the report; with the document number it names the row. */
  rowNo: number;
  owner: PtrOwner;
  /** The asset as written, on one line, without the ticker's type code. */
  asset: string;
  /** The exchange symbol in parentheses, when the filer gave one. */
  ticker: string | null;
  /** The House's two-letter asset code ("ST", "OP", "GS"), when present. */
  assetType: string | null;
  assetClass: AssetClass;
  action: PtrAction;
  /** A sale of part of the holding ("S (partial)"). */
  partial: boolean;
  /** YYYY-MM-DD. */
  transactionDate: string;
  /** The day the filer says they learned of the trade. */
  notificationDate: string;
  /** The range as filed. `amountMax` is null for an open-ended range ("Over $50,000,000"). */
  amountMin: number;
  amountMax: number | null;
  /** True when the row says it corrects an earlier report ("Filing Status: Amended"). */
  amended: boolean;
  /** The Clerk's number for the row being corrected, printed only on an amending row. */
  amendsId: string | null;
  description: string | null;
  subholdingOf: string | null;
  /**
   * Things about this row a reader should know: "exact-amount" (the filer
   * wrote a dollar figure, not a range), "unusual-range" (not one of the
   * legal ranges), "traded-after-notified" and "unlikely-date" (a date that
   * looks mistyped; it is kept as filed).
   */
  flags: string[];
}

export type PtrFailure =
  /** No text layer: a paper filing that was scanned. */
  | "scanned"
  /** Text, but not a Periodic Transaction Report this parser knows. */
  | "unrecognized"
  /** A report whose table could not be read reliably. */
  | "table";

export interface ParsedPtr {
  /** From the page ("Filing ID #20019182"), when present. */
  docId: string | null;
  /** The filer as written, without "Hon.". */
  name: string | null;
  status: string | null;
  stateDistrict: string | null;
  transactions: PtrTransaction[];
  /** Null when the report was read. */
  failure: PtrFailure | null;
  /** One plain sentence on why, for the sync log and the database. */
  failureDetail: string | null;
}

/** The ranges the law defines, by their lower bound. */
const LEGAL_RANGES: Record<number, number | null> = {
  1: 1000,
  1001: 15000,
  15001: 50000,
  50001: 100000,
  100001: 250000,
  250001: 500000,
  500001: 1000000,
  1000001: 5000000,
  5000001: 25000000,
  25000001: 50000000,
};

const money = (text: string) => Number(text.replace(/[$,\s]/g, ""));

/**
 * The amount column as written → the range it names.
 *   "$1,001 - $15,000"            → 1001 to 15000
 *   "Over $50,000,000"            → 50000001 and up (no maximum)
 *   "Spouse/DC Over $1,000,000"   → 1000001 and up
 *   "$318.74"                     → exactly that: a few filers write the dollar figure itself
 * Null for anything else, including a range cut off before its upper end.
 */
export function parseAmountRange(text: string): { min: number; max: number | null; exact: boolean } | null {
  const t = text.replace(/\s+/g, " ").trim();
  const over = /^(?:Spouse\/DC )?Over \$([\d,]+)$/i.exec(t);
  if (over) return { min: money(over[1]) + 1, max: null, exact: false };
  const range = /^\$([\d,]+)\s*-\s*\$([\d,]+)$/.exec(t);
  if (range) {
    const min = money(range[1]);
    const max = money(range[2]);
    return max >= min ? { min, max, exact: false } : null;
  }
  const exact = /^\$([\d,]+(?:\.\d{1,2})?)$/.exec(t);
  if (exact) {
    const value = money(exact[1]);
    return { min: value, max: value, exact: true };
  }
  return null;
}

/** An amount cell that carries on to the next line: "$50,001 -" or "Spouse/DC Over". */
const amountUnfinished = (text: string) => /(-|Over)\s*$/i.test(text.trim());

/** True when the range is one the disclosure law defines. */
export function isLegalRange(min: number, max: number | null): boolean {
  if (max === null) return min === 50000001 || min === 1000001;
  return LEGAL_RANGES[min] === max;
}

const ASSET_CLASS: Record<string, AssetClass> = {
  ST: "stock",
  RE: "stock",
  OP: "option",
  GS: "bond",
  CS: "bond",
  AB: "bond",
  MF: "fund",
  EF: "fund",
  HE: "fund",
  HN: "fund",
  CT: "crypto",
};

export function assetClass(code: string | null): AssetClass {
  return code ? (ASSET_CLASS[code] ?? "other") : "other";
}

/**
 * The symbol and type code out of an asset as written:
 * "Fulton Financial Corporation - Common Stock (FULT) [ST]" →
 * { asset: "Fulton Financial Corporation - Common Stock", ticker: "FULT", assetType: "ST" }.
 * The symbol is the last parenthesis that looks like one; class shares keep
 * their dot ("BRK.B", also written "BRK/B" or "BRK-B").
 */
export function splitAsset(written: string): { asset: string; ticker: string | null; assetType: string | null } {
  let text = written.replace(/\s+/g, " ").trim();
  let assetType: string | null = null;
  const code = /\[([A-Z0-9]{2})\]/.exec(text);
  if (code) {
    assetType = code[1];
    text = (text.slice(0, code.index) + text.slice(code.index + code[0].length)).replace(/\s+/g, " ").trim();
  }
  let ticker: string | null = null;
  const symbols = [...text.matchAll(/\(([A-Z][A-Z0-9]{0,5}(?:[./-][A-Z]{1,2})?)\)/g)];
  const last = symbols[symbols.length - 1];
  if (last && last.index !== undefined) {
    ticker = last[1].replace(/[/-]/, ".");
    text = (text.slice(0, last.index) + text.slice(last.index + last[0].length)).replace(/\s+/g, " ").trim();
  }
  return { asset: text.replace(/\s+([,.;])/g, "$1"), ticker, assetType };
}

const OWNER: Record<string, PtrOwner> = { SP: "spouse", JT: "joint", DC: "dependent" };
const ACTION: Record<string, PtrAction> = { P: "purchase", S: "sale", E: "exchange" };

// A row's first line: [id] [owner] asset… type [(partial)] traded notified amount…
// The id is only printed on a row that amends an earlier report.
const ROW =
  /^(\s*)(?:(\d{6,12})\s+)?(?:(SP|JT|DC)\s+)?(.*?)\s+(P|S|E)(\s+\(partial\))?\s+(\d{1,2}\/\d{1,2}\/\d{4})\s+(\d{1,2}\/\d{1,2}\/\d{4})\s+((?:Spouse\/DC\s+)?Over(?:\s+\$[\d,]+)?|\$[\d,]+(?:\.\d{1,2})?(?:\s*-(?:\s*\$[\d,]+)?)?)\s*(.*)$/;
// The small-caps labels under a row lose their lower-case letters in the text layer:
// "Filing Status" → "F S", "Subholding Of" → "S O", "Description" → "D", "Location" → "L", "Comments" → "C".
const LABEL = /^\s*(F\s+S|S\s+O|D|L|C)\s*:\s*(.*)$/;
const TABLE_HEAD = /^\s*(ID\s+Owner\s+Asset\b|Type\s+Date\s+Gain|\$200\??\s*$)/;
const TABLE_END = /^\s*\*\s*For the complete list of asset type abbreviations/i;

interface Draft {
  amendsId: string | null;
  owner: PtrOwner;
  assetLines: string[];
  action: PtrAction;
  partial: boolean;
  traded: string;
  notified: string;
  /** The amount cell as written, joined across lines. */
  amount: string;
  labels: { key: string; text: string }[];
  /** Still reading the asset and amount; false once a label line has been seen. */
  open: boolean;
}

/**
 * A report's text (from `pdftotext -layout`) → its rows. It never guesses: a
 * page with no text is "scanned", and a table whose rows do not add up
 * (a line with dates that does not parse, a range left unfinished) is
 * reported as a failure with the reason, not half-read.
 */
export function parsePtrText(text: string): ParsedPtr {
  const base: ParsedPtr = { docId: null, name: null, status: null, stateDistrict: null, transactions: [], failure: null, failureDetail: null };
  const fail = (failure: PtrFailure, failureDetail: string): ParsedPtr => ({ ...base, transactions: [], failure, failureDetail });

  const letters = (text.match(/[A-Za-z0-9]/g) ?? []).length;
  if (letters < 40) return fail("scanned", "The PDF has no text layer: a paper filing that was scanned.");

  base.docId = /Filing ID #(\d+)/.exec(text)?.[1] ?? null;
  const name = /^\s*Name:\s+(.+?)\s*$/m.exec(text)?.[1] ?? null;
  base.name = name ? name.replace(/^(Hon\.|Mr\.|Mrs\.|Ms\.|Dr\.)\s+/i, "").replace(/\s+/g, " ") : null;
  base.status = /^\s*Status:\s+(.+?)\s*$/m.exec(text)?.[1] ?? null;
  base.stateDistrict = /^\s*State\/District:\s*([A-Z]{2}\d{2})\s*$/m.exec(text)?.[1] ?? null;

  const lines = text.split(/\r?\n/);
  const start = lines.findIndex((l) => TABLE_HEAD.test(l) && /Owner\s+Asset/.test(l));
  if (!base.docId || start < 0) return fail("unrecognized", "Not a Periodic Transaction Report in the electronic format.");

  const drafts: Draft[] = [];
  /** Asset text that came before a row's data line (a name long enough to start a line early). */
  let pending: string[] = [];
  let current: Draft | null = null;

  for (let i = start; i < lines.length; i++) {
    const line = lines[i].replace(/\f/g, "").replace(/\s+$/, "");
    if (TABLE_END.test(line)) break;
    if (!line.trim()) {
      if (current && !current.open) current = null;
      // Only text directly above a row belongs to it; anything before a gap does not.
      pending = [];
      continue;
    }
    if (TABLE_HEAD.test(line)) continue;

    const row = ROW.exec(line);
    if (row) {
      current = {
        amendsId: row[2] ?? null,
        owner: row[3] ? OWNER[row[3]] : "self",
        assetLines: [...pending, row[4]],
        action: ACTION[row[5]],
        partial: !!row[6],
        traded: row[7],
        notified: row[8],
        amount: row[9],
        labels: [],
        open: true,
      };
      pending = [];
      drafts.push(current);
      continue;
    }

    // A line with two dates that did not read as a row: stop rather than drop a trade silently.
    if (/\d{1,2}\/\d{1,2}\/\d{4}\s+\d{1,2}\/\d{1,2}\/\d{4}/.test(line)) {
      return fail("table", `A line with two dates could not be read as a trade: "${line.trim().slice(0, 120)}".`);
    }

    const label = LABEL.exec(line);
    if (label) {
      if (!current) continue;
      current.open = false;
      current.labels.push({ key: label[1].replace(/\s+/g, ""), text: label[2].trim() });
      continue;
    }

    if (current?.open) {
      // Under the first line: the rest of the asset's name on the left, the rest of the range on the right.
      let rest = line;
      const tail = /\s{2,}(\$[\d,]+)\s*$/.exec(rest) ?? /^\s*(\$[\d,]+)\s*$/.exec(rest);
      if (tail && amountUnfinished(current.amount)) {
        current.amount = `${current.amount} ${tail[1]}`;
        rest = rest.slice(0, tail.index);
      }
      if (/^\s*\(partial\)\s*$/.test(rest)) {
        current.partial = true;
        rest = "";
      }
      if (rest.trim()) current.assetLines.push(rest.trim());
    } else if (current && current.labels.length > 0) {
      // A description or comment that runs on to another line.
      const lastLabel = current.labels[current.labels.length - 1];
      lastLabel.text = `${lastLabel.text} ${line.trim()}`.trim();
    } else {
      pending.push(line.trim());
    }
  }

  if (drafts.length === 0) return fail("table", "The report's table has no rows this parser can read.");

  const transactions: PtrTransaction[] = [];
  for (const [index, d] of drafts.entries()) {
    const n = index + 1;
    const traded = isoFromUsDate(d.traded);
    const notified = isoFromUsDate(d.notified);
    if (!traded || !notified) return fail("table", `Row ${n}: a date is not a real day ("${d.traded}", "${d.notified}").`);
    const range = parseAmountRange(d.amount);
    if (!range) return fail("table", `Row ${n}: the amount "${d.amount.trim()}" is not a range.`);
    const { asset, ticker, assetType } = splitAsset(d.assetLines.join(" "));
    if (!asset) return fail("table", `Row ${n}: no asset name.`);
    const labelText = (key: string) => {
      const found = d.labels.filter((l) => l.key === key).map((l) => l.text).filter(Boolean).join(" ");
      return found ? found.replace(/\s+/g, " ") : null;
    };
    const flags: string[] = [];
    if (range.exact) flags.push("exact-amount");
    else if (!isLegalRange(range.min, range.max)) flags.push("unusual-range");
    if (traded > notified) flags.push("traded-after-notified");
    const year = Number(traded.slice(0, 4));
    if (year < 2012 || year > 2100) flags.push("unlikely-date");
    transactions.push({
      rowNo: n,
      owner: d.owner,
      asset,
      ticker,
      assetType,
      assetClass: assetClass(assetType),
      action: d.action,
      partial: d.partial,
      transactionDate: traded,
      notificationDate: notified,
      amountMin: range.min,
      amountMax: range.max,
      amended: /amend/i.test(labelText("FS") ?? "") || d.amendsId !== null,
      amendsId: d.amendsId,
      description: labelText("D"),
      subholdingOf: labelText("SO"),
      flags,
    });
  }
  return { ...base, transactions };
}

/**
 * What makes two rows the same trade when a later report corrects an earlier
 * one: who (the caller adds the member), whose account, what, which way and
 * on which day. The amount is left out, because it is often what an
 * amendment corrects.
 */
export function tradeKey(t: Pick<PtrTransaction, "owner" | "ticker" | "asset" | "action" | "transactionDate">): string {
  const what = t.ticker ?? t.asset.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
  return [t.owner, what, t.action, t.transactionDate].join("|");
}

// ---------------------------------------------------------------------------
// The Clerk's member list (party and the official spelling of the name)

export interface HouseMember {
  bioguideId: string;
  stateDistrict: string;
  first: string;
  last: string;
  officialName: string;
  /** "D", "R" or "I" as published. */
  party: string;
}

const xmlText = (block: string, tag: string) => {
  const m = new RegExp(`<${tag}(?:\\s[^>]*)?>([^<]*)</${tag}>`).exec(block);
  return m ? m[1].replace(/&amp;/g, "&").replace(/&apos;/g, "'").replace(/&quot;/g, '"').trim() : "";
};

/** The Clerk's `MemberData.xml`. Vacant seats (no bioguide number) are skipped. */
export function parseHouseMembers(xml: string): HouseMember[] {
  const out: HouseMember[] = [];
  for (const m of xml.matchAll(/<member>([\s\S]*?)<\/member>/g)) {
    const block = m[1];
    const bioguideId = xmlText(block, "bioguideID");
    const stateDistrict = xmlText(block, "statedistrict").toUpperCase();
    if (!bioguideId || !stateDistrict) continue;
    out.push({
      bioguideId,
      stateDistrict,
      first: xmlText(block, "firstname"),
      last: xmlText(block, "lastname"),
      officialName: xmlText(block, "official-name") || `${xmlText(block, "firstname")} ${xmlText(block, "lastname")}`,
      party: xmlText(block, "party").toUpperCase().slice(0, 1),
    });
  }
  return out;
}

const plain = (s: string) =>
  s
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z]/g, "");

/**
 * The sitting member behind an index line: same state, same last name, and
 * (when a state has two with that name) the same first initial. Returns null
 * rather than guess: a former member or a candidate has no match and no party.
 */
export function matchMember(entry: Pick<HouseIndexEntry, "first" | "last" | "state" | "stateDistrict">, members: HouseMember[]): HouseMember | null {
  const last = plain(entry.last);
  const sameState = members.filter((m) => m.stateDistrict.slice(0, 2) === entry.state);
  let found = sameState.filter((m) => plain(m.last) === last);
  // "Taylor Greene" in one list and "Greene" in the other.
  if (found.length === 0) found = sameState.filter((m) => plain(m.last).endsWith(last) || last.endsWith(plain(m.last)));
  if (found.length > 1) {
    const exact = found.filter((m) => m.stateDistrict === entry.stateDistrict);
    if (exact.length === 1) return exact[0];
    const initial = plain(entry.first).charAt(0);
    found = found.filter((m) => plain(m.first).charAt(0) === initial);
  }
  return found.length === 1 ? found[0] : null;
}

// ---------------------------------------------------------------------------
// What the sync sends to the backend (see ingest_congress_filings in the migrations)

export interface CongressMemberRecord {
  member_key: string;
  chamber: "house" | "senate";
  bioguide_id: string | null;
  first_name: string;
  last_name: string;
  full_name: string;
  party: string | null;
  state: string;
  district: string | null;
}

export interface CongressTransactionRecord {
  row_no: number;
  ticker: string | null;
  asset_name: string;
  asset_type: string | null;
  asset_class: AssetClass;
  owner: PtrOwner;
  action: PtrAction;
  partial: boolean;
  transaction_date: string;
  notification_date: string;
  amount_min: number;
  amount_max: number | null;
  is_amendment: boolean;
  description: string | null;
  subholding_of: string | null;
  flags: string[];
  trade_key: string;
}

export interface CongressFilingRecord {
  chamber: "house" | "senate";
  doc_id: string;
  member_key: string;
  filing_year: number;
  filed_date: string;
  source_url: string;
  status: "parsed" | "unparsed";
  unparsed_reason: PtrFailure | null;
  unparsed_detail: string | null;
  parser_version: number;
  transactions: CongressTransactionRecord[];
}

/** The person behind an index line, with party and official name when the Clerk's list has them. */
export function memberRecord(entry: HouseIndexEntry, member: HouseMember | null): CongressMemberRecord {
  const filed = [entry.first, entry.last, entry.suffix].filter(Boolean).join(" ").replace(/\s+/g, " ").trim();
  return {
    member_key: memberKey(entry),
    chamber: "house",
    bioguide_id: member?.bioguideId ?? null,
    first_name: member?.first || entry.first,
    last_name: member?.last || entry.last,
    full_name: member?.officialName || filed,
    party: member && /^[DRI]$/.test(member.party) ? member.party : null,
    state: entry.state,
    district: entry.district || null,
  };
}

/**
 * One report as the backend stores it. A report that could not be read is
 * sent as "unparsed" with the reason and its link, and no rows. Returns null
 * when the index line has no usable filing date (nothing to sort it by).
 */
export function filingRecord(entry: HouseIndexEntry, parsed: ParsedPtr): CongressFilingRecord | null {
  if (!entry.filingDate) return null;
  const read = !parsed.failure;
  return {
    chamber: "house",
    doc_id: entry.docId,
    member_key: memberKey(entry),
    filing_year: entry.year,
    filed_date: entry.filingDate,
    source_url: housePtrUrl(entry.year, entry.docId),
    status: read ? "parsed" : "unparsed",
    unparsed_reason: parsed.failure,
    unparsed_detail: parsed.failureDetail,
    parser_version: CONGRESS_PARSER_VERSION,
    transactions: read
      ? parsed.transactions.map((t) => ({
          row_no: t.rowNo,
          ticker: t.ticker,
          asset_name: t.asset,
          asset_type: t.assetType,
          asset_class: t.assetClass,
          owner: t.owner,
          action: t.action,
          partial: t.partial,
          transaction_date: t.transactionDate,
          notification_date: t.notificationDate,
          amount_min: t.amountMin,
          amount_max: t.amountMax,
          is_amendment: t.amended,
          description: t.description,
          subholding_of: t.subholdingOf,
          flags: t.flags,
          trade_key: tradeKey(t),
        }))
      : [],
  };
}
