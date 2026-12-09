/**
 * Schedule 13D / 13G (5% stakes), read from real filings fetched from EDGAR
 * (fixtures/stakes): the XML cover pages used since December 2024, and the
 * HTML documents before that.
 */
import {
  excerpt,
  parseStakeIndex,
  parseStakeSubmission,
  parseSubmissionHeader,
  PURPOSE_MAX,
  scheduleOf,
  stakeFilingUrl,
  textDay,
} from "../../supabase/functions/_shared/schedule13";

declare const require: (id: string) => { readFileSync(file: string, encoding: "utf8"): string };
const fs = require("fs");
const fixture = (name: string) => fs.readFileSync(`src/__tests__/fixtures/stakes/${name}`, "utf8");
const read = (name: string, accession = "0000000000-26-000000", form = "SCHEDULE 13D") =>
  parseStakeSubmission(fixture(name), { accession, form, filedDate: "2026-01-01", folderCik: "0000000001" })!;

describe("the daily index", () => {
  it("folds each filing's lines (subject and filers) into one entry, old and new form types", () => {
    const entries = parseStakeIndex(fixture("form-index-20261117.idx"));
    const futurefuel = entries.find((e) => e.accession === "0001493152-26-052855");
    expect(futurefuel).toEqual({ accession: "0001493152-26-052855", form: "SCHEDULE 13D", filedDate: "2026-11-17", ciks: ["0002153965", "0001337298"], folderCik: "0002153965" });
    const buffett = entries.find((e) => e.accession === "0001193125-26-465884");
    expect(buffett?.ciks.sort()).toEqual(["0000315090", "0001067983"]);
    // Form 4s and other forms in the same index are not stakes.
    expect(entries.every((e) => scheduleOf(e.form))).toBe(true);
    expect(new Set(entries.map((e) => e.accession)).size).toBe(entries.length);
    const old = parseStakeIndex(fixture("form-index-20241115.idx"));
    expect(old.length).toBeGreaterThan(5);
    expect(new Set(old.map((e) => e.form))).toEqual(new Set(["SC 13D", "SC 13D/A", "SC 13G", "SC 13G/A"].filter((f) => old.some((e) => e.form === f))));
  });

  it("knows the form types", () => {
    expect(scheduleOf("SCHEDULE 13D/A")).toEqual({ schedule: "13D", amendment: true });
    expect(scheduleOf("SC 13G")).toEqual({ schedule: "13G", amendment: false });
    expect(scheduleOf("13F-HR")).toBeNull();
    expect(stakeFilingUrl("0000092380", "0000902664-26-001872")).toBe("https://www.sec.gov/Archives/edgar/data/92380/000090266426001872/0000902664-26-001872-index.htm");
  });
});

describe("structured XML (since December 2024)", () => {
  it("reads an activist 13D: filer, subject, the group's stake, the event and Item 4", () => {
    const r = read("xml-13d-futurefuel.txt", "0001493152-26-052855");
    expect(r).toMatchObject({
      form: "SCHEDULE 13D", schedule: "13D", is_amendment: false, amendment_no: null,
      filer_cik: "0002153965", filer_name: "222 Capital, U/I dated March 25, 2003",
      subject_cik: "0001337298", subject_name: "FutureFuel Corp.", cusip: "36116M106", class_title: "Common Stock",
      percent_of_class: 9.7, shares: 4271275, event_date: "2026-11-13", filed_date: "2026-11-17",
      source_format: "xml", parse_status: "parsed", parse_note: null,
      document_url: "https://www.sec.gov/Archives/edgar/data/1337298/000149315226052855/primary_doc.xml",
    });
    expect(r.filers).toHaveLength(4);
    expect(r.purpose).toMatch(/^The information included in Item 3 of this Schedule 13D is incorporated herein by reference\. General The Reporting Persons intend to review/);
    expect(r.purpose!.length).toBeLessThanOrEqual(PURPOSE_MAX + 1);
    expect(r.accepted_at).toBe("2026-11-17T21:30:06.000Z");
  });

  it("reads an amendment's number, and a fall below 5% (Elliott in Southwest, amendment 14)", () => {
    const r = read("xml-13da-southwest-elliott.txt", "0000902664-26-001872");
    expect(r).toMatchObject({ schedule: "13D", is_amendment: true, amendment_no: 14, filer_name: "Elliott Investment Management L.P.", filer_cik: "0001791786", subject_cik: "0000092380", percent_of_class: 4.9, event_date: "2026-04-02" });
    expect(r.purpose).toMatch(/^The Reporting Person reduced the economic exposure of the Elliott Funds/);
  });

  it("keeps a person's name as written on the cover, and drops a CUSIP of zeros", () => {
    const r = read("xml-13da-berkshire-buffett.txt", "0001193125-26-465884");
    expect(r).toMatchObject({ filer_name: "Warren E. Buffett", filer_cik: "0000315090", subject_cik: "0001067983", percent_of_class: 38.4, shares: 182140, amendment_no: 82, cusip: null });
    // An amendment that changes only Item 5 has no Item 4.
    expect(r.purpose).toBeNull();
  });

  it("writes a person's name in capitals when the cover copies EDGAR's surname-first record, and keeps one typed as people write it", () => {
    // Cover: "LeBeau Justin Michael", EDGAR: the same words in the same order.
    expect(read("xml-13da-snes-lebeau.txt", "0002161822-26-000004", "SCHEDULE 13D/A")).toMatchObject({ filer_name: "LEBEAU JUSTIN MICHAEL", percent_of_class: 4.8, subject_cik: "0001680378" });
    // Cover: "Warren E. Buffett", EDGAR: "BUFFETT WARREN E": typed as people write it, kept.
    expect(read("xml-13da-berkshire-buffett.txt").filer_name).toBe("Warren E. Buffett");
    // A firm is never touched.
    expect(read("xml-13da-southwest-elliott.txt").filer_name).toBe("Elliott Investment Management L.P.");
  });

  it("reads a passive 13G and a 13G/A: the largest stake of the group, no purpose", () => {
    const g = read("xml-13g-ardelyx-tang.txt", "0001214659-26-014519", "SCHEDULE 13G");
    expect(g).toMatchObject({ schedule: "13G", is_amendment: false, filer_name: "TANG CAPITAL MANAGEMENT, LLC", subject_cik: "0001437402", subject_name: "Ardelyx, Inc.", percent_of_class: 5.7, shares: 14336247, event_date: "2026-11-09", purpose: null, parse_status: "parsed" });
    expect(g.filers.map((f) => f.percent)).toEqual([5.7, 5.7, 1.1, 1.9, 1.3, 1.4]);
    const ga = read("xml-13ga-acp-glazer.txt", "0001076809-26-000192", "SCHEDULE 13G/A");
    expect(ga).toMatchObject({ schedule: "13G", is_amendment: true, amendment_no: 1, filer_name: "Glazer Capital, LLC", percent_of_class: 5.3, event_date: "2026-09-30" });
  });
});

