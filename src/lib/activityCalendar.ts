/**
 * An insider's year as a calendar: one square per week for the last 52
 * weeks, grouped into the months they start in, green for a week they bought
 * on the open market, red for a week they sold, deeper for more money. Only
 * real trades from the records; a quiet year is drawn quiet. Pure, so the
 * buckets and the sentence a screen reader hears are tested without a screen.
 */

import { addDays, mondayOf, monthShort } from "./dates";
import { countWord } from "./headline";

export interface CalendarTrade {
  transaction_date: string;
  /** 1 an open-market buy, -1 an open-market sale the insider chose to make, 0 anything else (never drawn). */
  signal_direction: number;
  total_value: number;
}

/** How deep a week's colour is, by the money that moved in it: under $100K, $100K+, $1M+, $10M+. */
export const LEVEL_FLOORS = [0, 100_000, 1_000_000, 10_000_000] as const;
export const LEVEL_LABELS = ["Under $100K", "$100K+", "$1M+", "$10M+"] as const;
export type Level = 0 | 1 | 2 | 3 | 4;

/** The colour level of a sum of money: 0 for none, then 1 to 4 by `LEVEL_FLOORS`. */
export function levelOf(dollars: number): Level {
  if (!(dollars > 0)) return 0;
  let level = 1;
  for (let i = 1; i < LEVEL_FLOORS.length; i++) if (dollars >= LEVEL_FLOORS[i]) level = i + 1;
  return level as Level;
}

export interface CalendarWeek {
  /** Monday of the week (YYYY-MM-DD). */
  start: string;
  /** Its place in its month's column, 0 for the month's first Monday. */
  row: number;
  /** Open-market dollars bought and sold that week. */
  bought: number;
  sold: number;
  tone: "buy" | "sell" | "both" | null;
  /** The deeper of the two sides' levels. */
  level: Level;
  buyLevel: Level;
  sellLevel: Level;
  /** True for a week outside the 52 (before the window, or after this week): drawn as nothing. */
  outside: boolean;
}

export interface CalendarMonth {
  /** "2026-11". */
  key: string;
  /** "Nov". */
  label: string;
  weeks: CalendarWeek[];
}

export interface ActivityCalendar {
  months: CalendarMonth[];
  /** Weeks with a purchase, with a sale (a week with both counts in each), with both. */
  boughtWeeks: number;
  soldWeeks: number;
  bothWeeks: number;
  /** The year in one sentence: "Bought in three weeks and sold in one week over the past year." */
  summary: string;
}

/** Weeks drawn: this week and the 51 before it. */
export const CALENDAR_WEEKS = 52;

/** The year in one sentence, for screen readers and for a quiet year. */
export function calendarSummary(boughtWeeks: number, soldWeeks: number): string {
  const weeks = (n: number) => `${countWord(n, true)} week${n === 1 ? "" : "s"}`;
  if (boughtWeeks && soldWeeks) return `Bought in ${weeks(boughtWeeks)} and sold in ${weeks(soldWeeks)} over the past year.`;
  if (boughtWeeks) return `Bought in ${weeks(boughtWeeks)} over the past year, and sold in none.`;
  if (soldWeeks) return `Sold in ${weeks(soldWeeks)} over the past year, and bought in none.`;
  return "No open-market buys or sales in the past year.";
}

/**
 * The calendar of the 52 weeks up to `today`. Open-market trades only
 * (`signal_direction` not 0): awards, exercises, tax and plan sales are
 * routine and never drawn. Each month is a column of the Mondays that fall
 * in it (four or five), so the grid reads like a calendar of the year.
 */
export function activityCalendar(trades: readonly CalendarTrade[], today: string): ActivityCalendar {
  const lastMonday = mondayOf(today);
  const firstMonday = addDays(lastMonday, -7 * (CALENDAR_WEEKS - 1));
  const byWeek = new Map<string, { bought: number; sold: number }>();
  for (const t of trades) {
    if (t.signal_direction === 0 || !(t.total_value > 0)) continue;
    const day = t.transaction_date.slice(0, 10);
    if (day < firstMonday || day > today) continue;
    const week = mondayOf(day);
    const sums = byWeek.get(week) ?? { bought: 0, sold: 0 };
    if (t.signal_direction > 0) sums.bought += t.total_value;
    else sums.sold += t.total_value;
    byWeek.set(week, sums);
  }

  const months: CalendarMonth[] = [];
  // Every Monday of every month the window touches, so each column is a whole month.
  let monday = mondayOf(`${firstMonday.slice(0, 7)}-01`);
  if (monday.slice(0, 7) < firstMonday.slice(0, 7)) monday = addDays(monday, 7);
  const end = lastMonday.slice(0, 7);
  for (; monday.slice(0, 7) <= end; monday = addDays(monday, 7)) {
    const key = monday.slice(0, 7);
    let month = months[months.length - 1];
    if (!month || month.key !== key) {
      month = { key, label: monthShort(monday), weeks: [] };
      months.push(month);
    }
    const sums = byWeek.get(monday) ?? { bought: 0, sold: 0 };
    const buyLevel = levelOf(sums.bought);
    const sellLevel = levelOf(sums.sold);
    month.weeks.push({
      start: monday,
      row: month.weeks.length,
      bought: sums.bought,
      sold: sums.sold,
      tone: sums.bought && sums.sold ? "both" : sums.bought ? "buy" : sums.sold ? "sell" : null,
      level: Math.max(buyLevel, sellLevel) as Level,
      buyLevel,
      sellLevel,
      outside: monday < firstMonday || monday > lastMonday,
    });
  }

  let boughtWeeks = 0;
  let soldWeeks = 0;
  let bothWeeks = 0;
  for (const s of byWeek.values()) {
    if (s.bought) boughtWeeks++;
    if (s.sold) soldWeeks++;
    if (s.bought && s.sold) bothWeeks++;
  }
  return { months, boughtWeeks, soldWeeks, bothWeeks, summary: calendarSummary(boughtWeeks, soldWeeks) };
}
