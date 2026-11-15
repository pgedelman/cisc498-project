import { contrast, over } from "../lib/contrast";
import { ApiError } from "../lib/errors";
import {
  ageLine,
  asOfLine,
  asOfShort,
  changesOfKind,
  changeSpoken,
  changeTag,
  classifiedShare,
  type CompanyFundHolding,
  companyHolders,
  companyHoldersLine,
  daysBetween,
  filterPositions,
  formatWeight,
  type Fund,
  type FundHolding,
  fundInitials,
  fundLead,
  fundMoveLead,
  fundsNotSwitchedOn,
  headlineLine,
  holdingName,
  holdingTicker,
  isPreviousQuarter,
  longDay,
  mapItems,
  mapLayout,
  mapSummary,
  moveSize,
  pickFundMove,
  type QuarterHeadline,
  type QuarterMove,
  quarterPositions,
  reportingProgress,
  SECTORS,
  sectorRows,
  sectorSummary,
  sharesChangeLabel,
  sharesLabel,
  shortDay,
  sortFunds,
  treemap,
} from "../lib/funds";
import { phraseText } from "../lib/headline";
import { colors, getScheme, type Scheme, sectorColor, sectorTint, setScheme } from "../theme";

function inScheme<T>(scheme: Scheme, read: () => T): T {
  const before = getScheme();
  setScheme(scheme);
  try {
    return read();
  } finally {
    setScheme(before);
  }
}

const NOW = new Date(2026, 10, 15, 12).getTime(); // 15 Nov 2026

let nextId = 1;
const holding = (cusip: string, value: number, shares: number, over: Partial<FundHolding> & { ticker?: string | null; sector?: string | null; company?: boolean; name?: string } = {}): FundHolding => {
  const { ticker = cusip, sector = "Technology", company = false, name, ...rest } = over;
  return {
    id: nextId++,
    cusip,
    kind: "long",
    share_type: "SH",
    value,
    shares,
    weight: null,
    issuer_name: name ?? `${cusip} INC`,
    title_of_class: "COM",
    security: { ticker, name: name ?? `${cusip} INC`, sector, security_type: "Common Stock", company: company && ticker ? { id: `co-${ticker}`, ticker, company_name: `${cusip} Corp`, logo_url: null } : null },
    ...rest,
  };
};
/** Holdings with weights filled in, as the database stores them. */
const weighted = (rows: FundHolding[]): FundHolding[] => {
  const total = rows.filter((r) => r.kind === "long").reduce((s, r) => s + r.value, 0);
  return rows.map((r) => ({ ...r, weight: r.kind === "long" ? r.value / total : null }));
};

const move = (kind: QuarterMove["kind"], issuer: string, value: number, sharesChange: number | null, valueChange = 0): QuarterMove => ({ cusip: issuer, issuer, kind, value, sharesChange, valueChange });
const headline = (over: Partial<QuarterHeadline> = {}): QuarterHeadline => ({ opened: 0, exited: 0, added: 0, trimmed: 0, held: 0, biggestNew: null, biggestExit: null, biggestAdd: null, biggestTrim: null, changedShare: 0, ...over });
const fund = (slug: string, over: Partial<Fund> = {}): Fund => ({
  id: `id-${slug}`, cik: "0000000001", slug, name: slug, manager: null, descriptor: null, website: null, logo_url: null, kind: "rule", note: null, tracked: true,
  selection_rank: 1, latest_period: "2026-09-30", latest_filed: "2026-11-13", total_value: 1e9, positions: 10, top10_pct: 1, headline: headline(), top_holdings: [], ...over,
});

