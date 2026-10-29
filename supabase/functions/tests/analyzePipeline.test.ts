import { assert, assertEquals, assertThrows } from "jsr:@std/assert@1";
import { parseAnalyzeRequest } from "../analyze-filings/request.ts";
import type { SubmissionsResponse } from "../_shared/edgar.ts";
import { EdgarClient } from "../_shared/edgar.ts";
import type { CallRecord, ReportDraft } from "../_shared/filingReport.ts";
import { HttpError } from "../_shared/http.ts";
import { archiveUrl, periodicFilings, previousFiling } from "../_shared/periodic.ts";
import { runAnalysis } from "../_shared/reportPipeline.ts";
import type { NewFiling, PendingFiling, ReportRepository, SavedReport, ScopeCompany } from "../_shared/reportRepository.ts";
import type { FilingFinancials } from "../_shared/xbrl.ts";
import { loadFiling } from "./filingFixtures.ts";
import { loadRecording, ReplayModel } from "./modelFixtures.ts";

// ---------------------------------------------------------------------------
// Request parsing

Deno.test("parseAnalyzeRequest: defaults, tickers and limits by caller", () => {
  const auto = parseAnalyzeRequest({ mode: "auto" }, "service");
  assertEquals([auto.mode, auto.maxCompanies, auto.lookbackDays, auto.maxFilings, auto.notify], ["auto", 10, 120, 1, true]);
  const t = parseAnalyzeRequest({ tickers: ["intc", "brk.b"], lookbackDays: 800, maxFilings: 3, reanalyze: true }, "service");
  assertEquals([t.mode, t.tickers, t.lookbackDays, t.maxFilings, t.reanalyze], ["tickers", ["INTC", "BRK-B"], 800, 3, true]);
  const user = parseAnalyzeRequest({ tickers: ["AAPL"] }, "user");
  assertEquals([user.maxFilings, user.lookbackDays, user.notify], [1, 200, false]);

  const rejects = (body: unknown, role: "service" | "user", status: number) => {
    const err = assertThrows(() => parseAnalyzeRequest(body, role), HttpError);
    assertEquals(err.status, status);
  };
  rejects({ mode: "auto" }, "user", 403);
  rejects({ tickers: ["AAPL"], reanalyze: true }, "user", 403);
  rejects({ tickers: ["A", "B", "C", "D"] }, "user", 400);
  rejects({ tickers: [] }, "service", 400);
  rejects({ tickers: ["NOT A TICKER"] }, "service", 400);
  rejects({ mode: "auto", maxFilings: 4 }, "service", 400);
  rejects([], "service", 400);
});

// ---------------------------------------------------------------------------
// EDGAR listing

/** A submissions list in EDGAR's column layout. */
function submissions(rows: [form: string, accession: string, filed: string, period: string, doc: string][]): SubmissionsResponse {
  return {
    cik: "50863",
    name: "INTEL CORP",
    filings: {
      recent: {
        form: rows.map((r) => r[0]),
        accessionNumber: rows.map((r) => r[1]),
        filingDate: rows.map((r) => r[2]),
        reportDate: rows.map((r) => r[3]),
        acceptanceDateTime: rows.map((r) => `${r[2]}T16:05:00.000Z`),
        primaryDocument: rows.map((r) => r[4]),
      },
    },
  };
}

const INTEL_SUBS = submissions([
  ["4", "0000050863-26-000200", "2026-02-10", "2026-02-06", "xslF345X05/form4.xml"],
  ["10-K", "0000050863-26-000011", "2026-01-30", "2025-12-27", "intc-20251227.htm"],
  ["8-K", "0000050863-26-000005", "2026-01-22", "2026-01-22", "intc-8k.htm"],
  ["10-Q", "0000050863-25-000180", "2025-10-31", "2025-09-27", "intc-20250927.htm"],
  ["10-K/A", "0000050863-25-000050", "2025-04-20", "2024-12-28", "intc-10ka.htm"],
  ["10-K", "0000050863-25-000009", "2025-01-31", "2024-12-28", "intc-20241228.htm"],
  ["10-Q", "0000050863-24-000001", "2024-10-31", "2024-09-28", "intc-q3.pdf"],
]);

Deno.test("periodicFilings and previousFiling: 10-K / 10-Q only, HTML only, prior period of the same form", () => {
  const all = periodicFilings(INTEL_SUBS);
  assertEquals(all.map((f) => f.accession), [
    "0000050863-26-000011", "0000050863-25-000180", "0000050863-25-000050", "0000050863-25-000009",
  ]);
  assertEquals(periodicFilings(INTEL_SUBS, "2025-06-01").length, 2);
  const tenK = all[0];
  assertEquals(previousFiling(all, tenK, "10-K")?.accession, "0000050863-25-000009"); // not the 10-K/A
  assertEquals(previousFiling(all, all[3], "10-K"), null);
  assertEquals(
    archiveUrl("0000050863", tenK.accession, tenK.primaryDocument),
    "https://www.sec.gov/Archives/edgar/data/50863/000005086326000011/intc-20251227.htm",
  );
});

