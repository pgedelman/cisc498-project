import { activityCalendar, CALENDAR_WEEKS, calendarSummary, levelOf } from "../lib/activityCalendar";
import { addDays, mondayOf, monthShort } from "../lib/dates";

const trade = (transaction_date: string, signal_direction: number, total_value: number) => ({ transaction_date, signal_direction, total_value });
const TODAY = "2026-11-19"; // a Thursday

describe("dates for the calendar", () => {
  it("finds the Monday of a week and counts days across months and years", () => {
    expect(mondayOf("2026-11-19")).toBe("2026-11-16");
    expect(mondayOf("2026-11-16")).toBe("2026-11-16");
    expect(mondayOf("2026-11-22")).toBe("2026-11-16"); // a Sunday ends the week
    expect(mondayOf("2026-01-01")).toBe("2025-12-29");
    expect(addDays("2026-02-27", 3)).toBe("2026-03-02");
    expect(addDays("2026-01-02", -3)).toBe("2025-12-30");
    expect(monthShort("2026-11-19")).toBe("Nov");
  });
});

describe("an insider's year as a calendar", () => {
  it("has 52 weeks, this week last, grouped into whole months", () => {
    const cal = activityCalendar([], TODAY);
    const weeks = cal.months.flatMap((m) => m.weeks).filter((w) => !w.outside);
    expect(weeks).toHaveLength(CALENDAR_WEEKS);
    expect(weeks[weeks.length - 1].start).toBe("2026-11-16");
    expect(weeks[0].start).toBe(addDays("2026-11-16", -7 * 51));
    // Nov 2025 to Nov 2026: thirteen columns, each the Mondays that fall in it.
    expect(cal.months.map((m) => m.label)).toEqual(["Nov", "Dec", "Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov"]);
    for (const m of cal.months) {
      expect(m.weeks.length === 4 || m.weeks.length === 5).toBe(true);
      expect(m.weeks.every((w) => w.start.slice(0, 7) === m.key)).toBe(true);
      expect(m.weeks.map((w) => w.row)).toEqual(m.weeks.map((_, i) => i));
    }
    // The last column's Mondays after this week are outside (not drawn as empty weeks).
    expect(cal.months[cal.months.length - 1].weeks.filter((w) => w.outside).map((w) => w.start)).toEqual(["2026-11-23", "2026-11-30"]);
  });

  it("colours buys and sells by week, deeper for more money, and counts the weeks", () => {
    const cal = activityCalendar(
      [
        // Barry Sternlicht's $14.7M Starwood buy, in two lots that week.
        trade("2026-11-12", 1, 12_000_000),
        trade("2026-11-13", 1, 2_700_000),
        trade("2026-08-04", 1, 250_000),
        trade("2026-03-10", 1, 40_000),
        trade("2026-06-02", -1, 1_500_000),
        trade("2026-06-03", 1, 60_000),
      ],
      TODAY,
    );
    const week = (start: string) => cal.months.flatMap((m) => m.weeks).find((w) => w.start === start)!;
    expect(week("2026-11-09")).toMatchObject({ tone: "buy", bought: 14_700_000, level: 4 });
    expect(week("2026-08-03")).toMatchObject({ tone: "buy", level: 2 });
    expect(week("2026-03-09")).toMatchObject({ tone: "buy", level: 1 });
    expect(week("2026-06-01")).toMatchObject({ tone: "both", buyLevel: 1, sellLevel: 3, level: 3 });
    expect(week("2026-11-16")).toMatchObject({ tone: null, level: 0 });
    expect(cal).toMatchObject({ boughtWeeks: 4, soldWeeks: 1, bothWeeks: 1 });
    expect(cal.summary).toBe("Bought in four weeks and sold in one week over the past year.");
  });

  it("draws only open-market trades of the past 52 weeks, and nothing invented", () => {
    const cal = activityCalendar(
      [
        trade("2026-10-01", 0, 9_000_000), // an award or a plan sale: routine, never drawn
        trade("2025-10-01", 1, 9_000_000), // more than a year ago
        trade("2026-11-25", 1, 9_000_000), // after today
        trade("2026-10-05", 1, 0), // no value
      ],
      TODAY,
    );
    expect(cal.months.flatMap((m) => m.weeks).every((w) => w.tone === null)).toBe(true);
    expect(cal.summary).toBe("No open-market buys or sales in the past year.");
  });

  it("says the year in one sentence, in words", () => {
    expect(calendarSummary(3, 1)).toBe("Bought in three weeks and sold in one week over the past year.");
    expect(calendarSummary(1, 0)).toBe("Bought in one week over the past year, and sold in none.");
    expect(calendarSummary(0, 2)).toBe("Sold in two weeks over the past year, and bought in none.");
    expect(calendarSummary(0, 0)).toBe("No open-market buys or sales in the past year.");
  });

  it("buckets money in four steps", () => {
    expect([0, 1, 99_999, 100_000, 999_999, 1_000_000, 10_000_000, 500_000_000].map(levelOf)).toEqual([0, 1, 1, 2, 2, 3, 4, 4]);
  });
});
