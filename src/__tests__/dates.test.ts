import { dayHeading, dayOf, dayPhrase, daysBetween, dayWord, fullDay, monthYear, recentAgo, shortDay, whenAgo } from "../lib/dates";

const today = "2026-11-17"; // a Tuesday

describe("dayWord: the app's one way to name a day", () => {
  it.each([
    ["2026-11-17", "Today"],
    ["2026-11-18", "Tomorrow"],
    ["2026-11-16", "Yesterday"],
    ["2026-11-19", "Thu"],
    ["2026-11-23", "Mon"], // six days ahead: still the weekday
    ["2026-11-24", "Nov 24"], // a week ahead would repeat today's weekday: the date
    ["2026-11-11", "Wed"],
    ["2026-11-10", "Nov 10"],
    ["2025-12-31", "Dec 31, 2025"], // the year only when it is not this one
    ["2027-01-04", "Jan 4, 2027"],
  ])("%s is %s", (day, word) => {
    expect(dayWord(day, today)).toBe(word);
  });

  it("is a dash for nothing", () => {
    expect(dayWord(null, today)).toBe("—");
    expect(dayWord("soon", today)).toBe("—");
  });

  it("reads a timestamp's day from its first ten characters", () => {
    expect(dayWord("2026-11-16T22:00:00Z", today)).toBe("Yesterday");
  });
});

describe("the same day in other places", () => {
  it("inside a sentence", () => {
    expect(dayPhrase("2026-11-17", today)).toBe("today");
    expect(dayPhrase("2026-11-19", today)).toBe("on Thursday");
    expect(dayPhrase("2026-12-01", today)).toBe("on Dec 1");
  });

  it("as a heading, with the date unless it is next to today", () => {
    expect(dayHeading("2026-11-17", today)).toBe("Today");
    expect(dayHeading("2026-11-16", today)).toBe("Yesterday");
    expect(dayHeading("2026-11-19", today)).toBe("Thu, Nov 19");
    expect(dayHeading("2025-11-19", today)).toBe("Wed, Nov 19, 2025");
  });

  it("as a date", () => {
    expect(shortDay("2026-09-24", today)).toBe("Sep 24");
    expect(shortDay("2025-09-24", today)).toBe("Sep 24, 2025");
    expect(fullDay("2026-09-24")).toBe("Sep 24, 2026");
    expect(monthYear("2026-11-03")).toBe("November 2026");
    expect(daysBetween("2026-11-17", "2026-12-01")).toBe(14);
  });

  it("takes a moment's day from the phone's own calendar", () => {
    expect(dayOf(new Date(2026, 10, 17, 23, 59))).toBe("2026-11-17");
    expect(dayOf(new Date(2026, 0, 2, 0, 1))).toBe("2026-01-02");
  });
});

describe("whenAgo: relative only within a day", () => {
  const now = new Date(2026, 10, 17, 15, 0).getTime(); // Tue 3:00 PM on the phone
  const at = (d: number, h: number, m = 0) => new Date(2026, 10, d, h, m).toISOString();
  it.each([
    [new Date(2026, 10, 17, 14, 59, 30).toISOString(), "just now"],
    [at(17, 14, 48), "12m ago"],
    [at(17, 12), "3h ago"],
    [at(16, 16), "23h ago"],
    [at(16, 9), "Yesterday"],
    [at(14, 9), "Sat"],
    [at(10, 9), "Nov 10"],
  ])("%s is %s", (iso, word) => {
    expect(whenAgo(iso, now)).toBe(word);
  });

  it("treats a plain day as that day", () => {
    expect(whenAgo("2026-11-16", now)).toBe("Yesterday");
  });

  it("is a dash for nothing", () => {
    expect(whenAgo(null, now)).toBe("—");
    expect(whenAgo("nope", now)).toBe("—");
  });
});

describe("recentAgo: what a row under its day's heading adds", () => {
  const now = new Date(2026, 10, 17, 15, 0).getTime();
  it("is the time within the day, and nothing after", () => {
    expect(recentAgo(new Date(2026, 10, 17, 12, 0).toISOString(), now)).toBe("3h");
    expect(recentAgo(new Date(2026, 10, 17, 14, 50).toISOString(), now)).toBe("10m");
    expect(recentAgo(new Date(2026, 10, 17, 14, 59, 50).toISOString(), now)).toBe("just now");
    expect(recentAgo(new Date(2026, 10, 15, 12, 0).toISOString(), now)).toBeNull();
    expect(recentAgo(null, now)).toBeNull();
  });
});
