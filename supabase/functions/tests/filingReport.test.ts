import { assert, assertEquals } from "jsr:@std/assert@1";
import type { FilingContext } from "../_shared/analyze.ts";
import { baseForm, buildReport, parseFiling } from "../_shared/filingReport.ts";
import { extractFinancials } from "../_shared/xbrl.ts";
import { loadFiling } from "./filingFixtures.ts";
import { loadRecording, ReplayModel, ScriptedModel } from "./modelFixtures.ts";
import { loadCompanyFacts } from "./xbrlFixtures.ts";

const INTEL: FilingContext = {
  ticker: "INTC",
  companyName: "Intel Corporation",
  form: "10-K",
  fiscalYear: 2025,
  fiscalPeriod: "FY",
  periodEnd: "2025-12-27",
};
const always = { mayCall: () => true };

const intel = (async () => ({
  current: parseFiling(await loadFiling("intc_10k_0000050863-26-000011"), "10-K"),
  prior: parseFiling(await loadFiling("intc_10k_0000050863-25-000009"), "10-K"),
  financials: extractFinancials(await loadCompanyFacts("intc"), "0000050863-26-000011", "10-K"),
}))();

Deno.test("baseForm maps amendments to the original form", () => {
  assertEquals(baseForm("10-K/A"), "10-K");
  assertEquals(baseForm("10-Q/A"), "10-Q");
});

Deno.test("Intel 10-K FY2025 with recorded Haiku replies: counts from code, every quote found, report published", async () => {
  const { current, prior, financials } = await intel;
  const model = new ReplayModel(await loadRecording("intc_10k_fy2025"));
  const r = await buildReport({ context: INTEL, current, prior, financials }, model, always);

  // One call per section; no retry is needed once quotes are checked sentence by sentence.
  assertEquals(model.requests.map((q) => [q.section, !!q.retry]), [["risk_factors", false], ["mdna", false]]);
  assertEquals(r.status, "published");
  assertEquals([r.new_risks, r.changed_risks, r.removed_risks, r.unchanged_risks], [2, 8, 4, 12]);
  assert(r.risk_similarity! > 0.99 && r.risk_changed_share! > 0.2 && r.risk_changed_share! < 0.45);
  assertEquals(r.quotes, { checked: 16, verified: 16 });
  assertEquals(r.outlook, "stable");
  assert(r.summary!.length > 50 && r.summary!.length <= 600);
  assertEquals(r.model, "claude-haiku-5-5");
  assert(r.cost_usd > 0 && r.cost_usd < 0.01, `cost ${r.cost_usd}`);

  // The prompt holds the changes, not the whole section.
  const riskPrompt = model.requests[0].user;
  assert(riskPrompt.includes("[NEW RISK] If we are unable to secure a significant external foundry customer for Intel 14A"));
  assert(!riskPrompt.includes("We are in a highly competitive and rapidly changing industry."));
  assert(riskPrompt.length < current.sections.risk_factors!.text.length * 0.6);

  // Items: quotes are the filing's own text at the stored offsets, with a page.
  const quoted = r.items.filter((i) => i.change !== "removed");
  for (const item of quoted) {
    assert(item.verified, item.title);
    const section = item.section === "risk_factors" ? current.sections.risk_factors! : current.sections.mdna!;
    assertEquals(section.text.slice(item.quote_start!, item.quote_end!), item.quote);
    assert(item.page! > 1);
  }
  const fourteenA = quoted.find((i) => i.quote!.startsWith("If we are unable to secure a significant external customer for our Intel 14A node"));
  assertEquals(fourteenA?.change, "new");
  assertEquals(fourteenA?.severity, "high");
  assertEquals(quoted.filter((i) => i.kind === "positive").every((i) => i.severity === null), true);

  // Dropped risks come from the change detector, last, without a quote.
  const removed = r.items.filter((i) => i.change === "removed");
  assertEquals(removed.length, 4);
  assert(removed.some((i) => i.title === "We have ceased to return capital to stockholders."));
  assert(removed.every((i) => i.quote === null && !i.verified));
  assertEquals(r.items.slice(-4).every((i) => i.change === "removed"), true);
  // Risks before positives, most severe first.
  const ranks = quoted.map((i) => (i.kind === "positive" ? 3 : { high: 0, medium: 1, low: 2 }[i.severity!]));
  assertEquals(ranks, [...ranks].sort((a, b) => a - b));
  assertEquals(r.items.map((i) => i.sort_order), r.items.map((_, i) => i));
});

Deno.test("Apple 10-Q without a prior filing: headlines only, no change counts", async () => {
  const current = parseFiling(await loadFiling("aapl_10q_0000320193-26-000020"), "10-Q");
  const model = new ReplayModel(await loadRecording("aapl_10q_q3_2026"));
  const r = await buildReport({
    context: { ...INTEL, ticker: "AAPL", companyName: "Apple Inc.", form: "10-Q", fiscalPeriod: "Q3", fiscalYear: 2026 },
    current,
    prior: null,
    financials: extractFinancials(await loadCompanyFacts("aapl"), "0000320193-26-000020", "10-Q"),
  }, model, always);
  assert(model.requests[0].user.includes('contents="full list of risk headlines (no earlier filing to compare with)"'));
  assertEquals(r.status, "published");
  assertEquals([r.risk_similarity, r.risk_changed_share, r.new_risks, r.removed_risks], [null, null, 0, 0]);
  assertEquals(r.quotes.checked, r.quotes.verified);
  assert(r.items.every((i) => i.change === "unchanged"));
});

Deno.test("Invented quotes trigger one retry; a report that still fails the check is held for review", async () => {
  const { current, prior, financials } = await intel;
  const invented = {
    kind: "risk" as const, title: "Made up", why_it_matters: "x", severity: "high" as const, category: "other" as const,
    quote: "Intel expects to exit the foundry business entirely within the next twelve months.",
  };
  const model = new ScriptedModel((req) =>
    req.section === "risk_factors"
      ? { section: "risk_factors", data: { items: [invented, invented] } }
      : { section: "mdna", data: { summary: "s", outlook: "stable", items: [] } }
  );
  const r = await buildReport({ context: INTEL, current, prior, financials }, model, always);
  assertEquals(model.requests.map((q) => [q.section, !!q.retry]), [["risk_factors", false], ["risk_factors", true], ["mdna", false]]);
  assert(model.requests[1].retry!.note.includes("were not found word for word"));
  assertEquals(r.status, "needs_review");
  assertEquals(r.quotes, { checked: 2, verified: 0 });
  assertEquals(r.calls.length, 3);
});

Deno.test("The daily cap stops model calls and holds the report back", async () => {
  const { current, prior, financials } = await intel;
  const model = new ScriptedModel(() => null);
  const r = await buildReport({ context: INTEL, current, prior, financials }, model, { mayCall: () => false });
  assertEquals(model.requests.length, 0);
  assertEquals(r.status, "needs_review");
  // The change detector's numbers are there regardless.
  assertEquals(r.new_risks, 2);
});

Deno.test("A failing model is retried once per section and leaves the report for review", async () => {
  const { current, prior, financials } = await intel;
  const model = new ScriptedModel(() => null);
  const r = await buildReport({ context: INTEL, current, prior, financials }, model, always);
  assertEquals(model.requests.length, 4);
  assertEquals(r.status, "needs_review");
  assert(r.calls.every((c) => !c.ok));
});
