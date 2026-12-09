import {
  aggregateRows,
  changeKind,
  cusipValid,
  diffQuarters,
  figiJobs,
  filingUrl,
  type Form13FFiling,
  type Holding,
  isExcludedManager,
  isoDay,
  issuerName,
  list13FFilings,
  medianImpliedPrice,
  mergeQuarter,
  nameIndex,
  nameKey,
  normalizeCusip,
  parseAmount,
  parseCover,
  parseInfoTable,
  parseSubmission,
  passesRule,
  pickFigi,
  previousPeriod,
  quarterHeadline,
  quarterLabel,
  quarterPayload,
  quarterStats,
  recentPeriods,
  resolveSector,
  retainedShare,
  roundedPercents,
  sectorBreakdown,
  sectorFromIndustry,
  sectorFromSic,
  SECTORS,
  SELECTION_RULE,
  selectFunds,
  type SelectionInput,
  tickerForm,
  valueMultiplier,
  weightOf,
  xmlText,
} from "../../supabase/functions/_shared/form13f";
import { FUND_SEED } from "../../supabase/functions/_shared/fundSeed";
import { buildPayloads, listFundFilings, mapSecurities, readQuarters, storedHoldings } from "../../supabase/functions/_shared/fundSync";

// Jest runs in Node; the app's type settings do not include Node's own types, so the two things used are declared here.
declare const require: (id: string) => { readFileSync(file: string, encoding: "utf8"): string };
declare const __dirname: string;

// See fixtures/funds/README.md for what each file is and where it came from.
const fixture = (name: string) => require("fs").readFileSync(`${__dirname}/fixtures/funds/${name}`, "utf8");
const submission = (name: string) => parseSubmission(fixture(name)) as Form13FFiling;

const holding = (cusip: string, value: number, shares: number, over: Partial<Holding> = {}): Holding => ({
  cusip, kind: "long", shareType: "SH", value, shares, issuer: `ISSUER ${cusip}`, titleOfClass: "COM", sourceRows: 1, ...over,
});

describe("reading the XML", () => {
  it("decodes entities and collapses whitespace", () => {
    expect(xmlText("  DELTA &amp; ECHO\n  CO ")).toBe("DELTA & ECHO CO");
    expect(xmlText("O&apos;REILLY &#38; SONS &#x41;")).toBe("O'REILLY & SONS A");
    expect(xmlText(null)).toBe("");
  });

  it("reads amounts with commas and decimals, and refuses anything else", () => {
    expect(parseAmount("1,250,000")).toBe(1250000);
    expect(parseAmount(" 800000.00 ")).toBe(800000);
    expect(parseAmount("n/a")).toBeNull();
    expect(parseAmount("")).toBeNull();
    expect(parseAmount("12abc")).toBeNull();
  });

  it("reads dates in the three forms EDGAR uses", () => {
    expect(isoDay("09-30-2026")).toBe("2026-09-30");
    expect(isoDay("2026-09-30")).toBe("2026-09-30");
    expect(isoDay("20260930")).toBe("2026-09-30");
    expect(isoDay("soon")).toBeNull();
  });
});

describe("CUSIPs", () => {
  it("checks the check digit", () => {
    // Apple, Berkshire class B, the SPDR S&P 500 trust: all confirmed by OpenFIGI (see the fixture).
    expect(cusipValid("037833100")).toBe(true);
    expect(cusipValid("084670702")).toBe(true);
    expect(cusipValid("78462F103")).toBe(true);
    expect(cusipValid("037833101")).toBe(false);
    expect(cusipValid("03783310")).toBe(false);
  });

  it("restores dropped leading zeros and removes spaces", () => {
    expect(normalizeCusip("37833100")).toBe("037833100");
    expect(normalizeCusip(" 0378 33-100 ")).toBe("037833100");
    expect(normalizeCusip("78462f103")).toBe("78462F103");
    expect(normalizeCusip("")).toBeNull();
    expect(normalizeCusip("0378331000")).toBeNull();
    expect(normalizeCusip("03783!100")).toBeNull();
  });
});

describe("the information table", () => {
  it("reads the namespace-prefixed style", () => {
    const { rows, skipped } = parseInfoTable(fixture("infotable-prefixed.xml"));
    expect(skipped).toBe(0);
    expect(rows).toHaveLength(6);
    expect(rows[0]).toEqual({
      issuer: "ALPHA INDS INC", titleOfClass: "COM", cusip: "000000109", cusipValid: true, value: 600000000, amount: 3000000,
      shareType: "SH", kind: "long", discretion: "DFND", otherManagers: "4",
    });
    expect(rows.map((r) => r.kind)).toEqual(["long", "long", "call", "long", "put", "long"]);
    expect(rows[5].shareType).toBe("PRN");
    expect(rows[5].amount).toBe(48000000);
  });

  it("reads the default-namespace style, messy values included, and counts what it cannot read", () => {
    const { rows, skipped } = parseInfoTable(fixture("infotable-default-ns.xml"));
    expect(skipped).toBe(2); // no CUSIP; no value
    expect(rows.map((r) => [r.issuer, r.cusip, r.value, r.amount, r.shareType, r.discretion])).toEqual([
      ["DELTA & ECHO CO", "000000406", 1250000, 25000, "SH", "SOLE"],
      ["FOXTROT PLC", "000000505", 800000, 10000, "SH", "SOLE"],
      ["GOLF ENERGY CORP", "000000600", 400000, 8000, "SH", "SOLE"],
    ]);
    // A wrong check digit is kept as filed and flagged, not dropped.
    expect(rows.map((r) => r.cusipValid)).toEqual([true, true, false]);
  });

  it("adds a security's rows together and keeps options and notes apart", () => {
    const holdings = aggregateRows(parseInfoTable(fixture("infotable-prefixed.xml")).rows, 1);
    expect(holdings.map((h) => [h.cusip, h.kind, h.shareType, h.value, h.shares, h.sourceRows])).toEqual([
      ["000000109", "long", "SH", 800000000, 4000000, 2],
      ["000000208", "long", "SH", 150000000, 500000, 1],
      ["000000109", "call", "SH", 50000000, 250000, 1],
      ["000000307", "long", "PRN", 50000000, 48000000, 1],
      ["000000208", "put", "SH", 30000000, 100000, 1],
    ]);
    // The name on the largest row wins.
    expect(holdings[0].issuer).toBe("ALPHA INDS INC");
  });
});

