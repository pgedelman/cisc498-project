/**
 * The work of one sync-stakes call, apart from the server so it can be tested
 * with fake EDGAR and database answers.
 *
 * EDGAR publishes one form index per business day. A day is "done" when every
 * 13D / 13G filing in it about a company the app has is stored. Each call:
 *
 *   1. Daily: the days after the newest one done, up to today, oldest first.
 *      A day whose index is not there yet (today, a recent day) stops the
 *      run; a weekend, or a missing day more than three days back (a holiday),
 *      counts as done with nothing in it.
 *   2. Backfill: with the time left, the days before the oldest one read,
 *      newest first, down to `backfill_until` (two years back by default).
 *
 * Work is bounded (a time budget and a number of filings per call) and
 * resumable: a filing already stored at the current parser version is not
 * read again, and a day is only marked done once all of it is stored, so a
 * call that stops halfway loses nothing and the next one carries on.
 */

import { parseStakeIndex, parseStakeSubmission, STAKE_PARSER_VERSION, type StakeIndexEntry, type StakeRecord } from "./schedule13.ts";

export interface StakeSyncState {
  newest_day_done: string | null;
  backfill_next_day: string | null;
  backfill_until: string | null;
}

export interface StakeSyncDeps {
  /** EDGAR's daily form index for a day (YYYY-MM-DD), or null when there is none. */
  index(day: string): Promise<string | null>;
  /** One filing's full submission text, or null when EDGAR does not have it. */
  submission(entry: StakeIndexEntry): Promise<string | null>;
  /** Where the sync has got to, which of these accessions are stored, and the CIKs of the app's companies. */
  status(accessions: string[]): Promise<{ state: StakeSyncState | null; known: string[]; company_ciks: string[] }>;
  /** Stores filings and/or moves the state. */
  ingest(payload: { filings?: StakeRecord[]; state?: Partial<StakeSyncState> }): Promise<{ filings: number; linked: number }>;
  now(): number;
  log?(message: string): void;
}

export interface StakeSyncOptions {
  today: string;
  /** Stop starting new work after this moment (ms). */
  deadline: number;
  maxFilings: number;
  backfill: boolean;
  /** How far back the backfill goes when it is first set up, or when asked again. */
  daysBack: number;
  /** True when daysBack was asked for in this call: it replaces the stored horizon. */
  resetHorizon: boolean;
}

export interface StakeSyncResult {
  days: string[];
  backfillDays: string[];
  read: number;
  stored: number;
  linked: number;
  unreadable: number;
  pending: boolean;
  state: StakeSyncState;
}

export function addDay(day: string, n: number): string {
  const [y, m, d] = day.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
}

export function isWeekendDay(day: string): boolean {
  const [y, m, d] = day.split("-").map(Number);
  const dow = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
  return dow === 0 || dow === 6;
}

/** Ingest in batches this size. */
const BATCH = 25;

