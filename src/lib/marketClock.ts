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
