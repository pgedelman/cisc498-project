/**
 * The inbox, built from real rows recorded from the backend for twelve companies on the
 * earnings calendar (fixtures/persistence/responses.json), plus small cases for the rules.
 */
import AsyncStorage from "@react-native-async-storage/async-storage";
import fixture from "./fixtures/persistence/responses.json";
import { badgeText, type InboxData, inboxItems, isUnread, parseSeen, seenNow } from "../lib/inbox";

const answers = fixture as Record<string, { body: unknown }>;
const body = (prefix: string) => answers[Object.keys(answers).find((k) => k.startsWith(prefix))!].body as never[];
const calendar = body("rpc/get_earnings_calendar|") as { company_id: string; ticker: string }[];
const watched = calendar.slice(0, 12).map((e) => ({ id: e.company_id, ticker: e.ticker }));
const data: InboxData = {
  trades: body("insider_transactions|id,company_id,accession_number,filing_date,transaction_date,reporting_owner_name,owner_title,insider_cik,signal_direction,total_value"),
  congress: body("congress_transactions|id,member_id,company_id,action,owner,amount_min,amount_max"),
  earnings: body("earnings_events|company_id,fiscal_year,fiscal_quarter,report_date,eps_actual,eps_estimate"),
  reports: body("filing_reports|id,company_id,created_at"),
  stakes: null,
};
// The day the rows were recorded, in the afternoon in New York.
const NOW = Date.parse("2026-11-19T17:00:00Z");
const MONTH_AGO = NOW - 40 * 86_400_000;

describe("what the inbox says", () => {
  const items = inboxItems(data, watched, undefined, Date.parse("2026-10-10T17:00:00Z"));

  it("puts each notable sale in plain words, with the person's role and name given name first", () => {
    const sale = items.find((i) => i.kind === "sell" && i.ticker === "NVDA");
    expect(sale?.text).toMatch(/^Director Mark A Stevens sold \$\d+(\.\d)?[MB] of NVDA$/);
    expect(sale?.target).toMatchObject({ screen: "company", ticker: "NVDA" });
    expect((sale?.target as { highlightAccession?: string }).highlightAccession).toMatch(/^\d{10}-\d{2}-\d{6}$/);
  });

  it("leaves out sales under $1M", () => {
    // Aparna Bawa's sale of $103K at PANW on Oct 9 is in the rows, but is not notable.
    expect(items.some((i) => /Bawa/.test(i.text) && /103K/.test(i.text))).toBe(false);
  });

  it("names a member of Congress and the reported range", () => {
    const all = inboxItems(data, watched, undefined, NOW);
    const congress = all.filter((i) => i.kind === "congress");
    expect(congress.length).toBeGreaterThan(0);
    // The range never breaks at its dash.
    expect(congress.map((i) => i.text)).toContain("Rep. David J. Taylor sold $1K\u2060–\u2060$15K of HD");
    expect(congress[0].target.screen).toBe("member");
  });

  it("folds a report's repeated lots into one item", () => {
    const lot = { member_id: "m1", company_id: watched[0].id, action: "purchase", owner: "self", amount_min: 1001, amount_max: 15000, transaction_date: "2026-11-01", filed_date: "2026-11-05", member: { full_name: "Maria Elvira Salazar", chamber: "house" } };
    const items = inboxItems({ ...data, trades: [], earnings: [], reports: [], congress: [{ ...lot, id: "a" }, { ...lot, id: "b" }] }, watched, undefined, NOW);
    expect(items.map((i) => i.text)).toEqual([`Rep. Maria Elvira Salazar bought $2K\u2060–\u2060$30K of ${watched[0].ticker} in 2 trades`]);
  });

  it("is newest first, and every item names a watched company", () => {
    const all = inboxItems(data, watched, undefined, NOW);
    for (let i = 1; i < all.length; i++) expect(all[i - 1].at >= all[i].at).toBe(true);
    const tickers = new Set(watched.map((w) => w.ticker));
    expect(all.every((i) => tickers.has(i.ticker))).toBe(true);
    expect(new Set(all.map((i) => i.id)).size).toBe(all.length);
  });
});

