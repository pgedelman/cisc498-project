/**
 * One insider across the app: how a person is identified (their SEC number,
 * or their exact name when a row has none), what they are at each company,
 * and who put the most money into a company.
 */

import { prettifyName } from "./format";
import { shortOwner } from "./headline";
import { shortRole } from "./signal";

/** Enough to open someone's profile. */
export interface InsiderRef {
  /** The filer's SEC number (CIK); null on rows that carry none. */
  cik: string | null;
  /** The name exactly as filed, used when there is no number. */
  name: string;
}

type Filer = { insider_cik?: string | null; reporting_owner_name: string };

export const insiderRef = (row: Filer): InsiderRef => ({ cik: row.insider_cik ?? null, name: row.reporting_owner_name });

/** A stable key for caches and lists. */
export const insiderKey = (ref: InsiderRef) => (ref.cik ? `cik:${ref.cik}` : `name:${ref.name.trim().toLowerCase()}`);

/** "HUANG JEN HSUN" → "Huang Jen Hsun"; "Harbor Point Capital LP" → "Harbor Point Capital". */
export const insiderName = (name: string | null | undefined) => shortOwner(prettifyName(name));

export interface Affiliation<C> {
  company: C;
  /** "CEO", "Director", "10% owner", or null when the filings give no title. */
  role: string | null;
  /** Their newest filing there. */
  latest: string;
  filings: number;
}

/** The companies someone files at, newest filing first, with their role at each (from the newest row that has one). */
export function affiliations<C extends { id: string }>(
  rows: { company: C | null; owner_title: string | null; filing_date: string }[],
): Affiliation<C>[] {
  const byCompany = new Map<string, Affiliation<C>>();
  for (const row of [...rows].sort((a, b) => b.filing_date.localeCompare(a.filing_date))) {
    if (!row.company) continue;
    const role = shortRole(row.owner_title);
    const seen = byCompany.get(row.company.id);
    if (!seen) byCompany.set(row.company.id, { company: row.company, role, latest: row.filing_date, filings: 1 });
    else {
      seen.filings++;
      seen.role ??= role;
    }
  }
  return [...byCompany.values()];
}

/** "Director at Salesforce", "10% owner of Republic Services", "Files at Intel". */
export function affiliationText(role: string | null, company: string): string {
  if (!role) return `Files at ${company}`;
  return /owner/i.test(role) ? `${role} of ${company}` : `${role} at ${company}`;
}

/**
 * Who put the most dollars into (or took the most out of) a company on the
 * open market since `sinceDay`, with how many days they traded on.
 */
export function topInsider<T extends Filer & { signal_direction: number; total_value: number; transaction_date: string; owner_title: string | null }>(
  trades: T[],
  direction: "buying" | "selling",
  sinceDay?: string,
): { ref: InsiderRef; role: string | null; total: number; days: number } | null {
  const sums = new Map<string, { ref: InsiderRef; role: string | null; total: number; days: Set<string> }>();
  for (const t of trades) {
    if (!(direction === "buying" ? t.signal_direction > 0 : t.signal_direction < 0) || !(t.total_value > 0)) continue;
    if (sinceDay && t.transaction_date < sinceDay) continue;
    const ref = insiderRef(t);
    const key = insiderKey(ref);
    const sum = sums.get(key) ?? { ref, role: shortRole(t.owner_title), total: 0, days: new Set<string>() };
    sum.total += t.total_value;
    sum.days.add(t.transaction_date);
    sum.role ??= shortRole(t.owner_title);
    sums.set(key, sum);
  }
  const best = [...sums.values()].sort((a, b) => b.total - a.total)[0];
  return best ? { ref: best.ref, role: best.role, total: best.total, days: best.days.size } : null;
}