describe("dates: always as of, never now", () => {
  it("writes the line every funds screen carries", () => {
    expect(asOfLine("2026-09-30", "2026-11-14")).toBe("Holdings as of Sep 30, 2026 · filed Nov 14");
    // Filed in the next year: the year is said.
    expect(asOfLine("2026-12-31", "2027-02-16")).toBe("Holdings as of Dec 31, 2026 · filed Feb 16, 2027");
    expect(asOfLine("2026-09-30", null)).toBe("Holdings as of Sep 30, 2026");
    expect(asOfLine(null, null)).toBe("No holdings report on record");
  });

  it("writes the short form for rows, with the year only when it is not this one", () => {
    expect(asOfShort("2026-09-30", "2026-11-13", NOW)).toBe("As of Sep 30 · filed Nov 13");
    expect(asOfShort("2025-12-31", "2026-02-17", NOW)).toBe("As of Dec 31, 2025 · filed Feb 17");
    expect(asOfShort(null, null, NOW)).toBe("No report on record");
  });

  it("formats single days without a time-zone shift", () => {
    expect(longDay("2026-09-30")).toBe("Sep 30, 2026");
    expect(shortDay("2026-11-04", "2026-09-30")).toBe("Nov 4");
    expect(shortDay("2027-01-04", "2026-09-30")).toBe("Jan 4, 2027");
    expect(longDay(null)).toBe("—");
  });

  it("says how old a quarter's end is", () => {
    expect(daysBetween("2026-09-30", "2026-11-15")).toBe(46);
    expect(ageLine("2026-09-30", NOW)).toBe("46 days old");
    expect(ageLine("2026-11-14", NOW)).toBe("1 day old");
    expect(ageLine("2026-12-31", NOW)).toBe("0 days old");
    expect(ageLine(null, NOW)).toBeNull();
  });

  it("knows the quarter right before another", () => {
    expect(isPreviousQuarter("2026-06-30", "2026-09-30")).toBe(true);
    expect(isPreviousQuarter("2025-12-31", "2026-03-31")).toBe(true);
    expect(isPreviousQuarter("2026-03-31", "2026-09-30")).toBe(false);
    expect(isPreviousQuarter("2026-09-30", "2026-06-30")).toBe(false);
  });
});

describe("figures", () => {
  it("formats weights", () => {
    expect(formatWeight(0.2234)).toBe("22.3%");
    expect(formatWeight(1)).toBe("100.0%");
    expect(formatWeight(0.0004)).toBe("<0.1%");
    expect(formatWeight(0)).toBe("0.0%");
    expect(formatWeight(0.955, 0)).toBe("96%");
    expect(formatWeight(null)).toBe("—");
  });

  it("formats share counts and principal amounts", () => {
    expect(sharesLabel(300000000)).toBe("300.0M shares");
    expect(sharesLabel(2400000000)).toBe("2.40B shares");
    expect(sharesLabel(850000)).toBe("850K shares");
    expect(sharesLabel(1250)).toBe("1,250 shares");
    expect(sharesLabel(1)).toBe("1 share");
    expect(sharesLabel(48000000, "PRN")).toBe("$48.0M principal");
  });

  it("writes a change in share count with a true minus", () => {
    expect(sharesChangeLabel(0.12)).toBe("+12%");
    expect(sharesChangeLabel(-0.4)).toBe("−40%");
    expect(sharesChangeLabel(0.004)).toBe("+0.4%");
    expect(sharesChangeLabel(0.05)).toBe("+5%");
    expect(sharesChangeLabel(12)).toBe("+12x");
    expect(sharesChangeLabel(null)).toBe("");
  });

  it("tags a change, and says it aloud", () => {
    expect(changeTag({ kind: "new", sharesChange: null })).toEqual({ text: "New", tone: "buy" });
    expect(changeTag({ kind: "exited", sharesChange: -1 })).toEqual({ text: "Sold all", tone: "sell" });
    expect(changeTag({ kind: "added", sharesChange: 0.25 })).toEqual({ text: "+25%", tone: "buy" });
    expect(changeTag({ kind: "trimmed", sharesChange: -0.08 })).toEqual({ text: "−8%", tone: "sell" });
    expect(changeTag({ kind: "held", sharesChange: 0 })).toBeNull();
    expect(changeTag(null)).toBeNull();
    expect(changeSpoken({ kind: "added", sharesChange: 0.25 })).toBe("shares up 25%");
    expect(changeSpoken({ kind: "trimmed", sharesChange: -0.081 })).toBe("shares down 8.1%");
    expect(changeSpoken({ kind: "new", sharesChange: null })).toBe("new position");
    expect(changeSpoken({ kind: "exited", sharesChange: -1 })).toBe("sold entirely");
    expect(changeSpoken({ kind: "held", sharesChange: 0 })).toBe("shares unchanged");
  });
});

