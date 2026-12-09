import { assertEquals, assertThrows } from "jsr:@std/assert@1";
import { HttpError } from "../_shared/http.ts";
import { parseStakeIndex, type StakeRecord } from "../_shared/schedule13.ts";
import { addDay, backfillRemaining, runStakeSync, type StakeSyncState } from "../_shared/stakeSync.ts";
import { parseSyncStakesRequest } from "../sync-stakes/request.ts";

const fixture = (name: string) => Deno.readTextFileSync(new URL(`../../../src/__tests__/fixtures/stakes/${name}`, import.meta.url));
const status = (fn: () => unknown) => (assertThrows(fn, HttpError) as HttpError).status;

Deno.test("request: defaults and limits", () => {
  assertEquals(parseSyncStakesRequest({ mode: "sync" }), { mode: "sync", maxFilings: 200, backfill: true, daysBack: 730, resetHorizon: false });
  assertEquals(parseSyncStakesRequest({ mode: "sync", max_filings: 50, backfill: false, days_back: 365 }), { mode: "sync", maxFilings: 50, backfill: false, daysBack: 365, resetHorizon: true });
  assertEquals(parseSyncStakesRequest({ mode: "status" }), { mode: "status" });
  assertEquals(status(() => parseSyncStakesRequest({ mode: "sync", max_filings: 1000 })), 400);
  assertEquals(status(() => parseSyncStakesRequest({ mode: "sync", days_back: 3 })), 400);
  assertEquals(status(() => parseSyncStakesRequest({ mode: "sync", backfill: "yes" })), 400);
  assertEquals(status(() => parseSyncStakesRequest({ mode: "everything" })), 400);
  assertEquals(status(() => parseSyncStakesRequest([])), 400);
});

/**
 * A fake EDGAR with one real daily index (Nov 17 2026) and real filings, and a
 * fake database that keeps what is ingested.
 */
function world(opts: { companies: string[]; budget?: number; clock?: () => number }) {
  const nov17 = fixture("form-index-20261117.idx");
  // Nov 16: published, with no stakes about these companies (the real index's header only).
  const indexes: Record<string, string> = { "2026-11-17": nov17, "2026-11-16": nov17.split("\n").slice(0, 11).join("\n") };
  const submissions: Record<string, string> = {
    "0001493152-26-052855": fixture("xml-13d-futurefuel.txt"),
    "0001193125-26-465884": fixture("xml-13da-berkshire-buffett.txt"),
  };
  const db = { state: null as StakeSyncState | null, filings: new Map<string, StakeRecord>(), indexCalls: [] as string[], reads: [] as string[] };
  const deps = {
    index: (day: string): Promise<string | null> => {
      db.indexCalls.push(day);
      return Promise.resolve<string | null>(indexes[day] ?? null);
    },
    submission: (entry: { accession: string }) => {
      db.reads.push(entry.accession);
      return Promise.resolve(submissions[entry.accession] ?? null);
    },
    status: (accessions: string[]) => Promise.resolve({ state: db.state, known: accessions.filter((a) => db.filings.has(a)), company_ciks: opts.companies }),
    ingest: (payload: { filings?: StakeRecord[]; state?: Partial<StakeSyncState> }) => {
      for (const f of payload.filings ?? []) db.filings.set(f.accession_number, f);
      if (payload.state) db.state = { ...(db.state ?? { newest_day_done: null, backfill_next_day: null, backfill_until: null }), ...payload.state };
      const linked = (payload.filings ?? []).filter((f) => opts.companies.includes(f.subject_cik)).length;
      return Promise.resolve({ filings: payload.filings?.length ?? 0, linked });
    },
    now: opts.clock ?? (() => 0),
  };
  return { db, deps };
}

const base = { deadline: 1, maxFilings: 200, backfill: true, daysBack: 730, resetHorizon: false };

Deno.test("sync: keeps only filings about the app's companies, and marks the day done", async () => {
  const { db, deps } = world({ companies: ["0001337298", "0001067983"] });
  const r = await runStakeSync(deps, { ...base, today: "2026-11-18", backfill: false });
  // Nov 17 is read (two kept filings), Nov 18's index is not published yet.
  assertEquals(r.days, ["2026-11-17"]);
  assertEquals([...db.filings.keys()].sort(), ["0001193125-26-465884", "0001493152-26-052855"]);
  assertEquals(db.state?.newest_day_done, "2026-11-17");
  assertEquals(r.pending, false);
  assertEquals(db.filings.get("0001493152-26-052855")?.percent_of_class, 9.7);
  // The FutureFuel 13D is listed under both its filer and the company: read once.
  assertEquals(db.reads.filter((a) => a === "0001493152-26-052855").length, 1);
});

