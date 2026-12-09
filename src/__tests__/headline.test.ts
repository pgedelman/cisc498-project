import {
  buyHeadline,
  countWord,
  earningsNote,
  filingLead,
  filingNote,
  insiderNote,
  insiderSummary,
  leaderLead,
  phraseText,
  pickLeadReport,
  pickLeadTrade,
  roleSubject,
  shortCompany,
  shortOwner,
  spelledAmount,
  spelledPercent,
  stakePhrase,
  tradeHeadline,
  tradeLead,
  watchlistByline,
  watchlistLead,
} from "../lib/headline";

describe("headline wording", () => {
  it("drops legal suffixes from company names", () => {
    expect(shortCompany("Coca-Cola Co")).toBe("Coca-Cola");
    expect(shortCompany("JPMorgan Chase & Co")).toBe("JPMorgan Chase");
    expect(shortCompany("CATERPILLAR INC")).toBe("Caterpillar");
    expect(shortCompany("", "KO")).toBe("KO");
  });

  it("shortens funds but leaves people alone", () => {
    expect(shortOwner("Harbor Point Capital LP")).toBe("Harbor Point Capital");
    expect(shortOwner("Doe Jane")).toBe("Doe Jane");
  });

  it("spells out amounts", () => {
    expect(spelledAmount(48_200_000)).toBe("$48.2\u00A0million");
    expect(spelledAmount(2_000_000_000)).toBe("$2\u00A0billion");
    expect(spelledAmount(830_400)).toBe("$830,000");
  });

  it("names the insider by role", () => {
    expect(roleSubject("CEO")).toBe("The CEO");
    expect(roleSubject("Director")).toBe("A director");
    expect(roleSubject("10% owner")).toBe("A 10% owner");
    expect(roleSubject("Officer")).toBe("An officer");
    expect(roleSubject(null)).toBe("An insider");
  });

  it("writes the story of the day in three parts", () => {
    expect(buyHeadline({ role: "10% owner", value: 48_200_000, company: "Coca-Cola", recent: true }).join("")).toBe(
      "A 10% owner just put $48.2\u00A0million into Coca\u2011Cola.",
    );
  });

  it("writes list rows as headlines", () => {
    expect(tradeHeadline({ company: "Caterpillar", role: "Director", kind: "buy", action: "Bought" })).toBe("Caterpillar director buys");
    expect(tradeHeadline({ company: "Pfizer", role: "CEO", kind: "sell", action: "Sold" })).toBe("Pfizer's CEO sells");
    expect(tradeHeadline({ company: "Tesla", role: null, kind: "award", action: "Stock award" })).toBe("Tesla insider: stock award");
  });

  it("rephrases stake notes", () => {
    expect(stakePhrase("+51% stake")).toBe("stake up 51%");
    expect(stakePhrase("Sold 13% of stake")).toBe("sold 13% of stake");
    expect(stakePhrase(null)).toBeNull();
  });
});