describe("names", () => {
  it("uses the company's name when the app has it, else the filed one in ordinary case", () => {
    expect(holdingName({ issuer_name: "APPLE INC", security: { ticker: "AAPL", name: "APPLE INC", sector: null, security_type: null, company: { id: "1", ticker: "AAPL", company_name: "Apple Inc.", logo_url: null } } })).toBe("Apple");
    expect(holdingName({ issuer_name: "ALPHABET INC CAP STK CL A", security: null })).toBe("Alphabet Inc");
    expect(holdingName({ issuer_name: "ALIBABA GROUP HLDG LTD SPONSORED ADS", security: null })).toBe("Alibaba Group Hldg Ltd");
    expect(holdingTicker(holding("X", 1, 1, { ticker: null }))).toBeNull();
    expect(holdingTicker(holding("X", 1, 1, { ticker: "XYZ" }))).toBe("XYZ");
  });
});

describe("a quarter's positions", () => {
  const previous = weighted([holding("AAA", 500, 100), holding("BBB", 300, 100), holding("CCC", 200, 100, { sector: "Energy" }), holding("DDD", 100, 50), holding("AAA", 900, 20, { kind: "call" })]);
  const current = weighted([
    holding("AAA", 900, 150),
    holding("BBB", 150, 40, { sector: "Financials" }),
    holding("CCC", 260, 100, { sector: "Energy" }),
    holding("EEE", 400, 80, { sector: null, ticker: null, name: "ECHO HOLDINGS LTD" }),
    holding("EEE", 999, 5, { kind: "put" }),
  ]);
  const q = quarterPositions(current, previous);

  it("keeps options apart, largest first, with each position's change", () => {
    expect(q.longs.map((r) => [r.holding.cusip, r.change?.kind, r.sector])).toEqual([
      ["AAA", "added", "Technology"],
      ["EEE", "new", "Unclassified"],
      ["CCC", "held", "Energy"],
      ["BBB", "trimmed", "Financials"],
    ]);
    expect(q.options.map((r) => [r.holding.cusip, r.holding.kind, r.change])).toEqual([["EEE", "put", null]]);
    expect(q.exits.map((e) => [e.holding.cusip, e.change.previousValue])).toEqual([["DDD", 100]]);
  });

  it("claims no change without a quarter to compare with", () => {
    const alone = quarterPositions(current, null);
    expect(alone.longs.every((r) => r.change === null)).toBe(true);
    expect(alone.exits).toEqual([]);
    expect(alone.changes).toEqual([]);
  });

  it("filters by sector and by what is typed, and sorts", () => {
    expect(filterPositions(q.longs, { sector: "Energy" }).map((r) => r.holding.cusip)).toEqual(["CCC"]);
    expect(filterPositions(q.longs, { query: "aa" }).map((r) => r.holding.cusip)).toEqual(["AAA"]);
    // The filed name is searched too, for a holding with no ticker.
    expect(filterPositions(q.longs, { query: "echo" }).map((r) => r.holding.cusip)).toEqual(["EEE"]);
    expect(filterPositions(q.longs, { query: "zzz" })).toEqual([]);
    expect(filterPositions(q.longs, { sort: "name" }).map((r) => r.holding.cusip)).toEqual(["AAA", "BBB", "CCC", "EEE"]);
    // New positions first, then the largest change in share count; unchanged last.
    expect(filterPositions(q.longs, { sort: "change" }).map((r) => r.holding.cusip)).toEqual(["EEE", "BBB", "AAA", "CCC"]);
    expect(filterPositions(q.longs, {}).map((r) => r.holding.cusip)).toEqual(["AAA", "EEE", "CCC", "BBB"]);
  });

  it("lists each kind of change", () => {
    expect(changesOfKind(q.longs, q.exits, "new").map((r) => r.holding.cusip)).toEqual(["EEE"]);
    expect(changesOfKind(q.longs, q.exits, "exited").map((r) => r.holding.cusip)).toEqual(["DDD"]);
    expect(changesOfKind(q.longs, q.exits, "added").map((r) => r.holding.cusip)).toEqual(["AAA"]);
    expect(changesOfKind(q.longs, q.exits, "trimmed").map((r) => r.holding.cusip)).toEqual(["BBB"]);
  });

  it("rolls up sectors with percentages that add up to exactly 100.0", () => {
    const rows = sectorRows(q.longs);
    expect(rows.map((r) => r.sector)).toEqual(["Technology", "Energy", "Financials", "Unclassified"]);
    expect(Math.round(rows.reduce((s, r) => s + r.percent, 0) * 10)).toBe(1000);
    expect(rows.reduce((s, r) => s + r.weight, 0)).toBeCloseTo(1, 12);
    expect(classifiedShare(rows)).toBeCloseTo(1 - 400 / 1710, 12);
    expect(sectorSummary(rows)).toMatch(/^By sector: Technology 52\.6 percent, Energy 15\.2 percent, Financials 8\.8 percent, Unclassified 23\.4 percent\.$/);
    expect(sectorSummary([])).toBe("No positions to group by sector.");
  });

  it("sums awkward thirds to exactly 100.0 too", () => {
    const thirds = quarterPositions(weighted([holding("A", 1, 1, { sector: "Energy" }), holding("B", 1, 1, { sector: "Materials" }), holding("C", 1, 1, { sector: "Utilities" })]), null);
    expect(sectorRows(thirds.longs).map((r) => r.percent)).toEqual([33.4, 33.3, 33.3]);
  });
});

