import {
  amountRange,
  assetLabel,
  assetTag,
  buySellCount,
  companyCongressLine,
  congressFilterKey,
  congressHeadline,
  congressLead,
  congressNotSwitchedOn,
  type CongressTrade,
  delayPhrase,
  filingDelay,
  filingLine,
  matchesCongressFilters,
  median,
  memberLead,
  memberLine,
  memberSummary,
  NO_CONGRESS_FILTERS,
  ownerNote,
  ownPageHeadline,
  partyState,
  partyWord,
  pickCongressLead,
  seat,
  spelledRange,
  stateName,
  sumRanges,
  totalRange,
  tradeSubject,
} from "../lib/congress";
import { ApiError } from "../lib/errors";
import { phraseText } from "../lib/headline";

const pelosi = { id: "m1", chamber: "house", bioguide_id: null, first_name: "Nancy", last_name: "Pelosi", full_name: "Nancy Pelosi", party: "D", state: "CA", district: "11", trade_count: 29, last_filed: "2026-11-06" };
const greene = { ...pelosi, id: "m2", first_name: "Marjorie", last_name: "Greene", full_name: "Marjorie Taylor Greene", party: "R", state: "GA", district: "14" };
const apple = { id: "c1", ticker: "AAPL", company_name: "Apple Inc.", cik: "0000320193", logo_url: null };
const nvidia = { id: "c2", ticker: "NVDA", company_name: "NVIDIA CORP", cik: "0001045810", logo_url: null };

let n = 0;
const trade = (over: Partial<CongressTrade> = {}): CongressTrade => ({
  id: `t${++n}`,
  filing_id: "f1",
  member_id: "m1",
  company_id: "c1",
  ticker: "AAPL",
  asset_name: "Apple Inc. - Common Stock",
  asset_type: "ST",
  asset_class: "stock",
  owner: "self",
  action: "purchase",
  partial: false,
  transaction_date: "2026-10-02",
  notification_date: "2026-10-02",
  filed_date: "2026-10-14",
  amount_min: 15001,
  amount_max: 50000,
  is_amendment: false,
  description: null,
  flags: [],
  member: pelosi,
  company: apple,
  ...over,
});

describe("amounts are always ranges", () => {
  it("writes a range compactly for a row", () => {
    expect(amountRange(1001, 15000)).toBe("$1K–$15K");
    expect(amountRange(15001, 50000)).toBe("$15K–$50K");
    expect(amountRange(500001, 1000000)).toBe("$500K–$1M");
    expect(amountRange(1000001, 5000000)).toBe("$1M–$5M");
    expect(amountRange(5000001, 25000000)).toBe("$5M–$25M");
  });
  it("says so when the range has no top", () => {
    expect(amountRange(50000001, null)).toBe("Over $50M");
    expect(amountRange(1000001, null)).toBe("Over $1M");
  });
  it("shows a figure only when the filer wrote one", () => {
    expect(amountRange(318.74, 318.74)).toBe("$319");
    expect(amountRange(2722.5, 2722.5)).toBe("$2.7K");
  });
  it("spells a range out for a sentence", () => {
    expect(spelledRange(15001, 50000)).toBe("$15,000 to $50,000");
    expect(spelledRange(1000001, 5000000)).toBe("$1\u00a0million to $5\u00a0million");
    expect(spelledRange(250001, 500000)).toBe("$250,000 to $500,000");
    expect(spelledRange(50000001, null)).toBe("more than $50\u00a0million");
  });
  it("never puts a single figure where a range was filed", () => {
    for (const [min, max] of [[1001, 15000], [15001, 50000], [50001, 100000], [100001, 250000], [250001, 500000], [500001, 1000000], [1000001, 5000000], [5000001, 25000000], [25000001, 50000000]]) {
      expect(amountRange(min, max)).toMatch(/^\$[\d.]+[KM]–\$[\d.]+[KM]$/);
      expect(spelledRange(min, max)).toMatch(/ to /);
    }
  });
  it("adds ranges up into a range", () => {
    const rows = [{ amount_min: 1001, amount_max: 15000 }, { amount_min: 15001, amount_max: 50000 }];
    expect(sumRanges(rows)).toEqual({ min: 16000, max: 65000 });
    expect(totalRange(rows)).toBe("$16K–$65K");
    expect(totalRange([])).toBe("None");
  });
  it("a total with an open-ended range has no top either", () => {
    const rows = [{ amount_min: 1001, amount_max: 15000 }, { amount_min: 50000001, amount_max: null }];
    expect(sumRanges(rows)).toEqual({ min: 50001000, max: null });
    expect(totalRange(rows)).toBe("At least $50M");
  });
});

