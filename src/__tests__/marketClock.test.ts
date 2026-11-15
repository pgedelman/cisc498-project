import { clockTime, countdown, earlyCloses, holidayName, isTradingDay, marketHolidays, marketState, nextTradingDay, nyInstant, previousTradingDay } from "../lib/marketClock";

/** An instant from a New York wall-clock time. */
const at = (day: string, time: string) => {
  const [h, m] = time.split(":").map(Number);
  return nyInstant(day, h * 60 + m);
};

describe("the market calendar", () => {
  // The exchanges' published holiday schedules. Add the next year here when it is announced.
  const published: Record<number, { closed: string[]; early: string[] }> = {
    2025: {
      closed: ["2025-01-01", "2025-01-09", "2025-01-20", "2025-02-17", "2025-04-18", "2025-05-26", "2025-06-19", "2025-07-04", "2025-09-01", "2025-11-27", "2025-12-25"],
      early: ["2025-07-03", "2025-11-28", "2025-12-24"],
    },
    2026: {
      closed: ["2026-01-01", "2026-01-19", "2026-02-16", "2026-04-03", "2026-05-25", "2026-06-19", "2026-07-03", "2026-09-07", "2026-11-26", "2026-12-25"],
      early: ["2026-11-27", "2026-12-24"],
    },
    2027: {
      closed: ["2027-01-01", "2027-01-18", "2027-02-15", "2027-03-26", "2027-05-31", "2027-06-18", "2027-07-05", "2027-09-06", "2027-11-25", "2027-12-24"],
      early: ["2027-11-26"],
    },
  };

  it.each(Object.keys(published).map(Number))("matches the published calendar for %i", (year) => {
    expect([...marketHolidays(year).keys()].sort()).toEqual(published[year].closed);
    expect(earlyCloses(year)).toEqual(published[year].early);
  });

  it("does not close on December 31 when New Year's Day is a Saturday", () => {
    // January 1, 2028 is a Saturday.
    expect(isTradingDay("2027-12-31")).toBe(true);
    expect(marketHolidays(2028).has("2028-01-01")).toBe(false);
  });

  it("names the holiday and skips weekends", () => {
    expect(holidayName("2026-11-26")).toBe("Thanksgiving");
    expect(holidayName("2026-07-03")).toBe("Independence Day");
    expect(isTradingDay("2026-11-14")).toBe(false);
    expect(nextTradingDay("2026-11-13")).toBe("2026-11-16");
    expect(nextTradingDay("2026-11-25")).toBe("2026-11-27");
    expect(previousTradingDay("2026-11-16")).toBe("2026-11-13");
    // Good Friday, then the weekend.
    expect(nextTradingDay("2026-04-02")).toBe("2026-04-06");
  });
});

describe("what the market is doing", () => {
  it("is open during regular hours and counts down to the close", () => {
    const state = marketState(at("2026-11-13", "13:46"));
    expect(state).toMatchObject({ phase: "open", early: false, label: "Market open, closes in 2h 14m", short: "Market open" });
    expect(state.closesAt).toBe(at("2026-11-13", "16:00"));
    expect(marketState(at("2026-11-13", "09:30")).label).toBe("Market open, closes in 6h 30m");
    expect(marketState(at("2026-11-13", "15:59")).label).toBe("Market open, closes in 1m");
    expect(marketState(at("2026-11-13", "15:00")).label).toBe("Market open, closes in 1h");
  });

  it("is pre-market from 4:00 AM and counts down to the open", () => {
    expect(marketState(at("2026-11-13", "08:10"))).toMatchObject({ phase: "pre", label: "Pre-market, opens in 1h 20m" });
    expect(marketState(at("2026-11-13", "09:29")).label).toBe("Pre-market, opens in 1m");
    expect(marketState(at("2026-11-13", "03:59"))).toMatchObject({ phase: "closed", label: "Market closed, opens 9:30 AM ET" });
  });

  it("is after hours until 8:00 PM, then closed", () => {
    expect(marketState(at("2026-11-12", "16:00"))).toMatchObject({ phase: "after", label: "After hours, opens Fri 9:30 AM ET", lastSession: "2026-11-12" });
    expect(marketState(at("2026-11-12", "20:00"))).toMatchObject({ phase: "closed", label: "Market closed, opens Fri 9:30 AM ET" });
    // A Friday evening points at Monday.
    expect(marketState(at("2026-11-13", "17:00")).label).toBe("After hours, opens Mon 9:30 AM ET");
  });

  it("is closed at the weekend", () => {
    const saturday = marketState(at("2026-11-14", "11:00"));
    expect(saturday).toMatchObject({ phase: "closed", holiday: null, label: "Market closed, opens Mon 9:30 AM ET", lastSession: "2026-11-13" });
    expect(saturday.opensAt).toBe(at("2026-11-16", "09:30"));
    expect(marketState(at("2026-11-15", "23:00")).label).toBe("Market closed, opens Mon 9:30 AM ET");
    expect(saturday.spoken).toBe("The market is closed. It opens Monday at 9:30 AM Eastern.");
  });

  it("is closed on a holiday and says which", () => {
    const thanksgiving = marketState(at("2026-11-26", "11:00"));
    expect(thanksgiving).toMatchObject({ phase: "closed", holiday: "Thanksgiving", label: "Thanksgiving, opens Fri 9:30 AM ET", lastSession: "2026-11-25" });
    expect(thanksgiving.spoken).toBe("The market is closed for Thanksgiving. It opens Friday at 9:30 AM Eastern.");
    // A long weekend: Friday July 3, 2026 is the holiday, Monday the next session.
    expect(marketState(at("2026-07-03", "10:00")).label).toBe("Independence Day, opens Mon 9:30 AM ET");
    expect(marketState(at("2026-01-19", "10:00")).label).toBe("MLK Day, opens Tue 9:30 AM ET");
  });

  it("closes at 1:00 PM on an early-close day", () => {
    expect(marketState(at("2026-11-27", "11:55"))).toMatchObject({ phase: "open", early: true, label: "Market open, closes early in 1h 5m" });
    expect(marketState(at("2026-11-27", "13:00"))).toMatchObject({ phase: "after", lastSession: "2026-11-27" });
    expect(marketState(at("2026-11-27", "17:00")).phase).toBe("closed");
    expect(marketState(at("2026-12-24", "12:59")).label).toBe("Market open, closes early in 1m");
  });

  it("keeps New York hours across the daylight-saving change", () => {
    // Monday March 9, 2026, the first session on summer time: 13:30 UTC is the open.
    expect(marketState(Date.UTC(2026, 2, 9, 13, 29)).phase).toBe("pre");
    expect(marketState(Date.UTC(2026, 2, 9, 13, 30)).phase).toBe("open");
    // Monday November 2, 2026, back on standard time: 14:30 UTC is the open.
    expect(marketState(Date.UTC(2026, 10, 2, 14, 29)).phase).toBe("pre");
    expect(marketState(Date.UTC(2026, 10, 2, 14, 30)).phase).toBe("open");
  });

  it("formats countdowns and clock times", () => {
    expect(countdown(30_000)).toBe("1m");
    expect(countdown(61 * 60_000)).toBe("1h 1m");
    expect(clockTime(570)).toBe("9:30 AM");
    expect(clockTime(780)).toBe("1:00 PM");
    expect(clockTime(720)).toBe("12:00 PM");
  });
});