describe("the position map", () => {
  const box = (blocks: { x: number; y: number; width: number; height: number }[]) => blocks.reduce((s, b) => s + b.width * b.height, 0);

  it("tiles the box exactly, each area in proportion to its value", () => {
    const values = [40, 22, 13, 9, 6, 4, 3, 2, 1];
    const blocks = treemap(values.map((value, i) => ({ item: i, value })), 390, 236);
    expect(blocks).toHaveLength(values.length);
    expect(box(blocks)).toBeCloseTo(390 * 236, 4);
    const total = values.reduce((s, v) => s + v, 0);
    for (const b of blocks) {
      expect(b.width * b.height).toBeCloseTo((values[b.item] / total) * 390 * 236, 4);
      expect(b.x).toBeGreaterThanOrEqual(-1e-9);
      expect(b.y).toBeGreaterThanOrEqual(-1e-9);
      expect(b.x + b.width).toBeLessThanOrEqual(390 + 1e-6);
      expect(b.y + b.height).toBeLessThanOrEqual(236 + 1e-6);
    }
  });

  it("never overlaps two blocks", () => {
    const blocks = treemap([30, 30, 20, 10, 5, 3, 1, 1].map((value, i) => ({ item: i, value })), 300, 200);
    for (let i = 0; i < blocks.length; i++) {
      for (let j = i + 1; j < blocks.length; j++) {
        const a = blocks[i];
        const b = blocks[j];
        const overlapW = Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x);
        const overlapH = Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y);
        expect(overlapW > 1e-6 && overlapH > 1e-6).toBe(false);
      }
    }
  });

  it("keeps blocks near to squares, and handles the edges", () => {
    const blocks = treemap([6, 6, 4, 3, 2, 2, 1].map((value, i) => ({ item: i, value })), 600, 400);
    for (const b of blocks) expect(Math.max(b.width / b.height, b.height / b.width)).toBeLessThan(3.1);
    expect(treemap([], 100, 100)).toEqual([]);
    expect(treemap([{ item: "a", value: 0 }], 100, 100)).toEqual([]);
    expect(treemap([{ item: "a", value: 5 }], 100, 50)).toEqual([{ item: "a", x: 0, y: 0, width: 100, height: 50 }]);
    expect(treemap([{ item: "a", value: 5 }], 0, 50)).toEqual([]);
  });

  it("draws the largest positions and one block for the rest, the whole adding to the portfolio", () => {
    const rows = quarterPositions(weighted(Array.from({ length: 20 }, (_, i) => holding(`C${String(i).padStart(2, "0")}`, 100 - i * 4, 1))), null).longs;
    const items = mapItems(rows, 14);
    expect(items).toHaveLength(15);
    expect(items[14]).toMatchObject({ key: "rest", row: null, count: 6 });
    expect(items.reduce((s, i) => s + i.weight, 0)).toBeCloseTo(1, 12);
    expect(mapItems(rows.slice(0, 5), 14)).toHaveLength(5);
    expect(mapSummary(rows)).toMatch(/^Positions by share of reported value\. Largest: .+, and 15 more\.$/);
    expect(mapSummary([])).toBe("No positions.");
  });
});

