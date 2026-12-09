/**
 * Funds: what the app says about the holdings large investment firms report
 * on SEC Form 13F. Pure functions: the wording, the comparisons and the
 * chart geometry, with tests. The parsing and the arithmetic that the backend
 * shares live in supabase/functions/_shared/form13f.ts.
 *
 * Three things every screen keeps in view:
 *   * a 13F is a snapshot of a quarter's last day, published up to 45 days
 *     later. Every figure is shown with its as-of date and never as "now";
 *   * it lists long US-listed positions only. Options are listed apart with
 *     the value of the shares under them, and are in no total or weight;
 *   * a change is read from the share count, because a position's value also
 *     moves with the price.
 */

import {
  type ChangeKind,
  diffQuarters,
  type HoldingKind,
  issuerName,
  type PositionChange,
  type QuarterHeadline,
  type QuarterMove,
  quarterLabel,
  roundedPercents,
  type Sector,
  sectorBreakdown,
  type SectorSlice,
  type ShareType,
} from "../../supabase/functions/_shared/form13f";
import { ApiError } from "./errors";
import { formatCompactCurrency } from "./format";
import { countWord, type Phrase, shortCompany, spelledAmount } from "./headline";

export { quarterLabel, roundedPercents, SECTORS, sectorBreakdown } from "../../supabase/functions/_shared/form13f";
export type { ChangeKind, HoldingKind, PositionChange, QuarterHeadline, QuarterMove, Sector, SectorSlice, ShareType } from "../../supabase/functions/_shared/form13f";

// ---------------------------------------------------------------------------
// Rows as the app reads them

export interface TopHolding {
  cusip: string;
  ticker: string | null;
  name: string | null;
  weight: number | null;
  value: number | null;
  company_id: string | null;
  logo_url: string | null;
}

export interface Fund {
  id: string;
  cik: string;
  slug: string;
  name: string;
  manager: string | null;
  descriptor: string | null;
  website: string | null;
  logo_url: string | null;
  kind: string;
  note: string | null;
  tracked: boolean;
  selection_rank: number | null;
  latest_period: string | null;
  latest_filed: string | null;
  total_value: number | null;
  positions: number | null;
  top10_pct: number | null;
  headline: QuarterHeadline | null;
  top_holdings: TopHolding[] | null;
}

export interface FundQuarter {
  fund_id: string;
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
}

export interface FundFiling {
  id: string;
  accession: string;
  form: string;
  amendment_type: string | null;
  period: string;
  filed_date: string;
  source_url: string;
  in_effect: boolean;
}

export interface HoldingCompany {
  id: string;
  ticker: string;
  company_name: string;
  logo_url: string | null;
}

export interface HoldingSecurity {
  ticker: string | null;
  name: string | null;
  sector: string | null;
  security_type: string | null;
  company: HoldingCompany | null;
}

export interface FundHolding {
  id: number | string;
  cusip: string;
  kind: HoldingKind;
  share_type: ShareType;
  value: number;
  shares: number;
  /** Share of the fund's reported value (0 to 1); null for an option. */
  weight: number | null;
  issuer_name: string;
  title_of_class: string | null;
  security: HoldingSecurity | null;
}

/** One fund's position in a company, for the company page. */
export interface CompanyFundHolding extends Omit<FundHolding, "security"> {
  period: string;
  fund: Pick<Fund, "id" | "slug" | "name" | "manager" | "logo_url" | "latest_period" | "latest_filed" | "total_value"> & {
    /** The fund has a quarter before its latest on record, so a change can be stated. */
    has_previous: boolean;
  };
}

/**
 * True when the backend answered that the funds tables do not exist: the app
 * was built with this feature before the backend was given it. Screens say so
 * plainly instead of showing an error.
 */
export function fundsNotSwitchedOn(error: unknown): boolean {
  if (!(error instanceof ApiError)) return false;
  if (error.code === "PGRST205" || error.code === "PGRST200" || error.code === "42P01") return true;
  return /\b(funds|fund_|securities)/.test(error.message) && /(schema cache|does not exist|could not find)/i.test(error.message);
}

// ---------------------------------------------------------------------------
// Dates: always "as of", never "now"

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

function dayParts(day: string | null | undefined): [number, number, number] | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(day ?? "");
  return m ? [Number(m[1]), Number(m[2]), Number(m[3])] : null;
}

