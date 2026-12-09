/**
 * Congress trades: what the app reads, and the words and sums built from it.
 *
 * Members of Congress report stock trades within 45 days, with the amount as
 * a legal range ("$15,001 - $50,000"). Everything here keeps the range: an
 * amount is never turned into a single figure, and sums are sums of ranges.
 * Nothing in this file talks to the network, so all of it is tested.
 */

import type { Tables } from "../types/database";
import type { CompanySummary } from "./api";
import { ApiError } from "./errors";
import { countWord, type Phrase, shortCompany } from "./headline";

export type CongressMember = Pick<
  Tables<"congress_members">,
  "id" | "chamber" | "bioguide_id" | "first_name" | "last_name" | "full_name" | "party" | "state" | "district" | "trade_count" | "last_filed"
>;

export type CongressTransaction = Pick<
  Tables<"congress_transactions">,
  | "id"
  | "filing_id"
  | "member_id"
  | "company_id"
  | "ticker"
  | "asset_name"
  | "asset_type"
  | "asset_class"
  | "owner"
  | "action"
  | "partial"
  | "transaction_date"
  | "notification_date"
  | "filed_date"
  | "amount_min"
  | "amount_max"
  | "is_amendment"
  | "description"
  | "flags"
>;

/** A trade with who made it and, when the app covers the company, which company. */
export type CongressTrade = CongressTransaction & { member: CongressMember | null; company: CompanySummary | null };

export type CongressFiling = Pick<
  Tables<"congress_filings">,
  "id" | "doc_id" | "filed_date" | "source_url" | "status" | "unparsed_reason" | "transaction_count"
>;

/** How much of the record is readable: reports stored, and those that could not be read. */
export interface CongressFilers {
  filings: number;
  unparsed: number;
}

// ---------------------------------------------------------------------------
// Filters

export type CongressSide = "buys" | "sells";
export type CongressParty = "D" | "R";
/** The lower end of the smallest range shown. */
export type CongressSize = 15001 | 100001 | 1000001;

export interface CongressFilters {
  side: CongressSide | null;
  party: CongressParty | null;
  size: CongressSize | null;
}

export const NO_CONGRESS_FILTERS: CongressFilters = { side: null, party: null, size: null };

/** A stable name for a set of filters (query keys, test ids). */
export function congressFilterKey(f: CongressFilters): string {
  return [f.side ?? "all", f.party ?? "any", f.size ?? 0].join("-");
}

/** Does a trade belong in the list for these filters? (The backend applies the same rules.) */
export function matchesCongressFilters(t: Pick<CongressTrade, "action" | "amount_min" | "member">, f: CongressFilters): boolean {
  if (f.side === "buys" && t.action !== "purchase") return false;
  if (f.side === "sells" && t.action !== "sale") return false;
  if (f.party && t.member?.party !== f.party) return false;
  if (f.size && !(t.amount_min >= f.size)) return false;
  return true;
}

// ---------------------------------------------------------------------------
// "Not switched on yet"

/**
 * True when the backend answered that the Congress tables do not exist: the
 * app was built with this feature before the backend was given it. Screens
 * say so plainly instead of showing an error.
 */
export function congressNotSwitchedOn(error: unknown): boolean {
  if (!(error instanceof ApiError)) return false;
  if (error.code === "PGRST205" || error.code === "PGRST200" || error.code === "42P01") return true;
  return /congress_/.test(error.message) && /(schema cache|does not exist|could not find)/i.test(error.message);
}

// ---------------------------------------------------------------------------
// Amounts: always the range

const compact = (value: number): string => {
  const trim = (n: number) => (Number.isInteger(n) ? String(n) : n.toFixed(1).replace(/\.0$/, ""));
  if (value >= 1e9) return `$${trim(value / 1e9)}B`;
  if (value >= 1e6) return `$${trim(value / 1e6)}M`;
  if (value >= 1e3) return `$${trim(Math.round(value / 100) / 10)}K`;
  return `$${Math.round(value).toLocaleString("en-US")}`;
};

/** A legal range starts a dollar above a round figure ($15,001): show the round figure. */
const floorOf = (min: number) => (min > 1 && min % 1000 === 1 ? min - 1 : min);

/**
 * The range in a row: "$15K–$50K", "$1M–$5M", "Over $50M", and "$319" for
 * the few filers who wrote the dollar figure itself.
 */