describe("sentences", () => {
  it("leads a fund's page with what it reported", () => {
    expect(phraseText(fundLead({ total_value: 305.66e9, positions: 17, top10_pct: 0.903, top1_pct: 0.4 }, "Apple"))).toBe("Reported $305.7\u00A0billion in 17 positions. The ten largest are 90% of it.");
    expect(phraseText(fundLead({ total_value: 3.1e9, positions: 7, top10_pct: 1, top1_pct: 0.42 }, "Apple"))).toBe("Reported $3.1\u00A0billion in seven positions. Apple is 42% of it.");
    expect(phraseText(fundLead({ total_value: 5e8, positions: 1, top10_pct: 1, top1_pct: 1 }, "Apple"))).toBe("Reported $500\u00A0million in one position.");
    expect(phraseText(fundLead({ total_value: 0, positions: 0, top10_pct: 0, top1_pct: 0 }, null))).toBe("Reported no long positions.");
  });

  it("puts a quarter's changes in a few words", () => {
    expect(headlineLine(headline({ opened: 2, exited: 1, added: 3, biggestNew: move("new", "APPLE INC", 5e9, null), biggestAdd: move("added", "CHEVRON CORP", 2e9, 0.2) }))).toBe("Opened 2, sold out of 1 · biggest new Apple");
    expect(headlineLine(headline({ exited: 2, biggestExit: move("exited", "PARAMOUNT GLOBAL", 1e9, -1) }))).toBe("Sold out of 2 · biggest exit Paramount Global");
    expect(headlineLine(headline({ added: 4, trimmed: 2, biggestAdd: move("added", "OCCIDENTAL PETE CORP", 2e9, 0.1), biggestTrim: move("trimmed", "BANK AMER CORP", 9e9, -0.3) }))).toBe("Added to 4, reduced 2 · biggest add Occidental Pete");
    // Two counts at most, and the move named is of the first kind counted.
    expect(headlineLine(headline({ exited: 31, added: 74, trimmed: 51, biggestExit: move("exited", "CISCO SYS INC", 4e8, -1), biggestAdd: move("added", "INTEL CORP", 2e9, 0.6) }))).toBe("Sold out of 31, added to 74 · biggest exit Cisco Sys");
    expect(headlineLine(headline({ trimmed: 1, biggestTrim: move("trimmed", "BANK AMER CORP", 9e9, -0.3) }))).toBe("Reduced 1 · biggest cut Bank Amer");
    expect(headlineLine(headline({ held: 12 }))).toBe("No change in any position");
    expect(headlineLine(null)).toBe("First quarter on record");
  });

  it("sizes a move by what was bought or sold, not by the price move", () => {
    expect(moveSize(move("new", "A", 400, null))).toBe(400);
    expect(moveSize(move("exited", "A", 250, -1))).toBe(250);
    // Shares up 50% to a position now worth 900: 300 of it was bought.
    expect(moveSize(move("added", "A", 900, 0.5))).toBeCloseTo(300);
    // Shares down 60% to a position now worth 150: 225 was sold at the quarter-end price.
    expect(moveSize(move("trimmed", "A", 150, -0.6))).toBeCloseTo(225);
  });

  it("picks the largest move among the funds that have reported the newest quarter", () => {
    const funds = [
      fund("old", { latest_period: "2026-06-30", headline: headline({ opened: 1, biggestNew: move("new", "HUGE CORP", 90e9, null) }) }),
      fund("small", { headline: headline({ opened: 1, biggestNew: move("new", "SMALL CO", 1e9, null) }) }),
      fund("big", { headline: headline({ exited: 1, added: 1, biggestExit: move("exited", "GONE INC", 7e9, -1), biggestAdd: move("added", "MORE INC", 30e9, 0.1) }) }),
      fund("none", { headline: null }),
    ];
    const picked = pickFundMove(funds)!;
    expect(picked.fund.slug).toBe("big");
    expect(picked.move.issuer).toBe("GONE INC");
    expect(pickFundMove([])).toBeNull();
    expect(pickFundMove([fund("x", { headline: headline() })])).toBeNull();
  });

  it("writes the lead for each kind of move, its figure marked", () => {
    const f = fund("Northgate Capital", { name: "Northgate Capital" });
    const lead = (m: QuarterMove) => fundMoveLead({ fund: f, move: m, size: moveSize(m) });
    expect(phraseText(lead(move("new", "APPLE INC", 4.2e9, null)))).toBe("Northgate Capital opened a $4.2\u00A0billion position in Apple.");
    expect(lead(move("new", "APPLE INC", 4.2e9, null))[1]).toEqual({ text: "$4.2\u00A0billion", mark: "buy" });
    expect(phraseText(lead(move("exited", "APPLE INC", 1.1e9, -1)))).toBe("Northgate Capital sold all of its $1.1\u00A0billion position in Apple.");
    expect(lead(move("exited", "APPLE INC", 1.1e9, -1))[1].mark).toBe("sell");
    expect(phraseText(lead(move("added", "APPLE INC", 9e9, 0.12)))).toBe("Northgate Capital added 12% to its Apple stake, now $9\u00A0billion.");
    expect(phraseText(lead(move("trimmed", "APPLE INC", 6e9, -0.045)))).toBe("Northgate Capital cut its Apple stake by 4.5%, to $6\u00A0billion.");
    // The app's own name for the company wins over the filed one.
    expect(phraseText(fundMoveLead({ fund: f, move: move("new", "COCA COLA CO", 1e9, null), size: 1e9 }, "Coca-Cola"))).toMatch(/position in Coca-Cola\.$/);
  });
});

