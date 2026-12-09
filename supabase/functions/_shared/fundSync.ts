/**
 * Fetching for the Funds feature, shared by the sync-funds Edge Function and
 * scripts/funds-load.mjs: a firm's 13F reports from EDGAR, and a ticker and
 * sector for each CUSIP (OpenFIGI, then the SEC's own lists). Everything that
 * touches the network is passed in, so the logic runs under test.
 */

import type { SubmissionsResponse, TickerEntry } from "./edgar.ts";
import {
  type Form13FFiling,
  type FundSeed,
  type Holding,
  type Quarter,
  type QuarterPayload,
  type Sector,
  type SecurityRecord,
  figiJobs,
  list13FFilings,
  mergeQuarter,
  nameIndex,
  nameKey,
  parseSubmission,
  pickFigi,
  previousPeriod,
  quarterPayload,
  resolveSector,
  tickerForm,
} from "./form13f.ts";

/** The part of the EDGAR client this file needs. */
export interface EdgarLike {
  getSubmissions(cik: string | number): Promise<SubmissionsResponse>;
  getFullSubmission(filing: { accession: string; cik: string }): Promise<string | null>;
  getTickerMap(): Promise<Map<string, TickerEntry>>;
}

export interface FilingRef {
  accession: string;
  form: string;
  filedDate: string;
  period: string;
  /** The CIK whose EDGAR folder holds it. */
  cik: string;
}

/**
 * Every 13F holdings report a firm filed for the given quarters. A firm that
 * changed its filing entity is followed across both: a quarter is taken from
 * the current filer when it reported one, and from an earlier filer otherwise
 * (never both: the same portfolio would be counted twice).
 */
export async function listFundFilings(edgar: EdgarLike, seed: FundSeed, periods: string[]): Promise<FilingRef[]> {
  const wanted = new Set(periods);
  const oldest = [...periods].sort()[0];
  const out: FilingRef[] = [];
  const covered = new Set<string>();
  for (const cik of [seed.cik, ...(seed.earlierCiks ?? [])]) {
    const subs = await edgar.getSubmissions(cik);
    const own = list13FFilings(subs.filings?.recent, oldest).filter((f) => wanted.has(f.period) && !covered.has(f.period));
    for (const f of own) out.push({ ...f, cik });
    for (const f of own) covered.add(f.period);
  }
  return out;
}

/** Downloads and reads the given filings, grouped into quarters. A filing that cannot be read is reported, not guessed. */
export async function readQuarters(
  edgar: EdgarLike,
  refs: FilingRef[],
  log: (message: string) => void = () => {},
): Promise<{ quarters: Map<string, { quarter: Quarter; filerCik: string }>; unread: FilingRef[] }> {
  const byPeriod = new Map<string, { filings: Form13FFiling[]; cik: string }>();
  const unread: FilingRef[] = [];
  for (const ref of refs) {
    const text = await edgar.getFullSubmission({ accession: ref.accession, cik: ref.cik });
    const filing = text ? parseSubmission(text) : null;
    if (!filing) {
      log(`[funds] ${ref.accession}: could not be read as a 13F holdings report`);
      unread.push(ref);
      continue;
    }
    if (filing.table.skipped > 0) log(`[funds] ${ref.accession}: ${filing.table.skipped} row(s) without a CUSIP or value were left out`);
    // EDGAR's index is the authority on which quarter a report belongs to.
    const period = ref.period || filing.period;
    const slot = byPeriod.get(period) ?? { filings: [], cik: ref.cik };
    slot.filings.push({ ...filing, period });
    byPeriod.set(period, slot);
  }
  // A quarter with a report that could not be read is left for the next run:
  // built from the rest it would replace the stored portfolio with part of it
  // (an amendment's few rows standing in for the whole quarter).
  const incomplete = new Set(unread.map((r) => r.period));
  const quarters = new Map<string, { quarter: Quarter; filerCik: string }>();
  for (const [period, slot] of byPeriod) {
    if (incomplete.has(period) || incomplete.has("")) continue;
    const quarter = mergeQuarter(slot.filings);
    if (quarter) quarters.set(period, { quarter, filerCik: slot.cik });
  }
  return { quarters, unread };
}

/**
 * Quarter payloads for one fund, oldest first, each compared with the
 * quarter before it: taken from this batch when it is there, else from
 * `stored` (what the database already holds), else there is nothing to
 * compare with and the quarter has no headline.
 */
export function buildPayloads(
  seed: FundSeed,
  quarters: Map<string, { quarter: Quarter; filerCik: string }>,
  stored: (period: string) => Holding[] | null = () => null,
): QuarterPayload[] {
  return [...quarters.keys()].sort().map((period) => {
    const { quarter, filerCik } = quarters.get(period)!;
    const before = previousPeriod(period);
    const previous = quarters.get(before)?.quarter.holdings ?? stored(before);
    return quarterPayload(seed.cik, quarter, previous, filerCik);
  });
}

// ---------------------------------------------------------------------------
// CUSIP to ticker and sector

export interface MapDeps {
  /** POSTs one batch of jobs to OpenFIGI's mapping API and returns its JSON (an array, one answer per job). */
  figi: (jobs: { idType: "ID_CUSIP"; idValue: string }[]) => Promise<unknown>;
  /** The SEC's ticker list. */
  tickers: () => Promise<Map<string, TickerEntry>>;
  /** The issuer's SIC code from the SEC's submissions API; null when it has none. */
  sic: (cik: string) => Promise<string | null>;
  /** Known SIC codes by CIK (e.g. from an earlier run), to save requests. */
  knownSic?: Map<string, string | null>;
  /** CUSIPs per OpenFIGI request: 10 without a key, 100 with one. */
  figiBatch?: number;
  /** Pause between OpenFIGI requests (25 a minute without a key). */
  figiPauseMs?: number;
  sleep?: (ms: number) => Promise<void>;
  /** Stop starting new lookups after this time (ms since epoch). What was not looked up is returned unchecked. */
  deadline?: number;
  /** At most this many SIC lookups in one call. */
  maxSicLookups?: number;
  log?: (message: string) => void;
}