export function amountRange(min: number, max: number | null): string {
  if (max === null) return `Over ${compact(floorOf(min))}`;
  if (max === min) return compact(min);
  return `${compact(floorOf(min))}–${compact(max)}`;
}

const spelled = (value: number): string => {
  const trim = (n: number) => n.toFixed(1).replace(/\.0$/, "");
  if (value >= 1e9) return `$${trim(value / 1e9)}\u00a0billion`;
  if (value >= 1e6) return `$${trim(value / 1e6)}\u00a0million`;
  return `$${Math.round(value).toLocaleString("en-US")}`;
};

/** The range in a sentence: "$15,000 to $50,000", "$1 million to $5 million", "more than $50 million". */
export function spelledRange(min: number, max: number | null): string {
  if (max === null) return `more than ${spelled(floorOf(min))}`;
  if (max === min) return spelled(min);
  return `${spelled(floorOf(min))} to ${spelled(max)}`;
}

/** The range for a screen reader: "15 thousand to 50 thousand dollars" is too much; the spelled range does. */
export const spokenRange = spelledRange;

/**
 * Several ranges added up: the lowest and highest the total can be. An
 * open-ended range has no top, so neither has the sum (`max` is null).
 */
export function sumRanges(rows: { amount_min: number; amount_max: number | null }[]): { min: number; max: number | null } | null {
  if (rows.length === 0) return null;
  let min = 0;
  let max: number | null = 0;
  for (const r of rows) {
    min += floorOf(r.amount_min);
    max = max === null || r.amount_max === null ? null : max + r.amount_max;
  }
  return { min, max };
}

/** "$240K–$1.1M" for a total, "At least $51M" when one of the ranges was open-ended. */
export function totalRange(rows: { amount_min: number; amount_max: number | null }[]): string {
  const sum = sumRanges(rows);
  if (!sum) return "None";
  if (sum.max === null) return `At least ${compact(sum.min)}`;
  return sum.max === sum.min ? compact(sum.min) : `${compact(sum.min)}–${compact(sum.max)}`;
}

// ---------------------------------------------------------------------------
// People

const STATES: Record<string, string> = {
  AL: "Alabama", AK: "Alaska", AZ: "Arizona", AR: "Arkansas", CA: "California", CO: "Colorado", CT: "Connecticut",
  DE: "Delaware", FL: "Florida", GA: "Georgia", HI: "Hawaii", ID: "Idaho", IL: "Illinois", IN: "Indiana", IA: "Iowa",
  KS: "Kansas", KY: "Kentucky", LA: "Louisiana", ME: "Maine", MD: "Maryland", MA: "Massachusetts", MI: "Michigan",
  MN: "Minnesota", MS: "Mississippi", MO: "Missouri", MT: "Montana", NE: "Nebraska", NV: "Nevada", NH: "New Hampshire",
  NJ: "New Jersey", NM: "New Mexico", NY: "New York", NC: "North Carolina", ND: "North Dakota", OH: "Ohio",
  OK: "Oklahoma", OR: "Oregon", PA: "Pennsylvania", RI: "Rhode Island", SC: "South Carolina", SD: "South Dakota",
  TN: "Tennessee", TX: "Texas", UT: "Utah", VT: "Vermont", VA: "Virginia", WA: "Washington", WV: "West Virginia",
  WI: "Wisconsin", WY: "Wyoming", DC: "District of Columbia", PR: "Puerto Rico", GU: "Guam", VI: "Virgin Islands",
  AS: "American Samoa", MP: "Northern Mariana Islands",
};

export const stateName = (code: string) => STATES[code.toUpperCase()] ?? code.toUpperCase();

/** "R-GA", "D-CA"; just "GA" when the party is not known (a former member, a candidate). */
export function partyState(member: Pick<CongressMember, "party" | "state">): string {
  return member.party ? `${member.party}-${member.state}` : member.state;
}

export function partyWord(party: string | null): string | null {
  return party === "D" ? "Democrat" : party === "R" ? "Republican" : party === "I" ? "Independent" : null;
}

const ordinal = (n: number) => {
  const tens = n % 100;
  if (tens >= 11 && tens <= 13) return `${n}th`;
  return `${n}${["th", "st", "nd", "rd"][n % 10] ?? "th"}`;
};