describe("the list", () => {
  const funds = [
    fund("b", { total_value: 5e9, headline: headline({ changedShare: 0.1 }) }),
    fund("a", { total_value: 9e9, headline: headline({ changedShare: 0.05 }) }),
    fund("c", { total_value: 1e9, headline: headline({ changedShare: 0.6 }), latest_period: "2026-06-30" }),
    fund("d", { total_value: null, headline: null, latest_period: null }),
  ];

  it("sorts by size or by how much changed", () => {
    expect(sortFunds(funds, "size").map((f) => f.slug)).toEqual(["a", "b", "c", "d"]);
    expect(sortFunds(funds, "changed").map((f) => f.slug)).toEqual(["c", "b", "a", "d"]);
  });

  it("says how many have reported the newest quarter", () => {
    expect(reportingProgress(funds)).toEqual({ period: "2026-09-30", label: "Q3 2026", reported: 2, total: 4 });
    expect(reportingProgress([])).toBeNull();
  });

  it("makes a monogram from a firm's name", () => {
    expect(fundInitials("Pershing Square")).toBe("PS");
    expect(fundInitials("Baupost Group")).toBe("BG");
    expect(fundInitials("Icahn")).toBe("IC");
    expect(fundInitials("D1 Capital Partners")).toBe("DC");
    expect(fundInitials("Gardner Russo & Quinn")).toBe("GR");
    expect(fundInitials("The Children's Investment Fund")).toBe("CS");
    expect(fundInitials("")).toBe("?");
  });
});

