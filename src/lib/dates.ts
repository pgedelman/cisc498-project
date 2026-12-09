/**
 * The app's one way of writing a day and a time (see DESIGN.md, "Dates and times").
 *
 *   dayWord     "Today", "Tomorrow", "Yesterday", the weekday within six days ("Thu"),
 *               then the date ("Nov 24"), with the year only when it is not this year ("Nov 24, 2025").
 *   dayPhrase   the same inside a sentence: "today", "on Thursday", "on Nov 24".
 *   dayHeading  a day standing alone (headings, a line of its own): "Today", "Thu, Nov 19".
 *   whenAgo     a moment: "just now", "12m ago", "3h ago" under a day, then the day word ("Yesterday", "Sat", "Nov 12").
 *   shortDay    the date alone: "Nov 24" ("Nov 24, 2025" in another year).
 *   monthYear   "November 2026".
 *   monthShort  "Nov" (a chart's axis); addDays and mondayOf count calendar days and weeks.
 *
 * Days are plain "YYYY-MM-DD" strings, compared as calendar days with no time-zone shift. A timestamp
 * becomes a day on the phone's own calendar (`dayOf`).
 */

const WEEKDAY_SHORT = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const WEEKDAY_LONG = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const MONTH_SHORT = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const MONTH_LONG = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

/** Within this many days either way a day is named by its weekday; a week away would repeat today's weekday. */
const WEEKDAY_SPAN = 6;

const pad = (n: number) => String(n).padStart(2, "0");
const utc = (day: string) => Date.UTC(Number(day.slice(0, 4)), Number(day.slice(5, 7)) - 1, Number(day.slice(8, 10)));
const valid = (day: string | null | undefined): day is string => !!day && /^\d{4}-\d{2}-\d{2}/.test(day) && !Number.isNaN(utc(day));

/** The phone's calendar day of a moment: "2026-11-17". */
export function dayOf(at: number | Date = Date.now()): string {
  const d = at instanceof Date ? at : new Date(at);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/** Whole calendar days from `today` to `day` (negative in the past). */
export function daysBetween(today: string, day: string): number {
  return Math.round((utc(day.slice(0, 10)) - utc(today.slice(0, 10))) / 86_400_000);
}

/** "Nov 24", or "Nov 24, 2025" when the year is not the current one. */
export function shortDay(day: string | null | undefined, today: string = dayOf()): string {
  if (!valid(day)) return "—";
  const d = new Date(utc(day));
  const text = `${MONTH_SHORT[d.getUTCMonth()]} ${d.getUTCDate()}`;
  return day.slice(0, 4) === today.slice(0, 4) ? text : `${text}, ${d.getUTCFullYear()}`;
}

/** "Nov 24, 2026": the date with its year, for a record that must say which year (a filing's date of record). */
export function fullDay(day: string | null | undefined): string {
  if (!valid(day)) return "—";
  const d = new Date(utc(day));
  return `${MONTH_SHORT[d.getUTCMonth()]} ${d.getUTCDate()}, ${d.getUTCFullYear()}`;
}

/** "November 2026". */
export function monthYear(day: string | null | undefined): string {
  if (!valid(day)) return "—";
  const d = new Date(utc(day));
  return `${MONTH_LONG[d.getUTCMonth()]} ${d.getUTCFullYear()}`;
}

/** "Nov": the month alone, for a chart's axis. */
export function monthShort(day: string | null | undefined): string {
  if (!valid(day)) return "—";
  return MONTH_SHORT[new Date(utc(day)).getUTCMonth()];
}

/** The day `n` calendar days after `day` (before it when `n` is negative). */
export function addDays(day: string, n: number): string {
  const d = new Date(utc(day.slice(0, 10)) + n * 86_400_000);
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
}

/** The Monday of the week a day falls in (weeks run Monday to Sunday). */
export function mondayOf(day: string): string {
  const weekday = new Date(utc(day.slice(0, 10))).getUTCDay();
  return addDays(day, -((weekday + 6) % 7));
}

/** "Thu" */
export function weekdayShort(day: string): string {
  return WEEKDAY_SHORT[new Date(utc(day)).getUTCDay()];
}

/** "Thursday" */
export function weekdayLong(day: string): string {
  return WEEKDAY_LONG[new Date(utc(day)).getUTCDay()];
}

/** "Today", "Tomorrow", "Yesterday", "Thu" within six days either way, else "Nov 24" ("Nov 24, 2025"). */
export function dayWord(day: string | null | undefined, today: string = dayOf()): string {
  if (!valid(day)) return "—";
  const n = daysBetween(today, day);
  if (n === 0) return "Today";
  if (n === 1) return "Tomorrow";
  if (n === -1) return "Yesterday";
  if (Math.abs(n) <= WEEKDAY_SPAN) return weekdayShort(day);
  return shortDay(day, today);
}

/** The day word as it reads after another word ("filed today", "filed Sat", "filed Nov 12"). */
export function dayWordInline(day: string | null | undefined, today: string = dayOf()): string {
  const w = dayWord(day, today);
  return w === "Today" || w === "Tomorrow" || w === "Yesterday" ? w.toLowerCase() : w;
}

/** A heading's day after another word ("Filed today", "Filed Thu, Nov 12"). */
export function dayHeadingInline(day: string | null | undefined, today: string = dayOf()): string {
  const w = dayHeading(day, today);
  return w === "Today" || w === "Tomorrow" || w === "Yesterday" ? w.toLowerCase() : w;
}

/** The same day inside a sentence: "today", "tomorrow", "yesterday", "on Thursday", "on Nov 24". */
export function dayPhrase(day: string | null | undefined, today: string = dayOf()): string {
  if (!valid(day)) return "";
  const n = daysBetween(today, day);
  if (n === 0) return "today";
  if (n === 1) return "tomorrow";
  if (n === -1) return "yesterday";
  if (Math.abs(n) <= WEEKDAY_SPAN) return `on ${weekdayLong(day)}`;
  return `on ${shortDay(day, today)}`;
}

/** A day standing alone, with its date unless it is next to today: "Today", "Yesterday", "Thu, Nov 19". */
export function dayHeading(day: string | null | undefined, today: string = dayOf()): string {
  if (!valid(day)) return "—";
  const n = daysBetween(today, day);
  if (n === 0) return "Today";
  if (n === 1) return "Tomorrow";
  if (n === -1) return "Yesterday";
  return `${weekdayShort(day)}, ${shortDay(day, today)}`;
}

/** "just now", "12m", "3h" for a moment under a day old, else null: a row under a day heading adds only this. */
export function recentAgo(iso: string | null | undefined, now: number = Date.now()): string | null {
  const w = whenAgo(iso, now);
  return w === "just now" ? w : /^\d+[mh] ago$/.test(w) ? w.replace(/ ago$/, "") : null;
}

/**
 * A moment, as recent as it is: "just now", "12m ago", "3h ago" under a day, then the day it fell on
 * ("Yesterday", "Sat", "Nov 12"). Relative times are only for the last 24 hours; past that a count of
 * hours or days is harder to read than the day.
 */
export function whenAgo(iso: string | null | undefined, now: number = Date.now()): string {
  if (!iso) return "—";
  // A plain day has no time: it is the day itself.
  if (/^\d{4}-\d{2}-\d{2}$/.test(iso)) return dayWord(iso, dayOf(now));
  const then = Date.parse(iso);
  if (Number.isNaN(then)) return "—";
  const seconds = Math.max(0, Math.round((now - then) / 1000));
  if (seconds < 45) return "just now";
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  return dayWord(dayOf(then), dayOf(now));
}