describe("the cover page and the whole filing", () => {
  it("reads an original report", () => {
    const f = submission("submission-original.txt");
    expect(f.accession).toBe("0009999991-26-000010");
    expect(f.form).toBe("13F-HR");
    expect(f.period).toBe("2026-06-30");
    expect(f.filedDate).toBe("2026-08-14");
    expect(f.cik).toBe("0009999991");
    expect(f.cover).toMatchObject({
      managerName: "EXAMPLE CAPITAL MANAGEMENT LP", reportType: "13F HOLDINGS REPORT", isAmendment: false, amendmentType: null,
      entryTotal: 6, valueTotal: 1080000000,
    });
    expect(f.table.rows).toHaveLength(6);
  });

  it("tells the two kinds of amendment apart", () => {
    expect(submission("submission-amend-new-holdings.txt").cover).toMatchObject({ isAmendment: true, amendmentNumber: 1, amendmentType: "new-holdings" });
    expect(submission("submission-amend-restatement.txt").cover).toMatchObject({ isAmendment: true, amendmentNumber: 2, amendmentType: "restatement" });
    expect(submission("submission-amend-new-holdings.txt").table.rows[0].issuer).toBe("HOTEL & INDIA CORP");
  });

  it("is not fooled by a notice, which has no table", () => {
    expect(parseSubmission(fixture("submission-notice.txt"))).toBeNull();
    expect(parseSubmission("not a filing")).toBeNull();
  });

  it("reads a cover that names its amendment without saying which kind", () => {
    const cover = parseCover("<edgarSubmission><formData><coverPage><reportCalendarOrQuarter>03-31-2026</reportCalendarOrQuarter><isAmendment>true</isAmendment><amendmentNo>1</amendmentNo></coverPage></formData></edgarSubmission>");
    expect(cover).toMatchObject({ period: "2026-03-31", isAmendment: true, amendmentType: null, entryTotal: null });
  });
});

describe("thousands and dollars", () => {
  it("multiplies by a thousand before January 2023 and not after", () => {
    const old = submission("submission-2022-thousands.txt");
    expect(valueMultiplier(old.filedDate, old.table.rows)).toEqual({ multiplier: 1000, assumed: false });
    const recent = submission("submission-original.txt");
    expect(valueMultiplier(recent.filedDate, recent.table.rows)).toEqual({ multiplier: 1, assumed: false });
    expect(valueMultiplier("2023-01-02", recent.table.rows).multiplier).toBe(1000);
    expect(valueMultiplier("2023-01-03", recent.table.rows).multiplier).toBe(1);
  });

  it("catches a filer still writing thousands after the change", () => {
    const rows = submission("submission-2022-thousands.txt").table.rows;
    expect(medianImpliedPrice(rows)).toBeCloseTo(0.25);
    expect(valueMultiplier("2026-08-14", rows)).toEqual({ multiplier: 1000, assumed: true });
  });

  it("gives the same dollars either way", () => {
    const q = mergeQuarter([submission("submission-2022-thousands.txt")])!;
    expect(q.holdings.map((h) => h.value)).toEqual([800000000, 150000000]);
  });
});