describe("the rules", () => {
  const co = [{ id: "c1", ticker: "KO" }];
  const buy = (id: string, who: string, day: string, value: number, cik = who) => ({
    id, company_id: "c1", accession_number: `0000000000-26-00000${id}`, filing_date: `${day}T21:00:00Z`, transaction_date: day,
    reporting_owner_name: who, owner_title: "Director", insider_cik: cik, signal_direction: 1, total_value: value,
  });
  const base: InboxData = { trades: [], congress: [], earnings: [], reports: [], stakes: [] };

  it("sums one filing's buy rows into one item, and reads a cluster of three people in ten days", () => {
    const trades = [buy("1", "SMITH JOHN", "2026-11-17", 50_000), { ...buy("1", "SMITH JOHN", "2026-11-17", 25_000), id: "1b" }, buy("2", "DOE JANE", "2026-11-12", 20_000), buy("3", "ROE RICHARD", "2026-11-09", 15_000)];
    const items = inboxItems({ ...base, trades }, co, undefined, NOW);
    // The cluster leads the buy that completed it (same filing time).
    expect(items.map((i) => i.text)).toEqual([
      "3 insiders bought $110K of KO within 10 days",
      "Director John Smith bought $75K of KO",
      "Director Jane Doe bought $20K of KO",
      "Director Richard Roe bought $15K of KO",
    ]);
  });

  it("follows the account's switches and leaves muted companies out", () => {
    const trades = [buy("1", "SMITH JOHN", "2026-11-17", 50_000), buy("2", "DOE JANE", "2026-11-12", 20_000), buy("3", "ROE RICHARD", "2026-11-09", 15_000)];
    const earnings = [{ company_id: "c1", fiscal_year: 2026, fiscal_quarter: 3, report_date: "2026-11-18", eps_actual: 0.82, eps_estimate: 0.78 }];
    const off = { buys: false, clusters: false, earnings: false, reports: true };
    expect(inboxItems({ ...base, trades, earnings }, co, off, NOW)).toEqual([]);
    expect(inboxItems({ ...base, trades, earnings }, [{ ...co[0], muted: true }], undefined, NOW)).toEqual([]);
    const [result] = inboxItems({ ...base, earnings }, co, undefined, NOW);
    expect(result.text).toBe("KO reported Q3 earnings: $0.82 a share, beat the $0.78 estimate");
    expect(result.target).toEqual({ screen: "company", companyId: "c1", ticker: "KO", highlight: "earnings" });
  });

  it("says a 5% stake in words, activist or passive", () => {
    const stakes = [{ id: "s1", company_id: "c1", filer_name: "Elliott Investment Management L.P.", schedule: "13D" as const, is_amendment: false, percent_of_class: 5.2, event_date: "2026-11-10", filed_date: "2026-11-18" }];
    expect(inboxItems({ ...base, stakes }, co, undefined, NOW)[0]).toMatchObject({ kind: "stake", text: "Elliott Investment Management took a 5.2% stake in KO · activist (13D)", target: { screen: "stake", stakeId: "s1" } });
  });

  it("is empty without data, without companies, and for what is older than 30 days", () => {
    expect(inboxItems(undefined, co)).toEqual([]);
    expect(inboxItems({ ...base, trades: [buy("1", "SMITH JOHN", "2026-11-17", 50_000)] }, [], undefined, NOW)).toEqual([]);
    expect(inboxItems({ ...base, trades: [buy("1", "SMITH JOHN", "2026-10-01", 50_000)] }, co, undefined, NOW)).toEqual([]);
  });
});

describe("unread", () => {
  const timed = { id: "a", at: NOW - 3_600_000, day: "2026-11-19", dayOnly: false };
  const dayOnly = { id: "b", at: Date.parse("2026-11-19T17:00:00Z"), day: "2026-11-19", dayOnly: true };

  it("is what came after the last open; a day-only item until it has been on screen", () => {
    expect(isUnread(timed, { at: NOW - 7_200_000, ids: [] })).toBe(true);
    expect(isUnread(timed, { at: NOW, ids: [] })).toBe(false);
    expect(isUnread(dayOnly, { at: NOW, ids: [] })).toBe(true);
    expect(isUnread(dayOnly, { at: NOW, ids: ["b"] })).toBe(false);
    expect(isUnread(dayOnly, { at: NOW + 86_400_000 * 2, ids: [] })).toBe(false);
  });

  it("is saved as plain JSON and read back safely", () => {
    const items = inboxItems(data, watched, undefined, NOW);
    const seen = seenNow(items, NOW);
    expect(parseSeen(JSON.stringify(seen))).toEqual(seen);
    expect(seen.ids.every((id) => items.find((i) => i.id === id)?.dayOnly)).toBe(true);
    expect(parseSeen("{")).toBeNull();
    expect(parseSeen('{"at":"x"}')).toBeNull();
    expect(parseSeen(null)).toBeNull();
    expect(MONTH_AGO).toBeLessThan(NOW);
  });

  it("caps the badge at 9+", () => {
    expect(badgeText(0)).toBeNull();
    expect(badgeText(3)).toBe("3");
    expect(badgeText(12)).toBe("9+");
  });

  it("remembers the last open per person on this phone", async () => {
    const { useInboxStore } = require("../store/inboxStore");
    await useInboxStore.getState().load("guest");
    // Never opened: only the last three days count as new.
    expect(useInboxStore.getState().seen.guest.at).toBeLessThan(Date.now());
    useInboxStore.getState().markSeen("guest", { at: 123, ids: ["x"] });
    await new Promise((r) => setTimeout(r, 0));
    expect(JSON.parse((await AsyncStorage.getItem("insiderpulse.inbox-seen.v1.guest")) as string)).toEqual({ at: 123, ids: ["x"] });
  });
});
