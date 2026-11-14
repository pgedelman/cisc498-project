import {
  assetClass,
  CONGRESS_PARSER_VERSION,
  filingRecord,
  housePtrUrl,
  isLegalRange,
  isoFromUsDate,
  isPaperDocId,
  matchMember,
  memberKey,
  memberRecord,
  parseAmountRange,
  parseHouseIndex,
  parseHouseMembers,
  parsePtrText,
  periodicReports,
  splitAsset,
  tradeKey,
} from "../lib/congressParse";

// Jest runs in Node; the app's type settings do not include Node's own types, so the two things used are declared here.
declare const require: (id: string) => { readFileSync(file: string, encoding: "utf8"): string };
declare const __dirname: string;

// The text of real 2026 House filings, extracted with `pdftotext -layout` (poppler 24.02).
const fixture = (name: string) => require("fs").readFileSync(`${__dirname}/fixtures/congress/${name}`, "utf8");
const ptr = (docId: string) => parsePtrText(fixture(`ptr-${docId}.txt`));

describe("the yearly index", () => {
  const index = parseHouseIndex(fixture("index-2026-sample.txt"));

  it("reads every filing line and skips the heading", () => {
    expect(index).toHaveLength(18);
    expect(index.every((e) => /^\d+$/.test(e.docId))).toBe(true);
  });

  it("reads a line into name, seat, type, date and document number", () => {
    const smucker = index.find((e) => e.docId === "20019182");
    expect(smucker).toEqual({
      docId: "20019182",
      prefix: "Hon.",
      first: "Lloyd K.",
      last: "Smucker",
      suffix: "",
      filingType: "P",
      stateDistrict: "PA11",
      state: "PA",
      district: "11",
      year: 2026,
      filingDate: "2026-04-30",
      paper: false,
    });
  });

  it("keeps only periodic transaction reports, newest first", () => {
    const reports = periodicReports(index);
    expect(reports).toHaveLength(10);
    expect(reports.every((e) => e.filingType === "P")).toBe(true);
    expect(reports[0].docId).toBe("20035651");
    expect(reports.map((r) => r.filingDate)).toEqual([...reports.map((r) => r.filingDate)].sort().reverse());
  });

  it("marks paper filings by their document number", () => {
    expect(index.find((e) => e.docId === "8221321")?.paper).toBe(true);
    expect(index.find((e) => e.docId === "9116290")?.paper).toBe(true);
    expect(isPaperDocId("20033725")).toBe(false);
    expect(isPaperDocId("10078673")).toBe(true);
  });

  it("survives a byte-order mark, blank lines and broken rows", () => {
    const text = "\uFEFFPrefix\tLast\tFirst\tSuffix\tFilingType\tStateDst\tYear\tFilingDate\tDocID\r\n\r\nbroken line\r\n\tDoe\tJane\t\tp\ttx07\t2026\t13/40/2026\t20000001\r\n";
    const rows = parseHouseIndex(text);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ filingType: "P", stateDistrict: "TX07", state: "TX", district: "07", filingDate: null });
  });

  it("builds the PDF's address", () => {
    expect(housePtrUrl(2026, "20019182")).toBe("https://disclosures-clerk.house.gov/public_disc/ptr-pdfs/2026/20019182.pdf");
  });
});

describe("dates", () => {
  it("turns US dates into ISO days", () => {
    expect(isoFromUsDate("4/5/2026")).toBe("2026-04-05");
    expect(isoFromUsDate("12/30/2025")).toBe("2025-12-30");
  });
  it("refuses days that do not exist", () => {
    expect(isoFromUsDate("2/30/2026")).toBeNull();
    expect(isoFromUsDate("13/01/2026")).toBeNull();
    expect(isoFromUsDate("2026-04-05")).toBeNull();
    expect(isoFromUsDate("")).toBeNull();
  });
});