describe("a quarter from its filings", () => {
  const original = () => submission("submission-original.txt");
  const added = () => submission("submission-amend-new-holdings.txt");
  const restated = () => submission("submission-amend-restatement.txt");

  it("takes the original alone", () => {
    const q = mergeQuarter([original()])!;
    expect(q.period).toBe("2026-06-30");
    expect(q.filedDate).toBe("2026-08-14");
    expect(q.amended).toBe(false);
    expect(q.holdings).toHaveLength(5);
    expect(q.filings).toEqual([expect.objectContaining({ accession: "0009999991-26-000010", inEffect: true, rows: 6, totalsMatch: true, thousandsAssumed: false })]);
  });

  it("adds a new-holdings amendment to the original", () => {
    const q = mergeQuarter([added(), original()])!;
    expect(q.holdings.map((h) => h.cusip)).toContain("000000802");
    expect(quarterStats(q.holdings).totalValue).toBe(800000000 + 150000000 + 50000000 + 120000000);
    expect(q.filedDate).toBe("2026-09-01");
    expect(q.firstFiled).toBe("2026-08-14");
    expect(q.amended).toBe(true);
    expect(q.filings.map((f) => f.inEffect)).toEqual([true, true]);
  });

  it("lets a restatement replace everything filed before it", () => {
    const q = mergeQuarter([original(), added(), restated()])!;
    expect(q.holdings.map((h) => [h.cusip, h.kind, h.value, h.shares])).toEqual([
      ["000000109", "long", 820000000, 4100000],
      ["000000208", "long", 150000000, 500000],
      ["000000307", "long", 50000000, 48000000],
    ]);
    expect(q.filings.map((f) => [f.accession.slice(-2), f.inEffect])).toEqual([["10", false], ["15", false], ["20", true]]);
    expect(q.filedDate).toBe("2026-10-05");
  });

  it("keeps a new-holdings amendment filed after a restatement", () => {
    const late = { ...added(), filedDate: "2026-10-20", accession: "0009999991-26-000025" };
    const q = mergeQuarter([original(), restated(), late])!;
    expect(q.holdings.map((h) => h.cusip).sort()).toEqual(["000000109", "000000208", "000000307", "000000802"]);
  });

  it("reads an amendment of unstated kind as a restatement", () => {
    const vague = { ...restated(), cover: { ...restated().cover, amendmentType: null } };
    const q = mergeQuarter([original(), vague])!;
    expect(q.holdings).toHaveLength(3);
  });

  it("has nothing to say without a table", () => {
    expect(mergeQuarter([])).toBeNull();
    expect(mergeQuarter([{ ...original(), table: { rows: [], skipped: 0 } }])).toBeNull();
  });

  it("flags a table that does not add up to its summary page", () => {
    const off = original();
    off.cover.valueTotal = 2000000000;
    expect(mergeQuarter([off])!.filings[0].totalsMatch).toBe(false);
  });
});

describe("a quarter in numbers", () => {
  const q = mergeQuarter([submission("submission-original.txt")])!;
  const stats = quarterStats(q.holdings);

  it("leaves options out of the value and the count", () => {
    expect(stats.totalValue).toBe(1000000000);
    expect(stats.positions).toBe(3);
    expect(stats.optionsValue).toBe(80000000);
    expect(stats.optionsCount).toBe(2);
  });

  it("measures concentration", () => {
    expect(stats.top1).toBeCloseTo(0.8);
    expect(stats.top5).toBe(1);
    expect(stats.top10).toBe(1);
    expect(quarterStats([]).top10).toBe(0);
  });

  it("gives weights that sum to one, and none to an option", () => {
    const weights = q.holdings.map((h) => weightOf(h, stats.totalValue));
    expect(weights.filter((w) => w !== null).reduce((s, w) => s + (w as number), 0)).toBeCloseTo(1, 12);
    expect(q.holdings.filter((h) => h.kind !== "long").every((h) => weightOf(h, stats.totalValue) === null)).toBe(true);
  });

  it("says how much of last quarter is still held", () => {
    const before = [holding("A", 1, 1), holding("B", 1, 1), holding("C", 1, 1), holding("D", 1, 1), holding("A", 1, 1, { kind: "put" })];
    const now = [holding("A", 1, 1), holding("B", 1, 1), holding("C", 1, 1), holding("E", 1, 1)];
    expect(retainedShare(before, now)).toBe(0.75);
    expect(retainedShare(null, now)).toBeNull();
    expect(retainedShare([], now)).toBeNull();
  });
});

describe("quarter over quarter", () => {
  it("names what happened to a position by its share count", () => {
    expect(changeKind(100, 0)).toBe("new");
    expect(changeKind(100, null)).toBe("new");
    expect(changeKind(0, 100)).toBe("exited");
    expect(changeKind(150, 100)).toBe("added");
    expect(changeKind(50, 100)).toBe("trimmed");
    expect(changeKind(100, 100)).toBe("held");
    // A stray share in a million is not a decision.
    expect(changeKind(1000001, 1000000)).toBe("held");
  });

  const previous = [holding("AAA", 500, 100), holding("BBB", 300, 100), holding("CCC", 200, 100), holding("DDD", 100, 50), holding("AAA", 999, 10, { kind: "call" })];
  const current = [holding("AAA", 900, 150), holding("BBB", 150, 40), holding("CCC", 260, 100), holding("EEE", 400, 80), holding("EEE", 999, 5, { kind: "put" })];
  const changes = diffQuarters(current, previous);

  it("compares long positions only", () => {
    expect(changes.map((c) => [c.cusip, c.kind])).toEqual([
      ["AAA", "added"],
      ["EEE", "new"],
      ["BBB", "trimmed"],
      ["DDD", "exited"],
      ["CCC", "held"],
    ]);
  });

  it("reports the change in shares and in value", () => {
    const by = Object.fromEntries(changes.map((c) => [c.cusip, c]));
    expect(by.AAA.sharesChange).toBeCloseTo(0.5);
    expect(by.AAA.valueChange).toBe(400);
    expect(by.BBB.sharesChange).toBeCloseTo(-0.6);
    expect(by.EEE.sharesChange).toBeNull();
    expect(by.EEE.previousShares).toBe(0);
    expect(by.DDD).toMatchObject({ sharesChange: -1, value: 0, previousValue: 100, valueChange: -100 });
    // Held: the value moved with the price, the shares did not.
    expect(by.CCC).toMatchObject({ kind: "held", sharesChange: 0, valueChange: 60 });
  });

  it("does not confuse shares with a note of the same issuer", () => {
    const out = diffQuarters([holding("AAA", 10, 10, { shareType: "PRN" })], [holding("AAA", 10, 10)]);
    expect(out.map((c) => c.kind).sort()).toEqual(["exited", "new"]);
  });

  it("sums a quarter up", () => {
    const h = quarterHeadline(changes);
    expect(h).toMatchObject({ opened: 1, exited: 1, added: 1, trimmed: 1, held: 1 });
    expect(h.biggestNew).toMatchObject({ cusip: "EEE", value: 400 });
    expect(h.biggestExit).toMatchObject({ cusip: "DDD", value: 100 });
    expect(h.biggestAdd).toMatchObject({ cusip: "AAA", valueChange: 400 });
    expect(h.biggestTrim).toMatchObject({ cusip: "BBB", valueChange: -150 });
    expect(h.changedShare).toBeCloseTo(0.8);
    expect(quarterHeadline([])).toMatchObject({ opened: 0, biggestNew: null, changedShare: 0 });
  });
});