Deno.test("sync: a second call reads nothing again, and the backfill walks back to its horizon", async () => {
  const { db, deps } = world({ companies: ["0001337298", "0001067983"] });
  await runStakeSync(deps, { ...base, today: "2026-11-18", backfill: false });
  db.reads.length = 0;
  db.indexCalls.length = 0;
  const r = await runStakeSync(deps, { ...base, today: "2026-11-18", daysBack: 10, resetHorizon: true });
  assertEquals(db.reads, []);
  // Backfill: from the day before the first one read, back to ten days ago; weekends and empty days are done.
  assertEquals(r.backfillDays[0], "2026-11-16");
  assertEquals(r.backfillDays.at(-1), "2026-11-08");
  assertEquals(db.state?.backfill_next_day, "2026-11-07");
  assertEquals(backfillRemaining(db.state), 0);
  assertEquals(r.pending, false);
});

Deno.test("sync: out of time, it stops without marking the day, and the next call carries on", async () => {
  let t = 0;
  const { db, deps } = world({ companies: ["0001337298", "0001067983"], clock: () => t });
  const reads = deps.submission;
  deps.submission = (entry) => {
    t = 10; // the first read uses the whole budget
    return reads(entry);
  };
  const first = await runStakeSync(deps, { ...base, today: "2026-11-18", deadline: 5 });
  assertEquals(first.pending, true);
  assertEquals(db.filings.size, 1);
  assertEquals(db.state?.newest_day_done ?? null, null);
  t = 0;
  deps.submission = reads;
  const second = await runStakeSync(deps, { ...base, today: "2026-11-18", deadline: 5, backfill: false });
  assertEquals(second.days, ["2026-11-17"]);
  assertEquals(db.filings.size, 2);
  assertEquals(second.read, 1);
});

Deno.test("sync: a business day whose index is missing three days on counts as a holiday", async () => {
  const { db, deps } = world({ companies: ["0001337298"] });
  db.state = { newest_day_done: "2026-11-10", backfill_next_day: "2026-11-09", backfill_until: "2026-11-09" };
  const r = await runStakeSync(deps, { ...base, today: "2026-11-18", backfill: false });
  // Nov 11-14 (missing, more than three days back) are done; Nov 15 a Sunday; Nov 16 empty; Nov 17 read; Nov 18 not yet.
  assertEquals(r.days, ["2026-11-11", "2026-11-12", "2026-11-13", "2026-11-14", "2026-11-15", "2026-11-16", "2026-11-17"]);
  assertEquals(db.state?.newest_day_done, "2026-11-17");
});

Deno.test("index fixture: the real Nov 17 index lists FutureFuel under both parties", () => {
  const e = parseStakeIndex(fixture("form-index-20261117.idx")).find((x) => x.accession === "0001493152-26-052855")!;
  assertEquals(e.ciks.sort(), ["0001337298", "0002153965"]);
  assertEquals(addDay("2026-03-08", 1), "2026-03-09");
});

Deno.test("sync: a recent business day with no index is a holiday once the next day's index is out", async () => {
  const { db, deps } = world({ companies: ["0001337298"] });
  // Nov 16 (Monday) missing as if it were a holiday; Nov 17 published; today is Nov 18.
  const index = deps.index;
  deps.index = (day: string) => (day === "2026-11-16" ? Promise.resolve(null) : index(day));
  db.state = { newest_day_done: "2026-11-15", backfill_next_day: "2026-11-14", backfill_until: "2026-11-14" };
  const r = await runStakeSync(deps, { ...base, today: "2026-11-18", backfill: false });
  assertEquals(r.days, ["2026-11-16", "2026-11-17"]);
  // Nov 17's index was read once, not twice.
  assertEquals(db.indexCalls.filter((d) => d === "2026-11-17").length, 1);
  // Today (Nov 18) has no index yet and no later day to tell: not yet.
  assertEquals(db.state?.newest_day_done, "2026-11-17");
});