describe("amount ranges", () => {
  it("reads a range as its two ends", () => {
    expect(parseAmountRange("$1,001 - $15,000")).toEqual({ min: 1001, max: 15000, exact: false });
    expect(parseAmountRange("$5,000,001 -   $25,000,000")).toEqual({ min: 5000001, max: 25000000, exact: false });
  });
  it("reads an open-ended range with no maximum", () => {
    expect(parseAmountRange("Over $50,000,000")).toEqual({ min: 50000001, max: null, exact: false });
    expect(parseAmountRange("Spouse/DC Over $1,000,000")).toEqual({ min: 1000001, max: null, exact: false });
  });
  it("keeps a dollar figure a filer wrote as exactly that", () => {
    expect(parseAmountRange("$318.74")).toEqual({ min: 318.74, max: 318.74, exact: true });
    expect(parseAmountRange("$15.00")).toEqual({ min: 15, max: 15, exact: true });
  });
  it("never completes a range that is cut off or upside down", () => {
    expect(parseAmountRange("$50,001 -")).toBeNull();
    expect(parseAmountRange("Over")).toBeNull();
    expect(parseAmountRange("$50,000 - $1,001")).toBeNull();
    expect(parseAmountRange("about $5,000")).toBeNull();
  });
  it("knows the ranges the law defines", () => {
    expect(isLegalRange(1001, 15000)).toBe(true);
    expect(isLegalRange(15001, 50000)).toBe(true);
    expect(isLegalRange(50000001, null)).toBe(true);
    expect(isLegalRange(1000001, null)).toBe(true);
    expect(isLegalRange(1001, 50000)).toBe(false);
    expect(isLegalRange(2000, 3000)).toBe(false);
  });
});

describe("assets", () => {
  it("takes the ticker and type code out of the name", () => {
    expect(splitAsset("Fulton Financial Corporation - Common Stock (FULT) [ST]")).toEqual({
      asset: "Fulton Financial Corporation - Common Stock",
      ticker: "FULT",
      assetType: "ST",
    });
  });
  it("keeps a class share's dot, however it was written", () => {
    expect(splitAsset("Berkshire Hathaway Inc. New Common Stock (BRK.B) [ST]").ticker).toBe("BRK.B");
    expect(splitAsset("Berkshire Hathaway (BRK/B) [ST]").ticker).toBe("BRK.B");
    expect(splitAsset("Berkshire Hathaway (BRK-B) [ST]").ticker).toBe("BRK.B");
  });
  it("uses the last parenthesis that looks like a symbol", () => {
    expect(splitAsset("Alpine Investors IX, LP (GLAS Funds, LP) [HN]")).toEqual({ asset: "Alpine Investors IX, LP (GLAS Funds, LP)", ticker: null, assetType: "HN" });
    expect(splitAsset("Invesco QQQ Trust (Series 1) (QQQ) [EF]")).toMatchObject({ ticker: "QQQ", assetType: "EF", asset: "Invesco QQQ Trust (Series 1)" });
  });
  it("never takes a preferred share's symbol or a crypto pair for a stock ticker", () => {
    expect(splitAsset("Cadence Bank 5.50% Series A (CADE$A) [ST]").ticker).toBeNull();
    expect(splitAsset("Bitcoin (CRYPTO:BTC) [CT]")).toEqual({ asset: "Bitcoin (CRYPTO:BTC)", ticker: null, assetType: "CT" });
  });
  it("leaves an asset without either as written", () => {
    expect(splitAsset("  U.S.   Treasury Note due 2/28/2029 ")).toEqual({ asset: "U.S. Treasury Note due 2/28/2029", ticker: null, assetType: null });
  });
  it("sorts the House's codes into classes; only ST and RE are stocks", () => {
    expect(assetClass("ST")).toBe("stock");
    expect(assetClass("RE")).toBe("stock");
    expect(assetClass("OP")).toBe("option");
    expect(assetClass("GS")).toBe("bond");
    expect(assetClass("CS")).toBe("bond");
    expect(assetClass("MF")).toBe("fund");
    expect(assetClass("EF")).toBe("fund");
    expect(assetClass("CT")).toBe("crypto");
    expect(assetClass("OT")).toBe("other");
    expect(assetClass(null)).toBe("other");
  });
});