/** "Sep 30, 2026": a quarter's end is always written with its year. */
export function longDay(day: string | null | undefined): string {
  const p = dayParts(day);
  return p ? `${MONTHS[p[1] - 1]} ${p[2]}, ${p[0]}` : "—";
}

/** "Nov 14", or "Feb 14, 2027" when the year differs from `sameYearAs`. */
export function shortDay(day: string | null | undefined, sameYearAs?: string | null): string {
  const p = dayParts(day);
  if (!p) return "—";
  const other = dayParts(sameYearAs);
  return other && other[0] === p[0] ? `${MONTHS[p[1] - 1]} ${p[2]}` : `${MONTHS[p[1] - 1]} ${p[2]}, ${p[0]}`;
}

/** "Holdings as of Sep 30, 2026 · filed Nov 14": the line every funds screen carries. */
export function asOfLine(period: string | null | undefined, filed: string | null | undefined): string {
  if (!period) return "No holdings report on record";
  return filed ? `Holdings as of ${longDay(period)} · filed ${shortDay(filed, period)}` : `Holdings as of ${longDay(period)}`;
}

/** The same, for a row's small-caps line: "As of Sep 30 · filed Nov 14" (the year only when it is not this one). */
export function asOfShort(period: string | null | undefined, filed: string | null | undefined, now: number = Date.now()): string {
  if (!period) return "No report on record";
  const thisYear = `${new Date(now).getFullYear()}-01-01`;
  return filed ? `As of ${shortDay(period, thisYear)} · filed ${shortDay(filed, thisYear)}` : `As of ${shortDay(period, thisYear)}`;
}

/** Whole days between two YYYY-MM-DD days. */
export function daysBetween(from: string, to: string): number {
  const a = dayParts(from);
  const b = dayParts(to);
  if (!a || !b) return 0;
  return Math.round((Date.UTC(b[0], b[1] - 1, b[2]) - Date.UTC(a[0], a[1] - 1, a[2])) / 86_400_000);
}

