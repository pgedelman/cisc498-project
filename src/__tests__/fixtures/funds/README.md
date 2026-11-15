# 13F fixtures

`www.sec.gov` could not be reached from the machine these tests were written
on (it refuses automated requests that do not name a contact), so the filing
fixtures here are **not copies of real filings**. They are written by hand to
the SEC's published Form 13F XML schema (EDGAR Form 13F XML Technical
Specification), in the shapes filers' software produces, with made-up firms
and round numbers:

- `infotable-prefixed.xml`: the `ns1:` namespace-prefix style, several rows per
  CUSIP, a put and a call, a principal-amount (PRN) row.
- `infotable-default-ns.xml`: the default-namespace style, values with commas,
  an `&amp;` in a name, a CUSIP with its leading zero dropped, a bad check
  digit, and two rows that cannot be read.
- `submission-original.txt`, `submission-amend-new-holdings.txt`,
  `submission-amend-restatement.txt`: EDGAR "full submission" text files (SEC
  header, cover page XML, information table XML) for one quarter of one firm.
- `submission-2022-thousands.txt`: a report filed before January 2023, with
  values in thousands of dollars.
- `submission-notice.txt`: a 13F-NT notice, which carries no table.

Two files are real, saved from the services themselves on 15 Nov 2026:

- `openfigi-response.json`: OpenFIGI's answer to a mapping request for eight
  CUSIPs (each answer cut to its first three rows).
- `submissions-recent.json`: the 13F entries of two filers' `filings.recent`
  from the SEC's submissions API (`data.sec.gov`), one of which moved its
  report to a new filing entity.

Replace the hand-written ones with real filings when the loader has run:
`scripts/funds-load.mjs` keeps every filing it downloads in its cache.