export async function runStakeSync(deps: StakeSyncDeps, opts: StakeSyncOptions): Promise<StakeSyncResult> {
  const log = deps.log ?? (() => {});
  const first = await deps.status([]);
  const companies = new Set(first.company_ciks);
  const stored = first.state ?? { newest_day_done: null, backfill_next_day: null, backfill_until: null };
  const state: StakeSyncState = {
    newest_day_done: stored.newest_day_done,
    // The first run reads from yesterday on; the backfill starts the day before that.
    backfill_next_day: stored.backfill_next_day ?? addDay(stored.newest_day_done ?? addDay(opts.today, -1), -1),
    backfill_until: opts.resetHorizon || !stored.backfill_until ? addDay(opts.today, -opts.daysBack) : stored.backfill_until,
  };
  if (state.backfill_next_day !== stored.backfill_next_day || state.backfill_until !== stored.backfill_until) {
    await deps.ingest({ state: { backfill_next_day: state.backfill_next_day, backfill_until: state.backfill_until } });
  }

  const result: StakeSyncResult = { days: [], backfillDays: [], read: 0, stored: 0, linked: 0, unreadable: 0, pending: false, state };
  const outOfTime = () => deps.now() > opts.deadline || result.read >= opts.maxFilings;

  // An index read to tell a holiday from a day not published yet is kept for when that day's turn comes.
  const fetched = new Map<string, string | null>();
  const indexOf = async (day: string) => {
    if (!fetched.has(day)) fetched.set(day, await deps.index(day));
    return fetched.get(day) ?? null;
  };
  const nextBusinessDay = (day: string) => {
    let d = addDay(day, 1);
    while (isWeekendDay(d)) d = addDay(d, 1);
    return d;
  };

  /** Reads one day. True when all of it is stored (or there was nothing to store). */
  async function readDay(day: string, recent: boolean): Promise<"done" | "not-yet" | "stopped"> {
    const text = await indexOf(day);
    if (text === null) {
      // No filings that day (a weekend or holiday), or a recent business day not published yet.
      // A recent one is a holiday when the next business day's index is already out (Veterans Day, say).
      if (recent && !isWeekendDay(day) && day >= addDay(opts.today, -3)) {
        const next = nextBusinessDay(day);
        if (next > opts.today || (await indexOf(next)) === null) return "not-yet";
      }
      return "done";
    }
    const entries = parseStakeIndex(text).filter((e) => e.ciks.some((c) => companies.has(c)));
    if (entries.length === 0) return "done";
    const known = new Set((await deps.status(entries.map((e) => e.accession))).known);
    const todo = entries.filter((e) => !known.has(e.accession));
    let batch: StakeRecord[] = [];
    let complete = true;
    const flush = async () => {
      if (batch.length === 0) return;
      const r = await deps.ingest({ filings: batch });
      result.stored += r.filings;
      result.linked += r.linked;
      batch = [];
    };
    for (const entry of todo) {
      if (outOfTime()) {
        complete = false;
        break;
      }
      result.read++;
      let record: StakeRecord | null = null;
      try {
        const submission = await deps.submission(entry);
        record = submission ? parseStakeSubmission(submission, entry) : null;
        // EDGAR did not have it: a recent filing may not be there yet, so try again next time; an old one never will be.
        if (!submission && recent) complete = false;
      } catch (err) {
        log(`[stakes] ${entry.accession}: ${(err as Error).message}`);
        complete = false;
      }
      if (record) batch.push(record);
      else result.unreadable++;
      if (batch.length >= BATCH) await flush();
    }
    await flush();
    return complete ? "done" : "stopped";
  }

  // 1. Daily, oldest first.
  let day = state.newest_day_done ? addDay(state.newest_day_done, 1) : addDay(opts.today, -1);
  while (day <= opts.today) {
    if (outOfTime()) {
      result.pending = true;
      break;
    }
    const outcome = await readDay(day, true);
    if (outcome !== "done") {
      result.pending = outcome === "stopped";
      break;
    }
    result.days.push(day);
    state.newest_day_done = day;
    await deps.ingest({ state: { newest_day_done: day } });
    day = addDay(day, 1);
  }

  // 2. Backfill, newest first.
  if (opts.backfill && !result.pending) {
    while (state.backfill_next_day && state.backfill_until && state.backfill_next_day >= state.backfill_until) {
      if (outOfTime()) {
        result.pending = true;
        break;
      }
      const target = state.backfill_next_day;
      const outcome = await readDay(target, false);
      if (outcome !== "done") {
        result.pending = true;
        break;
      }
      result.backfillDays.push(target);
      state.backfill_next_day = addDay(target, -1);
      await deps.ingest({ state: { backfill_next_day: state.backfill_next_day } });
    }
  }
  log(`[stakes] parser v${STAKE_PARSER_VERSION}: ${result.days.length} new days, ${result.backfillDays.length} backfill days, ${result.read} read, ${result.stored} stored`);
  return result;
}

/** Days left in the backfill (0 when it has reached its horizon). */
export function backfillRemaining(state: StakeSyncState | null): number | null {
  if (!state?.backfill_next_day || !state.backfill_until) return null;
  const ms = Date.parse(`${state.backfill_next_day}T12:00:00Z`) - Date.parse(`${state.backfill_until}T12:00:00Z`);
  return Math.max(0, Math.round(ms / 86_400_000) + 1);
}
