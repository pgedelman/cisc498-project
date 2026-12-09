/** 10-K / 10-Q filings in a company's EDGAR submissions list. */

import { padCik, type SubmissionsResponse } from "./edgar.ts";

export const PERIODIC_FORMS = ["10-K", "10-Q", "10-K/A", "10-Q/A"] as const;
export type PeriodicForm = typeof PERIODIC_FORMS[number];

export interface PeriodicFiling {
  accession: string;
  form: PeriodicForm;
  filingDate: string;
  /** ISO timestamp (UTC) the filing was accepted; falls back to the filing date. */
  acceptedAt: string;
  /** Period of report (YYYY-MM-DD), when EDGAR lists one. */
  reportDate: string | null;
  primaryDocument: string;
}

/** The primary document's address in the EDGAR archive. */
export function archiveUrl(cik: string, accession: string, primaryDocument: string): string {
  return `https://www.sec.gov/Archives/edgar/data/${Number(padCik(cik))}/${accession.replace(/-/g, "")}/${primaryDocument}`;
}

/** Every 10-K / 10-Q (and amendment) in the submissions list, newest first; optionally only those filed on/after `since`. */
export function periodicFilings(subs: SubmissionsResponse, since?: string): PeriodicFiling[] {
  const r = subs.filings?.recent;
  if (!r || !Array.isArray(r.form)) return [];
  const out: PeriodicFiling[] = [];
  for (let i = 0; i < r.form.length; i++) {
    const form = r.form[i] as PeriodicForm;
    if (!PERIODIC_FORMS.includes(form)) continue;
    const filingDate = r.filingDate[i];
    if (since && filingDate < since) continue;
    // Only HTML documents can be sectioned (a few old filings are plain text or PDF).
    if (!/\.html?$/i.test(r.primaryDocument[i] ?? "")) continue;
    const accepted = r.acceptanceDateTime?.[i];
    out.push({
      accession: r.accessionNumber[i],
      form,
      filingDate,
      acceptedAt: accepted && !Number.isNaN(Date.parse(accepted))
        ? new Date(accepted).toISOString()
        : `${filingDate}T00:00:00.000Z`,
      reportDate: r.reportDate?.[i] || null,
      primaryDocument: r.primaryDocument[i],
    });
  }
  return out.sort((a, b) => b.acceptedAt.localeCompare(a.acceptedAt));
}

const periodOf = (f: Pick<PeriodicFiling, "reportDate" | "filingDate">) => f.reportDate ?? f.filingDate;

/**
 * The filing a report is compared with: the latest original (not amended)
 * filing of `form` for an earlier period than `current`.
 */
export function previousFiling(
  filings: PeriodicFiling[],
  current: Pick<PeriodicFiling, "accession" | "reportDate" | "filingDate">,
  form: "10-K" | "10-Q",
): PeriodicFiling | null {
  const period = periodOf(current);
  return filings
    .filter((f) => f.form === form && f.accession !== current.accession && periodOf(f) < period)
    .sort((a, b) => periodOf(b).localeCompare(periodOf(a)) || b.acceptedAt.localeCompare(a.acceptedAt))[0] ?? null;
}
