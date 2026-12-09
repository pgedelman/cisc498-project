import { phraseText } from "../lib/headline";
import type { Sparkline } from "../lib/prices";
import { addMonths, buyEvents, firstResultDay, forwardReturn, monthYear, movesSpoken, recordLead, tellingWindow, trackRecord, type RecordTrade } from "../lib/trackRecord";

/** A close every weekday from `from` to `to`, by a rule. */
function line(from: string, to: string, close: (i: number, day: string) => number): Sparkline {
  const days: string[] = [];
  for (let t = Date.parse(`${from}T12:00:00Z`); t <= Date.parse(`${to}T12:00:00Z`); t += 86_400_000) {
    const d = new Date(t);
    if (d.getUTCDay() !== 0 && d.getUTCDay() !== 6) days.push(d.toISOString().slice(0, 10));
  }
  return { days, closes: days.map((d, i) => close(i, d)) };
}

let n = 0;
const buy = (day: string, over: Partial<RecordTrade> = {}): RecordTrade => ({ id: `b${++n}`, company_id: "c1", transaction_date: day, total_value: 100_000, signal_direction: 1, ...over });

// Flat at 100 until the end of 2025, 110 through March, 120 through June, then 90.
const stepped = line("2025-06-02", "2026-10-30", (_, d) => (d < "2026-01-01" ? 100 : d < "2026-04-01" ? 110 : d < "2026-07-01" ? 120 : 90));