describe("a real report: eight sales over two pages (Smucker, 20019182)", () => {
  const report = ptr("20019182");

  it("reads who filed it", () => {
    expect(report).toMatchObject({ docId: "20019182", name: "Lloyd K. Smucker", status: "Member", stateDistrict: "PA11", failure: null });
  });

  it("reads every row, across the page break", () => {
    expect(report.transactions.map((t) => t.ticker)).toEqual(["ENBP", "FULT", "FULT", "FULT", "PRU", "TFC", "VZ", "WFC"]);
    expect(report.transactions.map((t) => t.rowNo)).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
    expect(report.transactions.every((t) => t.action === "sale" && t.assetClass === "stock" && t.owner === "self" && !t.partial)).toBe(true);
  });

  it("joins a name and a range that wrap onto a second line", () => {
    expect(report.transactions[1]).toMatchObject({
      asset: "Fulton Financial Corporation - Common Stock",
      ticker: "FULT",
      assetType: "ST",
      transactionDate: "2026-04-23",
      notificationDate: "2026-04-23",
      amountMin: 50001,
      amountMax: 100000,
    });
    expect(report.transactions[7]).toMatchObject({ asset: "Wells Fargo & Company Common Stock", ticker: "WFC", amountMin: 15001, amountMax: 50000 });
  });

  it("reads a name that runs straight into the type column", () => {
    // "Truist Financial Corporation Common S                 04/17/2026 …"
    expect(report.transactions[5]).toMatchObject({ asset: "Truist Financial Corporation Common Stock", ticker: "TFC", action: "sale", transactionDate: "2026-04-17" });
  });

  it("keeps the lines under a row: filing status and the account", () => {
    expect(report.transactions[0]).toMatchObject({ amended: false, amendsId: null, subholdingOf: "Sale of Spouse Inherited Assets", description: null, flags: [] });
  });

  it("only ever reports ranges the law defines", () => {
    expect(report.transactions.every((t) => t.amountMax !== null && isLegalRange(t.amountMin, t.amountMax))).toBe(true);
  });
});

describe("a real report: stocks, options, partial sales and an exchange (Pelosi, 20033725)", () => {
  const report = ptr("20033725");

  it("reads all eighteen rows in the spouse's account", () => {
    expect(report.failure).toBeNull();
    expect(report.transactions).toHaveLength(18);
    expect(report.transactions.every((t) => t.owner === "spouse")).toBe(true);
  });

  it("tells options from stock in the same company", () => {
    const googl = report.transactions.filter((t) => t.ticker === "GOOGL");
    expect(googl.map((t) => [t.assetType, t.assetClass, t.action, t.partial])).toEqual([
      ["ST", "stock", "purchase", false],
      ["OP", "option", "purchase", false],
      ["ST", "stock", "sale", true],
    ]);
  });

  it("reads a partial sale and its large range", () => {
    const apple = report.transactions.find((t) => t.ticker === "AAPL" && t.partial);
    expect(apple).toMatchObject({ action: "sale", amountMin: 5000001, amountMax: 25000000, transactionDate: "2025-12-24" });
  });

  it("keeps a description, joined when it wraps", () => {
    const exchange = report.transactions.find((t) => t.action === "exchange");
    expect(exchange).toMatchObject({ ticker: "VSNT", amountMin: 15, amountMax: 15, flags: ["exact-amount"] });
    expect(exchange?.description).toBe(
      "776 shares and cash in lieu received as a result of spinoff from Comcast Corporation. No shares of Comcast were surrendered as a result of the spinoff.",
    );
    expect(report.transactions[2].description).toBe("Purchased 20 call options with a strike price of $150 and an expiration date of 1/15/27.");
  });

  it("keeps the code the filer chose, even an unusual one", () => {
    expect(report.transactions[0]).toMatchObject({ asset: "AllianceBernstein Holding L.P. Units", ticker: "AB", assetType: "AB", assetClass: "bond" });
  });
});