/** "46 days old": how far behind the quarter's end today is. Never negative. */
export function ageLine(period: string | null | undefined, now: number = Date.now()): string | null {
  if (!period) return null;
  const today = new Date(now);
  const iso = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, "0")}-${String(today.getDate()).padStart(2, "0")}`;
  const days = Math.max(0, daysBetween(period, iso));
  return `${days} day${days === 1 ? "" : "s"} old`;
}

// ---------------------------------------------------------------------------
// Figures

/** A weight as "12.3%"; a sliver as "<0.1%"; nothing for an option. */
export function formatWeight(weight: number | null | undefined, digits = 1): string {
  if (weight === null || weight === undefined || !Number.isFinite(weight)) return "—";
  const pct = weight * 100;
  const floor = 10 ** -digits;
  if (pct > 0 && pct < floor) return `<${floor.toFixed(digits)}%`;
  return `${pct.toFixed(digits)}%`;
}

/** "12.4M shares", "850K shares", "1,250 shares"; a note's principal amount as dollars. */
export function sharesLabel(shares: number, shareType: ShareType = "SH"): string {
  if (shareType === "PRN") return `${formatCompactCurrency(shares)} principal`;
  const compact = shares >= 1e9 ? `${(shares / 1e9).toFixed(2)}B` : shares >= 1e6 ? `${(shares / 1e6).toFixed(1)}M` : shares >= 1e4 ? `${Math.round(shares / 1e3)}K` : Math.round(shares).toLocaleString("en-US");
  return `${compact} share${shares === 1 ? "" : "s"}`;
}

/** A change in share count as "+12%", "−40%", "+0.4%", "13x"; a true minus, like every move in the app. */
export function sharesChangeLabel(change: number | null | undefined): string {
  if (change === null || change === undefined || !Number.isFinite(change)) return "";
  const pct = Math.abs(change * 100);
  // Ten times the shares or more reads as a multiple of the old count: +1,100% is "12x" (12 times as many).
  if (change >= 10) return `${Math.round(1 + change)}x`;
  const text = pct >= 10 ? pct.toFixed(0) : pct.toFixed(1).replace(/\.0$/, "");
  return `${change >= 0 ? "+" : "−"}${text}%`;
}

export type ChangeTone = "buy" | "sell" | "neutral";

/** A position's change as a short tag and its tone: "New", "+12%", "−40%", "Sold all"; nothing for a holding left alone. */
export function changeTag(change: Pick<PositionChange, "kind" | "sharesChange"> | null | undefined): { text: string; tone: ChangeTone } | null {
  if (!change) return null;
  if (change.kind === "new") return { text: "New", tone: "buy" };
  if (change.kind === "exited") return { text: "Sold all", tone: "sell" };
  if (change.kind === "added") return { text: sharesChangeLabel(change.sharesChange), tone: "buy" };
  if (change.kind === "trimmed") return { text: sharesChangeLabel(change.sharesChange), tone: "sell" };
  return null;
}

/** The same, said aloud: "new position", "shares up 12%", "shares down 40%", "sold entirely", "unchanged". */
export function changeSpoken(change: Pick<PositionChange, "kind" | "sharesChange"> | null | undefined): string {
  if (!change) return "";
  const pct = change.sharesChange === null ? "" : `${Math.abs(change.sharesChange * 100).toFixed(Math.abs(change.sharesChange) >= 0.1 ? 0 : 1)}%`;
  if (change.kind === "new") return "new position";
  if (change.kind === "exited") return "sold entirely";
  if (change.kind === "added") return `shares up ${pct}`;
  if (change.kind === "trimmed") return `shares down ${pct}`;
  return "shares unchanged";
}

// ---------------------------------------------------------------------------
// Names

const CLASS_WORDS = /\s+(CL(ASS)? [A-Z]|COM( NEW)?|CAP STK( CL [A-Z])?|ORD( SHS)?|SHS|SPONSORED ADS|SPON ADS?|SPONSORED ADR|ADR|ADS|NEW|DEL)$/i;

/** What a holding is called: the company's name as the app shortens it, else the filed name set in ordinary case. */
export function holdingName(h: Pick<FundHolding, "issuer_name" | "security">): string {
  const company = h.security?.company;
  if (company) return shortCompany(company.company_name, company.ticker);
  return issuerName((h.security?.name ?? h.issuer_name).replace(CLASS_WORDS, ""));
}

/** The ticker to show, when one is known. */
export function holdingTicker(h: Pick<FundHolding, "security">): string | null {
  return h.security?.company?.ticker ?? h.security?.ticker ?? null;
}

export function holdingSector(h: Pick<FundHolding, "security">): string {
  return h.security?.sector ?? "Unclassified";
}

/** A filed issuer name, shortened for a sentence: "APPLE INC" as "Apple". */
export function moveName(move: Pick<QuarterMove, "issuer">, known?: string | null): string {
  if (known) return known;
  return shortCompany(issuerName(move.issuer.replace(CLASS_WORDS, "")));
}

// ---------------------------------------------------------------------------
// A quarter's positions with what changed

export interface PositionRow {
  key: string;
  holding: FundHolding;
  /** Null when there is no earlier quarter to compare with, and for options. */
  change: PositionChange | null;
  sector: string;
}

export interface ExitRow {
  key: string;
  /** Last quarter's holding. */
  holding: FundHolding;
  change: PositionChange;
}

const diffable = (h: FundHolding) => ({ cusip: h.cusip, kind: h.kind, shareType: h.share_type, value: h.value, shares: h.shares, issuer: h.issuer_name, titleOfClass: h.title_of_class ?? "" });
const rowKey = (h: Pick<FundHolding, "cusip" | "kind" | "share_type">) => `${h.cusip}|${h.kind}|${h.share_type}`;

/**
 * This quarter's holdings, largest first, each with its change against the
 * quarter before (`previous` null: nothing to compare with, so no change is
 * claimed), the positions sold out of, and the options listed apart.
 */
export function quarterPositions(current: FundHolding[], previous: FundHolding[] | null): { longs: PositionRow[]; options: PositionRow[]; exits: ExitRow[]; changes: PositionChange[] } {
  const changes = previous ? diffQuarters(current.map(diffable), previous.map(diffable)) : [];
  const byKey = new Map(changes.map((c) => [`${c.cusip}|${c.shareType}`, c]));
  const row = (h: FundHolding): PositionRow => ({ key: rowKey(h), holding: h, change: h.kind === "long" && previous ? byKey.get(`${h.cusip}|${h.share_type}`) ?? null : null, sector: holdingSector(h) });
  const sorted = [...current].sort((a, b) => b.value - a.value || a.cusip.localeCompare(b.cusip));
  const before = new Map((previous ?? []).filter((h) => h.kind === "long").map((h) => [`${h.cusip}|${h.share_type}`, h]));
  const exits = changes
    .filter((c) => c.kind === "exited")
    .map((c) => ({ change: c, holding: before.get(`${c.cusip}|${c.shareType}`) }))
    .filter((e): e is { change: PositionChange; holding: FundHolding } => !!e.holding)
    .map((e) => ({ key: `exit|${rowKey(e.holding)}`, ...e }));
  return { longs: sorted.filter((h) => h.kind === "long").map(row), options: sorted.filter((h) => h.kind !== "long").map(row), exits, changes };
}

export type HoldingSort = "weight" | "change" | "name";

/**
 * The holdings list as filtered and sorted on screen. The search looks at
 * the ticker, the company name and the filed name; "change" puts the largest
 * changes in share count first, new positions before everything.
 */
export function filterPositions(rows: PositionRow[], options: { query?: string; sector?: string | null; sort?: HoldingSort }): PositionRow[] {
  const query = (options.query ?? "").trim().toLowerCase();
  let out = rows;
  if (options.sector) out = out.filter((r) => r.sector === options.sector);
  if (query) {
    out = out.filter((r) => {
      const ticker = (holdingTicker(r.holding) ?? "").toLowerCase();
      return ticker.startsWith(query) || holdingName(r.holding).toLowerCase().includes(query) || r.holding.issuer_name.toLowerCase().includes(query);
    });
  }
  const sort = options.sort ?? "weight";
  if (sort === "name") return [...out].sort((a, b) => holdingName(a.holding).localeCompare(holdingName(b.holding)));
  if (sort === "change") {
    const size = (r: PositionRow) => (!r.change || r.change.kind === "held" ? -1 : r.change.kind === "new" ? Number.MAX_VALUE : Math.abs(r.change.sharesChange ?? 0));
    return [...out].sort((a, b) => size(b) - size(a) || b.holding.value - a.holding.value);
  }
  return out;
}

/** The changes of one kind, largest first: by value for new positions and exits, by change in share count otherwise. */
export function changesOfKind(rows: PositionRow[], exits: ExitRow[], kind: ChangeKind): (PositionRow | ExitRow)[] {
  if (kind === "exited") return [...exits].sort((a, b) => b.change.previousValue - a.change.previousValue);
  const of = rows.filter((r) => r.change?.kind === kind);
  if (kind === "new") return of.sort((a, b) => b.holding.value - a.holding.value);
  return of.sort((a, b) => Math.abs(b.change?.sharesChange ?? 0) - Math.abs(a.change?.sharesChange ?? 0) || b.holding.value - a.holding.value);
}

// ---------------------------------------------------------------------------
// Sectors

export interface SectorRow extends SectorSlice {
  /** For display: the slices' percentages add up to exactly 100.0. */
  percent: number;
}

/** A portfolio by sector with percentages that sum to exactly 100.0, largest first, "Unclassified" last. */
export function sectorRows(longs: PositionRow[]): SectorRow[] {
  const slices = sectorBreakdown(longs.map((r) => ({ kind: r.holding.kind, value: r.holding.value, sector: r.sector })));
  const percents = roundedPercents(slices.map((s) => s.weight));
  return slices.map((s, i) => ({ ...s, percent: percents[i] }));
}

/** The share of reported value that has a sector: what "Unclassified" leaves. */
export function classifiedShare(rows: SectorRow[]): number {
  return rows.reduce((s, r) => s + (r.sector === "Unclassified" ? 0 : r.weight), 0);
}

// ---------------------------------------------------------------------------
// The portfolio donut

/** One slice of the portfolio donut, and its row in the key under it. */
export interface DonutSlice {
  key: string;
  /** What the key and the centre call it: the company, the sector, "Everything else", "Other". */
  label: string;
  /** Share of the reported long value (0 to 1). The slices sum to 1. */
  weight: number;
  /** For display: the slices' percentages add up to exactly 100.0. */
  percent: number;
  value: number;
  /** How many positions the slice stands for. */
  count: number;
  /** A single position (Holdings). */
  row?: PositionRow;
  /** A sector (Sectors); null for the slice that gathers the small ones. */
  sector?: string | null;
  /** The small sectors gathered into "Other", each with its own exact percentage. */
  members?: SectorRow[];
}

/** Positions named in the donut before the rest become "Everything else". */
export const DONUT_HOLDINGS = 8;
/** Sectors under this share of the value are gathered into one "Other" slice. */
export const DONUT_SECTOR_MIN = 0.02;

/**
 * The portfolio by position: the largest `shown` one slice each, then one
 * slice for everything else, largest first. Weights are shares of the long
 * value; the percentages are rounded together so they add up to 100.0.
 */
export function holdingSlices(longs: PositionRow[], shown = DONUT_HOLDINGS): DonutSlice[] {
  const total = longs.reduce((s, r) => s + Math.max(0, r.holding.value), 0);
  if (total <= 0) return [];
  const named = longs.slice(0, shown);
  const rest = longs.slice(shown);
  const restValue = rest.reduce((s, r) => s + Math.max(0, r.holding.value), 0);
  const parts: Omit<DonutSlice, "percent">[] = named.map((r) => ({ key: r.key, label: holdingName(r.holding), weight: r.holding.value / total, value: r.holding.value, count: 1, row: r }));
  if (rest.length > 0 && restValue > 0) parts.push({ key: "rest", label: "Everything else", weight: restValue / total, value: restValue, count: rest.length });
  const percents = roundedPercents(parts.map((p) => p.weight));
  return parts.map((p, i) => ({ ...p, percent: percents[i] }));
}

/**
 * The portfolio by sector: every sector of at least `min` of the value one
 * slice each, "Unclassified" last, and the smaller ones gathered into one
 * "Other" slice before it. Each sector keeps the percentage it has in the
 * full list (`sectorRows`, which adds up to 100.0), and "Other" is the sum
 * of its members', so the key still adds up to exactly 100.0.
 */
export function sectorSlices(rows: SectorRow[], min = DONUT_SECTOR_MIN): DonutSlice[] {
  const slice = (r: SectorRow): DonutSlice => ({ key: r.sector, label: r.sector, weight: r.weight, percent: r.percent, value: r.value, count: r.positions, sector: r.sector });
  const big = rows.filter((r) => r.weight >= min || r.sector === "Unclassified");
  const small = rows.filter((r) => !big.includes(r));
  // A single small sector is shown by its own name: "Other" would hide it for nothing.
  if (small.length <= 1) return rows.map(slice);
  const other: DonutSlice = {
    key: "other",
    label: "Other",
    weight: small.reduce((s, r) => s + r.weight, 0),
    // Summed in tenths, so 1.2 + 0.7 is 1.9 and not 1.9000000000000001.
    percent: small.reduce((s, r) => s + Math.round(r.percent * 10), 0) / 10,
    value: small.reduce((s, r) => s + r.value, 0),
    count: small.reduce((s, r) => s + r.positions, 0),
    sector: null,
    members: small,
  };
  const named = big.filter((r) => r.sector !== "Unclassified").map(slice);
  const unclassified = big.filter((r) => r.sector === "Unclassified").map(slice);
  return [...named, other, ...unclassified];
}

/** The donut in one sentence, for a screen reader: "Apple 22.0%, American Express 17.1%, ...". */
export function donutSummary(slices: DonutSlice[], by: "holdings" | "sectors"): string {
  if (slices.length === 0) return "No positions.";
  const parts = slices.map((s) => `${s.label}${s.members ? ` (${s.members.map((m) => m.sector).join(", ")})` : ""} ${s.percent.toFixed(1)}%`);
  return `${by === "holdings" ? "Largest positions" : "By sector"}, as a share of reported value: ${parts.join(", ")}.`;
}

// ---------------------------------------------------------------------------
// Sentences

const positionsWord = (n: number) => `${countWord(n, true)} position${n === 1 ? "" : "s"}`;

/** The sentence at the top of a fund's page: what it reported and how concentrated it is. */
export function fundLead(quarter: Pick<FundQuarter, "total_value" | "positions" | "top10_pct" | "top1_pct">, topName: string | null): Phrase {
  if (quarter.positions === 0) return [{ text: "Reported no long positions." }];
  const out: Phrase = [{ text: "Reported " }, { text: spelledAmount(quarter.total_value) }, { text: ` in ${positionsWord(quarter.positions)}.` }];
  if (quarter.positions > 10) out.push({ text: ` The ten largest are ${Math.round(quarter.top10_pct * 100)}% of it.` });
  else if (topName && quarter.positions > 1) out.push({ text: ` ${topName} is ${Math.round(quarter.top1_pct * 100)}% of it.` });
  return out;
}

/** How many positions a fund opened, added to, reduced and sold out of against the quarter before. */
export interface QuarterCounts {
  opened: number;
  added: number;
  trimmed: number;
  exited: number;
}

/**
 * A quarter's changes as one sentence, each count marked in its colour (the
 * buying green, the selling the app's red): "Opened 14 positions and added
 * to 21. Reduced 30 and sold out of nine." A side with nothing on it is left
 * out; null when no position changed. Counts are words while every one is
 * small, and digits for all of them once any needs digits.
 */
export function quarterChangeLead(c: QuarterCounts): Phrase | null {
  const largest = Math.max(c.opened, c.added, c.trimmed, c.exited);
  if (!(largest > 0)) return null;
  const n = (count: number) => (largest > 12 ? String(count) : countWord(count, true));
  const positions = (count: number) => `${n(count)} position${count === 1 ? "" : "s"}`;
  const out: Phrase = [];
  if (c.opened > 0 && c.added > 0) out.push({ text: "Opened " }, { text: positions(c.opened), mark: "buy" }, { text: " and added to " }, { text: n(c.added), mark: "buy" }, { text: "." });
  else if (c.opened > 0) out.push({ text: "Opened " }, { text: positions(c.opened), mark: "buy" }, { text: "." });
  else if (c.added > 0) out.push({ text: "Added to " }, { text: positions(c.added), mark: "buy" }, { text: "." });
  // The second sentence leans on the first for its noun ("Reduced 30"); standing alone it names it ("Reduced 30 positions").
  const second = out.length > 0;
  const lead = second ? " " : "";
  if (c.trimmed > 0 && c.exited > 0) out.push({ text: `${lead}Reduced ` }, { text: second ? n(c.trimmed) : positions(c.trimmed), mark: "sell" }, { text: " and sold out of " }, { text: n(c.exited), mark: "sell" }, { text: "." });
  else if (c.trimmed > 0) out.push({ text: `${lead}Reduced ` }, { text: second ? n(c.trimmed) : positions(c.trimmed), mark: "sell" }, { text: "." });
  else if (c.exited > 0) out.push({ text: `${lead}Sold out of ` }, { text: second ? n(c.exited) : positions(c.exited), mark: "sell" }, { text: "." });
  return out;
}

/**
 * A quarter's changes in a few words, for a list row: "Opened 2, sold out of
 * 1 · biggest new Apple". Says so when nothing changed, and when there is no
 * earlier quarter to compare with.
 */
export function headlineLine(headline: QuarterHeadline | null | undefined, names: (move: QuarterMove) => string = (m) => moveName(m)): string {
  if (!headline) return "First quarter on record";
  // The two that say most, in this order: positions opened, sold out of, added to, reduced.
  const all: string[] = [];
  if (headline.opened) all.push(`opened ${headline.opened}`);
  if (headline.exited) all.push(`sold out of ${headline.exited}`);
  if (headline.added) all.push(`added to ${headline.added}`);
  if (headline.trimmed) all.push(`reduced ${headline.trimmed}`);
  if (all.length === 0) return "No change in any position";
  const counts = all.slice(0, 2).map((c, i) => (i === 0 ? c[0].toUpperCase() + c.slice(1) : c));
  // The one move named is of the first kind counted, so the line never names a move it did not count.
  const move = headline.biggestNew ?? headline.biggestExit ?? headline.biggestAdd ?? headline.biggestTrim;
  const tail = !move
    ? null
    : move.kind === "new"
      ? `biggest new ${names(move)}`
      : move.kind === "added"
        ? `biggest add ${names(move)}`
        : move.kind === "trimmed"
          ? `biggest cut ${names(move)}`
          : `biggest exit ${names(move)}`;
  return tail ? `${counts.join(", ")} · ${tail}` : counts.join(", ");
}

export interface FundMove {
  fund: Fund;
  move: QuarterMove;
  /** Dollars that say how large the move was: the new position, the position sold, or the shares added or cut at the quarter-end price. */
  size: number;
}

/**
 * What a move was worth, so moves of different kinds can be compared: a new
 * position's value, a sold position's last reported value, and for an
 * addition or a cut the shares bought or sold at the quarter-end price
 * (worked back from the change in share count, not from the change in value,
 * which also holds the price move).
 */
export function moveSize(move: QuarterMove): number {
  if (move.kind === "new" || move.kind === "exited") return move.value;
  const change = move.sharesChange ?? 0;
  if (change <= -1) return move.value;
  return Math.abs(move.value * (change / (1 + change)));
}

/**
 * The most notable move of the quarter across the followed funds: the
 * largest by `moveSize` among each fund's biggest new position, exit,
 * addition and cut, looking only at funds that have reported the newest
 * quarter on record (an older quarter's move is not news).
 */
export function pickFundMove(funds: Fund[]): FundMove | null {
  const newest = funds.map((f) => f.latest_period ?? "").sort().pop();
  if (!newest) return null;
  let best: FundMove | null = null;
  for (const fund of funds) {
    if (fund.latest_period !== newest || !fund.headline) continue;
    for (const move of [fund.headline.biggestNew, fund.headline.biggestExit, fund.headline.biggestAdd, fund.headline.biggestTrim]) {
      if (!move) continue;
      const size = moveSize(move);
      if (!best || size > best.size) best = { fund, move, size };
    }
  }
  return best;
}

/** The lead sentence for a move, its key figure marked: green for buying, the app's red for selling. */
export function fundMoveLead(m: FundMove, company?: string | null): Phrase {
  const name = moveName(m.move, company);
  const fund = m.fund.name;
  if (m.move.kind === "new") return [{ text: `${fund} opened a ` }, { text: spelledAmount(m.move.value), mark: "buy" }, { text: ` position in ${name}.` }];
  if (m.move.kind === "exited") return [{ text: `${fund} sold all of its ` }, { text: spelledAmount(m.move.value), mark: "sell" }, { text: ` position in ${name}.` }];
  const pct = `${Math.abs((m.move.sharesChange ?? 0) * 100).toFixed(Math.abs(m.move.sharesChange ?? 0) >= 0.1 ? 0 : 1)}%`;
  if (m.move.kind === "added") return [{ text: `${fund} added ` }, { text: pct, mark: "buy" }, { text: ` to its ${name} stake, now ${spelledAmount(m.move.value)}.` }];
  return [{ text: `${fund} cut its ${name} stake by ` }, { text: pct, mark: "sell" }, { text: `, to ${spelledAmount(m.move.value)}.` }];
}

export type FundSort = "size" | "changed";

/** The list's order: by reported value, or by how much of the portfolio changed in the quarter. */
export function sortFunds(funds: Fund[], sort: FundSort): Fund[] {
  const value = (f: Fund) => f.total_value ?? -1;
  if (sort === "changed") return [...funds].sort((a, b) => (b.headline?.changedShare ?? -1) - (a.headline?.changedShare ?? -1) || value(b) - value(a));
  return [...funds].sort((a, b) => value(b) - value(a) || a.name.localeCompare(b.name));
}

/**
 * How the followed funds stand on the newest quarter: its label and how many
 * of them have reported it. Reports arrive over six weeks, so for a while
 * the list mixes two quarters and says so.
 */
export function reportingProgress(funds: Fund[]): { period: string; label: string; reported: number; total: number } | null {
  const periods = funds.map((f) => f.latest_period).filter((p): p is string => !!p).sort();
  const period = periods[periods.length - 1];
  if (!period) return null;
  return { period, label: quarterLabel(period), reported: funds.filter((f) => f.latest_period === period).length, total: funds.length };
}

/** Two letters to stand in for a fund's logo: the initials of its first two words, small words skipped. */
export function fundInitials(name: string): string {
  const words = name.replace(/[^A-Za-z0-9 ]/g, " ").split(/\s+/).filter((w) => w && !/^(the|of|and|co|inc|llc|lp)$/i.test(w));
  if (words.length === 0) return "?";
  if (words.length === 1) return words[0].slice(0, 2).toUpperCase();
  return (words[0][0] + words[1][0]).toUpperCase();
}

// ---------------------------------------------------------------------------
// A company's holders

export interface CompanyHolder {
  fund: CompanyFundHolding["fund"];
  /** The fund's latest quarter. */
  period: string;
  /** Null when the fund no longer holds it (it did the quarter before). */
  holding: CompanyFundHolding | null;
  previous: CompanyFundHolding | null;
  kind: ChangeKind | null;
  sharesChange: number | null;
}

/**
 * Which followed funds hold a company in their latest reported quarter, and
 * what each did since the quarter before: built from every row the funds
 * reported for it. A fund that sold out last quarter is listed after the
 * holders; one that left earlier is not listed. A fund with no earlier
 * quarter on record gets no change (nothing is claimed).
 */
export function companyHolders(rows: CompanyFundHolding[]): CompanyHolder[] {
  const byFund = new Map<string, CompanyFundHolding[]>();
  for (const r of rows) {
    if (r.kind !== "long") continue;
    byFund.set(r.fund.id, [...(byFund.get(r.fund.id) ?? []), r]);
  }
  const out: CompanyHolder[] = [];
  for (const list of byFund.values()) {
    const fund = list[0].fund;
    const latest = fund.latest_period;
    if (!latest) continue;
    // A company's share classes are separate securities: add them together per quarter.
    const sum = (period: string): CompanyFundHolding | null => {
      const of = list.filter((r) => r.period === period);
      if (of.length === 0) return null;
      return { ...of[0], value: of.reduce((s, r) => s + r.value, 0), shares: of.reduce((s, r) => s + r.shares, 0), weight: of.reduce((s, r) => s + (r.weight ?? 0), 0) };
    };
    const before = list.map((r) => r.period).filter((p) => p < latest).sort().pop();
    const holding = sum(latest);
    const previous = before && isPreviousQuarter(before, latest) ? sum(before) : null;
    if (!holding && !previous) continue;
    const comparable = fund.has_previous;
    const sharesChange = holding && previous && previous.shares > 0 ? (holding.shares - previous.shares) / previous.shares : null;
    const kind: ChangeKind | null = !comparable
      ? null
      : !holding
        ? "exited"
        : !previous
          ? "new"
          : sharesChange !== null && sharesChange > 0.001
            ? "added"
            : sharesChange !== null && sharesChange < -0.001
              ? "trimmed"
              : "held";
    out.push({ fund, period: latest, holding, previous, kind, sharesChange: holding ? sharesChange : -1 });
  }
  return out.sort((a, b) => Number(!a.holding) - Number(!b.holding) || (b.holding?.value ?? b.previous?.value ?? 0) - (a.holding?.value ?? a.previous?.value ?? 0));
}

/** True when `earlier` is the quarter right before `later`. */
export function isPreviousQuarter(earlier: string, later: string): boolean {
  const days = daysBetween(earlier, later);
  return days >= 85 && days <= 95;
}

/** The sentence over a company's holders: "Three of the funds the app follows hold it." */
export function companyHoldersLine(holders: CompanyHolder[]): string {
  const holding = holders.filter((h) => h.holding);
  const bought = holding.filter((h) => h.kind === "new" || h.kind === "added").length;
  const sold = holders.filter((h) => h.kind === "exited" || h.kind === "trimmed").length;
  if (holding.length === 0) return "None of the funds the app follows held it at their latest report.";
  const parts = [`${countWord(holding.length)} of the funds the app follows ${holding.length === 1 ? "holds" : "hold"} it`];
  const moves: string[] = [];
  if (bought) moves.push(`${countWord(bought, true)} bought more or opened a position`);
  if (sold) moves.push(`${countWord(sold, true)} sold`);
  return moves.length ? `${parts[0]}: ${moves.join(", ")} in the latest quarter.` : `${parts[0]}.`;
}

// ---------------------------------------------------------------------------
// The notes behind the info button

export const FUND_NOTES = [
  "Investment firms that manage over $100 million of US-listed shares must list their holdings every quarter on SEC Form 13F. The list shows what they held on the quarter's last day, and they have 45 days to file it, so it is always weeks old. It is a snapshot, not what they hold today.",
  "A 13F covers long positions in US-listed shares and a few related securities. It leaves out short positions, cash, bonds, most foreign listings and private companies, so it is rarely the whole portfolio. Weights here are shares of the reported value, not of everything the firm manages.",
  "Put and call options are listed with the value of the shares they cover, not what the options cost. The app shows them in their own group and keeps them out of every total and weight.",
  "Changes are read from share counts: a position's value also moves with the price. A stock split between two quarters can look like buying or selling. The app follows firms whose lists are short and steady enough to read: under 150 positions, at least half the value in the ten largest, most positions kept from one quarter to the next.",
];