describe("people", () => {
  it("writes party and state the usual way", () => {
    expect(partyState(pelosi)).toBe("D-CA");
    expect(partyState(greene)).toBe("R-GA");
    expect(partyState({ party: null, state: "TX" })).toBe("TX");
  });
  it("names the party, or nothing when it is not known", () => {
    expect(partyWord("D")).toBe("Democrat");
    expect(partyWord("R")).toBe("Republican");
    expect(partyWord("I")).toBe("Independent");
    expect(partyWord(null)).toBeNull();
  });
  it("names the seat", () => {
    expect(seat(pelosi)).toBe("California’s 11th district");
    expect(seat({ state: "TX", district: "17", chamber: "house" })).toBe("Texas’ 17th district");
    expect(seat({ state: "AK", district: "00", chamber: "house" })).toBe("Alaska, at large");
    expect(seat({ state: "NY", district: "02", chamber: "house" })).toBe("New York’s 2nd district");
    expect(seat({ state: "FL", district: "23", chamber: "house" })).toBe("Florida’s 23rd district");
    expect(seat({ state: "OH", district: "12", chamber: "house" })).toBe("Ohio’s 12th district");
    expect(seat({ state: "VT", district: null, chamber: "senate" })).toBe("Vermont");
    expect(stateName("zz")).toBe("ZZ");
  });
  it("puts party and seat on one line", () => {
    expect(memberLine(greene)).toBe("Republican · Georgia’s 14th district");
    expect(memberLine({ ...greene, party: null })).toBe("Georgia’s 14th district");
  });
  it("says whose account a trade was in", () => {
    expect(ownerNote("self")).toBeNull();
    expect(ownerNote("spouse")).toBe("spouse");
    expect(ownerNote("joint")).toBe("joint account");
    expect(ownerNote("dependent")).toBe("dependent child");
    expect(tradeSubject("Nancy Pelosi", "self")).toBe("Nancy Pelosi");
    expect(tradeSubject("Nancy Pelosi", "spouse")).toBe("Nancy Pelosi’s spouse");
    expect(tradeSubject("Pete Sessions", "spouse")).toBe("Pete Sessions’ spouse");
    expect(tradeSubject("Nancy Pelosi", "joint")).toBe("Nancy Pelosi’s joint account");
    expect(tradeSubject("Nancy Pelosi", "dependent")).toBe("Nancy Pelosi’s dependent child");
  });
});

describe("how long the report took", () => {
  it("counts the days from the trade to the report", () => {
    expect(filingDelay({ transaction_date: "2026-10-02", filed_date: "2026-10-14" })).toBe(12);
    expect(filingDelay({ transaction_date: "2026-10-14", filed_date: "2026-10-14" })).toBe(0);
    expect(filingDelay({ transaction_date: "2025-12-30", filed_date: "2026-01-23" })).toBe(24);
  });
  it("shows no delay for a trade dated after its own report (a typing slip in the filing)", () => {
    expect(filingDelay({ transaction_date: "2026-12-26", filed_date: "2026-01-21" })).toBeNull();
    expect(delayPhrase(null)).toBeNull();
  });
  it("words it", () => {
    expect(delayPhrase(0)).toBe("filed the same day");
    expect(delayPhrase(1)).toBe("filed 1 day later");
    expect(delayPhrase(12)).toBe("filed 12 days later");
  });
});

describe("words", () => {
  it("writes a feed row as a headline", () => {
    expect(congressHeadline(trade())).toBe("Pelosi buys Apple");
    expect(congressHeadline(trade({ action: "sale", member: greene, company: nvidia, ticker: "NVDA" }))).toBe("Greene sells Nvidia");
    expect(congressHeadline(trade({ action: "exchange" }))).toBe("Pelosi exchanges Apple");
    expect(congressHeadline(trade({ member: null }))).toBe("A member buys Apple");
  });
  it("leaves the name out on the member's own page", () => {
    expect(ownPageHeadline(trade())).toBe("Bought Apple");
    expect(ownPageHeadline(trade({ action: "sale" }))).toBe("Sold Apple");
  });
  it("names a stock the app does not cover from the filing", () => {
    expect(assetLabel(trade({ company: null, ticker: "VSNT", asset_name: "Versant Media Group, Inc. - Class A Common Stock" }))).toBe("Versant Media Group");
    expect(assetLabel(trade({ company: null, ticker: "SONY", asset_name: "Sony Group Corporation American Depositary Shares" }))).toBe("Sony Group");
    expect(assetLabel(trade({ company: null, ticker: null, asset_name: "U.S. Treasury Note due 2/28/2029" }))).toBe("U.S. Treasury Note due 2/28/2029");
    expect(assetLabel(trade({ company: null, ticker: null, asset_name: "REOF XXX" }))).toBe("REOF XXX");
  });
  it("tags anything that is not a plain stock", () => {
    expect(assetTag("stock")).toBeNull();
    expect(assetTag("option")).toBe("Options");
    expect(assetTag("bond")).toBe("Bond");
    expect(assetTag("fund")).toBe("Fund");
    expect(assetTag("crypto")).toBe("Crypto");
    expect(assetTag("other")).toBe("Other asset");
  });
  it("writes the lead with the range marked, never a figure", () => {
    const lead = congressLead(trade({ owner: "spouse", amount_min: 1000001, amount_max: 5000000 }));
    expect(phraseText(lead)).toBe("Nancy Pelosi’s spouse bought $1\u00a0million to $5\u00a0million of Apple.");
    expect(lead[1]).toEqual({ text: "$1\u00a0million to $5\u00a0million", mark: "buy" });
    const sale = congressLead(trade({ action: "sale", member: greene }));
    expect(phraseText(sale)).toBe("Marjorie Taylor Greene sold $15,000 to $50,000 of Apple.");
    expect(sale[1].mark).toBe("sell");
  });
});

