import {
  formatCompactNumber,
  describeTransactionCode,
  formatCompactCurrency,
  formatCurrency,
  formatDay,
  formatPercent,
  formatShortDay,
  formatPrice,
  prettifyName,
  secFilingUrl,
  timeAgo,
} from "../lib/format";

describe("currency formatting", () => {
  it("formats whole-dollar currency like $1,250,000", () => {
    expect(formatCurrency(1250000)).toBe("$1,250,000");
    expect(formatCurrency(938419.17)).toBe("$938,419");
    expect(formatCurrency(null)).toBe("—");
  });

  it("formats prices with cents", () => {
    expect(formatPrice(360.134)).toBe("$360.13");
    expect(formatPrice(undefined)).toBe("—");
  });

  it("abbreviates large values", () => {
    expect(formatCompactCurrency(4_977_600_000_000)).toBe("$4.98T");
    expect(formatCompactCurrency(250_006_183)).toBe("$250.0M");
    expect(formatCompactCurrency(-2_475_031)).toBe("\u2212$2.5M");
    expect(formatCompactCurrency(44_400)).toBe("$44K");
    expect(formatCompactCurrency(812)).toBe("$812");
  });

  it("moves up a unit instead of showing 1000 of the smaller one", () => {
    expect(formatCompactCurrency(999_999)).toBe("$1.0M");
    expect(formatCompactCurrency(999_960_000)).toBe("$1.0B");
    expect(formatCompactCurrency(999_960_000_000)).toBe("$1.00T");
    expect(formatCompactCurrency(-999_700)).toBe("\u2212$1.0M");
    expect(formatCompactCurrency(999_400)).toBe("$999K");
  });

  it("formats signed percentages", () => {
    expect(formatPercent(1.2345)).toBe("+1.23%");
    expect(formatPercent(-0.4)).toBe("\u22120.40%");
  });
});

describe("timeAgo", () => {
  const now = Date.parse("2026-09-28T12:00:00Z");
  it.each([
    ["2026-09-28T11:59:40Z", "just now"],
    ["2026-09-28T11:55:00Z", "5m ago"],
    ["2026-09-28T09:00:00Z", "3h ago"],
    ["2026-09-27T09:00:00Z", "Yesterday"], // past a day, the day it fell on
    ["2026-09-26T12:00:00Z", "Sat"],
    ["2026-09-12T12:00:00Z", "Sep 12"],
    ["2025-09-12T12:00:00Z", "Sep 12, 2025"],
  ])("%s -> %s", (iso, expected) => {
    expect(timeAgo(iso, now)).toBe(expected);
  });

  it("handles missing values", () => {
    expect(timeAgo(null, now)).toBe("—");
    expect(timeAgo("not a date", now)).toBe("—");
  });
});

describe("formatDay", () => {
  it("formats plain dates without timezone drift", () => {
    expect(formatDay("2026-09-24")).toBe("Sep 24, 2026");
  });

  it("drops the current year in the short form", () => {
    const now = new Date(2026, 8, 30).getTime();
    expect(formatShortDay("2026-09-24", now)).toBe("Sep 24");
    expect(formatShortDay("2025-12-31", now)).toBe("Dec 31, 2025");
    expect(formatShortDay(null, now)).toBe("—");
  });
});