// ---------------------------------------------------------------------------
// A whole run against fake EDGAR and an in-memory database

class MemoryRepo implements ReportRepository {
  filings: (PendingFiling & { status: string; company_id: string })[] = [];
  checked: string[] = [];
  saved: { filingId: string; draft: ReportDraft; financials: FilingFinancials | null; promptVersion: string }[] = [];
  calls: CallRecord[] = [];
  failures: string[] = [];
  lease = false;
  constructor(private readonly scope: ScopeCompany[], readonly usage = { calls: 0, costUsd: 0 }) {}

  claimLease() {
    if (this.lease) return Promise.resolve(false);
    return Promise.resolve(this.lease = true);
  }
  releaseLease() {
    this.lease = false;
    return Promise.resolve();
  }
  scopeCompanies(limit: number) {
    return Promise.resolve(this.scope.slice(0, limit));
  }
  companiesByTicker(tickers: string[]) {
    return Promise.resolve(this.scope.filter((c) => tickers.includes(c.ticker)));
  }
  markChecked(ids: string[]) {
    this.checked.push(...ids);
    return Promise.resolve();
  }
  insertFilings(rows: NewFiling[]) {
    let added = 0;
    for (const r of rows) {
      if (this.filings.some((f) => f.accession_number === r.accession)) continue;
      const company = this.scope.find((c) => c.id === r.companyId)!;
      this.filings.push({
        id: `filing-${r.accession}`,
        accession_number: r.accession,
        form: r.form,
        filed_at: r.acceptedAt,
        period_end: r.reportDate,
        primary_doc_url: r.url,
        attempts: 0,
        company,
        company_id: company.id,
        status: "discovered",
      });
      added++;
    }
    return Promise.resolve(added);
  }
  requeue(ids: string[], since: string) {
    for (const f of this.filings) if (ids.includes(f.company_id) && f.filed_at >= since) f.status = "discovered";
    return Promise.resolve();
  }
  pendingFilings(limit: number, ids?: string[]) {
    return Promise.resolve(
      this.filings
        .filter((f) => f.status === "discovered" && (!ids || ids.includes(f.company_id)))
        .sort((a, b) => b.filed_at.localeCompare(a.filed_at))
        .slice(0, limit),
    );
  }
  setStatus(id: string, status: "no_sections" | "skipped") {
    this.filings.find((f) => f.id === id)!.status = status;
    return Promise.resolve();
  }
  recordFailure(id: string, error: string) {
    this.failures.push(error);
    const f = this.filings.find((x) => x.id === id)!;
    f.attempts++;
    if (f.attempts >= 3) f.status = "failed";
    return Promise.resolve(f.status);
  }
  usageToday() {
    return Promise.resolve(this.usage);
  }
  logCalls(_id: string, calls: CallRecord[]) {
    this.calls.push(...calls);
    return Promise.resolve();
  }
  saveReport(filingId: string, draft: ReportDraft, financials: FilingFinancials | null, promptVersion: string): Promise<SavedReport> {
    this.saved.push({ filingId, draft, financials, promptVersion });
    this.filings.find((f) => f.id === filingId)!.status = "analyzed";
    return Promise.resolve({ report_id: `report-${filingId}`, prior_report_id: null, report_score: 61, score_label: "Mixed" });
  }
  alertRecipients() {
    return Promise.resolve([]);
  }
  clearPushTokens() {
    return Promise.resolve();
  }
}

const INTEL: ScopeCompany = { id: "c-intc", ticker: "INTC", cik: "0000050863", company_name: "Intel Corporation" };

/** Serves the fixtures at their EDGAR addresses. */
async function fakeSec(): Promise<{ fetchFn: typeof fetch; requested: string[] }> {
  const docs: Record<string, string> = {
    "/Archives/edgar/data/50863/000005086326000011/intc-20251227.htm": await loadFiling("intc_10k_0000050863-26-000011"),
    "/Archives/edgar/data/50863/000005086325000009/intc-20241228.htm": await loadFiling("intc_10k_0000050863-25-000009"),
    "/Archives/edgar/data/50863/000005086325000050/intc-10ka.htm":
      "<html><body><p>PART III</p><p>Item 10. Directors, Executive Officers and Corporate Governance</p></body></html>",
  };
  const factsGz = await Deno.readFile(new URL("./fixtures/xbrl/companyfacts_intc.json.gz", import.meta.url));
  const facts = await new Response(new Blob([factsGz]).stream().pipeThrough(new DecompressionStream("gzip"))).text();
  const requested: string[] = [];
  const fetchFn = ((input: string | URL | Request) => {
    const url = new URL(String(input));
    requested.push(url.pathname);
    if (url.pathname === "/submissions/CIK0000050863.json") return Promise.resolve(Response.json(INTEL_SUBS));
    if (url.pathname === "/api/xbrl/companyfacts/CIK0000050863.json") return Promise.resolve(new Response(facts));
    const doc = docs[url.pathname];
    return Promise.resolve(doc ? new Response(doc) : new Response("missing", { status: 404 }));
  }) as typeof fetch;
  return { fetchFn, requested };
}

