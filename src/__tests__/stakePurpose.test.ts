/**
 * A 13D's Item 4 as a pull-quote, from the real filings in fixtures/stakes
 * read by the same parser the backend uses: the legal frame comes off, the
 * filer's own sentences stay word for word.
 */
import { parseStakeSubmission } from "../../supabase/functions/_shared/schedule13";
import { purposeQuote, PURPOSE_QUOTE_MAX, splitSentences } from "../lib/stakes";

declare const require: (id: string) => { readFileSync(file: string, encoding: "utf8"): string };
const fs = require("fs");
const purposeOf = (name: string, form: string) =>
  parseStakeSubmission(fs.readFileSync(`src/__tests__/fixtures/stakes/${name}`, "utf8"), { accession: "0000000000-26-000000", form, filedDate: "2026-01-01", folderCik: "0000000001" })!.purpose;

describe("the purpose as a pull-quote", () => {
  it("takes the amendment's frame off and quotes the filer's first point (Justin LeBeau on SANUWAVE)", () => {
    const text = purposeOf("xml-13da-snes-lebeau.txt", "SCHEDULE 13D/A")!;
    expect(text).toMatch(/^Item 4 of the Original Schedule 13D is hereby amended and supplemented as follows:/);
    const q = purposeQuote(text)!;
    expect(q.quote).toMatch(/^The Reporting Person is a long-term stockholder who believes the Issuer can become a wonderful business/);
    expect(q.quote).not.toMatch(/hereby amended/);
    expect(q.quote.length).toBeLessThanOrEqual(PURPOSE_QUOTE_MAX + 1);
    // Cut at a clause, never mid-word, and says so.
    expect(q.quote).toMatch(/…$/);
    expect(q.more).toBe(true);
    // Word for word: the quote (without its "…") is a passage of the filing.
    expect(q.full).toContain(q.quote.replace(/…$/, ""));
  });

  it("an older HTML amendment (Elliott on Southwest, 2024): the agreement, with the quotation marks tidied", () => {
    const q = purposeQuote(purposeOf("legacy-sc13da-southwest-elliott.txt", "SC 13D/A"))!;
    expect(q.quote).toBe("On October 23, 2024, EIM and the Elliott Funds entered into a cooperation agreement with the Issuer (the “Cooperation Agreement”).");
    expect(q.more).toBe(true);
  });

  it("a short purpose (Elliott on Southwest, 2026) is its first sentence; the rest waits behind the full text", () => {
    const q = purposeQuote(purposeOf("xml-13da-southwest-elliott.txt", "SCHEDULE 13D/A"))!;
    expect(q.quote).toBe("The Reporting Person reduced the economic exposure of the Elliott Funds for portfolio management purposes.");
    expect(q.full).toMatch(/remain significant shareholders/);
    expect(q.more).toBe(true);
  });

  it("a purpose that is all legal frame keeps its first real sentence, not the cross-reference or a heading (222 Capital on FutureFuel)", () => {
    const text = purposeOf("xml-13d-futurefuel.txt", "SCHEDULE 13D")!;
    expect(text).toMatch(/^The information included in Item 3 of this Schedule 13D is incorporated herein by reference\. General /);
    const q = purposeQuote(text)!;
    expect(q.quote).toBe("The Reporting Persons intend to review their investments in the Issuer on a continuing basis.");
    // The parser's cut leaves a fragment at the end ("... as well as P.A."): never quoted.
    expect(q.quote).not.toMatch(/P\.A\.$/);
  });

  it("a long first sentence of holdings is cut at a clause (John Havens on Alpha Cognition)", () => {
    const q = purposeQuote(purposeOf("legacy-sc13d-alpha-cognition.txt", "SC 13D"))!;
    expect(q.quote).toMatch(/^As of the date hereof, the Reporting Person beneficially owns 319,187 Common Shares, including 273,272 Common Shares held directly;/);
    expect(q.quote).toMatch(/…$/);
    expect(q.quote.length).toBeLessThanOrEqual(PURPOSE_QUOTE_MAX + 1);
  });

  it("13G filings have no purpose, and nothing is quoted", () => {
    expect(purposeOf("xml-13g-ardelyx-tang.txt", "SCHEDULE 13G")).toBeNull();
    expect(purposeQuote(null)).toBeNull();
    expect(purposeQuote("   ")).toBeNull();
  });

  it("frames without 'hereby', list lead-ins and stray characters from the filing", () => {
    expect(purposeQuote("Item 4 of the Schedule 13D is amended to add the following: On November 13, 2026, Mr. Bradley executed a written consent.")!.quote).toBe(
      "On November 13, 2026, Mr. Bradley executed a written consent.",
    );
    expect(purposeQuote("The ninth and tenth paragraphs of Item 4 of Amendment No. 3 are amended and restated as follows: Pursuant to the Purchase Agreement, the Issuer issued notes.")!.quote).toBe(
      "Pursuant to the Purchase Agreement, the Issuer issued notes.",
    );
    // Windows quotation marks read as control characters, and HTML entities.
    expect(purposeQuote("Danone sent a letter to the Issuer (the \u0093 Initial Proposal \u0094) proposing to acquire the Issuer&rsquo;s shares.")!.quote).toBe(
      "Danone sent a letter to the Issuer (the “Initial Proposal”) proposing to acquire the Issuer’s shares.",
    );
    // A cut never lands inside brackets.
    const long = `On November 16, 2026, Mr. Shannon delivered a non-binding letter (the "Proposal Letter") to the board of directors (the "Board") of Lucky Strike Entertainment Corporation (the "Issuer") proposing to take the Issuer private at a price of $13.00 per share in cash.`;
    expect(purposeQuote(long, 120)!.quote).toBe(`On November 16, 2026, Mr. Shannon delivered a non-binding letter (the "Proposal Letter") to the board of directors…`);
    // "General Atlantic" is a name, not a heading.
    expect(purposeQuote("General Atlantic acquired the shares for investment purposes.")!.quote).toBe("General Atlantic acquired the shares for investment purposes.");
  });

  it("splits sentences without breaking names, abbreviations or figures", () => {
    expect(splitSentences("Mr. Lim is the founder. Thomas C. Chesterman is CFO of Acme Inc. and holds $1.097 million. Amendment No. 4 follows.")).toEqual([
      "Mr. Lim is the founder.",
      "Thomas C. Chesterman is CFO of Acme Inc. and holds $1.097 million.",
      "Amendment No. 4 follows.",
    ]);
  });
});