describe("the selection rule", () => {
  const fund = (cik: string, over: Partial<SelectionInput> = {}): SelectionInput => ({ cik, name: `Fund ${cik}`, totalValue: 1e9, positions: 30, top10: 0.8, retained: 0.9, ...over });

  it("states its thresholds", () => {
    expect(SELECTION_RULE).toEqual({ maxPositions: 150, minTop10: 0.5, minRetained: 0.6, take: 25 });
  });

  it("passes a readable portfolio and says why another fails", () => {
    expect(passesRule(fund("1"))).toBeNull();
    expect(passesRule(fund("1", { positions: 149 }))).toBeNull();
    expect(passesRule(fund("1", { positions: 150 }))).toMatch(/150 positions/);
    expect(passesRule(fund("1", { top10: 0.5 }))).toBeNull();
    expect(passesRule(fund("1", { top10: 0.49 }))).toMatch(/top ten hold 49%/);
    expect(passesRule(fund("1", { retained: 0.6 }))).toBeNull();
    expect(passesRule(fund("1", { retained: 0.59 }))).toMatch(/kept 59%/);
    expect(passesRule(fund("1", { retained: null }))).toMatch(/one quarter/);
    expect(passesRule(fund("1", { totalValue: null, positions: null, top10: null }))).toMatch(/no holdings report/);
  });

  it("never follows an index giant, a bank or a market maker", () => {
    for (const name of ["VANGUARD GROUP INC", "BlackRock, Inc.", "STATE STREET CORP", "CITADEL ADVISORS LLC", "JANE STREET GROUP, LLC", "MILLENNIUM MANAGEMENT LLC", "RENAISSANCE TECHNOLOGIES LLC", "SUSQUEHANNA INTERNATIONAL GROUP, LLP", "TWO SIGMA INVESTMENTS, LP", "D. E. Shaw & Co., Inc.", "FMR LLC", "GOLDMAN SACHS GROUP INC"]) {
      expect(isExcludedManager(name)).toBe(true);
      expect(passesRule(fund("9", { name }))).toMatch(/index fund/);
    }
    for (const seed of FUND_SEED) expect(isExcludedManager(seed.name)).toBe(false);
  });

  it("keeps the largest that pass, ranked by value, and every exception", () => {
    const funds = [
      ...Array.from({ length: 30 }, (_, i) => fund(String(100 + i), { totalValue: (i + 1) * 1e9 })),
      fund("200", { totalValue: 500e9, positions: 900 }),
      fund("300", { totalValue: 100e9, positions: 700, top10: 0.3, retained: 0.4, exception: true }),
      fund("400", { totalValue: null, positions: null, top10: null, retained: null, exception: true }),
    ];
    const result = selectFunds(funds);
    const tracked = result.filter((r) => r.tracked);
    expect(tracked).toHaveLength(26); // 25 by the rule and the one exception that has a report
    expect(result.find((r) => r.cik === "129")).toMatchObject({ tracked: true, rank: 1 });
    expect(result.find((r) => r.cik === "105")).toMatchObject({ tracked: true, rank: 25 });
    expect(result.find((r) => r.cik === "104")).toMatchObject({ tracked: false, rank: null, passes: true, reason: null });
    expect(result.find((r) => r.cik === "200")).toMatchObject({ tracked: false, passes: false });
    expect(result.find((r) => r.cik === "300")).toMatchObject({ tracked: true, rank: null, passes: false });
    expect(result.find((r) => r.cik === "400")).toMatchObject({ tracked: false });
  });
});

