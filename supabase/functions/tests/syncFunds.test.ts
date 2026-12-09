import { assertEquals, assertThrows } from "jsr:@std/assert@1";
import { HttpError } from "../_shared/http.ts";
import { mergeQuarter, parseSubmission, quarterPayload, selectFunds } from "../_shared/form13f.ts";
import { FUND_SEED } from "../_shared/fundSeed.ts";
import { DEFAULT_SYNC_QUARTERS, MAX_QUARTERS_PER_CALL, parseSyncFundsRequest } from "../sync-funds/request.ts";

const status = (fn: () => unknown) => (assertThrows(fn, HttpError) as HttpError).status;
const message = (fn: () => unknown) => (assertThrows(fn, HttpError) as HttpError).message;

const fixture = (name: string) => Deno.readTextFileSync(new URL(`../../../src/__tests__/fixtures/funds/${name}`, import.meta.url));

/** A real payload: the fixture filing, through the same code the function runs. */
const quarter = (over: Record<string, unknown> = {}) => {
  const filing = parseSubmission(fixture("submission-original.txt"))!;
  return { ...quarterPayload("0009999991", mergeQuarter([filing])!, null), ...over };
};

Deno.test("sync: defaults, and limits on what may be asked", () => {
  assertEquals(parseSyncFundsRequest({ mode: "sync" }), { mode: "sync", quarters: DEFAULT_SYNC_QUARTERS, ciks: null, maxFilings: 30 });
  assertEquals(parseSyncFundsRequest({ mode: "sync", quarters: 9, ciks: ["0001067983"], max_filings: 60 }), { mode: "sync", quarters: 9, ciks: ["0001067983"], maxFilings: 60 });
  assertEquals(status(() => parseSyncFundsRequest({ mode: "sync", quarters: 40 })), 400);
  assertEquals(status(() => parseSyncFundsRequest({ mode: "sync", ciks: ["1067983"] })), 400);
  assertEquals(status(() => parseSyncFundsRequest({ mode: "sync", max_filings: 0 })), 400);
  assertEquals(parseSyncFundsRequest({ mode: "status" }), { mode: "status" });
  assertEquals(status(() => parseSyncFundsRequest({ mode: "everything" })), 400);
  assertEquals(status(() => parseSyncFundsRequest([])), 400);
});

Deno.test("ingest: what the parser builds passes, and its rows are counted", () => {
  const r = parseSyncFundsRequest({ mode: "ingest", quarters: [quarter()] });
  assertEquals(r.mode, "ingest");
  if (r.mode === "ingest") {
    assertEquals(r.holdings, 5);
    assertEquals(r.payload.quarters.length, 1);
    assertEquals(r.payload.funds, []);
  }
});

Deno.test("ingest: the seed list and a selection pass as they are sent", () => {
  const funds = FUND_SEED.map((s) => ({ cik: s.cik, slug: s.slug, name: s.name, manager: s.manager, descriptor: s.descriptor, website: s.website, logo_url: s.logoUrl, kind: s.exception ? "exception" : "rule" }));
  const selection = selectFunds(FUND_SEED.map((s) => ({ cik: s.cik, name: s.name, totalValue: null, positions: null, top10: null, retained: null })));
  const r = parseSyncFundsRequest({ mode: "ingest", funds, selection, checked: [FUND_SEED[0].cik] });
  assertEquals(r.mode === "ingest" && r.payload.funds.length, FUND_SEED.length);
});

Deno.test("ingest: a quarter that disagrees with itself is refused, with the field named", () => {
  assertEquals(message(() => parseSyncFundsRequest({ mode: "ingest", quarters: [quarter({ total_value: 5 })] })), "quarters[0].total_value does not equal the sum of its long holdings");
  assertEquals(message(() => parseSyncFundsRequest({ mode: "ingest", quarters: [quarter({ period: "30/06/2026" })] })), "quarters[0].period is missing or invalid");
  assertEquals(message(() => parseSyncFundsRequest({ mode: "ingest", quarters: [quarter({ filed_date: "2026-06-30" })] })), "quarters[0].filed_date is not after the quarter's end");
  assertEquals(status(() => parseSyncFundsRequest({ mode: "ingest", quarters: [quarter({ holdings: [] })] })), 400);
  assertEquals(status(() => parseSyncFundsRequest({ mode: "ingest", quarters: [quarter({ filings: [] })] })), 400);
  assertEquals(status(() => parseSyncFundsRequest({ mode: "ingest", quarters: [quarter({ top10_pct: 1.2 })] })), 400);
});

