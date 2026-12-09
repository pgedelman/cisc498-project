/**
 * "Why this matters": one plain line that says whether a trade is signal or
 * noise, worked out on the phone from rows the app already has. Routine
 * filings are called routine; an open-market trade gets the single most
 * telling fact about it (part of a group, the first in a long while, the
 * largest, a big change in the stake).
 *
 * The database only goes back so far, so anything about the past is worded
 * as what the app's records show, never as the insider's whole history.
 */

import { CLUSTER_WINDOW_DAYS } from "./clusters";
import { countWord } from "./headline";
import { describeTrade, NEW_POSITION_PCT } from "./signal";

export interface ContextTrade {
  id: string;
  /** Left out by callers that only hold one company's trades. */
  company_id?: string;
  insider_cik?: string | null;
  reporting_owner_name: string;
  transaction_date: string;
  transaction_code: string;
  shares: number;
  price_per_share: number;
  total_value: number;
  signal_direction: number;
  post_transaction_shares?: number | null;
  stake_change_pct?: number | null;
  is_10b5_1?: boolean | null;
  is_sell_to_cover?: boolean | null;
  is_option_sale?: boolean | null;
  price_suspect?: boolean | null;
  parser_version?: number | null;
}

export type TradeNoteKind = "routine" | "cluster" | "record" | "gap" | "largest" | "stake" | "first";

export interface TradeNote {
  kind: TradeNoteKind;
  /** A full sentence, for where a trade is read on its own. */
  text: string;
  /** The same in fewer words, for a line under a list row. */
  short: string;
  /** True when the note says the filing tells little. */
  routine: boolean;
}

/** A buy this long after the insider's last one is worth a line. */
export const GAP_MIN_DAYS = 90;
/** A buy that adds this much to a holding (or a sale of this much of it) is worth a line. */
export const BIG_STAKE_PCT = 20;

const ROUTINE: Partial<Record<ReturnType<typeof describeTrade>["kind"], [text: string, short: string]>> = {
  "planned-sale": ["Routine. Sold under a plan set up in advance, so the timing says little.", "Routine: a sale planned in advance."],
  "planned-buy": ["Routine. Bought under a plan set up in advance, so the timing says little.", "Routine: a buy planned in advance."],
  "tax-sale": ["Routine. Sold to pay the tax on shares that vested.", "Routine: sold to pay tax on vested shares."],
  "option-sale": ["Routine. Sold shares that came from exercising options.", "Routine: sold shares from exercised options."],
  "tax-withholding": ["Routine. The company kept these shares to pay the insider's tax.", "Routine: shares kept back to pay tax."],
  award: ["Routine. Shares granted as pay, not bought.", "Routine: granted as pay, not bought."],
  exercise: ["Routine. Options turned into shares, nothing bought on the market.", "Routine: options turned into shares."],
  gift: ["A gift of shares, not a sale.", "A gift of shares, not a sale."],
};

const key = (name: string) => name.trim().toLowerCase();

/** The same filer: by SEC number when both rows carry one, by exact name otherwise. */
export function samePerson(
  a: Pick<ContextTrade, "insider_cik" | "reporting_owner_name">,
  b: Pick<ContextTrade, "insider_cik" | "reporting_owner_name">,
): boolean {
  if (a.insider_cik && b.insider_cik) return a.insider_cik === b.insider_cik;
  return key(a.reporting_owner_name) === key(b.reporting_owner_name);
}

/** A fund and its general partner each file the same trade: that is one buyer, not two. */
const sameTrade = (a: ContextTrade, b: ContextTrade) =>
  a.shares > 0 && a.transaction_date === b.transaction_date && a.shares === b.shares && a.price_per_share === b.price_per_share;

const dayMs = (day: string) => Date.parse(`${day.slice(0, 10)}T12:00:00Z`);
const daysBetween = (from: string, to: string) => Math.round((dayMs(to) - dayMs(from)) / 86_400_000);

/** 95 days → "three months", 400 days → "over a year", 800 days → "over two years". */
export function spanWords(days: number): string {
  if (days >= 365) {
    const years = Math.floor(days / 365);
    return years === 1 ? "over a year" : `over ${countWord(years, true)} years`;
  }
  return `${countWord(Math.max(1, Math.floor(days / 30.44)), true)} months`;
}

function stakeText(buying: boolean, pct: number): string {
  if (buying) {
    if (pct >= NEW_POSITION_PCT) return "A new position. They held no shares before this.";
    return `It raised their stake by ${pct >= 1000 ? "more than 1,000" : Math.round(pct)}%.`;
  }
  if (pct >= 99.95) return "They sold all of the shares they held.";
  return `They sold ${Math.round(pct)}% of the shares they held.`;
}