describe("the list of firms", () => {
  it("is well formed: ten-digit CIKs, unique slugs, https logos, two exceptions", () => {
    expect(FUND_SEED.length).toBeGreaterThanOrEqual(40);
    expect(new Set(FUND_SEED.map((s) => s.cik)).size).toBe(FUND_SEED.length);
    expect(new Set(FUND_SEED.map((s) => s.slug)).size).toBe(FUND_SEED.length);
    for (const s of FUND_SEED) {
      expect(s.cik).toMatch(/^\d{10}$/);
      expect(s.slug).toMatch(/^[a-z0-9]+(-[a-z0-9]+)*$/);
      expect(s.descriptor.length).toBeGreaterThan(10);
      if (s.logoUrl) expect(s.logoUrl).toMatch(/^https:\/\//);
      for (const earlier of s.earlierCiks ?? []) expect(earlier).toMatch(/^\d{10}$/);
    }
    expect(FUND_SEED.filter((s) => s.exception).map((s) => s.slug).sort()).toEqual(["ark", "bridgewater"]);
  });
});

describe("sectors", () => {
  it("maps SIC codes, narrow exceptions before broad divisions", () => {
    const cases: [number | string, string][] = [
      [3571, "Technology"], // electronic computers
      [3674, "Technology"], // semiconductors
      [7372, "Technology"], // prepackaged software
      [2834, "Health Care"], // pharmaceutical preparations
      [3841, "Health Care"],
      [6324, "Health Care"], // hospital and medical service plans
      [8731, "Health Care"],
      [6021, "Financials"], // national commercial banks
      [6331, "Financials"], // fire, marine and casualty insurance
      [6211, "Financials"],
      [6798, "Real Estate"], // REITs
      [6770, "Funds & other"], // blank cheque
      [6221, "Funds & other"],
      [1311, "Energy"], // crude petroleum and natural gas
      [2911, "Energy"], // petroleum refining
      [4922, "Utilities"], // natural gas transmission
      [4911, "Utilities"],
      [4813, "Communication Services"],
      [4841, "Communication Services"],
      [7812, "Communication Services"],
      [2080, "Consumer Staples"], // beverages
      [2111, "Consumer Staples"], // cigarettes
      [5331, "Consumer Staples"], // variety stores
      [5411, "Consumer Staples"],
      [2844, "Consumer Staples"],
      [5961, "Consumer Discretionary"], // catalogue and mail-order
      [3711, "Consumer Discretionary"], // motor vehicles
      [5812, "Consumer Discretionary"], // eating places
      [7011, "Consumer Discretionary"],
      [1531, "Consumer Discretionary"],
      [3721, "Industrials"], // aircraft
      [4011, "Industrials"], // railroads
      [4512, "Industrials"],
      [3531, "Industrials"], // construction machinery
      [7389, "Industrials"],
      [1040, "Materials"], // gold ores
      [2821, "Materials"],
      [3312, "Materials"], // steel works
      ["6199", "Financials"],
      [4953, "Industrials"], // refuse systems (Republic Services), inside the utilities range
      [4955, "Industrials"],
      [4911, "Utilities"],
    ];
    for (const [sic, sector] of cases) expect([sic, sectorFromSic(sic)]).toEqual([sic, sector]);
  });

  it("has no sector for a missing or unknown code", () => {
    expect(sectorFromSic(null)).toBeNull();
    expect(sectorFromSic("")).toBeNull();
    expect(sectorFromSic("0000")).toBeNull();
    expect(sectorFromSic(9995)).toBeNull();
    expect(sectorFromSic("abc")).toBeNull();
  });

  it("only ever answers with one of the app's sectors", () => {
    for (let sic = 100; sic < 9000; sic += 7) {
      const s = sectorFromSic(sic);
      if (s) expect(SECTORS).toContain(s);
    }
  });

  it("maps the provider's industry names", () => {
    expect(sectorFromIndustry("Semiconductors")).toBe("Technology");
    expect(sectorFromIndustry("Banking")).toBe("Financials");
    expect(sectorFromIndustry("Hotels, Restaurants & Leisure")).toBe("Consumer Discretionary");
    expect(sectorFromIndustry("Beverages")).toBe("Consumer Staples");
    expect(sectorFromIndustry("Life Sciences Tools & Services")).toBe("Health Care");
    expect(sectorFromIndustry("Metals & Mining")).toBe("Materials");
    expect(sectorFromIndustry("Aerospace & Defense")).toBe("Industrials");
    expect(sectorFromIndustry("Real Estate")).toBe("Real Estate");
    expect(sectorFromIndustry(null)).toBeNull();
    expect(sectorFromIndustry("Something else")).toBeNull();
  });

  it("resolves by type, then corrected ticker, then SIC, then industry", () => {
    expect(resolveSector({ ticker: "SPY", securityType: "ETP", sic: "6726" })).toBe("Funds & other");
    // Alphabet's SIC code is 7370 (computer services); index providers class it under communication.
    expect(resolveSector({ ticker: "GOOGL", sic: "7370" })).toBe("Communication Services");
    expect(resolveSector({ ticker: "BRK.B", sic: "6331" })).toBe("Financials");
    expect(resolveSector({ ticker: "AMZN", sic: "5961" })).toBe("Consumer Discretionary");
    expect(resolveSector({ ticker: "KO", sic: "2080" })).toBe("Consumer Staples");
    expect(resolveSector({ ticker: "ZZZZ", sic: null, industry: "Utilities" })).toBe("Utilities");
    expect(resolveSector({ ticker: "ZZZZ" })).toBeNull();
    expect(resolveSector({})).toBeNull();
  });

  it("rolls a portfolio up, options left out, weights summing to one", () => {
    const slices = sectorBreakdown([
      { kind: "long", value: 500, sector: "Technology" },
      { kind: "long", value: 300, sector: "Financials" },
      { kind: "long", value: 100, sector: "Technology" },
      { kind: "long", value: 400, sector: null },
      { kind: "long", value: 50, sector: "Not a sector" },
      { kind: "put", value: 9999, sector: "Energy" },
    ]);
    expect(slices.map((s) => [s.sector, s.value, s.positions])).toEqual([
      ["Technology", 600, 2],
      ["Financials", 300, 1],
      // Unclassified goes last however large, and takes anything that is not one of the sectors.
      ["Unclassified", 450, 2],
    ]);
    expect(slices.reduce((s, x) => s + x.weight, 0)).toBeCloseTo(1, 12);
    expect(sectorBreakdown([])).toEqual([]);
  });

  it("rounds percentages so they add up to exactly 100", () => {
    const thirds = roundedPercents([1, 1, 1]);
    expect(thirds).toEqual([33.4, 33.3, 33.3]);
    expect(thirds.reduce((s, p) => s + p, 0)).toBeCloseTo(100, 9);
    const awkward = roundedPercents([0.4567, 0.2345, 0.1234, 0.0987, 0.0867]);
    expect(Math.round(awkward.reduce((s, p) => s + p, 0) * 10)).toBe(1000);
    expect(roundedPercents([3, 1], 0)).toEqual([75, 25]);
    expect(roundedPercents([0, 0])).toEqual([0, 0]);
    expect(roundedPercents([])).toEqual([]);
  });
});

describe("CUSIP to ticker", () => {
  const figi = JSON.parse(fixture("openfigi-response.json")) as { request: { idType: "ID_CUSIP"; idValue: string }[]; response: Parameters<typeof pickFigi>[0][] };

  it("picks the US listing from OpenFIGI's real answers", () => {
    const picked = figi.response.map((answer) => pickFigi(answer));
    expect(picked.map((p) => p?.ticker ?? null)).toEqual(["AAPL", "BRK-B", "SPY", "KO", null, null, "BABA", "GOOGL"]);
    expect(picked[2]?.securityType).toBe("ETP");
    expect(picked[0]?.securityType).toBe("Common Stock");
    expect(picked[6]?.securityType).toBe("ADR");
    expect(picked[0]?.figi).toMatch(/^BBG/);
  });

  it("has no match for a warning, an error or an empty answer", () => {
    expect(pickFigi({ warning: "No identifier found." })).toBeNull();
    expect(pickFigi({ error: "Invalid idValue" })).toBeNull();
    expect(pickFigi({ data: [] })).toBeNull();
    expect(pickFigi(null)).toBeNull();
  });

  it("prefers the composite US row over a venue or a foreign listing", () => {
    expect(pickFigi({ data: [{ ticker: "ABC", exchCode: "GR", marketSector: "Equity" }, { ticker: "ABC", exchCode: "UN", marketSector: "Equity" }, { ticker: "ABC/A", exchCode: "US", marketSector: "Equity", compositeFIGI: "BBG1" }] })).toMatchObject({ ticker: "ABC-A", figi: "BBG1" });
    expect(pickFigi({ data: [{ ticker: "XYZ", exchCode: "GR", marketSector: "Equity" }, { ticker: "XYZ", exchCode: "UN", marketSector: "Equity" }] })?.ticker).toBe("XYZ");
  });

  it("batches requests ten at a time", () => {
    const jobs = figiJobs(Array.from({ length: 23 }, (_, i) => String(i).padStart(9, "0")));
    expect(jobs.map((j) => j.length)).toEqual([10, 10, 3]);
    expect(jobs[0][0]).toEqual({ idType: "ID_CUSIP", idValue: "000000000" });
    expect(figiJobs(["a", "b", "c"], 100)).toHaveLength(1);
  });

  it("writes share classes one way", () => {
    expect(tickerForm("BRK/B")).toBe("BRK-B");
    expect(tickerForm("brk.b")).toBe("BRK-B");
    expect(tickerForm(" ")).toBeNull();
    expect(tickerForm(null)).toBeNull();
  });

  it("matches a filed name to the SEC's list only when it can be one company", () => {
    expect(nameKey("ALPHABET INC CL A")).toBe(nameKey("Alphabet Inc."));
    expect(nameKey("COCA COLA CO")).toBe(nameKey("COCA-COLA CO"));
    expect(nameKey("PROCTER & GAMBLE CO")).toBe(nameKey("Procter and Gamble Company"));
    // A class letter followed by words that are dropped, and "CAP STK".
    expect(nameKey("BERKSHIRE HATHAWAY INC CL B NEW")).toBe(nameKey("BERKSHIRE HATHAWAY INC"));
    expect(nameKey("ALPHABET INC CAP STK CL C")).toBe(nameKey("Alphabet Inc."));
    expect(nameKey("VISA INC COM CL A")).toBe("VISA");
    const index = nameIndex([
      { cik: "0001652044", ticker: "GOOGL", title: "Alphabet Inc." },
      { cik: "0001652044", ticker: "GOOG", title: "Alphabet Inc." },
      { cik: "0000000001", ticker: "ACM", title: "Acme Corp" },
      { cik: "0000000002", ticker: "ACME", title: "Acme Inc" },
    ]);
    expect(index.get(nameKey("ALPHABET INC CL A"))).toEqual({ cik: "0001652044", ticker: "GOOGL" });
    // Two different companies share the key: no match.
    expect(index.get(nameKey("ACME CORP"))).toBeUndefined();
  });

  it("maps a batch end to end: OpenFIGI, then the name, then the sector", async () => {
    const answers = new Map(figi.request.map((r, i) => [r.idValue, figi.response[i]]));
    const sicCalls: string[] = [];
    const mapped = await mapSecurities(
      [
        { cusip: "037833100", name: "APPLE INC" },
        { cusip: "78462F103", name: "SPDR S&P 500 ETF TR" },
        { cusip: "191216100", name: "COCA COLA CO" },
        { cusip: "000000000", name: "ACME WIDGETS INC" },
        { cusip: "G0176J109", name: "NOBODY KNOWS LTD" },
      ],
      {
        figi: async (jobs) => jobs.map((j) => answers.get(j.idValue)),
        tickers: async () =>
          new Map([
            ["AAPL", { cik: "0000320193", ticker: "AAPL", title: "Apple Inc." }],
            ["KO", { cik: "0000021344", ticker: "KO", title: "COCA COLA CO" }],
            ["ACMW", { cik: "0000000042", ticker: "ACMW", title: "Acme Widgets, Inc." }],
          ]),
        sic: async (cik) => {
          sicCalls.push(cik);
          return cik === "0000021344" ? "2080" : cik === "0000000042" ? "3559" : null;
        },
      },
    );
    const by = Object.fromEntries(mapped.map((m) => [m.cusip, m]));
    // A corrected ticker needs no SIC lookup.
    expect(by["037833100"]).toMatchObject({ ticker: "AAPL", mapped_by: "openfigi", sector: "Technology", issuer_cik: "0000320193", checked: true });
    expect(by["78462F103"]).toMatchObject({ ticker: "SPY", security_type: "ETP", sector: "Funds & other", checked: true });
    expect(by["191216100"]).toMatchObject({ ticker: "KO", sic: "2080", sector: "Consumer Staples", checked: true });
    // OpenFIGI did not know it; the SEC's list has exactly one company of that name.
    expect(by["000000000"]).toMatchObject({ ticker: "ACMW", mapped_by: "sec-name", sector: "Technology", checked: true });
    // Nothing found: nothing guessed.
    expect(by["G0176J109"]).toMatchObject({ ticker: null, sector: null, mapped_by: null, name: "NOBODY KNOWS LTD", checked: true });
    expect(sicCalls.sort()).toEqual(["0000000042", "0000021344"]);
  });

  it("leaves a security unchecked when the lookups were cut short", async () => {
    const mapped = await mapSecurities([{ cusip: "037833100", name: "APPLE INC" }], {
      figi: async () => {
        throw new Error("down");
      },
      tickers: async () => new Map(),
      sic: async () => null,
    });
    expect(mapped[0]).toMatchObject({ ticker: null, checked: false });
  });
});

describe("names and quarters", () => {
  it("sets a filed name in ordinary case", () => {
    expect(issuerName("APPLE INC")).toBe("Apple Inc");
    expect(issuerName("BANK AMER CORP")).toBe("Bank Amer Corp");
    expect(issuerName("SPDR S&P 500 ETF TR")).toBe("SPDR S&P 500 ETF Tr");
    expect(issuerName("Already Mixed Case Ltd")).toBe("Already Mixed Case Ltd");
    expect(issuerName("")).toBe("");
  });

  it("labels quarters and steps back one", () => {
    expect(quarterLabel("2026-09-30")).toBe("Q3 2026");
    expect(quarterLabel("2025-12-31")).toBe("Q4 2025");
    expect(previousPeriod("2026-09-30")).toBe("2026-06-30");
    expect(previousPeriod("2026-03-31")).toBe("2025-12-31");
  });

  it("lists the finished quarters on a day", () => {
    expect(recentPeriods("2026-11-15", 3)).toEqual(["2026-09-30", "2026-06-30", "2026-03-31"]);
    // A quarter is finished the day after its last day: nobody has reported it on the day itself.
    expect(recentPeriods("2026-09-30", 2)).toEqual(["2026-06-30", "2026-03-31"]);
    expect(recentPeriods("2026-10-01", 2)).toEqual(["2026-09-30", "2026-06-30"]);
    expect(recentPeriods("2026-09-29", 2)).toEqual(["2026-06-30", "2026-03-31"]);
    expect(recentPeriods("2026-02-10", 5)).toEqual(["2025-12-31", "2025-09-30", "2025-06-30", "2025-03-31", "2024-12-31"]);
  });

  it("builds the link to a filing", () => {
    expect(filingUrl("0001067983", "0000950123-26-008712")).toBe("https://www.sec.gov/Archives/edgar/data/1067983/000095012326008712/0000950123-26-008712-index.htm");
  });
});

describe("EDGAR's list of a firm's filings", () => {
  const real = JSON.parse(fixture("submissions-recent.json")) as { filers: Record<string, { name: string; recent: Parameters<typeof list13FFilings>[0] }> };
  const edgar = {
    getSubmissions: async (cik: string | number) => ({ cik: String(cik), name: "", filings: { recent: real.filers[String(cik).padStart(10, "0")].recent } }) as never,
    getFullSubmission: async () => null,
    getTickerMap: async () => new Map(),
  };

  it("keeps holdings reports and amendments, not notices", () => {
    const old = list13FFilings(real.filers["0001336528"].recent);
    expect(old.every((f) => f.form === "13F-HR" || f.form === "13F-HR/A")).toBe(true);
    // The real list opens with a 13F-NT for June 2026: the firm's report moved to another filer.
    expect(real.filers["0001336528"].recent!.form[0]).toBe("13F-NT");
    expect(old[0].period).toBe("2026-03-31");
    expect(list13FFilings(real.filers["0001336528"].recent, "2026-01-01").every((f) => f.period >= "2026-01-01")).toBe(true);
    expect(list13FFilings(null)).toEqual([]);
  });

  it("follows a firm across a change of filing entity without counting a quarter twice", async () => {
    const seed = FUND_SEED.find((s) => s.slug === "pershing-square")!;
    const periods = recentPeriods("2026-11-15", 9);
    const refs = await listFundFilings(edgar, seed, periods);
    const byPeriod = new Map<string, Set<string>>();
    for (const r of refs) byPeriod.set(r.period, (byPeriod.get(r.period) ?? new Set()).add(r.cik));
    // Both entities reported mid-2025 to early 2026: the current filer's report is the one used.
    for (const period of ["2026-06-30", "2026-03-31", "2025-12-31", "2025-09-30", "2025-06-30"]) expect([...byPeriod.get(period)!]).toEqual(["0002026053"]);
    // Before that only the earlier entity filed.
    for (const period of ["2025-03-31", "2024-12-31"]) expect([...byPeriod.get(period)!]).toEqual(["0001336528"]);
    expect([...byPeriod.values()].every((ciks) => ciks.size === 1)).toBe(true);
  });
});

describe("what is stored", () => {
  const seed = { cik: "0009999991", slug: "example", name: "Example Capital", manager: null, descriptor: "A firm that does not exist.", website: null, logoUrl: null };
  const texts: Record<string, string> = {
    "0009999991-26-000010": fixture("submission-original.txt"),
    "0009999991-26-000015": fixture("submission-amend-new-holdings.txt"),
  };
  const edgar = {
    getSubmissions: async () => ({}) as never,
    getFullSubmission: async ({ accession }: { accession: string }) => texts[accession] ?? null,
    getTickerMap: async () => new Map(),
  };
  const ref = (accession: string, form: string, filedDate: string) => ({ accession, form, filedDate, period: "2026-06-30", cik: seed.cik });

  it("builds a quarter's payload that agrees with itself", async () => {
    // A report of the quarter that cannot be read holds the whole quarter back: it could be a restatement.
    const held = await readQuarters(edgar, [ref("0009999991-26-000010", "13F-HR", "2026-08-14"), ref("0009999991-26-000015", "13F-HR/A", "2026-09-01"), ref("0009999991-26-000099", "13F-HR/A", "2026-09-09")]);
    expect(held.unread.map((u) => u.accession)).toEqual(["0009999991-26-000099"]);
    expect(held.quarters.size).toBe(0);
    const { quarters, unread } = await readQuarters(edgar, [ref("0009999991-26-000010", "13F-HR", "2026-08-14"), ref("0009999991-26-000015", "13F-HR/A", "2026-09-01")]);
    expect(unread).toEqual([]);
    const previous = [holding("000000109", 700000000, 4000000), holding("000000901", 90000000, 300000)];
    const [q] = buildPayloads(seed, quarters, (period) => (period === "2026-03-31" ? previous : null));
    expect(q).toMatchObject({ cik: seed.cik, period: "2026-06-30", filed_date: "2026-09-01", first_filed: "2026-08-14", amended: true, total_value: 1120000000, positions: 4, options_value: 80000000, options_count: 2 });
    expect(q.holdings.filter((h) => h.kind === "long").reduce((s, h) => s + h.value, 0)).toBe(q.total_value);
    expect(q.holdings.filter((h) => h.kind === "long").reduce((s, h) => s + (h.weight as number), 0)).toBeCloseTo(1, 12);
    expect(q.holdings.filter((h) => h.kind !== "long").every((h) => h.weight === null)).toBe(true);
    expect(q.retained_pct).toBe(0.5);
    expect(q.headline).toMatchObject({ opened: 3, exited: 1, held: 1, added: 0 });
    expect(q.filings.map((f) => f.source_url)).toEqual([
      "https://www.sec.gov/Archives/edgar/data/9999991/000999999126000010/0009999991-26-000010-index.htm",
      "https://www.sec.gov/Archives/edgar/data/9999991/000999999126000015/0009999991-26-000015-index.htm",
    ]);
  });

  it("has no headline without a quarter to compare with", async () => {
    const { quarters } = await readQuarters(edgar, [ref("0009999991-26-000010", "13F-HR", "2026-08-14")]);
    const [q] = buildPayloads(seed, quarters);
    expect(q.headline).toBeNull();
    expect(q.retained_pct).toBeNull();
  });

  it("reads holdings back from the database's shape", () => {
    const quarter = mergeQuarter([submission("submission-original.txt")])!;
    const payload = quarterPayload(seed.cik, quarter, null);
    const back = storedHoldings(payload.holdings.map((h) => ({ ...h, value: String(h.value), shares: String(h.shares) })));
    expect(back).toEqual(quarter.holdings);
  });
});