Deno.test("ingest: an option must not carry a weight, a long position must", () => {
  const q = quarter();
  const option = q.holdings.findIndex((h) => h.kind !== "long");
  const long = q.holdings.findIndex((h) => h.kind === "long");
  const withWeight = { ...q, holdings: q.holdings.map((h, i) => (i === option ? { ...h, weight: 0.1 } : h)) };
  assertEquals(message(() => parseSyncFundsRequest({ mode: "ingest", quarters: [withWeight] })), `quarters[0].holdings[${option}].weight is missing or invalid`);
  const without = { ...q, holdings: q.holdings.map((h, i) => (i === long ? { ...h, weight: null } : h)) };
  assertEquals(status(() => parseSyncFundsRequest({ mode: "ingest", quarters: [without] })), 400);
  const twice = { ...q, holdings: [...q.holdings, q.holdings[long]] };
  assertEquals(status(() => parseSyncFundsRequest({ mode: "ingest", quarters: [twice] })), 400);
});

Deno.test("ingest: links must be EDGAR's, logos https, CUSIPs nine characters", () => {
  const q = quarter();
  const elsewhere = { ...q, filings: q.filings.map((f) => ({ ...f, source_url: "https://evil.example/x" })) };
  assertEquals(status(() => parseSyncFundsRequest({ mode: "ingest", quarters: [elsewhere] })), 400);
  assertEquals(status(() => parseSyncFundsRequest({ mode: "ingest", funds: [{ cik: "0000000001", slug: "a", name: "A", logo_url: "http://plain.example/logo.png" }] })), 400);
  assertEquals(status(() => parseSyncFundsRequest({ mode: "ingest", securities: [{ cusip: "12345" }] })), 400);
  assertEquals(status(() => parseSyncFundsRequest({ mode: "ingest", selection: [{ cik: "0000000001" }] })), 400);
});

Deno.test("ingest: too large a batch is refused", () => {
  const many = Array.from({ length: MAX_QUARTERS_PER_CALL + 1 }, () => quarter());
  assertEquals(status(() => parseSyncFundsRequest({ mode: "ingest", quarters: many })), 413);
});

Deno.test("readQuarters: a quarter with a report that could not be read is not built from the rest", async () => {
  const { readQuarters } = await import("../_shared/fundSync.ts");
  const texts: Record<string, string | null> = {
    "0000000001-26-000001": null, // the original 13F-HR: EDGAR did not answer
    "0000000001-26-000002": fixture("submission-amend-new-holdings.txt"),
    "0000000001-26-000003": fixture("submission-original.txt"),
  };
  const edgar = {
    getSubmissions: () => Promise.reject(new Error("unused")),
    getTickerMap: () => Promise.reject(new Error("unused")),
    getFullSubmission: ({ accession }: { accession: string }) => Promise.resolve(texts[accession] ?? null),
  };
  const refs = [
    { accession: "0000000001-26-000001", form: "13F-HR", filedDate: "2026-08-14", period: "2026-06-30", cik: "0000000001" },
    { accession: "0000000001-26-000002", form: "13F-HR/A", filedDate: "2026-08-20", period: "2026-06-30", cik: "0000000001" },
    { accession: "0000000001-26-000003", form: "13F-HR", filedDate: "2026-05-14", period: "2026-03-31", cik: "0000000001" },
  ];
  const { quarters, unread } = await readQuarters(edgar as never, refs);
  assertEquals(unread.map((r) => r.accession), ["0000000001-26-000001"]);
  assertEquals([...quarters.keys()], ["2026-03-31"]);
});