describe("a company's holders", () => {
  const f = (slug: string, latest: string, hasPrevious = true): CompanyFundHolding["fund"] => ({ id: slug, slug, name: slug, manager: null, logo_url: null, latest_period: latest, latest_filed: "2026-11-13", total_value: 1e9, has_previous: hasPrevious });
  const row = (fundRow: CompanyFundHolding["fund"], period: string, value: number, shares: number, weight: number, over: Partial<CompanyFundHolding> = {}): CompanyFundHolding => ({
    id: nextId++, cusip: "000000109", kind: "long", share_type: "SH", value, shares, weight, issuer_name: "ALPHA", title_of_class: "COM", period, fund: fundRow, ...over,
  });
  const adder = f("adder", "2026-09-30");
  const newcomer = f("newcomer", "2026-09-30");
  const seller = f("seller", "2026-09-30");
  const steady = f("steady", "2026-06-30");
  const gone = f("gone", "2026-09-30");
  const fresh = f("fresh", "2026-09-30", false);
  const rows = [
    row(adder, "2026-09-30", 900, 150, 0.09),
    row(adder, "2026-06-30", 500, 100, 0.05),
    row(newcomer, "2026-09-30", 400, 40, 0.2),
    row(seller, "2026-06-30", 700, 70, 0.07), // held last quarter, not in its latest
    row(steady, "2026-06-30", 300, 30, 0.03), // its latest quarter is the earlier one
    row(steady, "2026-03-31", 280, 30, 0.03),
    row(gone, "2026-03-31", 100, 10, 0.01), // sold two quarters ago: not listed
    row(fresh, "2026-09-30", 50, 5, 0.5), // no earlier quarter on record: no change claimed
    // Two share classes of one company in one fund are added together.
    row(adder, "2026-09-30", 100, 10, 0.01, { cusip: "000000208" }),
    row(adder, "2026-09-30", 999, 1, 0.5, { kind: "call" }),
  ];
  const holders = companyHolders(rows);

  it("lists who holds it now, largest first, then who just sold out", () => {
    expect(holders.map((h) => [h.fund.slug, h.kind, h.holding?.value ?? null])).toEqual([
      ["adder", "added", 1000],
      ["newcomer", "new", 400],
      ["steady", "held", 300],
      ["fresh", null, 50],
      ["seller", "exited", null],
    ]);
  });

  it("measures the change in shares against the quarter before", () => {
    const by = Object.fromEntries(holders.map((h) => [h.fund.slug, h]));
    expect(by.adder.sharesChange).toBeCloseTo(0.6);
    expect(by.adder.holding?.weight).toBeCloseTo(0.1);
    expect(by.newcomer.sharesChange).toBeNull();
    expect(by.seller.previous?.value).toBe(700);
    expect(by.steady.period).toBe("2026-06-30");
  });

  it("sums it up in a sentence", () => {
    expect(companyHoldersLine(holders)).toBe("Four of the funds the app follows hold it: two bought more or opened a position, one sold in the latest quarter.");
    expect(companyHoldersLine(holders.filter((h) => h.fund.slug === "steady"))).toBe("One of the funds the app follows holds it.");
    expect(companyHoldersLine(holders.filter((h) => h.fund.slug === "seller"))).toBe("None of the funds the app follows held it at their latest report.");
  });
});

describe("before the backend has the tables", () => {
  it("tells a missing table from a real error", () => {
    expect(fundsNotSwitchedOn(new ApiError("Could not find the table 'public.funds' in the schema cache", 404, "PGRST205"))).toBe(true);
    expect(fundsNotSwitchedOn(new ApiError('relation "public.fund_holdings" does not exist', 404, "42P01"))).toBe(true);
    expect(fundsNotSwitchedOn(new ApiError("Could not find a relationship between 'fund_holdings' and 'securities' in the schema cache", 400, "PGRST200"))).toBe(true);
    expect(fundsNotSwitchedOn(new ApiError("permission denied for table funds", 403, "42501"))).toBe(false);
    expect(fundsNotSwitchedOn(new ApiError("Network unavailable", 0))).toBe(false);
    expect(fundsNotSwitchedOn(new Error("boom"))).toBe(false);
  });
});