/** "Georgia's 14th district"; "Alaska, at large" for a state with one seat. Senators get the state alone. */
export function seat(member: Pick<CongressMember, "state" | "district" | "chamber">): string {
  const state = stateName(member.state);
  if (member.chamber !== "house") return state;
  const n = Number(member.district);
  if (!member.district || !Number.isFinite(n)) return state;
  if (n === 0) return `${state}, at large`;
  return `${state}${state.endsWith("s") ? "’" : "’s"} ${ordinal(n)} district`;
}

/** The line under a member's name: "Republican · Georgia's 14th district". */
export function memberLine(member: Pick<CongressMember, "party" | "state" | "district" | "chamber">): string {
  return [partyWord(member.party), seat(member)].filter(Boolean).join(" · ");
}

/** Whose account the trade was in, when it was not the member's own. */
export function ownerNote(owner: string): string | null {
  if (owner === "spouse") return "spouse";
  if (owner === "joint") return "joint account";
  if (owner === "dependent") return "dependent child";
  return null;
}

/** The subject of a sentence about a trade: "Nancy Pelosi", "Nancy Pelosi's spouse". */
export function tradeSubject(name: string, owner: string): string {
  const possessive = `${name}${name.endsWith("s") ? "’" : "’s"}`;
  if (owner === "spouse") return `${possessive} spouse`;
  if (owner === "joint") return `${possessive} joint account`;
  if (owner === "dependent") return `${possessive} dependent child`;
  return name;
}

// ---------------------------------------------------------------------------
// Dates

const DAY = 86_400_000;
const dayMs = (day: string) => Date.parse(`${day.slice(0, 10)}T12:00:00Z`);

/**
 * Days from the trade to the report. Null when the dates cannot both be
 * right (a trade dated after its own report: a typing slip in the filing),
 * so a wrong delay is never shown.
 */
export function filingDelay(t: { transaction_date: string; filed_date: string }): number | null {
  const days = Math.round((dayMs(t.filed_date) - dayMs(t.transaction_date)) / DAY);
  return Number.isFinite(days) && days >= 0 ? days : null;
}

/** "filed the same day", "filed 1 day later", "filed 12 days later". */
export function delayPhrase(days: number | null): string | null {
  if (days === null) return null;
  if (days === 0) return "filed the same day";
  return `filed ${days} day${days === 1 ? "" : "s"} later`;
}

/** The law's outer limit: a trade must be reported within 45 days. */
export const REPORTING_LIMIT_DAYS = 45;

// ---------------------------------------------------------------------------
// Words

export type TradeKind = "buy" | "sell" | "exchange";

export function tradeKind(action: string): TradeKind {
  return action === "purchase" ? "buy" : action === "sale" ? "sell" : "exchange";
}

/** What a row calls the thing traded: the company's short name, else the ticker, else the asset as filed. */
export function assetLabel(t: Pick<CongressTrade, "company" | "ticker" | "asset_name">): string {
  if (t.company) return shortCompany(t.company.company_name, t.company.ticker);
  const name = t.asset_name
    .replace(/\s+-\s+(Class [A-Z] )?(Common|Ordinary) (Stock|Shares).*$/i, "")
    .replace(/\s+(Class [A-Z] )?(Common|Ordinary) (Stock|Shares).*$/i, "")
    .replace(/\s+American Depositary (Shares|Receipts).*$/i, "")
    .trim();
  // Without a ticker it is not a listed company (a bond, a fund, a partnership): keep the name as filed.
  return t.ticker ? shortCompany(name || t.asset_name, t.ticker) : name || t.asset_name;
}

const VERB: Record<TradeKind, [string, string]> = { buy: ["buys", "bought"], sell: ["sells", "sold"], exchange: ["exchanges", "exchanged"] };

/** A feed row as a headline: "Greene buys Palantir", "Pelosi sells Apple". */
export function congressHeadline(t: Pick<CongressTrade, "action" | "company" | "ticker" | "asset_name" | "member">): string {
  const who = t.member?.last_name || "A member";
  return `${who} ${VERB[tradeKind(t.action)][0]} ${assetLabel(t)}`;
}

/** The same trade on the member's own page, where the name would repeat: "Bought Palantir". */
export function ownPageHeadline(t: Pick<CongressTrade, "action" | "company" | "ticker" | "asset_name">): string {
  const verb = VERB[tradeKind(t.action)][1];
  return `${verb.charAt(0).toUpperCase()}${verb.slice(1)} ${assetLabel(t)}`;
}