/**
 * The one line for a trade, or null when there is nothing worth saying.
 * `history` is every other row on record that might bear on it (the same
 * company's trades, the same person's trades, or both); the trade itself may
 * be in it. Order of preference: routine, part of a group, first in a long
 * while, largest of several, a big change in the stake, larger than the one
 * before, first on record.
 */
export function tradeContext(trade: ContextTrade, history: ContextTrade[] = []): TradeNote | null {
  const story = describeTrade(trade);
  if (story.kind === "suspect") return null;
  const routine = ROUTINE[story.kind];
  if (routine) return { kind: "routine", text: routine[0], short: routine[1], routine: story.kind !== "gift" };
  if (story.kind !== "buy" && story.kind !== "sell") return null;

  const buying = story.kind === "buy";
  const noun = buying ? "buy" : "sale";
  const side = history.filter(
    (h) =>
      h.id !== trade.id &&
      (buying ? h.signal_direction > 0 : h.signal_direction < 0) &&
      h.total_value > 0 &&
      (!h.company_id || !trade.company_id || h.company_id === trade.company_id),
  );

  // Others at the same company trading the same way within days of this.
  const others = new Set(
    side
      .filter((h) => !samePerson(h, trade) && !sameTrade(h, trade) && Math.abs(daysBetween(h.transaction_date, trade.transaction_date)) <= CLUSTER_WINDOW_DAYS)
      .map((h) => h.insider_cik ?? key(h.reporting_owner_name)),
  );
  if (others.size > 0) {
    return {
      kind: "cluster",
      text: `One of ${countWord(others.size + 1, true)} insiders who ${buying ? "bought" : "sold"} within days of each other.`,
      short: `One of ${countWord(others.size + 1, true)} who ${buying ? "bought" : "sold"} within days.`,
      routine: false,
    };
  }

  // The same person's other days on this side, each day's lots added up.
  const earlier = new Map<string, number>();
  const later = new Map<string, number>();
  let today = trade.total_value;
  for (const h of side) {
    if (!samePerson(h, trade)) continue;
    if (h.transaction_date === trade.transaction_date) today += h.total_value;
    else {
      const days = h.transaction_date < trade.transaction_date ? earlier : later;
      days.set(h.transaction_date, (days.get(h.transaction_date) ?? 0) + h.total_value);
    }
  }
  const days = [...earlier.keys()].sort();
  const largest = days.length > 0 && today > Math.max(...earlier.values());
  // "Their largest" has to hold against everything on record, later trades included.
  const largestOfAll = largest && today > Math.max(0, ...later.values());
  const onRecord = days.length + later.size + 1;
  const pct = trade.stake_change_pct ?? null;

  if (days.length > 0) {
    const gap = daysBetween(days[days.length - 1], trade.transaction_date);
    if (gap >= GAP_MIN_DAYS) {
      return {
        kind: "gap",
        text: `Their first ${noun} in ${spanWords(gap)}, going by the app's records.`,
        short: `First ${noun} in ${spanWords(gap)} in the app's records.`,
        routine: false,
      };
    }
  }
  if (largestOfAll && onRecord >= 3) {
    return {
      kind: "largest",
      text: `Their largest ${noun} in the app's records, of ${countWord(onRecord, true)}.`,
      short: `Their largest ${noun} in the app's records.`,
      routine: false,
    };
  }
  if (pct !== null && pct >= BIG_STAKE_PCT) {
    const text = stakeText(buying, pct);
    return { kind: "stake", text, short: text, routine: false };
  }
  if (largest) {
    const text = days.length === 1
      ? `Larger than their earlier ${noun} in the app's records.`
      : `Larger than any of their earlier ${noun}s in the app's records.`;
    return { kind: "largest", text, short: text, routine: false };
  }
  if (days.length === 0) {
    const text = `Their first ${noun} in the app's records.`;
    return { kind: "first", text, short: text, routine: false };
  }
  return null;
}

/**
 * The note for a row in a list (a company's timeline and trades, an
 * insider's profile). "First on record" is left to the full story: in a list
 * it would repeat on most rows and say little. A change in the stake is left
 * out too, because those rows already carry it ("stake up 51%").
 */
export function rowNote(trade: ContextTrade, history: ContextTrade[] = []): string | null {
  const note = tradeContext(trade, history);
  return note && note.kind !== "first" && note.kind !== "stake" ? note.short : null;
}

/** Only the "this is routine" line: for a list that sits beside one already carrying the rest. */
export function routineNote(trade: ContextTrade): string | null {
  const note = tradeContext(trade);
  return note?.kind === "routine" ? note.short : null;
}
