/**
 * Form 13F: reading the SEC's quarterly holdings reports and everything
 * worked out from them. Pure functions with no imports, so the same file is
 * used by the sync-funds Edge Function (Deno), scripts/funds-load.mjs (Node)
 * and the app and its tests (Jest).
 *
 * What a 13F is, and what this file is careful about:
 *   * an institutional manager lists its long US-listed positions at a
 *     quarter's end, within 45 days of it. No shorts, cash, bonds (other than
 *     convertibles on the SEC's list) or foreign listings;
 *   * values were filed in thousands of dollars until January 2023 and in
 *     whole dollars since (`valueMultiplier`);
 *   * one security is often split over several rows (one per co-manager or
 *     kind of discretion): they are summed (`aggregateRows`);
 *   * put and call options are listed with the value of the shares under
 *     them, not what the options cost. They are kept apart and never counted
 *     in a portfolio's value or weights;
 *   * an amendment either restates the whole report or adds holdings to it
 *     (`mergeQuarter`).
 */

export const FORM13F_PARSER_VERSION = 1;

// ---------------------------------------------------------------------------
// XML

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };

/** Text of an XML node: entities decoded, whitespace collapsed. */
export function xmlText(raw: string | null | undefined): string {
  if (!raw) return "";
  return raw
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
    .replace(/&(#x?[0-9a-fA-F]+|[a-z]+);/g, (whole, code: string) => {
      if (code[0] === "#") {
        const n = code[1] === "x" || code[1] === "X" ? parseInt(code.slice(2), 16) : parseInt(code.slice(1), 10);
        return Number.isFinite(n) ? String.fromCodePoint(n) : whole;
      }
      return ENTITIES[code] ?? whole;
    })
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Drops namespace prefixes from tags, so `<ns1:infoTable>`, `<n1:infoTable>`
 * and `<infoTable xmlns="...">` all read the same. Filers' software differs.
 */
export function stripNamespaces(xml: string): string {
  return xml.replace(/<(\/?)[A-Za-z_][\w.-]*:/g, "<$1");
}

/** The inner text of the first `<tag>` in `xml`, or null. Tag names are matched whatever their case. */
function tag(xml: string, name: string): string | null {
  const m = new RegExp(`<${name}(?:\\s[^>]*)?>([\\s\\S]*?)</${name}>`, "i").exec(xml);
  return m ? m[1] : null;
}

/** "1,234,567" or " 1234567.00 " as a number; null when it is not one. */
export function parseAmount(raw: string | null | undefined): number | null {
  const text = xmlText(raw).replace(/[,\s$]/g, "");
  if (!/^-?\d+(\.\d+)?$/.test(text)) return null;
  const n = Number(text);
  return Number.isFinite(n) ? n : null;
}

// ---------------------------------------------------------------------------
// CUSIPs

const CUSIP_VALUE = (ch: string): number => {
  if (ch >= "0" && ch <= "9") return ch.charCodeAt(0) - 48;
  if (ch >= "A" && ch <= "Z") return ch.charCodeAt(0) - 55;
  return ch === "*" ? 36 : ch === "@" ? 37 : ch === "#" ? 38 : -1;
};

/** True when a nine-character CUSIP's check digit is right. */
export function cusipValid(cusip: string): boolean {
  if (!/^[0-9A-Z*@#]{8}\d$/.test(cusip)) return false;
  let sum = 0;
  for (let i = 0; i < 8; i++) {
    let v = CUSIP_VALUE(cusip[i]);
    if (i % 2 === 1) v *= 2;
    sum += Math.floor(v / 10) + (v % 10);
  }
  return (10 - (sum % 10)) % 10 === Number(cusip[8]);
}

/**
 * A CUSIP as nine upper-case characters. Filers sometimes drop the leading
 * zeros ("37833100" for Apple's 037833100) or add spaces and dashes; anything
 * that still is not nine characters comes back null.
 */
export function normalizeCusip(raw: string | null | undefined): string | null {
  const text = xmlText(raw).toUpperCase().replace(/[\s-]/g, "");
  if (!text || text.length > 9 || !/^[0-9A-Z*@#]+$/.test(text)) return null;
  return text.padStart(9, "0");
}

// ---------------------------------------------------------------------------
// The information table

export type HoldingKind = "long" | "put" | "call";
export type ShareType = "SH" | "PRN";

/** One row of an information table, as filed. */
export interface InfoTableRow {
  issuer: string;
  titleOfClass: string;
  cusip: string;
  /** False when the check digit does not match: kept, and flagged. */
  cusipValid: boolean;
  /** As filed: thousands of dollars before 2023, dollars since. */
  value: number;
  /** Number of shares (SH) or principal amount in dollars (PRN: bonds and notes). */
  amount: number;
  shareType: ShareType;
  kind: HoldingKind;
  discretion: string;
  otherManagers: string;
}

export interface InfoTable {
  rows: InfoTableRow[];
  /** Rows that could not be read (no CUSIP, no value): counted, never guessed. */
  skipped: number;
}

/** Reads a 13F information table (the XML with one `<infoTable>` per row). */
export function parseInfoTable(xmlRaw: string): InfoTable {
  const xml = stripNamespaces(xmlRaw);
  const rows: InfoTableRow[] = [];
  let skipped = 0;
  for (const m of xml.matchAll(/<infoTable(?:\s[^>]*)?>([\s\S]*?)<\/infoTable>/gi)) {
    const body = m[1];
    const cusip = normalizeCusip(tag(body, "cusip"));
    const value = parseAmount(tag(body, "value"));
    const amounts = tag(body, "shrsOrPrnAmt") ?? body;
    const amount = parseAmount(tag(amounts, "sshPrnamt"));
    if (!cusip || value === null || value < 0 || amount === null || amount < 0) {
      skipped++;
      continue;
    }
    const type = xmlText(tag(amounts, "sshPrnamtType")).toUpperCase();
    const option = xmlText(tag(body, "putCall")).toLowerCase();
    rows.push({
      issuer: xmlText(tag(body, "nameOfIssuer")),
      titleOfClass: xmlText(tag(body, "titleOfClass")),
      cusip,
      cusipValid: cusipValid(cusip),
      value,
      amount,
      shareType: type === "PRN" ? "PRN" : "SH",
      kind: option === "put" ? "put" : option === "call" ? "call" : "long",
      discretion: xmlText(tag(body, "investmentDiscretion")).toUpperCase(),
      otherManagers: xmlText(tag(body, "otherManager")),
    });
  }
  return { rows, skipped };
}

// ---------------------------------------------------------------------------
// The cover and summary pages (primary_doc.xml)

export type AmendmentType = "restatement" | "new-holdings";

export interface Form13FCover {
  /** The quarter's last day, YYYY-MM-DD. */
  period: string | null;
  managerName: string;
  /** "13F HOLDINGS REPORT", "13F NOTICE" or "13F COMBINATION REPORT". */
  reportType: string;
  isAmendment: boolean;
  amendmentNumber: number | null;
  /** Null for an original report, and for an amendment that does not say which kind it is. */
  amendmentType: AmendmentType | null;
  /** The summary page's own counts, to check the table against. */
  entryTotal: number | null;
  valueTotal: number | null;
  otherManagers: number | null;
}

/** "09-30-2026" or "2026-09-30" or "20260930" as YYYY-MM-DD. */
export function isoDay(raw: string | null | undefined): string | null {
  const text = xmlText(raw);
  let m = /^(\d{2})-(\d{2})-(\d{4})$/.exec(text);
  if (m) return `${m[3]}-${m[1]}-${m[2]}`;
  m = /^(\d{4})-?(\d{2})-?(\d{2})$/.exec(text);
  return m ? `${m[1]}-${m[2]}-${m[3]}` : null;
}

/** Reads the cover and summary pages of a 13F. */
export function parseCover(xmlRaw: string): Form13FCover {
  const xml = stripNamespaces(xmlRaw);
  const amendment = tag(xml, "amendmentInfo") ?? "";
  const isAmendment = /^(true|y|yes|1)$/i.test(xmlText(tag(xml, "isAmendment")));
  const kind = xmlText(tag(amendment, "amendmentType")).toUpperCase();
  const manager = tag(xml, "filingManager") ?? "";
  const summary = tag(xml, "summaryPage") ?? "";
  const number = parseAmount(tag(xml, "amendmentNo"));
  return {
    period: isoDay(tag(xml, "periodOfReport")) ?? isoDay(tag(xml, "reportCalendarOrQuarter")),
    managerName: xmlText(tag(manager, "name")),
    reportType: xmlText(tag(xml, "reportType")).toUpperCase(),
    isAmendment,
    amendmentNumber: number,
    amendmentType: !isAmendment ? null : /NEW HOLDINGS/.test(kind) ? "new-holdings" : /RESTATEMENT/.test(kind) ? "restatement" : null,
    entryTotal: parseAmount(tag(summary, "tableEntryTotal")),
    valueTotal: parseAmount(tag(summary, "tableValueTotal")),
    otherManagers: parseAmount(tag(summary, "otherIncludedManagersCount")),
  };
}

// ---------------------------------------------------------------------------
// A whole filing (EDGAR's "full submission" text file)

export interface Form13FFiling {
  accession: string;
  /** "13F-HR" or "13F-HR/A". */
  form: string;
  cik: string | null;
  period: string;
  filedDate: string;
  cover: Form13FCover;
  table: InfoTable;
}

const header = (text: string, label: string): string | null => new RegExp(`${label}:\\s*(\\S+)`).exec(text)?.[1] ?? null;

/**
 * Reads one filing from EDGAR's full-submission text: the SEC header, then
 * each document, with the cover page and the information table as XML.
 * Returns null for anything that is not a holdings report (a 13F-NT notice
 * names another manager's report and carries no table).
 */
export function parseSubmission(text: string): Form13FFiling | null {
  const form = header(text, "CONFORMED SUBMISSION TYPE");
  if (form !== "13F-HR" && form !== "13F-HR/A") return null;
  const accession = header(text, "ACCESSION NUMBER");
  const filedDate = isoDay(header(text, "FILED AS OF DATE"));
  let coverXml: string | null = null;
  let tableXml: string | null = null;
  for (const m of text.matchAll(/<XML>([\s\S]*?)<\/XML>/gi)) {
    if (/<(?:[\w.-]+:)?informationTable[\s>]/i.test(m[1])) tableXml = (tableXml ?? "") + m[1];
    else if (/<(?:[\w.-]+:)?edgarSubmission[\s>]/i.test(m[1])) coverXml ??= m[1];
  }
  if (!accession || !filedDate || !coverXml) return null;
  const cover = parseCover(coverXml);
  const period = cover.period ?? isoDay(header(text, "CONFORMED PERIOD OF REPORT"));
  if (!period) return null;
  return {
    accession,
    form,
    cik: header(text, "CENTRAL INDEX KEY"),
    period,
    filedDate,
    cover,
    table: tableXml ? parseInfoTable(tableXml) : { rows: [], skipped: 0 },
  };
}

// ---------------------------------------------------------------------------
// Dollars

/** Filings from this day on report values in dollars; before it, in thousands. */
export const DOLLARS_SINCE = "2023-01-03";

/** The median of what one share is worth by a table's own figures (value over shares), stock rows only. */
export function medianImpliedPrice(rows: InfoTableRow[]): number | null {
  const prices = rows
    .filter((r) => r.kind === "long" && r.shareType === "SH" && r.amount > 0 && r.value > 0)
    .map((r) => r.value / r.amount)
    .sort((a, b) => a - b);
  if (prices.length === 0) return null;
  const mid = Math.floor(prices.length / 2);
  return prices.length % 2 ? prices[mid] : (prices[mid - 1] + prices[mid]) / 2;
}

/**
 * What a filed value must be multiplied by to be dollars: 1000 for a report
 * filed before 3 January 2023, 1 since. A few filers kept writing thousands
 * after the change; that shows as shares "worth" under a dollar each across
 * the whole table, and is corrected and flagged.
 */
export function valueMultiplier(filedDate: string, rows: InfoTableRow[]): { multiplier: 1 | 1000; assumed: boolean } {
  if (filedDate < DOLLARS_SINCE) return { multiplier: 1000, assumed: false };
  const price = medianImpliedPrice(rows);
  if (price !== null && price < 0.5) return { multiplier: 1000, assumed: true };
  return { multiplier: 1, assumed: false };
}

// ---------------------------------------------------------------------------
// Holdings: rows summed per security

export interface Holding {
  cusip: string;
  kind: HoldingKind;
  shareType: ShareType;
  /** Dollars. */
  value: number;
  /** Shares, or principal amount for PRN. */
  shares: number;
  issuer: string;
  titleOfClass: string;
  /** How many filed rows were added together. */
  sourceRows: number;
}

export const holdingKey = (h: { cusip: string; kind: HoldingKind; shareType?: ShareType }) => `${h.cusip}|${h.kind}|${h.shareType ?? "SH"}`;

/**
 * Adds a table's rows together per security. Two rows are the same holding
 * when they share a CUSIP, are both stock, both puts or both calls, and are
 * both counted in shares or both in principal amount. The name kept is the
 * one on the largest row.
 */
export function aggregateRows(rows: InfoTableRow[], multiplier: number): Holding[] {
  const byKey = new Map<string, Holding & { top: number }>();
  for (const r of rows) {
    const key = holdingKey(r);
    const value = r.value * multiplier;
    const existing = byKey.get(key);
    if (!existing) {
      byKey.set(key, { cusip: r.cusip, kind: r.kind, shareType: r.shareType, value, shares: r.amount, issuer: r.issuer, titleOfClass: r.titleOfClass, sourceRows: 1, top: value });
      continue;
    }
    existing.value += value;
    existing.shares += r.amount;
    existing.sourceRows += 1;
    if (value > existing.top) {
      existing.top = value;
      existing.issuer = r.issuer || existing.issuer;
      existing.titleOfClass = r.titleOfClass || existing.titleOfClass;
    }
  }
  return [...byKey.values()]
    .map(({ top: _top, ...h }) => h)
    .sort((a, b) => b.value - a.value || a.cusip.localeCompare(b.cusip));
}

export interface QuarterFiling {
  accession: string;
  form: string;
  filedDate: string;
  amendmentType: AmendmentType | null;
  /** Counts toward the quarter's holdings. */
  inEffect: boolean;
  rows: number;
  entryTotalFiled: number | null;
  valueTotalFiled: number | null;
  /** The table's own total matches its summary page (within rounding). */
  totalsMatch: boolean | null;
  /** Values were in thousands although the filing is from the dollars era. */
  thousandsAssumed: boolean;
}

export interface Quarter {
  period: string;
  holdings: Holding[];
  filings: QuarterFiling[];
  /** The day the newest filing in effect was filed: when these holdings became public. */
  filedDate: string;
  /** The day the quarter was first reported. */
  firstFiled: string;
  amended: boolean;
}

/**
 * One quarter's holdings from every filing made for it. The newest report
 * that states the whole portfolio (the original, or a later amendment that
 * restates it) is the base; amendments that only add holdings, filed after
 * the base, are added to it. An amendment that does not say which kind it is
 * is read as a restatement, which is what the form's instructions make the
 * default. Returns null when no filing carries a table.
 */
export function mergeQuarter(filings: Form13FFiling[]): Quarter | null {
  const ordered = filings
    .filter((f) => f.table.rows.length > 0)
    .sort((a, b) => a.filedDate.localeCompare(b.filedDate) || a.accession.localeCompare(b.accession));
  if (ordered.length === 0) return null;
  const adds = (f: Form13FFiling) => f.form === "13F-HR/A" && f.cover.amendmentType === "new-holdings";
  let baseIndex = -1;
  ordered.forEach((f, i) => {
    if (!adds(f)) baseIndex = i;
  });
  // Only "new holdings" amendments, with the report they add to missing: they are all there is.
  const inEffect = ordered.filter((f, i) => (baseIndex === -1 ? true : i === baseIndex || (i > baseIndex && adds(f))));
  const effective = new Set(inEffect.map((f) => f.accession));

  const rows: { row: InfoTableRow; multiplier: number }[] = [];
  const records: QuarterFiling[] = ordered.map((f) => {
    const unit = valueMultiplier(f.filedDate, f.table.rows);
    const sum = f.table.rows.reduce((s, r) => s + r.value, 0);
    if (effective.has(f.accession)) for (const row of f.table.rows) rows.push({ row, multiplier: unit.multiplier });
    return {
      accession: f.accession,
      form: f.form,
      filedDate: f.filedDate,
      amendmentType: f.cover.amendmentType,
      inEffect: effective.has(f.accession),
      rows: f.table.rows.length,
      entryTotalFiled: f.cover.entryTotal,
      valueTotalFiled: f.cover.valueTotal,
      // Filers round each row, so the sum may differ from the stated total by a little.
      totalsMatch: f.cover.valueTotal === null ? null : Math.abs(sum - f.cover.valueTotal) <= Math.max(2, f.cover.valueTotal * 0.001),
      thousandsAssumed: unit.assumed,
    };
  });

  // Sum per multiplier, then together: a restated base and an older add-on may be in different units.
  const byMultiplier = new Map<number, InfoTableRow[]>();
  for (const { row, multiplier } of rows) byMultiplier.set(multiplier, [...(byMultiplier.get(multiplier) ?? []), row]);
  const merged = new Map<string, Holding>();
  for (const [multiplier, group] of byMultiplier) {
    for (const h of aggregateRows(group, multiplier)) {
      const existing = merged.get(holdingKey(h));
      if (!existing) merged.set(holdingKey(h), h);
      else {
        existing.value += h.value;
        existing.shares += h.shares;
        existing.sourceRows += h.sourceRows;
      }
    }
  }
  const holdings = [...merged.values()].sort((a, b) => b.value - a.value || a.cusip.localeCompare(b.cusip));
  const dates = inEffect.map((f) => f.filedDate).sort();
  return {
    period: ordered[0].period,
    holdings,
    filings: records,
    filedDate: dates[dates.length - 1],
    firstFiled: ordered[0].filedDate,
    amended: ordered.some((f) => f.form === "13F-HR/A"),
  };
}

// ---------------------------------------------------------------------------
// A quarter in numbers

export interface QuarterStats {
  /** Reported value of the long positions, in dollars. Options are not in it. */
  totalValue: number;
  /** Long positions (one per security). */
  positions: number;
  /** The value of the shares under the listed puts and calls. Not part of totalValue. */
  optionsValue: number;
  optionsCount: number;
  /** Share of totalValue in the largest 1, 5 and 10 positions (0 to 1). */
  top1: number;
  top5: number;
  top10: number;
}

export const isLong = (h: { kind: HoldingKind }) => h.kind === "long";

export function quarterStats(holdings: Holding[]): QuarterStats {
  const longs = holdings.filter(isLong).sort((a, b) => b.value - a.value);
  const options = holdings.filter((h) => !isLong(h));
  const totalValue = longs.reduce((s, h) => s + h.value, 0);
  const top = (n: number) => (totalValue > 0 ? longs.slice(0, n).reduce((s, h) => s + h.value, 0) / totalValue : 0);
  return {
    totalValue,
    positions: longs.length,
    optionsValue: options.reduce((s, h) => s + h.value, 0),
    optionsCount: options.length,
    top1: top(1),
    top5: top(5),
    top10: top(10),
  };
}

/** A long position's share of the portfolio's reported value (0 to 1); null for an option. */
export function weightOf(h: { kind: HoldingKind; value: number }, totalValue: number): number | null {
  return h.kind === "long" && totalValue > 0 ? h.value / totalValue : null;
}

/** The share of last quarter's long positions still held this quarter (0 to 1); null without a last quarter. */
export function retainedShare(previous: Holding[] | null | undefined, current: Holding[]): number | null {
  const before = new Set((previous ?? []).filter(isLong).map((h) => h.cusip));
  if (before.size === 0) return null;
  const now = new Set(current.filter(isLong).map((h) => h.cusip));
  let kept = 0;
  for (const cusip of before) if (now.has(cusip)) kept++;
  return kept / before.size;
}

// ---------------------------------------------------------------------------
// Quarter over quarter

export type ChangeKind = "new" | "added" | "trimmed" | "held" | "exited";

export interface PositionChange {
  cusip: string;
  shareType: ShareType;
  kind: ChangeKind;
  issuer: string;
  titleOfClass: string;
  /** This quarter (0 for an exit). */
  value: number;
  shares: number;
  /** Last quarter (0 for a new position). */
  previousValue: number;
  previousShares: number;
  /** Change in the number of shares as a fraction of last quarter's; null for a new position. */
  sharesChange: number | null;
  /** Change in reported value, in dollars. Moves with the share price as well as with buying and selling. */
  valueChange: number;
}

/** A change in share count smaller than this is a holding left alone (rounding, a stray lot). */
export const HELD_BAND = 0.001;

/** What happened to one position between two share counts. */
export function changeKind(shares: number, previousShares: number | null | undefined): ChangeKind {
  if (!previousShares || previousShares <= 0) return shares > 0 ? "new" : "held";
  if (shares <= 0) return "exited";
  const change = (shares - previousShares) / previousShares;
  return change > HELD_BAND ? "added" : change < -HELD_BAND ? "trimmed" : "held";
}

type Diffable = Pick<Holding, "cusip" | "kind" | "shareType" | "value" | "shares" | "issuer" | "titleOfClass">;

/**
 * Compares two quarters' long positions by share count (a position's value
 * also moves with the price, so value alone cannot say whether shares were
 * bought). Options are left out. Sorted by the size of the change in value.
 * A stock split between the two quarters would read as buying or selling:
 * 13F has no way to tell, and the app says so.
 */
export function diffQuarters(current: Diffable[], previous: Diffable[]): PositionChange[] {
  const key = (h: Diffable) => `${h.cusip}|${h.shareType}`;
  const before = new Map(previous.filter(isLong).map((h) => [key(h), h]));
  const out: PositionChange[] = [];
  for (const h of current.filter(isLong)) {
    const p = before.get(key(h));
    before.delete(key(h));
    out.push({
      cusip: h.cusip,
      shareType: h.shareType,
      kind: changeKind(h.shares, p?.shares),
      issuer: h.issuer,
      titleOfClass: h.titleOfClass,
      value: h.value,
      shares: h.shares,
      previousValue: p?.value ?? 0,
      previousShares: p?.shares ?? 0,
      sharesChange: p && p.shares > 0 ? (h.shares - p.shares) / p.shares : null,
      valueChange: h.value - (p?.value ?? 0),
    });
  }
  for (const p of before.values()) {
    out.push({
      cusip: p.cusip,
      shareType: p.shareType,
      kind: "exited",
      issuer: p.issuer,
      titleOfClass: p.titleOfClass,
      value: 0,
      shares: 0,
      previousValue: p.value,
      previousShares: p.shares,
      sharesChange: -1,
      valueChange: -p.value,
    });
  }
  return out.sort((a, b) => Math.abs(b.valueChange) - Math.abs(a.valueChange) || a.cusip.localeCompare(b.cusip));
}

export interface QuarterMove {
  cusip: string;
  issuer: string;
  kind: ChangeKind;
  /** Reported value now (new, added, trimmed) or last quarter (exited). */
  value: number;
  sharesChange: number | null;
  valueChange: number;
}

export interface QuarterHeadline {
  opened: number;
  exited: number;
  added: number;
  trimmed: number;
  held: number;
  /** The largest new position by value, the largest exit by last quarter's value, and the largest add and trim by change in value. */
  biggestNew: QuarterMove | null;
  biggestExit: QuarterMove | null;
  biggestAdd: QuarterMove | null;
  biggestTrim: QuarterMove | null;
  /** The share of the long positions (by count) that changed in any way: a measure of how busy the quarter was. */
  changedShare: number;
}

/** The counts and the largest moves of a quarter, from its changes. */
export function quarterHeadline(changes: PositionChange[]): QuarterHeadline {
  const of = (kind: ChangeKind) => changes.filter((c) => c.kind === kind);
  const move = (c: PositionChange | undefined, value: number): QuarterMove | null =>
    c ? { cusip: c.cusip, issuer: c.issuer, kind: c.kind, value, sharesChange: c.sharesChange, valueChange: c.valueChange } : null;
  const largest = (list: PositionChange[], by: (c: PositionChange) => number) => [...list].sort((a, b) => by(b) - by(a))[0];
  const opened = of("new");
  const exited = of("exited");
  const added = of("added");
  const trimmed = of("trimmed");
  const held = of("held");
  const biggestNew = largest(opened, (c) => c.value);
  const biggestExit = largest(exited, (c) => c.previousValue);
  const biggestAdd = largest(added, (c) => c.valueChange);
  const biggestTrim = largest(trimmed, (c) => -c.valueChange);
  const total = changes.length;
  return {
    opened: opened.length,
    exited: exited.length,
    added: added.length,
    trimmed: trimmed.length,
    held: held.length,
    biggestNew: move(biggestNew, biggestNew?.value ?? 0),
    biggestExit: move(biggestExit, biggestExit?.previousValue ?? 0),
    biggestAdd: move(biggestAdd, biggestAdd?.value ?? 0),
    biggestTrim: move(biggestTrim, biggestTrim?.value ?? 0),
    changedShare: total > 0 ? (total - held.length) / total : 0,
  };
}

// ---------------------------------------------------------------------------
// Which funds are followed: the rule

/**
 * "Clear holdings": a portfolio a person can read. Few positions, most of
 * the money in the largest ten, and most of last quarter's positions still
 * there. The 25 largest that pass are followed, plus named exceptions.
 */
export const SELECTION_RULE = {
  /** Fewer long positions than this. */
  maxPositions: 150,
  /** The ten largest positions hold at least this share of reported value. */
  minTop10: 0.5,
  /** At least this share of last quarter's positions is still held. */
  minRetained: 0.6,
  /** How many are followed (exceptions come on top). */
  take: 25,
} as const;

/**
 * Index and passive giants, banks and brokers, market makers and
 * multi-manager "pod" shops: their 13Fs are thousands of lines that say
 * nothing about a view. Never followed, whatever the numbers say.
 */
export const EXCLUDED_MANAGERS: RegExp[] = [
  /\bvanguard\b/i,
  /\bblackrock\b/i,
  /\bstate street\b/i,
  /\bfidelity\b|\bfmr\b/i,
  /\bgeode\b/i,
  /\binvesco\b/i,
  /\bschwab\b/i,
  /\bnorthern trust\b/i,
  /\bdimensional fund\b/i,
  /\bcitadel\b/i,
  /\bjane street\b/i,
  /\bmillennium management\b/i,
  /\brenaissance technologies\b/i,
  /\bsusquehanna\b/i,
  /\btwo sigma\b/i,
  /\bd\.? ?e\.? ?shaw\b/i,
  /\bpoint72\b/i,
  /\bbalyasny\b/i,
  /\bvirtu\b/i,
  /\bhudson river trading\b/i,
  /\btower research\b/i,
  /\boptiver\b/i,
  /\bimc\b.*\b(chicago|trading|financial)\b/i,
  /\bdrw\b/i,
  /\bwolverine\b/i,
  /\bjpmorgan\b|\bgoldman sachs\b|\bmorgan stanley\b|\bbank of america\b|\bwells fargo\b|\bubs\b|\bbarclays\b|\bcitigroup\b/i,
];

export const isExcludedManager = (name: string) => EXCLUDED_MANAGERS.some((re) => re.test(name));

export interface SelectionInput {
  cik: string;
  name: string;
  /** Named exceptions are followed whether or not they pass. */
  exception?: boolean;
  /** Null when the fund has no stored quarter. */
  totalValue: number | null;
  positions: number | null;
  top10: number | null;
  /** Null when there is no earlier quarter to compare with. */
  retained: number | null;
}

export interface SelectionResult {
  cik: string;
  tracked: boolean;
  /** 1 = the largest followed fund that passed the rule; null for exceptions and funds not followed. */
  rank: number | null;
  passes: boolean;
  /** Why not, in a few words; null when it passes. */
  reason: string | null;
}

/** Whether one fund passes the rule, and if not the first reason. */
export function passesRule(f: SelectionInput, rule: typeof SELECTION_RULE = SELECTION_RULE): string | null {
  if (isExcludedManager(f.name)) return "index fund, bank, market maker or multi-manager firm";
  if (f.totalValue === null || f.positions === null || f.top10 === null || f.positions === 0) return "no holdings report on record";
  if (f.positions >= rule.maxPositions) return `${f.positions} positions (the limit is under ${rule.maxPositions})`;
  if (f.top10 < rule.minTop10) return `top ten hold ${Math.round(f.top10 * 100)}% (at least ${Math.round(rule.minTop10 * 100)}% needed)`;
  if (f.retained === null) return "only one quarter on record";
  if (f.retained < rule.minRetained) return `kept ${Math.round(f.retained * 100)}% of last quarter's positions (at least ${Math.round(rule.minRetained * 100)}% needed)`;
  return null;
}

/** Applies the rule: the largest `take` funds that pass, by reported value, plus every exception. */
export function selectFunds(funds: SelectionInput[], rule: typeof SELECTION_RULE = SELECTION_RULE): SelectionResult[] {
  const judged = funds.map((f) => ({ f, reason: passesRule(f, rule) }));
  const ranked = judged
    .filter((j) => j.reason === null && !j.f.exception)
    .sort((a, b) => (b.f.totalValue ?? 0) - (a.f.totalValue ?? 0) || a.f.cik.localeCompare(b.f.cik))
    .slice(0, rule.take);
  const rank = new Map(ranked.map((j, i) => [j.f.cik, i + 1]));
  return judged.map(({ f, reason }) => ({
    cik: f.cik,
    tracked: rank.has(f.cik) || (!!f.exception && f.totalValue !== null && (f.positions ?? 0) > 0),
    rank: rank.get(f.cik) ?? null,
    passes: reason === null,
    reason,
  }));
}

// ---------------------------------------------------------------------------
// Sectors

/** Eleven sectors, a bucket for funds and the like, and an honest "Unclassified". */
export const SECTORS = [
  "Technology",
  "Communication Services",
  "Consumer Discretionary",
  "Consumer Staples",
  "Health Care",
  "Financials",
  "Industrials",
  "Energy",
  "Materials",
  "Real Estate",
  "Utilities",
  "Funds & other",
  "Unclassified",
] as const;
export type Sector = (typeof SECTORS)[number];

/**
 * SIC code ranges to sectors, first match wins, so the narrow exceptions sit
 * above the broad divisions. SIC is the SEC's own industry code for each
 * registrant (the submissions API's `sic`). It is older and coarser than the
 * sector lists index providers sell, so a handful of large companies whose
 * code misdescribes them are corrected by ticker (`SECTOR_BY_TICKER`).
 */
const SIC_RANGES: [from: number, to: number, sector: Sector][] = [
  // Narrow first.
  [4950, 4959, "Industrials"], // waste and sanitation: ahead of the utilities range that covers it
  [6798, 6798, "Real Estate"], // REITs
  [6500, 6599, "Real Estate"],
  [6770, 6770, "Funds & other"], // blank cheque companies
  [6221, 6221, "Funds & other"], // commodity trusts
  [6722, 6726, "Funds & other"], // investment offices, funds
  [4800, 4899, "Communication Services"], // telephone, broadcasting, cable
  [2700, 2799, "Communication Services"], // publishing
  [7810, 7849, "Communication Services"], // motion pictures
  [4900, 4991, "Utilities"],
  [1300, 1399, "Energy"], // oil and gas extraction
  [2900, 2999, "Energy"], // refining
  [4600, 4619, "Energy"], // pipelines
  [5170, 5172, "Energy"], // petroleum wholesale
  [1220, 1229, "Energy"], // coal
  [2833, 2836, "Health Care"], // drugs
  [3840, 3851, "Health Care"], // medical instruments
  [8000, 8099, "Health Care"], // health services
  [8731, 8734, "Health Care"], // research and testing labs
  [5047, 5047, "Health Care"],
  [5122, 5122, "Health Care"], // drug wholesale
  [5912, 5912, "Consumer Staples"], // drug stores
  [6324, 6324, "Health Care"], // health insurers
  [3570, 3579, "Technology"], // computers
  [3660, 3679, "Technology"], // communications equipment, semiconductors
  [3820, 3829, "Technology"], // measuring instruments
  [7370, 7379, "Technology"], // software and data services
  [3559, 3559, "Technology"], // chip-making machinery
  [5045, 5045, "Technology"],
  [2000, 2199, "Consumer Staples"], // food, drink, tobacco
  [2840, 2844, "Consumer Staples"], // soap, cosmetics
  [5140, 5159, "Consumer Staples"],
  [5400, 5499, "Consumer Staples"], // food stores
  [5331, 5331, "Consumer Staples"], // variety stores (Walmart, Costco, Target)
  [5399, 5399, "Consumer Staples"],
  [100, 999, "Consumer Staples"], // farming
  [1000, 1299, "Materials"], // metal mining
  [1400, 1499, "Materials"],
  [2400, 2499, "Materials"], // lumber
  [2600, 2699, "Materials"], // paper
  [2800, 2899, "Materials"], // chemicals
  [3200, 3399, "Materials"], // stone, glass, metals
  [3711, 3716, "Consumer Discretionary"], // cars
  [3750, 3751, "Consumer Discretionary"],
  [3630, 3652, "Consumer Discretionary"], // appliances, audio and video
  [3900, 3999, "Consumer Discretionary"], // toys, jewellery
  [2200, 2399, "Consumer Discretionary"], // textiles, apparel
  [2500, 2599, "Consumer Discretionary"], // furniture
  [3100, 3199, "Consumer Discretionary"], // leather
  [1520, 1531, "Consumer Discretionary"], // home builders
  [5000, 5099, "Industrials"], // durable wholesale
  [5100, 5199, "Consumer Staples"],
  [5200, 5999, "Consumer Discretionary"], // retail
  [7000, 7099, "Consumer Discretionary"], // hotels
  [5800, 5899, "Consumer Discretionary"],
  [7200, 7299, "Consumer Discretionary"],
  [7500, 7599, "Consumer Discretionary"],
  [7900, 7999, "Consumer Discretionary"], // amusement
  [8200, 8299, "Consumer Discretionary"], // education
  [6000, 6499, "Financials"], // banks, brokers, insurers
  [6700, 6799, "Financials"], // holding offices
  [1500, 1799, "Industrials"], // construction
  [3400, 3599, "Industrials"], // metal products, machinery
  [3600, 3699, "Industrials"], // electrical equipment
  [3700, 3799, "Industrials"], // aerospace, ships, rail
  [3000, 3099, "Materials"], // rubber, plastics
  [3800, 3899, "Industrials"],
  [4000, 4799, "Industrials"], // transport
  [7300, 7399, "Industrials"], // business services
  [7600, 7699, "Industrials"],
  [8100, 8199, "Industrials"],
  [8300, 8999, "Industrials"], // engineering, management services
];

/** The sector for a SIC code; null when the code is missing or covers nothing. */
export function sectorFromSic(sic: string | number | null | undefined): Sector | null {
  const code = Number(sic);
  if (!Number.isInteger(code) || code <= 0) return null;
  for (const [from, to, sector] of SIC_RANGES) if (code >= from && code <= to) return sector;
  return null;
}

/**
 * Large companies whose SIC code puts them in the wrong place: the code was
 * assigned decades ago or describes a side of the business. Keyed by ticker
 * with share classes written with a dash.
 */
export const SECTOR_BY_TICKER: Record<string, Sector> = {
  GOOGL: "Communication Services",
  GOOG: "Communication Services",
  META: "Communication Services",
  NFLX: "Communication Services",
  DIS: "Communication Services",
  SPOT: "Communication Services",
  RBLX: "Communication Services",
  EA: "Communication Services",
  TTWO: "Communication Services",
  PINS: "Communication Services",
  SNAP: "Communication Services",
  AMZN: "Consumer Discretionary",
  TSLA: "Consumer Discretionary",
  BABA: "Consumer Discretionary",
  PDD: "Consumer Discretionary",
  JD: "Consumer Discretionary",
  MELI: "Consumer Discretionary",
  CPNG: "Consumer Discretionary",
  BKNG: "Consumer Discretionary",
  ABNB: "Consumer Discretionary",
  UBER: "Industrials",
  DASH: "Consumer Discretionary",
  CVNA: "Consumer Discretionary",
  CMG: "Consumer Discretionary",
  QSR: "Consumer Discretionary",
  HLT: "Consumer Discretionary",
  NKE: "Consumer Discretionary",
  V: "Financials",
  MA: "Financials",
  PYPL: "Financials",
  AXP: "Financials",
  MCO: "Financials",
  SPGI: "Financials",
  MSCI: "Financials",
  "BRK-A": "Financials",
  "BRK-B": "Financials",
  BN: "Financials",
  BAM: "Financials",
  KKR: "Financials",
  APO: "Financials",
  BX: "Financials",
  COIN: "Financials",
  HOOD: "Financials",
  AAPL: "Technology",
  MSFT: "Technology",
  NVDA: "Technology",
  AVGO: "Technology",
  TSM: "Technology",
  ASML: "Technology",
  ORCL: "Technology",
  CRM: "Technology",
  ADBE: "Technology",
  NOW: "Technology",
  SNOW: "Technology",
  PLTR: "Technology",
  SHOP: "Technology",
  SE: "Communication Services",
  UNH: "Health Care",
  CVS: "Health Care",
  GE: "Industrials",
  CP: "Industrials",
  CNI: "Industrials",
  WM: "Industrials",
  SHW: "Materials",
  AMT: "Real Estate",
  HHH: "Real Estate",
  CBRE: "Real Estate",
  CSGP: "Real Estate",
};

/** Finnhub's industry names (the `companies.industry` column) to the same sectors, for an issuer with no SIC code. */
const INDUSTRY_SECTOR: [RegExp, Sector][] = [
  [/real estate/i, "Real Estate"],
  [/utilit/i, "Utilities"],
  [/energy|oil|gas|coal/i, "Energy"],
  [/bank|financial|insurance|capital markets/i, "Financials"],
  [/health|biotech|pharma|life sciences|medical/i, "Health Care"],
  [/semiconductor|technology|software|electronic equipment|it services/i, "Technology"],
  [/media|telecom|communications|entertainment|interactive/i, "Communication Services"],
  [/food|beverage|tobacco|consumer products|household|personal products/i, "Consumer Staples"],
  [/retail|hotel|restaurant|leisure|textile|apparel|luxury|auto|consumer services|homebuild/i, "Consumer Discretionary"],
  [/metals|mining|chemical|packaging|paper|forest|construction materials/i, "Materials"],
  [/machinery|aerospace|defense|electrical equipment|building|construction|road|rail|airline|marine|logistics|transport|commercial services|professional services|trading companies|industrial/i, "Industrials"],
];

export function sectorFromIndustry(industry: string | null | undefined): Sector | null {
  if (!industry) return null;
  for (const [re, sector] of INDUSTRY_SECTOR) if (re.test(industry)) return sector;
  return null;
}

/** Share classes written one way: "BRK.B", "BRK/B" and "BRK B" are "BRK-B". */
export function tickerForm(ticker: string | null | undefined): string | null {
  const t = (ticker ?? "").trim().toUpperCase().replace(/[./ ]/g, "-");
  return t || null;
}

/**
 * A security's sector, from what is known about it, most trusted first: a
 * fund is a fund; a corrected ticker; the issuer's SIC code; the provider's
 * industry name. Null (shown as "Unclassified") when none of them says.
 */
export function resolveSector(input: {
  ticker?: string | null;
  securityType?: string | null;
  sic?: string | number | null;
  industry?: string | null;
}): Sector | null {
  if (isFundType(input.securityType)) return "Funds & other";
  const ticker = tickerForm(input.ticker);
  if (ticker && SECTOR_BY_TICKER[ticker]) return SECTOR_BY_TICKER[ticker];
  return sectorFromSic(input.sic) ?? sectorFromIndustry(input.industry);
}

/** OpenFIGI's security types that are funds, trusts and the like rather than one company's shares. */
export function isFundType(securityType: string | null | undefined): boolean {
  return /^(ETP|ETF|ETN|Mutual Fund|Closed-End Fund|Open-End Fund|Unit|UIT|Fund of Funds)$/i.test((securityType ?? "").trim());
}

export interface SectorSlice {
  sector: Sector;
  value: number;
  /** Share of the portfolio's reported value (0 to 1). The slices sum to 1. */
  weight: number;
  positions: number;
}

/**
 * A portfolio's long positions by sector, largest first, with "Unclassified"
 * last whatever its size. Options are not in it. The weights are fractions of
 * the same total as every position's weight, so they add up to exactly one.
 */
export function sectorBreakdown(holdings: { kind: HoldingKind; value: number; sector: string | null | undefined }[]): SectorSlice[] {
  const by = new Map<Sector, { value: number; positions: number }>();
  let total = 0;
  for (const h of holdings) {
    if (h.kind !== "long") continue;
    const sector = (SECTORS as readonly string[]).includes(h.sector ?? "") ? (h.sector as Sector) : "Unclassified";
    const slot = by.get(sector) ?? { value: 0, positions: 0 };
    slot.value += h.value;
    slot.positions += 1;
    by.set(sector, slot);
    total += h.value;
  }
  return [...by.entries()]
    .map(([sector, s]) => ({ sector, value: s.value, positions: s.positions, weight: total > 0 ? s.value / total : 0 }))
    .sort((a, b) => Number(a.sector === "Unclassified") - Number(b.sector === "Unclassified") || b.value - a.value);
}

/**
 * Percentages for display that add up to exactly 100.0: each share is
 * rounded down to a tenth and the tenths left over go to the shares that
 * lost most by rounding (largest remainder). Returns one number per input.
 */
export function roundedPercents(weights: number[], digits = 1): number[] {
  const scale = 10 ** digits;
  const total = weights.reduce((s, w) => s + w, 0);
  if (total <= 0) return weights.map(() => 0);
  const exact = weights.map((w) => (w / total) * 100 * scale);
  const floors = exact.map(Math.floor);
  let left = Math.round(100 * scale - floors.reduce((s, f) => s + f, 0));
  const order = exact.map((e, i) => ({ i, rest: e - floors[i] })).sort((a, b) => b.rest - a.rest || a.i - b.i);
  for (const { i } of order) {
    if (left <= 0) break;
    floors[i] += 1;
    left -= 1;
  }
  return floors.map((f) => f / scale);
}

// ---------------------------------------------------------------------------
// CUSIP to ticker (OpenFIGI)

export interface FigiMatch {
  figi: string | null;
  ticker: string | null;
  name: string | null;
  securityType: string | null;
}

interface FigiRow {
  figi?: string;
  compositeFIGI?: string | null;
  ticker?: string;
  name?: string;
  exchCode?: string;
  securityType?: string;
  securityType2?: string;
  marketSector?: string;
}

/**
 * The US listing among OpenFIGI's answers for one CUSIP (it returns a row per
 * exchange): the composite "US" row, else any US venue, else the first
 * equity. A fund's type is taken from the row ("ETP"); a share class's ticker
 * is written with a dash. Null when OpenFIGI found nothing.
 */
export function pickFigi(answer: { data?: FigiRow[]; warning?: string; error?: string } | null | undefined): FigiMatch | null {
  const rows = (answer?.data ?? []).filter((r) => r.ticker);
  if (rows.length === 0) return null;
  const equity = rows.filter((r) => !r.marketSector || r.marketSector === "Equity");
  const pool = equity.length ? equity : rows;
  const row = pool.find((r) => r.exchCode === "US") ?? pool.find((r) => /^U[A-Z]$/.test(r.exchCode ?? "")) ?? pool[0];
  return {
    figi: row.compositeFIGI ?? row.figi ?? null,
    ticker: tickerForm(row.ticker),
    name: row.name ?? null,
    securityType: isFundType(row.securityType) ? row.securityType ?? null : row.securityType2 && isFundType(row.securityType2) && row.securityType !== "Common Stock" ? row.securityType2 : row.securityType ?? null,
  };
}

/** Requests for OpenFIGI's mapping API, ten CUSIPs each (its limit without a key). */
export function figiJobs(cusips: string[], perRequest = 10): { idType: "ID_CUSIP"; idValue: string }[][] {
  const out: { idType: "ID_CUSIP"; idValue: string }[][] = [];
  for (let i = 0; i < cusips.length; i += perRequest) out.push(cusips.slice(i, i + perRequest).map((idValue) => ({ idType: "ID_CUSIP", idValue })));
  return out;
}

// ---------------------------------------------------------------------------
// Names

/** "APPLE INC" as "Apple Inc", "ALPHABET INC-CL A" as "Alphabet Inc-Cl A": for a holding with no company in the app. */
export function issuerName(raw: string | null | undefined): string {
  const name = xmlText(raw);
  const letters = name.replace(/[^A-Za-z]/g, "");
  if (!letters || letters.replace(/[^A-Z]/g, "").length / letters.length < 0.7) return name;
  return name
    .toLowerCase()
    .replace(/(^|[^a-z'’])([a-z])/g, (_m, before: string, first: string) => before + first.toUpperCase())
    .replace(/\b(Llc|Lp|Plc|Nv|Sa|Ag|Se|Usa|Us|Ii|Iii|Iv|Adr|Etf|Reit|Spdr)\b/g, (m) => m.toUpperCase());
}

/** The quarter a period ends: "2026-09-30" is "Q3 2026". */
export function quarterLabel(period: string): string {
  const [y, m] = period.split("-").map(Number);
  return `Q${Math.ceil(m / 3)} ${y}`;
}

/** The last day of the quarter before the one ending on `period`. */
export function previousPeriod(period: string): string {
  const [y, m] = period.split("-").map(Number);
  const q = Math.ceil(m / 3);
  const [py, pq] = q === 1 ? [y - 1, 4] : [y, q - 1];
  const end = ["03-31", "06-30", "09-30", "12-31"][pq - 1];
  return `${py}-${end}`;
}

// ---------------------------------------------------------------------------
// The ingest payload (what public.ingest_fund_filings accepts)

export interface FundSeed {
  /** Ten digits. */
  cik: string;
  slug: string;
  name: string;
  /** Only where it is beyond doubt who runs the money. */
  manager: string | null;
  descriptor: string;
  website: string | null;
  logoUrl: string | null;
  /** Followed whether or not the rule passes, with this note shown. */
  exception?: { note: string };
  /** Earlier filers of the same firm's 13F: used for quarters this CIK did not report. */
  earlierCiks?: string[];
}

export interface SecurityRecord {
  cusip: string;
  ticker: string | null;
  name: string | null;
  figi: string | null;
  security_type: string | null;
  sector: Sector | null;
  sic: string | null;
  issuer_cik: string | null;
  mapped_by: "openfigi" | "sec-name" | null;
}

export interface QuarterPayload {
  cik: string;
  period: string;
  filed_date: string;
  first_filed: string;
  amended: boolean;
  total_value: number;
  positions: number;
  options_value: number;
  options_count: number;
  top1_pct: number;
  top5_pct: number;
  top10_pct: number;
  retained_pct: number | null;
  headline: QuarterHeadline | null;
  filings: {
    accession: string;
    form: string;
    amendment_type: AmendmentType | null;
    filed_date: string;
    source_url: string;
    in_effect: boolean;
    row_count: number;
    entry_total_filed: number | null;
    value_total_filed: number | null;
    totals_match: boolean | null;
    thousands_assumed: boolean;
    parser_version: number;
  }[];
  holdings: {
    cusip: string;
    kind: HoldingKind;
    share_type: ShareType;
    value: number;
    shares: number;
    weight: number | null;
    issuer_name: string;
    title_of_class: string;
    source_rows: number;
  }[];
}

/** Where a filing lives on EDGAR, for the "original filing" link. */
export function filingUrl(cik: string, accession: string): string {
  return `https://www.sec.gov/Archives/edgar/data/${Number(cik)}/${accession.replace(/-/g, "")}/${accession}-index.htm`;
}

/**
 * One quarter as the database stores it: the merged holdings with their
 * weights, the figures, and what changed against the quarter before
 * (`previous` is that quarter's holdings, or null when it is not on record).
 */
export function quarterPayload(cik: string, quarter: Quarter, previous: Holding[] | null, filerCik: string = cik): QuarterPayload {
  const stats = quarterStats(quarter.holdings);
  return {
    cik,
    period: quarter.period,
    filed_date: quarter.filedDate,
    first_filed: quarter.firstFiled,
    amended: quarter.amended,
    total_value: stats.totalValue,
    positions: stats.positions,
    options_value: stats.optionsValue,
    options_count: stats.optionsCount,
    top1_pct: stats.top1,
    top5_pct: stats.top5,
    top10_pct: stats.top10,
    retained_pct: retainedShare(previous, quarter.holdings),
    headline: previous ? quarterHeadline(diffQuarters(quarter.holdings, previous)) : null,
    filings: quarter.filings.map((f) => ({
      accession: f.accession,
      form: f.form,
      amendment_type: f.amendmentType,
      filed_date: f.filedDate,
      source_url: filingUrl(filerCik, f.accession),
      in_effect: f.inEffect,
      row_count: f.rows,
      entry_total_filed: f.entryTotalFiled,
      value_total_filed: f.valueTotalFiled,
      totals_match: f.totalsMatch,
      thousands_assumed: f.thousandsAssumed,
      parser_version: FORM13F_PARSER_VERSION,
    })),
    holdings: quarter.holdings.map((h) => ({
      cusip: h.cusip,
      kind: h.kind,
      share_type: h.shareType,
      value: h.value,
      shares: h.shares,
      weight: weightOf(h, stats.totalValue),
      issuer_name: h.issuer,
      title_of_class: h.titleOfClass,
      source_rows: h.sourceRows,
    })),
  };
}

/** Which 13F holdings reports a filer's EDGAR submissions list holds, newest first. */
export function list13FFilings(
  recent: { accessionNumber: string[]; filingDate: string[]; reportDate?: string[]; form: string[] } | null | undefined,
  sincePeriod?: string,
): { accession: string; form: string; filedDate: string; period: string }[] {
  if (!recent || !Array.isArray(recent.form)) return [];
  const out: { accession: string; form: string; filedDate: string; period: string }[] = [];
  for (let i = 0; i < recent.form.length; i++) {
    const form = recent.form[i];
    if (form !== "13F-HR" && form !== "13F-HR/A") continue;
    const period = recent.reportDate?.[i] ?? "";
    if (!/^\d{4}-\d{2}-\d{2}$/.test(period)) continue;
    if (sincePeriod && period < sincePeriod) continue;
    out.push({ accession: recent.accessionNumber[i], form, filedDate: recent.filingDate[i], period });
  }
  return out.sort((a, b) => b.period.localeCompare(a.period) || b.filedDate.localeCompare(a.filedDate));
}

/** The last day of the `count` most recent finished quarters on `today` (YYYY-MM-DD), newest first. */
export function recentPeriods(today: string, count: number): string[] {
  const [y, m] = today.split("-").map(Number);
  const ends = ["03-31", "06-30", "09-30", "12-31"];
  let year = y;
  let quarter = Math.ceil(m / 3) - 1; // the last finished quarter, 1-based; 0 means Q4 of last year
  if (`${y}-${ends[Math.ceil(m / 3) - 1]}` < today) quarter = Math.ceil(m / 3);
  const out: string[] = [];
  while (out.length < count) {
    if (quarter === 0) {
      quarter = 4;
      year -= 1;
    }
    out.push(`${year}-${ends[quarter - 1]}`);
    quarter -= 1;
  }
  return out;
}

// ---------------------------------------------------------------------------
// Ticker by name (fallback when OpenFIGI has no answer for a CUSIP)

const NAME_NOISE = /\b(THE|INC|INCORPORATED|CORP|CORPORATION|CO|COMPANY|COS|LTD|LIMITED|PLC|LLC|LP|NV|SA|AG|SE|HOLDINGS?|HLDGS?|GROUP|GRP|TRUST|TR|CLASS|CL|COM|COMMON|STOCK|STK|CAP|SHS|SHARES|ORD|ADR|ADS|SPONSORED|SPON|NEW|DEL|DE)\b/g;

/**
 * A company name reduced to what identifies it, so "ALPHABET INC CL A" on a
 * 13F and "Alphabet Inc." in the SEC's ticker list compare equal. Legal
 * forms, share-class words and punctuation go; "&" is "AND".
 */
export function nameKey(name: string | null | undefined): string {
  return xmlText(name)
    .toUpperCase()
    .replace(/&/g, " AND ")
    .replace(/[^A-Z0-9 ]/g, " ")
    .replace(NAME_NOISE, " ")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/ [A-C]$/, "");
}

/**
 * An index of the SEC's ticker list by name key. A key shared by two
 * different companies is dropped: a name that could be either is no match.
 * Several tickers of one company (share classes) keep the first listed.
 */
export function nameIndex(entries: { cik: string; ticker: string; title: string }[]): Map<string, { cik: string; ticker: string }> {
  const index = new Map<string, { cik: string; ticker: string } | null>();
  for (const e of entries) {
    const key = nameKey(e.title);
    if (key.length < 3) continue;
    const existing = index.get(key);
    if (existing === undefined) index.set(key, { cik: e.cik, ticker: e.ticker });
    else if (existing && existing.cik !== e.cik) index.set(key, null);
  }
  const out = new Map<string, { cik: string; ticker: string }>();
  for (const [key, value] of index) if (value) out.set(key, value);
  return out;
}