describe("other real reports", () => {
  it("reads an open-ended range that wraps (Matsui, 20033695)", () => {
    const report = ptr("20033695");
    expect(report.transactions).toHaveLength(4);
    expect(report.transactions[0]).toMatchObject({
      owner: "spouse",
      asset: "U.S. Treasury Note due 2/28/2029",
      ticker: null,
      assetType: "GS",
      assetClass: "bond",
      amountMin: 1000001,
      amountMax: null,
      flags: [],
    });
  });

  it("reads an amending row, whose first column is the Clerk's number (Donalds, 20033780)", () => {
    const report = ptr("20033780");
    expect(report.transactions).toHaveLength(1);
    expect(report.transactions[0]).toMatchObject({
      owner: "spouse",
      asset: "Bitcoin (CRYPTO:BTC)",
      ticker: null,
      assetClass: "crypto",
      amended: true,
      amendsId: "2000152815",
      amountMin: 50001,
      amountMax: 100000,
    });
  });

  it("reads a joint account and a dependent child's (DelBene 20033766, Sanchez 20033755)", () => {
    expect(ptr("20033766").transactions[0]).toMatchObject({ owner: "joint", assetClass: "bond", ticker: null });
    expect(ptr("20033755").transactions[0]).toMatchObject({ owner: "dependent", ticker: "CSCO", action: "sale", assetClass: "stock" });
  });

  it("reads a class share (McCormick, 20035651) and option purchases (Pelosi, 20034836)", () => {
    expect(ptr("20035651").transactions[0]).toMatchObject({ ticker: "BRK.B", asset: "Berkshire Hathaway Inc. New Common Stock", action: "purchase" });
    expect(ptr("20034836").transactions.map((t) => [t.ticker, t.assetClass, t.amountMin])).toEqual([
      ["INTC", "option", 1000001],
      ["UBER", "option", 500001],
    ]);
  });

  it("keeps a mistyped date as filed and flags it (Cohen, 20033889: traded a year after it was reported)", () => {
    const row = ptr("20033889").transactions[0];
    expect(row.transactionDate).toBe("2026-12-26");
    expect(row.notificationDate < row.transactionDate).toBe(true);
    expect(row.flags).toContain("traded-after-notified");
  });
});

describe("what cannot be read is said, never guessed", () => {
  it("a scanned paper filing has no text layer", () => {
    // What pdftotext prints for a scanned filing: one form feed per page.
    const report = parsePtrText("\f\f");
    expect(report).toMatchObject({ failure: "scanned", transactions: [], docId: null });
    expect(report.failureDetail).toMatch(/no text layer/);
    expect(parsePtrText("").failure).toBe("scanned");
  });

  it("text that is not a transaction report is unrecognized", () => {
    const report = parsePtrText("Filing ID #10078673\nFinancial Disclosure Report\nName: Jane Doe\nSchedule A: Assets and unearned income over many lines of text\n");
    expect(report).toMatchObject({ failure: "unrecognized", transactions: [] });
  });

  const head = [
    "Filing ID #20999999",
    "Name:                 Hon. Jane Q. Doe",
    "Status:               Member",
    "State/District: TX07",
    "",
    "ID        Owner Asset                          Transaction Date        Notification Amount         Cap.",
    "                                               Type                    Date                        Gains >",
    "                                                                                                   $200?",
    "",
  ];
  const tail = ["", "* For the complete list of asset type abbreviations, please visit https://fd.house.gov/reference/asset-type-codes.aspx."];
  const page = (...rows: string[]) => [...head, ...rows, ...tail].join("\n");

  it("a table with no readable row fails as a whole", () => {
    expect(parsePtrText(page("          nothing here"))).toMatchObject({ failure: "table", transactions: [] });
  });

  it("a row whose range has no upper end fails the report instead of inventing one", () => {
    const report = parsePtrText(page("          Acme Corp (ACME) [ST]      P       01/05/2026 01/06/2026     $15,001 -", "          F      S     : New"));
    expect(report.failure).toBe("table");
    expect(report.failureDetail).toMatch(/Row 1.*not a range/);
    expect(report.transactions).toEqual([]);
  });

  it("a line with two dates that is not a row fails the report instead of dropping a trade", () => {
    const report = parsePtrText(
      page(
        "          Acme Corp (ACME) [ST]      P       01/05/2026 01/06/2026     $1,001 - $15,000",
        "          F      S     : New",
        "",
        "          Beta Inc (BETA) [ST]       Q       01/05/2026 01/06/2026     $1,001 - $15,000",
      ),
    );
    expect(report.failure).toBe("table");
    expect(report.failureDetail).toMatch(/two dates/);
  });

  it("a date that is not a real day fails the report", () => {
    const report = parsePtrText(page("          Acme Corp (ACME) [ST]      P       02/30/2026 03/02/2026     $1,001 - $15,000"));
    expect(report.failure).toBe("table");
    expect(report.failureDetail).toMatch(/not a real day/);
  });

  it("reads a well-formed synthetic page, including an unusual range and a name that starts a line early", () => {
    const report = parsePtrText(
      page(
        "          A Very Long Company Name That Starts",
        "   JT     Early Holdings (LONG) [ST]   S (partial)   01/05/2026 01/06/2026     $2,000 - $3,000",
        "          F      S     : New",
        "          D     : First line of a note",
        "          that carries on.",
        "",
        "          Gamma Fund (GAMX) [MF]       P             11/05/2011 01/06/2026     Over $50,000,000",
        "          F      S     : New",
      ),
    );
    expect(report.failure).toBeNull();
    expect(report.name).toBe("Jane Q. Doe");
    expect(report.transactions).toHaveLength(2);
    expect(report.transactions[0]).toMatchObject({
      owner: "joint",
      asset: "A Very Long Company Name That Starts Early Holdings",
      ticker: "LONG",
      partial: true,
      amountMin: 2000,
      amountMax: 3000,
      flags: ["unusual-range"],
      description: "First line of a note that carries on.",
    });
    expect(report.transactions[1]).toMatchObject({ assetClass: "fund", amountMin: 50000001, amountMax: null, flags: ["unlikely-date"] });
  });
});