describe("prettifyName", () => {
  it("title-cases SEC capitalised names and writes a person given name first", () => {
    expect(prettifyName("HUANG JEN HSUN")).toBe("Jen Hsun Huang");
    expect(prettifyName("KOWLZAN MARK W")).toBe("Mark W Kowlzan");
    expect(prettifyName("WEITMAN GARY")).toBe("Gary Weitman");
    expect(prettifyName("ALLEN WILLIAM B JR")).toBe("William B Allen Jr");
    expect(prettifyName("DEVANNY EARL H III")).toBe("Earl H Devanny III");
    expect(prettifyName("O'BRIEN MARY-KATE")).toBe("Mary-Kate O'Brien");
  });

  it("leaves firms as filed", () => {
    expect(prettifyName("BERKSHIRE HATHAWAY INC +1 more")).toBe("Berkshire Hathaway Inc +1 more");
    expect(prettifyName("AE RED HOLDINGS, LLC")).toBe("Ae Red Holdings, LLC");
    expect(prettifyName("DONEGAL MUTUAL INSURANCE CO")).toBe("Donegal Mutual Insurance Co");
    expect(prettifyName("Cascade Investment, L.L.C.")).toBe("Cascade Investment, L.L.C.");
    expect(prettifyName("ValueAct Capital Master Fund")).toBe("ValueAct Capital Master Fund");
  });

  it("keeps the filing's order where it cannot be sure which word is the surname", () => {
    expect(prettifyName("DE LA VEGA RAFAEL")).toBe("De La Vega Rafael"); // particles
    expect(prettifyName("Van Steenberg Christopher J")).toBe("Van Steenberg Christopher J");
    expect(prettifyName("HO LAWRENCE YAU LUNG")).toBe("Ho Lawrence Yau Lung"); // four names
    expect(prettifyName("He Longwen (Stanley)")).toBe("He Longwen (Stanley)");
    expect(prettifyName("SMITH J A")).toBe("Smith J A"); // initials only
    expect(prettifyName("MADONNA")).toBe("Madonna");
  });

  it("turns round mixed-case names the same way", () => {
    expect(prettifyName("Taneja Vaibhav")).toBe("Vaibhav Taneja");
    expect(prettifyName("Marnick Samantha J.")).toBe("Samantha J. Marnick");
  });
});

describe("describeTransactionCode", () => {
  it("maps purchases and sales to buy/sell tones", () => {
    expect(describeTransactionCode("P")).toMatchObject({ label: "Buy", tone: "buy" });
    expect(describeTransactionCode("S")).toMatchObject({ label: "Sell", tone: "sell" });
    expect(describeTransactionCode("A")).toMatchObject({ label: "Award", tone: "neutral" });
    expect(describeTransactionCode("Z")).toMatchObject({ label: "Code Z", tone: "neutral" });
  });
});

it("builds SEC EDGAR filing links", () => {
  expect(secFilingUrl("0001318605", "0001104659-26-106432")).toBe(
    "https://www.sec.gov/Archives/edgar/data/1318605/000110465926106432/0001104659-26-106432-index.htm",
  );
});

it("formats plain counts compactly", () => {
  expect(formatCompactNumber(950)).toBe("950");
  expect(formatCompactNumber(1234)).toBe("1.2K");
  expect(formatCompactNumber(40_000_000)).toBe("40.0M");
  expect(formatCompactNumber(12_345)).toBe("12K");
  expect(formatCompactNumber(9_960)).toBe("10K");
  expect(formatCompactNumber(999_600)).toBe("1.0M");
  expect(formatCompactNumber(999_960_000)).toBe("1.0B");
});

describe("bindLast", () => {
  const { bindLast } = require("../lib/format");
  it("joins the last two words so the last one is never alone on a line", () => {
    expect(bindLast("A 10% owner just put $48.2 million into Coca-Cola.")).toBe("A 10% owner just put $48.2 million into\u00a0Coca-Cola.");
    expect(bindLast("Follow three companies to start.")).toBe("Follow three companies to\u00a0start.");
  });
  it("keeps the spacing of a piece that follows a marked number", () => {
    expect(bindLast(" of Intel in the past year and sold nothing.")).toBe(" of Intel in the past year and sold\u00a0nothing.");
    expect(bindLast("Harbor Point · bought Nov 11 at $70.02 · stake up 8% ")).toBe("Harbor Point · bought Nov 11 at $70.02 · stake up\u00a08% ");
  });
  it("leaves short texts, single words and long endings alone", () => {
    expect(bindLast("Welcome back")).toBe("Welcome back");
    expect(bindLast("Watchlist")).toBe("Watchlist");
    expect(bindLast("The quarter was reported by Palantir Technologies internationally")).toBe("The quarter was reported by Palantir Technologies internationally");
  });
});