describe("track record", () => {
  it("adds months, clamping to the end of a short month", () => {
    expect(addMonths("2026-08-12", 1)).toBe("2026-09-12");
    expect(addMonths("2026-01-31", 1)).toBe("2026-02-28");
    expect(addMonths("2025-11-30", 3)).toBe("2026-02-28");
    expect(addMonths("2025-12-17", 6)).toBe("2026-06-17");
  });

  it("folds one day's lots into one buy and leaves out sales and routine rows", () => {
    const events = buyEvents([
      buy("2026-08-12"),
      buy("2026-08-12", { total_value: 50_000 }),
      buy("2026-08-12", { company_id: "c2" }),
      buy("2026-09-01"),
      buy("2026-09-02", { signal_direction: -1 }),
      buy("2026-09-03", { signal_direction: 0 }),
    ]);
    expect(events.map((e) => [e.day, e.company_id, e.value, e.trades.length])).toEqual([
      ["2026-09-01", "c1", 100_000, 1],
      ["2026-08-12", "c1", 150_000, 2],
      ["2026-08-12", "c2", 100_000, 1],
    ]);
  });

  it("measures from the close on the day (or the next session) to the close months later", () => {
    expect(forwardReturn(stepped, "2025-12-17", 1)).toBeCloseTo(0.1); // Jan 17 is a Saturday: Monday's close
    expect(forwardReturn(stepped, "2025-12-17", 3)).toBeCloseTo(0.1);
    expect(forwardReturn(stepped, "2025-12-17", 6)).toBeCloseTo(0.2);
    // Bought on a Saturday: measured from Monday.
    expect(forwardReturn(stepped, "2026-03-28", 1)).toBeCloseTo(120 / 110 - 1);
  });

  it("is not yet known when the window has not ended, and never zero", () => {
    expect(forwardReturn(stepped, "2026-10-15", 1)).toBeNull();
    expect(forwardReturn(stepped, "2026-09-18", 3)).toBeNull();
    expect(forwardReturn(stepped, "2026-09-30", 1)).toBeCloseTo(0); // ends on the last close: known, and flat
    expect(forwardReturn(stepped, "2026-10-01", 1)).toBeNull();
  });

  it("is not yet known without prices, or when the closes start after the buy", () => {
    expect(forwardReturn(undefined, "2026-01-05", 1)).toBeNull();
    expect(forwardReturn({ days: [], closes: [] }, "2026-01-05", 1)).toBeNull();
    expect(forwardReturn(stepped, "2025-03-03", 1)).toBeNull();
    expect(forwardReturn(stepped, "2027-01-04", 1)).toBeNull();
    expect(forwardReturn({ days: ["2026-01-05", "2026-02-05"], closes: [0, 10] }, "2026-01-05", 1)).toBeNull();
  });

  it("averages and counts only what is known", () => {
    const record = trackRecord([buy("2025-12-17"), buy("2026-03-18"), buy("2026-09-18")], { c1: stepped });
    expect(record.rows.map((r) => r.day)).toEqual(["2026-09-18", "2026-03-18", "2025-12-17"]);
    expect(record.rows[0].moves).toEqual({ 1: 0, 3: null, 6: null });
    expect(record.rows[1].moves[1]).toBeCloseTo(120 / 110 - 1);
    expect(record.rows[1].moves[6]).toBeCloseTo(90 / 110 - 1);
    expect(record.summary[1]).toMatchObject({ known: 3, up: 2 });
    expect(record.summary[1].average).toBeCloseTo((0.1 + (120 / 110 - 1) + 0) / 3);
    expect(record.summary[6]).toMatchObject({ known: 2, up: 1, hitRate: 0.5 });
    expect(tellingWindow(record)).toBe(6);
    // A company with no closes: its buy is in the list and in no average.
    const blind = trackRecord([buy("2026-03-18", { company_id: "nope" })], { c1: stepped });
    expect(blind.rows[0].moves).toEqual({ 1: null, 3: null, 6: null });
    expect(blind.summary[1]).toEqual({ known: 0, up: 0, average: null, hitRate: null });
    expect(tellingWindow(blind)).toBeNull();
  });

  it("picks the longest window at least half the buys are old enough for", () => {
    const record = trackRecord([buy("2026-03-18"), buy("2026-08-03"), buy("2026-08-10"), buy("2026-09-01"), buy("2026-10-20")], { c1: stepped });
    expect([record.summary[1].known, record.summary[3].known, record.summary[6].known]).toEqual([4, 1, 1]);
    expect(tellingWindow(record)).toBe(1);
  });

  const lead = (trades: RecordTrade[], extra: Partial<Parameters<typeof recordLead>[0]> = {}, lines: Record<string, Sparkline> = { c1: stepped }) =>
    phraseText(recordLead({ record: trackRecord(trades, lines), sales: 0, filings: trades.length, ...extra }));

  it("writes the lead sentence", () => {
    const rising = line("2026-06-01", "2026-10-30", (i) => 100 + i);
    const falling = line("2026-06-01", "2026-10-30", (i) => 300 - i);
    const five = ["2026-07-06", "2026-07-20", "2026-08-03", "2026-08-17", "2026-09-01"].map((d) => buy(d));
    expect(lead(five, {}, { c1: rising })).toBe("Bought five times since July 2026. The stock was higher a month later after all five.");
    expect(lead(five, {}, { c1: falling })).toBe("Bought five times since July 2026. The stock was lower a month later after all five.");
    expect(lead([...five, buy("2026-10-20")], {}, { c1: rising })).toBe(
      "Bought six times since July 2026. The stock was higher a month later after all five that are old enough to measure.",
    );
    expect(lead([buy("2025-12-17"), buy("2026-03-18"), buy("2026-09-18")])).toBe(
      "Bought three times since December 2025. The stock was higher six months later after one of the two that are old enough to measure.",
    );
    expect(lead([buy("2026-08-03"), buy("2026-08-17")], {}, { c1: rising })).toBe("Bought twice since August 2026. The stock was higher a month later after both of them.");
  });

  it("marks the count green or red, and not at all on a tie", () => {
    const record = trackRecord([buy("2025-12-17"), buy("2026-03-18")], { c1: stepped });
    expect(recordLead({ record, sales: 0, filings: 2 }).map((p) => [p.text, p.mark])[1]).toEqual(["one", undefined]);
    const up = trackRecord([buy("2025-12-17"), buy("2025-11-17")], { c1: stepped });
    expect(recordLead({ record: up, sales: 0, filings: 2 })[1]).toEqual({ text: "both", mark: "buy" });
    const three = trackRecord([buy("2025-12-17"), buy("2026-03-18"), buy("2026-09-18")], { c1: stepped });
    expect(recordLead({ record: three, sales: 0, filings: 3 })[1].text).toBe("one");
  });

  it("says one buy's move as a number, and too soon when nothing is known", () => {
    expect(lead([buy("2025-12-17")])).toBe("Bought once, in December 2025. The stock was 20% higher six months later.");
    expect(lead([buy("2026-07-15")], {}, { c1: line("2026-06-01", "2026-10-30", (i) => 200 - i) })).toMatch(/^Bought once, in July 2026\. The stock was \d+(\.\d)?% lower three months later\.$/);
    expect(lead([buy("2026-10-20")])).toBe("Bought once, in October 2026. Too soon to say how it turned out.");
    expect(lead([buy("2026-10-13"), buy("2026-10-20")])).toBe("Bought twice since October 2026. Too soon to say how those buys turned out.");
    expect(lead([buy("2026-09-30"), buy("2026-10-20")])).toBe("Bought twice since September 2026. The stock was flat a month later after the one buy old enough to measure.");
    expect(lead([buy("2026-10-20")], { pricesPending: true })).toBe("Bought once, in October 2026.");
  });

  it("says so when there are no open-market buys", () => {
    expect(lead([], { sales: 3, firstSaleDay: "2026-08-04", filings: 5 })).toBe("Sold three times since August 2026. No open-market buys in the app's records.");
    expect(lead([], { sales: 1, firstSaleDay: "2026-08-04", filings: 1 })).toBe("Sold once, in August 2026. No open-market buys in the app's records.");
    expect(lead([], { filings: 4 })).toBe("No open-market buys or sales in the app's records, only routine filings.");
    expect(lead([], { filings: 0 })).toBe("No trades in the app's records.");
  });

  it("knows the day the first result needs prices for, when it is only too soon", () => {
    const soon = trackRecord([buy("2026-10-20"), buy("2026-10-13")], { c1: stepped });
    expect(firstResultDay(soon, { c1: stepped })).toBe("2026-11-13");
    // No closes at all for the company: that is not "too soon".
    expect(firstResultDay(trackRecord([buy("2026-03-18", { company_id: "nope" })], {}), {})).toBeNull();
  });

  it("reads a row out for screen readers", () => {
    expect(movesSpoken({ 1: 0.042, 3: -0.1, 6: null })).toBe(
      "One month later the stock was up 4.2%. Three months later the stock was down 10%. Six months later: not yet known.",
    );
    expect(movesSpoken({ 1: 0, 3: null, 6: null })).toMatch(/^One month later the stock was flat\./);
    expect(monthYear("2026-08-12")).toBe("August 2026");
  });
});