describe("leads", () => {
  it("spells small counts and the size of a move", () => {
    expect(countWord(1)).toBe("One");
    expect(countWord(12, true)).toBe("twelve");
    expect(countWord(13)).toBe("13");
    expect(spelledPercent(0.188)).toBe("18.8%");
    expect(spelledPercent(-0.07)).toBe("7%");
    expect(spelledPercent(0.0305, 2)).toBe("3.05%");
  });

  it("leads Live trades with the biggest open-market trade, sales included", () => {
    const trades = [
      { id: "award", signal_direction: 0, total_value: 90_000_000 },
      { id: "buy", signal_direction: 1, total_value: 3_000_000 },
      { id: "sale", signal_direction: -1, total_value: 45_800_000 },
    ];
    expect(pickLeadTrade(trades)?.id).toBe("sale");
    expect(pickLeadTrade([trades[0]])).toBeNull();
    expect(pickLeadTrade([])).toBeNull();
    const sale = tradeLead({ role: "10% owner", kind: "sell", value: 45_800_000, company: "Talos Energy" });
    expect(phraseText(sale)).toBe("A 10% owner sold $45.8\u00A0million of Talos Energy.");
    expect(sale[1]).toEqual({ text: "$45.8\u00A0million", mark: "sell" });
    expect(phraseText(tradeLead({ role: "CEO", kind: "buy", value: 3_000_000, company: "Accenture" }))).toBe("The CEO bought $3\u00A0million of Accenture.");
  });

  it("leads the leaderboard with the top company", () => {
    expect(phraseText(leaderLead({ direction: "buying", people: 1, value: 1_200_000_000, company: "Republic Services" }))).toBe(
      "One insider put $1.2\u00A0billion into Republic Services.",
    );
    const sold = leaderLead({ direction: "selling", people: 7, value: 3_700_000_000, company: "Diamondback Energy" });
    expect(phraseText(sold)).toBe("Seven insiders sold $3.7\u00A0billion of Diamondback Energy.");
    expect(sold[1].mark).toBe("sell");
    expect(phraseText(leaderLead({ direction: "buying", people: 14, value: 5_000_000, company: "Uber" }))).toBe("14 insiders put $5\u00A0million into Uber.");
  });

  it("picks the filing that leads", () => {
    const rows = [
      { id: "new", filed_at: "2026-10-28", new_risks: 0, revenue_yoy: 0.07 },
      { id: "risky", filed_at: "2026-10-26", new_risks: 7, revenue_yoy: 0.18 },
      { id: "old", filed_at: "2026-08-01", new_risks: 20, revenue_yoy: null },
    ];
    // Among the week's reports, the one that added the most risks; an older report never leads.
    expect(pickLeadReport(rows)?.id).toBe("risky");
    // A sorted list leads with its first row.
    expect(pickLeadReport(rows, true)?.id).toBe("new");
    expect(pickLeadReport([rows[0]])?.id).toBe("new");
    expect(pickLeadReport([])).toBeNull();
  });

  it("writes a filing as a sentence from its own fields", () => {
    const base = { company: "Microsoft", form: "10-Q", newRisks: 0, removedRisks: 0, revenueYoy: null };
    const both = filingLead({ ...base, newRisks: 7, revenueYoy: 0.188 });
    expect(phraseText(both)).toBe("Microsoft added 7 new risks while revenue grew 18.8%.");
    expect(both.filter((p) => p.mark).map((p) => p.mark)).toEqual(["risk", "buy"]);
    expect(phraseText(filingLead({ ...base, newRisks: 1, revenueYoy: -0.041 }))).toBe("Microsoft added 1 new risk while revenue fell 4.1%.");
    expect(phraseText(filingLead({ ...base, newRisks: 2 }))).toBe("Microsoft added 2 new risks in its 10-Q.");
    expect(phraseText(filingLead({ ...base, company: "Coca-Cola", revenueYoy: 0.074 }))).toBe(
      "Coca\u2011Cola's revenue grew 7.4% and it added no new risks.",
    );
    expect(phraseText(filingLead({ ...base, removedRisks: 2, form: "10-K" }))).toBe("Microsoft dropped two risks from its 10-K.");
    expect(phraseText(filingLead(base))).toBe("Microsoft filed its 10-Q.");
  });

  it("writes the watchlist as a sentence about the last close", () => {
    const list = [
      { name: "Intel", change: 0.0008 },
      { name: "NVIDIA", change: -0.0076 },
      { name: "Palantir", change: 0.0305 },
      { name: "Coca-Cola", change: -0.005 },
    ];
    expect(phraseText(watchlistLead(list))).toBe("Two of your four stocks rose. Palantir moved most, up 3.05%.");
    expect(phraseText(watchlistLead(list.map((s) => ({ ...s, change: -Math.abs(s.change) }))))).toBe(
      "All four of your stocks fell. Palantir moved most, down 3.05%.",
    );
    expect(phraseText(watchlistLead([list[1], list[3], list[0]]))).toBe("Two of your three stocks fell. NVIDIA moved most, down 0.76%.");
    expect(phraseText(watchlistLead(list.slice(0, 2).map((s) => ({ ...s, change: Math.abs(s.change) }))))).toBe(
      "Both of your stocks rose. NVIDIA moved most, up 0.76%.",
    );
    expect(phraseText(watchlistLead([list[0]]))).toBe("Intel closed up 0.08%.");
    // No prices yet: say what is known, never a made-up move.
    expect(phraseText(watchlistLead([{ name: "Intel", change: null }, { name: "KO", change: null }]))).toBe("You are watching two stocks.");
    expect(phraseText(watchlistLead([{ name: "Intel", change: null }]))).toBe("You are watching Intel.");
    expect(phraseText(watchlistLead([]))).toBe("Nothing on your list yet.");
  });

  it("sums up what changed for a watched company", () => {
    const trade = (direction: number, value: number, owner: string, day: string) => ({
      signal_direction: direction,
      total_value: value,
      reporting_owner_name: owner,
      owner_title: "Director",
      transaction_date: day,
    });
    const net = insiderSummary([trade(1, 500_000, "A", "2026-11-02"), trade(1, 1_400_000, "B", "2026-11-09"), trade(-1, 100_000, "C", "2026-11-05")]);
    expect(net).toEqual({ kind: "buy", people: 2, title: "Director", total: 1_900_000, lastDay: "2026-11-09" });
    expect(insiderSummary([trade(0, 9_000_000, "A", "2026-11-02")])).toBeNull();
    expect(insiderNote({ kind: "buy", people: 2, role: "Director", amount: "$1.9M", when: "Nov 9" }).text).toBe("2 insiders bought $1.9M, latest Nov 9");
    expect(insiderNote({ kind: "sell", people: 1, role: "CEO", amount: "$250K", when: "Oct 30" })).toMatchObject({
      text: "CEO sold $250K on Oct 30",
      tone: "sell",
      tag: "Insider",
    });
    expect(insiderNote({ kind: "buy", people: 1, role: null, amount: "$50K", when: "Oct 30" }).text).toBe("An insider bought $50K on Oct 30");
    expect(insiderNote({ kind: "buy", people: 1, role: "CEO", amount: "$50K", when: "yesterday" }).text).toBe("CEO bought $50K yesterday");
    expect(earningsNote({ day: "Thu, Nov 19", hour: "amc" }).text).toBe("Reports Thu, Nov 19, after the close");
    expect(earningsNote({ day: "today", hour: null }).text).toBe("Reports today");
    expect(filingNote({ when: "Oct 28", newRisks: 7 }).text).toBe("New report filed Oct 28, 7 new risks");
    expect(filingNote({ when: "Oct 28", newRisks: 0 }).text).toBe("New report filed Oct 28");
    expect(watchlistByline({ reporting: 2, filings: 1, insiders: 1 })).toBe("Two report this week \u00b7 one new filing \u00b7 insider trades at one");
    expect(watchlistByline({ reporting: 1, filings: 0, insiders: 0 })).toBe("One reports this week");
    expect(watchlistByline({ reporting: 0, filings: 0, insiders: 0 })).toBe("No insider trades, earnings or new filings this week.");
  });
});