describe("the lead", () => {
  it("is the trade in the highest range", () => {
    const small = trade();
    const big = trade({ amount_min: 250001, amount_max: 500000 });
    expect(pickCongressLead([small, big, trade()])).toBe(big);
  });
  it("puts an open-ended range above a closed one with the same floor", () => {
    const closed = trade({ amount_min: 1000001, amount_max: 5000000 });
    const open = trade({ amount_min: 1000001, amount_max: null });
    expect(pickCongressLead([closed, open])).toBe(open);
  });
  it("breaks a tie by the newer report, then the newer trade", () => {
    const older = trade({ filed_date: "2026-10-01" });
    const newer = trade({ filed_date: "2026-10-14", transaction_date: "2026-09-20" });
    const newest = trade({ filed_date: "2026-10-14", transaction_date: "2026-10-05" });
    expect(pickCongressLead([older, newer, newest])).toBe(newest);
  });
  it("never leads with an exchange or a company the app does not cover", () => {
    expect(pickCongressLead([trade({ action: "exchange", amount_min: 5000001, amount_max: 25000000 }), trade({ company: null, amount_min: 5000001, amount_max: 25000000 })])).toBeNull();
    expect(pickCongressLead([])).toBeNull();
  });
});

describe("filters", () => {
  it("has a stable key", () => {
    expect(congressFilterKey(NO_CONGRESS_FILTERS)).toBe("all-any-0");
    expect(congressFilterKey({ side: "buys", party: "R", size: 100001 })).toBe("buys-R-100001");
  });
  it("matches direction, party and size together", () => {
    const t = trade({ amount_min: 100001, amount_max: 250000 });
    expect(matchesCongressFilters(t, NO_CONGRESS_FILTERS)).toBe(true);
    expect(matchesCongressFilters(t, { side: "buys", party: "D", size: 100001 })).toBe(true);
    expect(matchesCongressFilters(t, { side: "sells", party: null, size: null })).toBe(false);
    expect(matchesCongressFilters(t, { side: null, party: "R", size: null })).toBe(false);
    expect(matchesCongressFilters(t, { side: null, party: null, size: 1000001 })).toBe(false);
    expect(matchesCongressFilters({ ...t, member: null }, { side: null, party: "D", size: null })).toBe(false);
  });
});

describe("not switched on yet", () => {
  it("recognises a backend without the Congress tables", () => {
    expect(congressNotSwitchedOn(new ApiError("Could not find the table 'public.congress_transactions' in the schema cache", 404, "PGRST205"))).toBe(true);
    expect(congressNotSwitchedOn(new ApiError('relation "public.congress_members" does not exist', 404, "42P01"))).toBe(true);
    expect(congressNotSwitchedOn(new ApiError("Could not find a relationship between 'congress_transactions' and 'companies' in the schema cache", 400, "PGRST200"))).toBe(true);
  });
  it("does not mistake other failures for it", () => {
    expect(congressNotSwitchedOn(new ApiError("Network unavailable", 0))).toBe(false);
    expect(congressNotSwitchedOn(new ApiError("Internal server error", 500))).toBe(false);
    expect(congressNotSwitchedOn(new Error("boom"))).toBe(false);
    expect(congressNotSwitchedOn(null)).toBe(false);
  });
});

