/**
 * New York wall-clock time, worked out from the US daylight-saving rule
 * (second Sunday of March to the first Sunday of November) instead of the
 * phone's time-zone database, so it is the same on every device and in tests.
 */

const HOUR = 3_600_000;

/** Day of the month of the `n`th Sunday of a month (month is 0-based). */
function nthSunday(year: number, month: number, n: number): number {
  const first = new Date(Date.UTC(year, month, 1)).getUTCDay();
  return 1 + ((7 - first) % 7) + (n - 1) * 7;
}

/** Hours New York is behind UTC at this instant: 4 in summer time, 5 otherwise. */
export function nyOffsetHours(ms: number): 4 | 5 {
  const year = new Date(ms).getUTCFullYear();
  // Clocks change at 2:00 local: 07:00 UTC in March (from EST), 06:00 UTC in November (from EDT).
  const start = Date.UTC(year, 2, nthSunday(year, 2, 2), 7);
  const end = Date.UTC(year, 10, nthSunday(year, 10, 1), 6);
  return ms >= start && ms < end ? 4 : 5;
}

export interface NyTime {
  /** YYYY-MM-DD in New York. */
  day: string;
  year: number;
  /** 1 to 12. */
  month: number;
  date: number;
  /** 0 = Sunday. */
  weekday: number;
  /** Minutes since midnight in New York. */
  minutes: number;
}

const pad = (n: number) => String(n).padStart(2, "0");

/** The date and time in New York at an instant. */
export function nyTime(ms: number): NyTime {
  const shifted = new Date(ms - nyOffsetHours(ms) * HOUR);
  const year = shifted.getUTCFullYear();
  const month = shifted.getUTCMonth() + 1;
  const date = shifted.getUTCDate();
  return {
    day: `${year}-${pad(month)}-${pad(date)}`,
    year,
    month,
    date,
    weekday: shifted.getUTCDay(),
    minutes: shifted.getUTCHours() * 60 + shifted.getUTCMinutes(),
  };
}

/** The instant of a New York wall-clock time on a given day (YYYY-MM-DD, minutes since midnight). */
export function nyInstant(day: string, minutes: number): number {
  const [y, m, d] = day.split("-").map(Number);
  const asUtc = Date.UTC(y, m - 1, d, 0, minutes);
  // The offset in force at that local time (the trading day never spans the 2:00 change).
  const guess = asUtc + 5 * HOUR;
  return asUtc + nyOffsetHours(guess) * HOUR;
}

// ---------------------------------------------------------------------------
// The US stock market's calendar and hours (NYSE and Nasdaq keep the same ones).
//
// Holidays and early closes are worked out from the exchanges' standing rules,
// so no year has to be typed in, and the tests check the result against the
// published calendars for this year and next. The one thing rules cannot know
// is an unscheduled closure (a day of mourning, a storm): add it to
// SPECIAL_CLOSURES when the exchanges announce one. Once a year, when the
// exchanges publish the next calendar, add that year's dates to the test.

/** Unscheduled full-day closures, by New York day. */
export const SPECIAL_CLOSURES: Record<string, string> = {
  "2025-01-09": "National Day of Mourning",
};
/** Unscheduled early closes (1:00 PM), by New York day. */
export const SPECIAL_EARLY_CLOSES: string[] = [];

export const OPEN_MINUTES = 9 * 60 + 30;
export const CLOSE_MINUTES = 16 * 60;
export const EARLY_CLOSE_MINUTES = 13 * 60;
const PRE_MARKET_MINUTES = 4 * 60;
/** Extended trading runs four hours past the close. */
const AFTER_HOURS_SPAN = 4 * 60;

const dayOf = (year: number, month: number, date: number) => `${year}-${pad(month)}-${pad(date)}`;
const weekdayOf = (day: string) => new Date(`${day}T12:00:00Z`).getUTCDay();