describe("sector colours", () => {
  const named = SECTORS.filter((s) => s !== "Unclassified");

  it("gives every sector but Unclassified its own colour, in both modes", () => {
    for (const scheme of ["dark", "light"] as const) {
      inScheme(scheme, () => {
        const seen = new Set(named.map((s) => sectorColor(s)));
        expect(seen.size).toBe(named.length);
        expect(sectorColor("Unclassified")).toBeNull();
        expect(sectorColor("Something else")).toBeNull();
        expect(sectorColor(null)).toBeNull();
      });
    }
  });

  it("holds 3:1 against the page and a card, the least a mark needs", () => {
    for (const scheme of ["dark", "light"] as const) {
      inScheme(scheme, () => {
        for (const sector of named) {
          const color = sectorColor(sector) as string;
          expect([scheme, sector, contrast(color, colors.background) >= 3]).toEqual([scheme, sector, true]);
          expect([scheme, sector, contrast(color, colors.surface) >= 3]).toEqual([scheme, sector, true]);
        }
      });
    }
  });

  it("keeps the page's text readable on a map block washed with any sector's colour", () => {
    for (const scheme of ["dark", "light"] as const) {
      inScheme(scheme, () => {
        for (const sector of named) {
          const fill = over(sectorColor(sector) as string, sectorTint(), colors.surface);
          expect([scheme, sector, contrast(colors.text, fill) >= 4.5]).toEqual([scheme, sector, true]);
          expect([scheme, sector, contrast(colors.textSecondary, fill) >= 4.5]).toEqual([scheme, sector, true]);
        }
      });
    }
  });

  it("stays off the money colours and the accent", () => {
    for (const scheme of ["dark", "light"] as const) {
      inScheme(scheme, () => {
        for (const sector of named) expect([colors.buy, colors.sell, colors.accent]).not.toContain(sectorColor(sector));
      });
    }
  });
});

describe("where the map's blocks go", () => {
  const rows = (n: number) => quarterPositions(weighted(Array.from({ length: n }, (_, i) => holding(`C${String(i).padStart(3, "0")}`, 1000 - i * 6, 1))), null).longs;

  it("puts everything else in a strip down the right edge, as wide as its share", () => {
    const longs = rows(120);
    const blocks = mapLayout(longs, 390, 236);
    const rest = blocks.find((b) => b.item.row === null)!;
    const restShare = longs.slice(14).reduce((s, r) => s + (r.holding.weight ?? 0), 0);
    expect(rest.x + rest.width).toBeCloseTo(390, 6);
    expect(rest.height).toBe(236);
    expect(rest.width).toBeCloseTo(390 * restShare, 6);
    // The named blocks stay left of it, and the whole map is still the whole portfolio.
    for (const b of blocks) if (b.item.row) expect(b.x + b.width).toBeLessThanOrEqual(rest.x + 1e-6);
    expect(blocks.reduce((s, b) => s + b.width * b.height, 0)).toBeCloseTo(390 * 236, 4);
  });

  it("keeps a small remainder as one more block of the treemap", () => {
    // Sixteen positions: the two beyond the fourteen named are a few percent together.
    const blocks = mapLayout(rows(16), 390, 236);
    const rest = blocks.find((b) => b.item.row === null)!;
    expect(rest.item.count).toBe(2);
    expect(rest.height).toBeLessThan(236);
    expect(blocks.reduce((s, b) => s + b.width * b.height, 0)).toBeCloseTo(390 * 236, 4);
  });

  it("uses the whole box when every position has a block", () => {
    const blocks = mapLayout(rows(6), 390, 236);
    expect(blocks).toHaveLength(6);
    expect(blocks.every((b) => b.item.row !== null)).toBe(true);
    expect(blocks.reduce((s, b) => s + b.width * b.height, 0)).toBeCloseTo(390 * 236, 4);
    expect(mapLayout([], 390, 236)).toEqual([]);
  });
});