/** A short tag for anything that is not a plain stock, so it is never read as one. */
export function assetTag(assetClass: string): string | null {
  switch (assetClass) {
    case "stock":
      return null;
    case "option":
      return "Options";
    case "bond":
      return "Bond";
    case "fund":
      return "Fund";
    case "crypto":
      return "Crypto";
    default:
      return "Other asset";
  }
}

/**
 * The trade that leads the Congress view: of the stock purchases and sales
 * given (the backend sends the largest of the past 30 days), the one in the
 * highest range, in a company the app covers. An open-ended range ("over
 * $50 million") is above any closed one with the same floor. Ties go to the
 * newer report, then the newer trade.
 */
export function pickCongressLead<T extends Pick<CongressTrade, "action" | "amount_min" | "amount_max" | "filed_date" | "transaction_date" | "company">>(rows: T[]): T | null {
  const candidates = rows.filter((r) => (r.action === "purchase" || r.action === "sale") && r.company);
  const top = (r: T) => r.amount_max ?? Number.POSITIVE_INFINITY;
  let best: T | null = null;
  for (const r of candidates) {
    if (
      !best ||
      r.amount_min > best.amount_min ||
      (r.amount_min === best.amount_min &&
        (top(r) > top(best) ||
          (top(r) === top(best) && (r.filed_date > best.filed_date || (r.filed_date === best.filed_date && r.transaction_date > best.transaction_date)))))
    ) {
      best = r;
    }
  }
  return best;
}

/** The lead sentence: "Nancy Pelosi's spouse bought $1 million to $5 million of Alphabet." with the range marked. */
export function congressLead(t: Pick<CongressTrade, "action" | "owner" | "amount_min" | "amount_max" | "company" | "ticker" | "asset_name" | "member">): Phrase {
  const kind = tradeKind(t.action);
  const subject = tradeSubject(t.member?.full_name ?? "A member of Congress", t.owner);
  return [
    { text: `${subject} ${VERB[kind][1]} ` },
    { text: spelledRange(t.amount_min, t.amount_max), mark: kind === "sell" ? "sell" : "buy" },
    { text: ` of ${assetLabel(t).replace(/-/g, "\u2011")}.` },
  ];
}

// ---------------------------------------------------------------------------
// One member's record

export interface TradedCompany {
  /** Company id when the app covers it, else the ticker or asset name. */
  key: string;
  company: CompanySummary | null;
  label: string;
  ticker: string | null;
  buys: number;
  sells: number;
  trades: number;
  /** The newest trade day. */
  latest: string;
  rows: { amount_min: number; amount_max: number | null }[];
}

export interface MemberSummary {
  /** Stock purchases and sales (exchanges and other assets are counted apart). */
  buys: CongressTrade[];
  sells: CongressTrade[];
  /** Everything that is not a stock purchase or sale: options, bonds, funds, exchanges. */
  other: number;
  /** The middle filing delay of all trades with two believable dates; null when none. */
  typicalDelay: number | null;
  /** How many were reported more than 45 days after the trade, and out of how many measured. */
  late: number;
  measured: number;
  /** Stock trades grouped by company, most traded first. */
  companies: TradedCompany[];
  firstTrade: string | null;
  lastFiled: string | null;
}

export function median(values: number[]): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : Math.round((sorted[mid - 1] + sorted[mid]) / 2);
}

/** Everything the member page says in numbers, from the member's own rows. */
export function memberSummary(rows: CongressTrade[]): MemberSummary {
  const stocks = rows.filter((r) => r.asset_class === "stock");
  const buys = stocks.filter((r) => r.action === "purchase");
  const sells = stocks.filter((r) => r.action === "sale");
  const delays = rows.map(filingDelay).filter((d): d is number => d !== null);

  const byCompany = new Map<string, TradedCompany>();
  for (const t of [...buys, ...sells]) {
    const key = t.company?.id ?? t.ticker ?? t.asset_name.toLowerCase();
    let entry = byCompany.get(key);
    if (!entry) {
      entry = { key, company: t.company, label: assetLabel(t), ticker: t.company?.ticker ?? t.ticker, buys: 0, sells: 0, trades: 0, latest: t.transaction_date, rows: [] };
      byCompany.set(key, entry);
    }
    entry.trades += 1;
    if (t.action === "purchase") entry.buys += 1;
    else entry.sells += 1;
    if (t.transaction_date > entry.latest) entry.latest = t.transaction_date;
    entry.rows.push({ amount_min: t.amount_min, amount_max: t.amount_max });
  }
  const companies = [...byCompany.values()].sort(
    (a, b) => b.trades - a.trades || (sumRanges(b.rows)?.min ?? 0) - (sumRanges(a.rows)?.min ?? 0) || a.label.localeCompare(b.label),
  );

  // A date years out of range is a typing slip; it does not say when the record starts.
  const believable = rows.filter((r) => filingDelay(r) !== null).map((r) => r.transaction_date).sort();
  return {
    buys,
    sells,
    other: rows.length - buys.length - sells.length,
    typicalDelay: median(delays),
    late: delays.filter((d) => d > REPORTING_LIMIT_DAYS).length,
    measured: delays.length,
    companies,
    firstTrade: believable[0] ?? null,
    lastFiled: rows.reduce<string | null>((best, r) => (!best || r.filed_date > best ? r.filed_date : best), null),
  };
}