describe("the same trade across reports", () => {
  it("is keyed by account, asset, direction and day, not by amount", () => {
    const first = ptr("20019182").transactions[0];
    expect(tradeKey(first)).toBe("self|ENBP|sale|2026-04-23");
    expect(tradeKey({ ...first })).toBe(tradeKey(first));
    expect(tradeKey({ ...first, owner: "spouse" })).not.toBe(tradeKey(first));
  });
  it("falls back to the asset's name when there is no ticker", () => {
    expect(tradeKey(ptr("20033695").transactions[0])).toBe("spouse|u s treasury note due 2 28 2029|purchase|2025-12-15");
  });
});

describe("the Clerk's member list", () => {
  const members = parseHouseMembers(fixture("members-sample.xml"));
  const index = parseHouseIndex(fixture("index-2026-sample.txt"));
  const line = (docId: string) => index.find((e) => e.docId === docId)!;

  it("reads sitting members and skips a vacant seat", () => {
    expect(members.map((m) => [m.officialName, m.stateDistrict, m.party])).toEqual([
      ["Nancy Pelosi", "CA11", "D"],
      ["Byron Donalds", "FL19", "R"],
      ["Julia Letlow", "LA05", "R"],
      ["Lloyd Smucker", "PA11", "R"],
    ]);
    expect(members.every((m) => /^[A-Z]\d{6}$/.test(m.bioguideId))).toBe(true);
  });

  it("matches an index line to its member by state and last name", () => {
    expect(matchMember(line("20033725"), members)?.officialName).toBe("Nancy Pelosi");
    expect(matchMember(line("20019182"), members)?.party).toBe("R");
  });

  it("returns nothing rather than guess: another state, or someone not on the list", () => {
    expect(matchMember({ ...line("20033725"), state: "NY", stateDistrict: "NY11" }, members)).toBeNull();
    expect(matchMember(line("20033695"), members)).toBeNull();
  });

  it("tells two members with one last name apart by district, then by first initial", () => {
    const twins = [
      { bioguideId: "A000001", stateDistrict: "TX01", first: "Ann", last: "Smith", officialName: "Ann Smith", party: "D" },
      { bioguideId: "A000002", stateDistrict: "TX02", first: "Bob", last: "Smith", officialName: "Bob Smith", party: "R" },
    ];
    expect(matchMember({ first: "Bob", last: "Smith", state: "TX", stateDistrict: "TX02" }, twins)?.bioguideId).toBe("A000002");
    expect(matchMember({ first: "Ann", last: "Smith", state: "TX", stateDistrict: "TX09" }, twins)?.bioguideId).toBe("A000001");
    expect(matchMember({ first: "Cy", last: "Smith", state: "TX", stateDistrict: "TX09" }, twins)).toBeNull();
  });

  it("gives each person one key, whatever is written around the name", () => {
    expect(memberKey(line("20019182"))).toBe("house:pa:smucker:lloyd");
    expect(memberKey({ first: 'Charles J. "Chuck"', last: "Fleischmann", state: "TN" })).toBe("house:tn:fleischmann:charles");
    expect(memberKey({ first: "Lloyd", last: "SMUCKER", state: "PA" })).toBe(memberKey(line("20019182")));
    expect(memberKey({ first: "Linda T.", last: "Sánchez", state: "CA" })).toBe("house:ca:sanchez:linda");
  });
});

