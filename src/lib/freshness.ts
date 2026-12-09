/**
 * Is what the app is showing still current? The backend fills the database on
 * schedules; when one stalls, the newest row gets older while the screens keep
 * looking live. These helpers decide when to say so ("Updated Oct 28, 16 days
 * ago") and stay silent while the data is fresh.
 */

import { dayOf, shortDay } from "./dates";

const DAY_MS = 86_400_000;

/** A YYYY-MM-DD day as local midnight; a full timestamp as itself. */
function toTime(value: string): number {
  const day = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  return day ? new Date(Number(day[1]), Number(day[2]) - 1, Number(day[3])).getTime() : Date.parse(value);
}

const startOfDay = (ms: number) => {
  const d = new Date(ms);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
};

/** Whole weekdays (Mon to Fri) that have fully passed after `from`'s day and before `to`'s day. */
export function businessDaysBetween(from: number, to: number): number {
  let count = 0;
  // Each step lands mid-day and goes back to midnight, so a 23- or 25-hour day (daylight saving) is one day.
  for (let day = startOfDay(startOfDay(from) + DAY_MS * 1.5); day < startOfDay(to); day = startOfDay(day + DAY_MS * 1.5)) {
    const weekday = new Date(day).getDay();
    if (weekday !== 0 && weekday !== 6) count++;
  }
  return count;
}

export interface Staleness {
  /** Calendar days since the newest row. */
  days: number;
  /** "Updated Oct 28, 16 days ago" */
  label: string;
}

/**
 * How many full weekdays may pass without anything new before a stream
 * counts as stale. Form 4s arrive every working day; closing prices land the
 * evening of each session; analysed reports and earnings results come in
 * bursts, so they get longer.
 */
export const STALE_AFTER = { insiders: 2, prices: 2, earnings: 2, filings: 6 } as const;

/**
 * Null while fresh. Otherwise when the newest row is from, in words. Weekends
 * never make data stale by themselves: a Friday filing is still current on Monday.
 */
export function staleness(latest: string | null | undefined, now: number, allowedBusinessDays: number): Staleness | null {
  if (!latest) return null;
  const then = toTime(latest);
  if (!Number.isFinite(then) || then >= now) return null;
  if (businessDaysBetween(then, now) < allowedBusinessDays) return null;
  const days = Math.round((startOfDay(now) - startOfDay(then)) / DAY_MS);
  const when = shortDay(dayOf(then), dayOf(now));
  return { days, label: `Updated ${when}, ${days} day${days === 1 ? "" : "s"} ago` };
}

/** The newest of several timestamps or days (nulls ignored), or null. */
export function newest(values: (string | null | undefined)[]): string | null {
  let best: string | null = null;
  for (const v of values) if (v && (!best || toTime(v) > toTime(best))) best = v;
  return best;
}