const options = (over: Partial<Parameters<typeof runAnalysis>[1]> = {}): Parameters<typeof runAnalysis>[1] => ({
  maxCompanies: 10,
  staleHours: 12,
  lookbackDays: 120,
  maxFilings: 1,
  reanalyze: false,
  deadline: Date.now() + 60_000,
  dailyMaxCalls: 300,
  dailyMaxCostUsd: 3,
  now: new Date("2026-02-12T12:00:00Z"),
  ...over,
});

Deno.test("runAnalysis: discovers Intel's filings, analyses the newest 10-K against the prior one and queues the rest", async () => {
  const repo = new MemoryRepo([INTEL]);
  const sec = await fakeSec();
  const model = new ReplayModel(await loadRecording("intc_10k_fy2025"));
  const edgar = new EdgarClient({ userAgent: "test test@example.com", fetchFn: sec.fetchFn, delayMs: 0, log: () => {} });
  const report = await runAnalysis({ edgar, repo, model }, options());

  assertEquals(report.companiesChecked, 1);
  assertEquals(repo.checked, ["c-intc"]);
  // Filed within 120 days of 2026-02-12: the 10-K and the 10-Q.
  assertEquals(report.filingsQueued, 2);
  assertEquals(report.filings.map((f) => [f.accession, f.status]), [["0000050863-26-000011", "analyzed"]]);
  assertEquals(repo.saved.length, 1);
  const { draft, financials, promptVersion } = repo.saved[0];
  assertEquals(draft.status, "published");
  assertEquals([draft.new_risks, draft.removed_risks], [2, 4]);
  assertEquals(financials?.fiscalPeriod, "FY");
  assert(promptVersion.length > 0);
  assertEquals(repo.calls.length, 2);
  assertEquals(report.usage.calls, 2);
  // Published within 7 days of filing? Filed 2026-01-30, run on 2026-02-12: no alert.
  assertEquals(report.published, []);
  // Submissions once (cached), the filing, its predecessor, company facts.
  assertEquals(sec.requested, [
    "/submissions/CIK0000050863.json",
    "/Archives/edgar/data/50863/000005086326000011/intc-20251227.htm",
    "/Archives/edgar/data/50863/000005086325000009/intc-20241228.htm",
    "/api/xbrl/companyfacts/CIK0000050863.json",
  ]);
  assertEquals(repo.filings.find((f) => f.form === "10-Q")?.status, "discovered");
});

Deno.test("runAnalysis: a fresh filing is announced; a filing without sections is set aside; the cap stops work", async () => {
  // Alert window: the same filing, seen two days after it was filed.
  {
    const repo = new MemoryRepo([INTEL]);
    const edgar = new EdgarClient({ userAgent: "t t@example.com", fetchFn: (await fakeSec()).fetchFn, delayMs: 0, log: () => {} });
    const model = new ReplayModel(await loadRecording("intc_10k_fy2025"));
    const report = await runAnalysis({ edgar, repo, model }, options({ now: new Date("2026-02-01T12:00:00Z") }));
    assertEquals(report.published.map((p) => [p.ticker, p.form, p.score]), [["INTC", "10-K", 61]]);
  }
  // A Part III-only 10-K/A.
  {
    const repo = new MemoryRepo([INTEL]);
    const edgar = new EdgarClient({ userAgent: "t t@example.com", fetchFn: (await fakeSec()).fetchFn, delayMs: 0, log: () => {} });
    await repo.insertFilings([{
      ...periodicFilings(INTEL_SUBS).find((f) => f.form === "10-K/A")!,
      companyId: INTEL.id,
      url: "https://www.sec.gov/Archives/edgar/data/50863/000005086325000050/intc-10ka.htm",
    }]);
    const model = new ReplayModel([]);
    const report = await runAnalysis({ edgar, repo, model }, options({ companies: [INTEL], lookbackDays: 1 }));
    assertEquals(report.filings.map((f) => f.status), ["no_sections"]);
    assertEquals(model.requests.length, 0);
  }
  // Today's budget already spent: nothing is analysed.
  {
    const repo = new MemoryRepo([INTEL], { calls: 300, costUsd: 1 });
    const edgar = new EdgarClient({ userAgent: "t t@example.com", fetchFn: (await fakeSec()).fetchFn, delayMs: 0, log: () => {} });
    const model = new ReplayModel([]);
    const report = await runAnalysis({ edgar, repo, model }, options());
    assertEquals(report.filings, []);
    assert(report.usage.capReached);
    assertEquals(model.requests.length, 0);
  }
});