describe("HTML documents (before December 2024)", () => {
  it("reads the cover's labelled rows, the event date and Item 4 of an SC 13D", () => {
    const r = read("legacy-sc13d-alpha-cognition.txt", "0000912282-24-000813", "SC 13D");
    expect(r).toMatchObject({
      form: "SC 13D", schedule: "13D", is_amendment: false, filer_name: "HAVENS JOHN PRENTISS", filer_cik: "0002028876",
      subject_cik: "0001655923", subject_name: "Alpha Cognition Inc.", percent_of_class: 5.3, shares: 319187,
      event_date: "2024-11-13", filed_date: "2024-11-15", source_format: "html", parse_status: "parsed",
    });
    expect(r.purpose).toMatch(/^As of the date hereof, the Reporting Person beneficially owns 319,187 Common Shares/);
  });

  it("an SC 13D/A: Elliott's 10.2% of Southwest and its Item 4 amendment", () => {
    const r = read("legacy-sc13da-southwest-elliott.txt", "0000902664-24-005965", "SC 13D/A");
    expect(r).toMatchObject({ is_amendment: true, filer_cik: "0001791786", subject_cik: "0000092380", percent_of_class: 10.2, event_date: "2024-10-23" });
    expect(r.purpose).toMatch(/cooperation ag/);
  });

  it("says what it could not find instead of guessing", () => {
    const r = read("legacy-sc13da-biglari.txt", "0000921895-24-002755", "SC 13D/A");
    // An amendment that does not restate Item 4 is complete without it.
    expect(r).toMatchObject({ percent_of_class: 73.2, purpose: null, parse_status: "parsed", parse_note: null });
    // A 13G/A whose Item 4 gives "Percent of Class: 4.31" without a sign, and no event date line.
    const p = read("legacy-sc13ga-mongodb-prudential.txt", "0001137774-24-000282", "SC 13G/A");
    expect(p).toMatchObject({ schedule: "13G", is_amendment: true, subject_cik: "0001441816", percent_of_class: 4.31, event_date: null, parse_status: "partial", parse_note: "not found in the document: event date" });
    const g = read("legacy-sc13g-alchemy.txt", "0001604488-24-000313", "SC 13G");
    expect(g).toMatchObject({ schedule: "13G", percent_of_class: 7.11, event_date: "2024-09-30", purpose: null, parse_status: "parsed" });
  });

  it("stores a filing it cannot read with its link, and refuses what is not a stake", () => {
    const header = fixture("legacy-sc13d-alpha-cognition.txt").split("<DOCUMENT>")[0];
    const bare = parseStakeSubmission(`${header}<DOCUMENT>\n<TYPE>SC 13D\n<TEXT>\nscanned image only\n</TEXT>\n</DOCUMENT>`, { accession: "0000912282-24-000813", form: "SC 13D", filedDate: "2024-11-15", folderCik: "0001655923" })!;
    expect(bare).toMatchObject({ parse_status: "unparsed", percent_of_class: null, subject_cik: "0001655923", filing_url: "https://www.sec.gov/Archives/edgar/data/1655923/000091228224000813/0000912282-24-000813-index.htm" });
    expect(parseStakeSubmission(fixture("legacy-sc13d-alpha-cognition.txt").replace(/SC 13D/g, "8-K"), { accession: "x", form: "8-K", filedDate: "2024-11-15", folderCik: "1" })).toBeNull();
  });
});

describe("helpers", () => {
  it("reads the header, dates and excerpts", () => {
    expect(parseSubmissionHeader(fixture("xml-13d-futurefuel.txt"))).toMatchObject({ form: "SCHEDULE 13D", filedDate: "2026-11-17", subject: { cik: "0001337298", name: "FutureFuel Corp." }, filedBy: { cik: "0002153965" } });
    expect(textDay("November 13, 2024")).toBe("2024-11-13");
    expect(textDay("Nov. 3, 2024")).toBe("2024-11-03");
    expect(textDay("11/13/2024")).toBe("2024-11-13");
    const long = "One sentence. ".repeat(200);
    expect(excerpt(long).endsWith(".")).toBe(true);
    expect(excerpt(long).length).toBeLessThanOrEqual(PURPOSE_MAX);
  });
});