/** A calendar day `n` days from another (YYYY-MM-DD). */
export function addDays(day: string, n: number): string {
  const d = new Date(`${day}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

/** The `n`th given weekday of a month (month 1 to 12); n = -1 is the last one. */
function nthWeekday(year: number, month: number, weekday: number, n: number): string {
  if (n > 0) {
    const first = new Date(Date.UTC(year, month - 1, 1)).getUTCDay();
    return dayOf(year, month, 1 + ((weekday - first + 7) % 7) + (n - 1) * 7);
  }
  const last = new Date(Date.UTC(year, month, 0));
  return dayOf(year, month, last.getUTCDate() - ((last.getUTCDay() - weekday + 7) % 7));
}

/** Easter Sunday (Gregorian). */
function easter(year: number): string {
  const a = year % 19;
  const b = Math.floor(year / 100);
  const c = year % 100;
  const d = Math.floor(b / 4);
  const e = b % 4;
  const f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4);
  const k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31);
  return dayOf(year, month, ((h + l - 7 * m + 114) % 31) + 1);
}

/**
 * A fixed-date holiday as the market keeps it: on a Saturday it moves to the
 * Friday before, on a Sunday to the Monday after. (New Year's Day on a
 * Saturday is the exception: the market does not close on December 31.)
 */
function observed(day: string, saturdayMoves = true): string | null {
  const weekday = weekdayOf(day);
  if (weekday === 6) return saturdayMoves ? addDays(day, -1) : null;
  return weekday === 0 ? addDays(day, 1) : day;
}

const holidayCache = new Map<number, Map<string, string>>();

/** Every full-day market holiday of a year, by day. */
export function marketHolidays(year: number): Map<string, string> {
  const cached = holidayCache.get(year);
  if (cached) return cached;
  const out = new Map<string, string>();
  const add = (day: string | null, name: string) => {
    if (day) out.set(day, name);
  };
  add(observed(dayOf(year, 1, 1), false), "New Year's Day");
  add(nthWeekday(year, 1, 1, 3), "Martin Luther King Jr. Day");
  add(nthWeekday(year, 2, 1, 3), "Presidents Day");
  add(addDays(easter(year), -2), "Good Friday");
  add(nthWeekday(year, 5, 1, -1), "Memorial Day");
  add(observed(dayOf(year, 6, 19)), "Juneteenth");
  add(observed(dayOf(year, 7, 4)), "Independence Day");
  add(nthWeekday(year, 9, 1, 1), "Labor Day");
  add(nthWeekday(year, 11, 4, 4), "Thanksgiving");
  add(observed(dayOf(year, 12, 25)), "Christmas Day");
  for (const [day, name] of Object.entries(SPECIAL_CLOSURES)) if (day.startsWith(`${year}-`)) out.set(day, name);
  holidayCache.set(year, out);
  return out;
}

/** The days of a year on which the market closes at 1:00 PM. */
export function earlyCloses(year: number): string[] {
  const holidays = marketHolidays(year);
  const out: string[] = [];
  const add = (day: string) => {
    const weekday = weekdayOf(day);
    if (weekday >= 1 && weekday <= 5 && !holidays.has(day)) out.push(day);
  };
  // The day before Independence Day, when both fall on weekdays.
  if (weekdayOf(dayOf(year, 7, 4)) >= 2 && weekdayOf(dayOf(year, 7, 4)) <= 5) add(dayOf(year, 7, 3));
  // The day after Thanksgiving.
  add(addDays(nthWeekday(year, 11, 4, 4), 1));
  // Christmas Eve, when Christmas itself is a weekday.
  if (weekdayOf(dayOf(year, 12, 25)) >= 2 && weekdayOf(dayOf(year, 12, 25)) <= 5) add(dayOf(year, 12, 24));
  for (const day of SPECIAL_EARLY_CLOSES) if (day.startsWith(`${year}-`)) add(day);
  return out.sort();
}

/** The holiday the market is closed for on this day, or null. */
export function holidayName(day: string): string | null {
  return marketHolidays(Number(day.slice(0, 4))).get(day) ?? null;
}

export function isTradingDay(day: string): boolean {
  const weekday = weekdayOf(day);
  return weekday >= 1 && weekday <= 5 && !holidayName(day);
}

/** When regular trading ends on a trading day, in minutes since midnight in New York. */
export function closeMinutes(day: string): number {
  return earlyCloses(Number(day.slice(0, 4))).includes(day) ? EARLY_CLOSE_MINUTES : CLOSE_MINUTES;
}

/** The first trading day after `day` (or on it, with `inclusive`). */
export function nextTradingDay(day: string, inclusive = false): string {
  let d = inclusive ? day : addDays(day, 1);
  while (!isTradingDay(d)) d = addDays(d, 1);
  return d;
}

/** The last trading day before `day` (or on it, with `inclusive`). */
export function previousTradingDay(day: string, inclusive = false): string {
  let d = inclusive ? day : addDays(day, -1);
  while (!isTradingDay(d)) d = addDays(d, -1);
  return d;
}

export type MarketPhase = "open" | "pre" | "after" | "closed";

export interface MarketState {
  phase: MarketPhase;
  /** Regular trading ends early (1:00 PM) today. */
  early: boolean;
  /** The holiday the market is closed for today, if that is why it is closed. */
  holiday: string | null;
  /** When regular trading ends, while it is open. */
  closesAt: number | null;
  /** When regular trading next begins, while it is not open. */
  opensAt: number | null;
  /** The day of the last regular session that has finished (YYYY-MM-DD, New York). */
  lastSession: string;
  /** "Market open, closes in 2h 14m" / "Market closed, opens Mon 9:30 AM ET". */
  label: string;
  /** The same for screen readers, spelled out. */
  spoken: string;
  /** One or two words: "Market open", "Pre-market", "After hours", "Market closed". */
  short: string;
}

const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const WEEKDAYS_LONG = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
/** Names short enough for one line on a phone. */
const SHORT_HOLIDAY: Record<string, string> = { "Martin Luther King Jr. Day": "MLK Day", "National Day of Mourning": "Day of mourning" };

/** "2h 14m", "14m"; never less than a minute. */
export function countdown(ms: number): string {
  const minutes = Math.max(1, Math.ceil(ms / 60_000));
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return h === 0 ? `${m}m` : m === 0 ? `${h}h` : `${h}h ${m}m`;
}

/** "9:30 AM", "1:00 PM". */
export function clockTime(minutes: number): string {
  const h = Math.floor(minutes / 60);
  return `${((h + 11) % 12) + 1}:${pad(minutes % 60)} ${h < 12 ? "AM" : "PM"}`;
}

/** Where the US stock market is in its day at an instant, and what to say about it. */
export function marketState(now: number): MarketState {
  const t = nyTime(now);
  const trading = isTradingDay(t.day);
  const close = trading ? closeMinutes(t.day) : CLOSE_MINUTES;
  const early = trading && close === EARLY_CLOSE_MINUTES;
  let phase: MarketPhase = "closed";
  if (trading) {
    if (t.minutes >= OPEN_MINUTES && t.minutes < close) phase = "open";
    else if (t.minutes >= PRE_MARKET_MINUTES && t.minutes < OPEN_MINUTES) phase = "pre";
    else if (t.minutes >= close && t.minutes < close + AFTER_HOURS_SPAN) phase = "after";
  }
  const lastSession = trading && t.minutes >= close ? t.day : previousTradingDay(t.day);
  if (phase === "open") {
    const closesAt = nyInstant(t.day, close);
    const left = countdown(closesAt - now);
    return {
      phase, early, holiday: null, closesAt, opensAt: null, lastSession, short: "Market open",
      label: `Market open, closes ${early ? "early " : ""}in ${left}`,
      spoken: `The market is open. It closes ${early ? "early, at 1:00 PM Eastern, " : ""}in ${left.replace("h", " hours").replace("m", " minutes")}.`,
    };
  }
  const openDay = trading && t.minutes < OPEN_MINUTES ? t.day : nextTradingDay(t.day);
  const opensAt = nyInstant(openDay, OPEN_MINUTES);
  const holiday = holidayName(t.day);
  if (phase === "pre") {
    const left = countdown(opensAt - now);
    return {
      phase, early, holiday: null, closesAt: null, opensAt, lastSession, short: "Pre-market",
      label: `Pre-market, opens in ${left}`,
      spoken: `Pre-market trading. The market opens in ${left.replace("h", " hours").replace("m", " minutes")}.`,
    };
  }
  const sameDay = openDay === t.day;
  const when = `${sameDay ? "" : `${WEEKDAYS[weekdayOf(openDay)]} `}${clockTime(OPEN_MINUTES)} ET`;
  const whenSpoken = `${sameDay ? "today" : WEEKDAYS_LONG[weekdayOf(openDay)]} at ${clockTime(OPEN_MINUTES)} Eastern`;
  if (phase === "after") {
    return {
      phase, early, holiday: null, closesAt: null, opensAt, lastSession, short: "After hours",
      label: `After hours, opens ${when}`,
      spoken: `After-hours trading. The market opens ${whenSpoken}.`,
    };
  }
  return {
    phase, early: false, holiday, closesAt: null, opensAt, lastSession, short: "Market closed",
    label: holiday ? `${SHORT_HOLIDAY[holiday] ?? holiday}, opens ${when}` : `Market closed, opens ${when}`,
    spoken: `The market is closed${holiday ? ` for ${holiday}` : ""}. It opens ${whenSpoken}.`,
  };
}