export interface MapInput {
  cusip: string;
  /** The issuer's name as filed. */
  name: string;
  /** Already known from an earlier run. */
  ticker?: string | null;
  securityType?: string | null;
  sic?: string | null;
  issuerCik?: string | null;
}

export interface MappedSecurity extends SecurityRecord {
  /** Both lookups were tried: the database need not ask again for a month. */
  checked: boolean;
}

/**
 * Looks up a ticker, type, issuer and sector for each CUSIP. OpenFIGI first;
 * a CUSIP it does not know is matched by exact company name against the
 * SEC's ticker list; the sector comes from the issuer's SIC code. Nothing is
 * guessed: what cannot be found stays null and the holding is shown under
 * its filed name, "Unclassified".
 */
export async function mapSecurities(inputs: MapInput[], deps: MapDeps): Promise<MappedSecurity[]> {
  const sleep = deps.sleep ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
  const log = deps.log ?? (() => {});
  const inTime = () => !deps.deadline || Date.now() < deps.deadline;
  const out = new Map<string, MappedSecurity>();
  for (const i of inputs) {
    out.set(i.cusip, {
      cusip: i.cusip, ticker: tickerForm(i.ticker), name: i.name || null, figi: null, security_type: i.securityType ?? null,
      sector: null, sic: i.sic ?? null, issuer_cik: i.issuerCik ?? null, mapped_by: null, checked: false,
    });
  }

  // 1. OpenFIGI, for the ones with no ticker yet.
  const asked = new Set<string>();
  const batches = figiJobs(inputs.filter((i) => !i.ticker).map((i) => i.cusip), deps.figiBatch ?? 10);
  for (let b = 0; b < batches.length && inTime(); b++) {
    if (b > 0 && deps.figiPauseMs) await sleep(deps.figiPauseMs);
    let answers: unknown;
    try {
      answers = await deps.figi(batches[b]);
    } catch (err) {
      log(`[funds] OpenFIGI request failed: ${(err as Error).message}`);
      break;
    }
    if (!Array.isArray(answers) || answers.length !== batches[b].length) {
      log("[funds] OpenFIGI answered in an unexpected shape; stopping its lookups for this run");
      break;
    }
    batches[b].forEach((job, j) => {
      asked.add(job.idValue);
      const match = pickFigi(answers[j] as Parameters<typeof pickFigi>[0]);
      const record = out.get(job.idValue)!;
      if (match?.ticker) Object.assign(record, { ticker: match.ticker, figi: match.figi, security_type: match.securityType, mapped_by: "openfigi" as const, name: record.name ?? match.name });
    });
  }

  // 2. The SEC's ticker list: a name match for what OpenFIGI did not know, and every ticker's issuer.
  let tickers: Map<string, TickerEntry> | null = null;
  try {
    tickers = await deps.tickers();
  } catch (err) {
    log(`[funds] the SEC ticker list could not be read: ${(err as Error).message}`);
  }
  if (tickers) {
    const byName = nameIndex([...tickers.values()]);
    for (const record of out.values()) {
      if (!record.ticker && asked.has(record.cusip)) {
        const hit = byName.get(nameKey(record.name));
        if (hit) Object.assign(record, { ticker: tickerForm(hit.ticker), issuer_cik: hit.cik, mapped_by: "sec-name" as const });
      }
      if (record.ticker && !record.issuer_cik) record.issuer_cik = tickers.get(record.ticker)?.cik ?? null;
    }
  }

  // 3. Sector: a fund is a fund, a corrected ticker, else the issuer's SIC code.
  const sicByCik = new Map(deps.knownSic ?? []);
  let lookups = 0;
  for (const record of out.values()) {
    const settled = (): Sector | null => resolveSector({ ticker: record.ticker, securityType: record.security_type, sic: record.sic });
    record.sector = settled();
    const figiDone = !!record.ticker || asked.has(record.cusip);
    if (record.sector || !record.issuer_cik || record.sic) {
      record.checked = figiDone && tickers !== null;
      continue;
    }
    if (!sicByCik.has(record.issuer_cik)) {
      if (!inTime() || lookups >= (deps.maxSicLookups ?? Infinity)) continue;
      lookups++;
      try {
        sicByCik.set(record.issuer_cik, await deps.sic(record.issuer_cik));
      } catch (err) {
        log(`[funds] SIC lookup for CIK ${record.issuer_cik} failed: ${(err as Error).message}`);
        continue;
      }
    }
    record.sic = sicByCik.get(record.issuer_cik) ?? null;
    record.sector = settled();
    record.checked = figiDone;
  }
  return [...out.values()];
}

/** Holdings as the database returns them, in the shape the comparison needs. */
export function storedHoldings(rows: { cusip: string; kind: string; share_type: string; value: number | string; shares: number | string; issuer_name: string; title_of_class: string | null; source_rows?: number }[]): Holding[] {
  return rows.map((r) => ({
    cusip: r.cusip,
    kind: r.kind === "put" ? "put" : r.kind === "call" ? "call" : "long",
    shareType: r.share_type === "PRN" ? "PRN" : "SH",
    value: Number(r.value),
    shares: Number(r.shares),
    issuer: r.issuer_name,
    titleOfClass: r.title_of_class ?? "",
    sourceRows: r.source_rows ?? 1,
  }));
}