describe("one member's record", () => {
  const rows = [
    trade({ transaction_date: "2026-10-02", filed_date: "2026-10-14" }),
    trade({ transaction_date: "2026-09-01", filed_date: "2026-10-30", action: "sale", amount_min: 1001, amount_max: 15000 }),
    trade({ transaction_date: "2026-08-03", filed_date: "2026-08-20", company: nvidia, company_id: "c2", ticker: "NVDA", amount_min: 1000001, amount_max: null }),
    trade({ transaction_date: "2026-08-03", filed_date: "2026-08-20", asset_class: "option", asset_type: "OP" }),
    trade({ transaction_date: "2026-12-26", filed_date: "2026-01-21", action: "exchange" }),
  ];
  const summary = memberSummary(rows);

  it("counts stock buys and sales apart from everything else", () => {
    expect(summary.buys).toHaveLength(2);
    expect(summary.sells).toHaveLength(1);
    expect(summary.other).toBe(2);
  });
  it("takes the middle filing delay, ignoring a trade dated after its report", () => {
    // 12, 59, 17 and 17 days; the mistyped one is not measured.
    expect(summary.measured).toBe(4);
    expect(summary.typicalDelay).toBe(17);
    expect(summary.late).toBe(1);
  });
  it("groups stock trades by company, most traded first, with totals as ranges", () => {
    expect(summary.companies.map((c) => [c.ticker, c.buys, c.sells])).toEqual([["AAPL", 1, 1], ["NVDA", 1, 0]]);
    expect(totalRange(summary.companies[0].rows)).toBe("$16K–$65K");
    expect(totalRange(summary.companies[1].rows)).toBe("At least $1M");
    expect(summary.companies[0].latest).toBe("2026-10-02");
  });
  it("starts the record at the first believable trade", () => {
    expect(summary.firstTrade).toBe("2026-08-03");
    expect(summary.lastFiled).toBe("2026-10-30");
  });
  it("says it in a sentence", () => {
    expect(phraseText(memberLead(summary))).toBe("Reported two stock buys and one sale. Typically files 17\u00a0days after trading.");
    expect(phraseText(memberLead(memberSummary([trade()])))).toBe("Reported one stock buy and no sales. Typically files 12\u00a0days after trading.");
    expect(phraseText(memberLead(memberSummary([trade({ action: "sale", filed_date: "2026-10-02" })])))).toBe("Reported one stock sale and no buys. Typically files the same day.");
    expect(phraseText(memberLead(memberSummary([trade({ asset_class: "bond" })])))).toBe("No stock trades on record; one other trade reported. Typically files 12\u00a0days after trading.");
    expect(phraseText(memberLead(memberSummary([])))).toBe("No trades on record.");
  });
  it("takes a median", () => {
    expect(median([])).toBeNull();
    expect(median([5])).toBe(5);
    expect(median([1, 9, 3])).toBe(3);
    expect(median([10, 20])).toBe(15);
  });
  it("counts buys and sales under a company", () => {
    expect(buySellCount(3, 1)).toBe("3 buys · 1 sale");
    expect(buySellCount(1, 0)).toBe("1 buy");
    expect(buySellCount(0, 2)).toBe("2 sales");
  });
});

describe("a company's Congress trades", () => {
  it("says how many members traded it and which way", () => {
    expect(companyCongressLine([])).toBeNull();
    expect(companyCongressLine([trade()])).toBe("One member of Congress bought it.");
    expect(companyCongressLine([trade({ action: "sale" })])).toBe("One member of Congress sold it.");
    expect(companyCongressLine([trade(), trade({ action: "sale" })])).toBe("One member of Congress bought and sold it.");
    expect(companyCongressLine([trade(), trade({ member_id: "m2", action: "sale" }), trade({ member_id: "m3", action: "sale" })])).toBe("Three members of Congress traded it: one bought, two sold.");
  });
  it("uses digits throughout once a count is large", () => {
    const many = Array.from({ length: 14 }, (_, i) => trade({ member_id: `m${i}`, action: i < 5 ? "purchase" : "sale" }));
    expect(companyCongressLine(many)).toBe("14 members of Congress traded it: 5 bought, 9 sold.");
  });
});

describe("original filings", () => {
  it("says what a report holds, or that it could not be read", () => {
    expect(filingLine({ status: "parsed", unparsed_reason: null, transaction_count: 7 })).toBe("7 trades");
    expect(filingLine({ status: "parsed", unparsed_reason: null, transaction_count: 1 })).toBe("1 trade");
    expect(filingLine({ status: "unparsed", unparsed_reason: "scanned", transaction_count: 0 })).toBe("Paper filing, scanned: open the original");
    expect(filingLine({ status: "unparsed", unparsed_reason: "table", transaction_count: 0 })).toBe("Could not be read: open the original");
  });
});