const plural = (n: number, one: string, many: string) => `${countWord(n, true)} ${n === 1 ? one : many}`;
const capital = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/**
 * The sentence under a member's name: what they reported and how quickly.
 * "Reported 15 stock buys and eight sales. Typically files 28 days after trading."
 * `delay: false` leaves the second sentence out, for a page that pictures the
 * filing delay itself (the member page's "How late they file").
 */
export function memberLead(s: MemberSummary, options: { delay?: boolean } = {}): Phrase {
  const b = s.buys.length;
  const x = s.sells.length;
  const out: Phrase = [];
  if (b === 0 && x === 0) {
    out.push({ text: s.other > 0 ? `No stock trades on record; ${plural(s.other, "other trade", "other trades")} reported.` : "No trades on record." });
  } else if (b > 0 && x > 0) {
    out.push({ text: "Reported " }, { text: plural(b, "stock buy", "stock buys"), mark: "buy" }, { text: " and " }, { text: plural(x, "sale", "sales"), mark: "sell" }, { text: "." });
  } else if (b > 0) {
    out.push({ text: "Reported " }, { text: plural(b, "stock buy", "stock buys"), mark: "buy" }, { text: " and no sales." });
  } else {
    out.push({ text: "Reported " }, { text: plural(x, "stock sale", "stock sales"), mark: "sell" }, { text: " and no buys." });
  }
  if (options.delay !== false && s.typicalDelay !== null) {
    out.push({
      text:
        s.typicalDelay === 0
          ? " Typically files the same day."
          : ` Typically files ${s.typicalDelay}\u00a0day${s.typicalDelay === 1 ? "" : "s"} after trading.`,
    });
  }
  return out;
}

/** "3 buys · 1 sale" under a most-traded company. */
export function buySellCount(buys: number, sells: number): string {
  return [buys ? `${buys} buy${buys === 1 ? "" : "s"}` : null, sells ? `${sells} sale${sells === 1 ? "" : "s"}` : null].filter(Boolean).join(" · ");
}

/** One company's Congress trades in a sentence: "Three members of Congress traded it: two bought, one sold." */
export function companyCongressLine(rows: Pick<CongressTrade, "action" | "member_id">[]): string | null {
  if (rows.length === 0) return null;
  const members = new Set(rows.map((r) => r.member_id)).size;
  const buyers = new Set(rows.filter((r) => r.action === "purchase").map((r) => r.member_id)).size;
  const sellers = new Set(rows.filter((r) => r.action === "sale").map((r) => r.member_id)).size;
  // Words for small counts; once any count needs digits, all of them are digits.
  const word = (n: number) => (Math.max(members, buyers, sellers) > 12 ? String(n) : countWord(n, true));
  const who = members === 1 ? "One member of Congress" : `${capital(word(members))} members of Congress`;
  const parts = [buyers ? `${word(buyers)} bought` : null, sellers ? `${word(sellers)} sold` : null].filter(Boolean);
  if (members === 1) return `${who} ${buyers && sellers ? "bought and sold" : buyers ? "bought" : sellers ? "sold" : "traded"} it.`;
  return `${who} traded it${parts.length ? `: ${parts.join(", ")}` : ""}.`;
}

/** What a filing is called in the list of originals. */
export function filingLine(f: Pick<CongressFiling, "status" | "unparsed_reason" | "transaction_count">): string {
  if (f.status === "parsed") return `${f.transaction_count} trade${f.transaction_count === 1 ? "" : "s"}`;
  return f.unparsed_reason === "scanned" ? "Paper filing, scanned: open the original" : "Could not be read: open the original";
}