describe("what is sent to the backend", () => {
  const index = parseHouseIndex(fixture("index-2026-sample.txt"));
  const members = parseHouseMembers(fixture("members-sample.xml"));
  const line = (docId: string) => index.find((e) => e.docId === docId)!;

  it("a member on the Clerk's list gets the official name, party and bioguide number", () => {
    const entry = line("20033725");
    expect(memberRecord(entry, matchMember(entry, members))).toEqual({
      member_key: "house:ca:pelosi:nancy",
      chamber: "house",
      bioguide_id: "P000197",
      first_name: "Nancy",
      last_name: "Pelosi",
      full_name: "Nancy Pelosi",
      party: "D",
      state: "CA",
      district: "11",
    });
  });

  it("someone not on the list keeps the name as filed and has no party", () => {
    expect(memberRecord(line("20033695"), null)).toMatchObject({ full_name: "Doris O. Matsui", party: null, bioguide_id: null, state: "CA", district: "07" });
  });

  it("a read report carries its rows, with ranges and the trade key", () => {
    const record = filingRecord(line("20019182"), ptr("20019182"));
    expect(record).toMatchObject({
      chamber: "house",
      doc_id: "20019182",
      member_key: "house:pa:smucker:lloyd",
      filing_year: 2026,
      filed_date: "2026-04-30",
      source_url: "https://disclosures-clerk.house.gov/public_disc/ptr-pdfs/2026/20019182.pdf",
      status: "parsed",
      unparsed_reason: null,
      parser_version: CONGRESS_PARSER_VERSION,
    });
    expect(record?.transactions).toHaveLength(8);
    expect(record?.transactions[0]).toEqual({
      row_no: 1,
      ticker: "ENBP",
      asset_name: "ENB FINANCIAL CORP PA",
      asset_type: "ST",
      asset_class: "stock",
      owner: "self",
      action: "sale",
      partial: false,
      transaction_date: "2026-04-23",
      notification_date: "2026-04-23",
      amount_min: 1001,
      amount_max: 15000,
      is_amendment: false,
      description: null,
      subholding_of: "Sale of Spouse Inherited Assets",
      flags: [],
      trade_key: "self|ENBP|sale|2026-04-23",
    });
  });

  it("a scanned report is sent as unparsed, with its link and no rows", () => {
    const record = filingRecord(line("8221321"), parsePtrText("\f"));
    expect(record).toMatchObject({
      doc_id: "8221321",
      status: "unparsed",
      unparsed_reason: "scanned",
      source_url: "https://disclosures-clerk.house.gov/public_disc/ptr-pdfs/2026/8221321.pdf",
      transactions: [],
    });
  });

  it("a line without a filing date is not sent at all", () => {
    expect(filingRecord({ ...line("20019182"), filingDate: null }, ptr("20019182"))).toBeNull();
  });
});
