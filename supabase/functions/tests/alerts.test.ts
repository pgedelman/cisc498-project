import { assert, assertEquals, assertMatch, assertStringIncludes } from "jsr:@std/assert@1";
import {
  type AlertKind,
  type AlertMessage,
  type AlertRecipient,
  type AlertRepository,
  type ClusterCandidate,
  clusterMessage,
  deliver,
  deliverInsiderAlerts,
  earningsResultMessage,
  earningsTomorrowMessage,
  findInsiderBuys,
  isOfficerOrDirector,
  nextSessionDay,
  prettifyOwnerName,
  shortRole,
  watchedBuyMessage,
  whaleMessage,
} from "../_shared/alerts.ts";
import type { ExpoPushMessage, PushResult } from "../_shared/push.ts";
import { parseAnalyzeRequest } from "../analyze-filings/request.ts";

const EMOJI = /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u;

const buy = {
  companyId: "c1",
  ticker: "ACN",
  companyName: "Accenture",
  accessionNumber: "0001-26-000001",
  ownerName: "SWEET JULIE SPELLMAN",
  ownerTitle: "Chief Executive Officer",
  shares: 10_000,
  pricePerShare: 300,
  totalValue: 3_000_000,
  filingDate: "2026-10-28T20:00:00Z",
};

Deno.test("copy: ticker first, number second, reason third, no emoji, no exclamation marks", () => {
  const w = watchedBuyMessage(buy);
  assertEquals(w.title, "ACN  +$3.0M");
  assertEquals(w.body, "CEO Sweet Julie Spellman bought $3.0M of Accenture on the open market.");
  const c = clusterMessage({ company_id: "c1", ticker: "GME", company_name: "GameStop", insiders: 4, total_value: 99_200_000, latest_accession: "a9" });
  assertEquals(c.title, "GME  4 insiders bought");
  assertEquals(c.body, "4 insiders bought $99.2M of GameStop in the last 10 days.");
  const t = earningsTomorrowMessage({ company_id: "c2", ticker: "AAPL", company_name: "Apple", hour: "amc", eps_estimate: 2.02, insider_buys_30d: 3 }, "2026-11-03");
  assertEquals(t.title, "AAPL reports tomorrow");
  assertEquals(t.body, "Apple reports tomorrow after the close, with 3 insider buys in the last 30 days.");
  const quiet = earningsTomorrowMessage({ company_id: "c2", ticker: "AAPL", company_name: "Apple", hour: null, eps_estimate: null, insider_buys_30d: 0 }, "2026-11-03");
  assertEquals(quiet.body, "Apple reports tomorrow.");
  const intc = {
    company_id: "c3", ticker: "INTC", company_name: "Intel", fiscal_year: 2026, fiscal_quarter: 3, report_date: "2026-10-23",
    eps_actual: 0.52, eps_estimate: 0.40, eps_surprise_pct: 0.3,
  };
  const r = earningsResultMessage(intc);
  assertEquals(r.title, "INTC beat by 30%");
  assertEquals(r.body, "Intel reported EPS of $0.52 against $0.40 expected, a beat of 30%.");
  const miss = earningsResultMessage({ ...intc, company_id: "c4", ticker: "GOOGL", company_name: "Alphabet", eps_actual: 2.12, eps_estimate: 3.11, eps_surprise_pct: -0.3183 });
  assertEquals(miss.title, "GOOGL missed by 31.8%");
  const inline = earningsResultMessage({ ...intc, eps_actual: 0.401, eps_surprise_pct: 0.0025 });
  const bare = earningsResultMessage({ ...intc, eps_estimate: null, eps_surprise_pct: null });
  assertEquals(bare.title, "INTC reported");
  assertEquals(bare.body, "Intel reported EPS of $0.52.");
  assertEquals(inline.title, "INTC in line");
  for (const m of [w, c, t, quiet, r, miss, inline, bare]) {
    assert(!EMOJI.test(m.title + m.body), `emoji in ${m.title}`);
    assert(!/!/.test(m.title + m.body), `exclamation in ${m.title}`);
    assertMatch(m.title, /^[A-Z0-9.-]+ /, "ticker first");
  }
});

Deno.test("dedupe keys: a watched buy and a whale for the same filing share one key", () => {
  assertEquals(watchedBuyMessage(buy).dedupeKey, whaleMessage(buy).dedupeKey);
  assertEquals(whaleMessage(buy).data.type, "whale_trade");
  assertEquals(watchedBuyMessage(buy).data.type, "watched_buy");
});

Deno.test("roles and names", () => {
  assertEquals(shortRole("Chief Executive Officer and Director"), "CEO");
  assertEquals(shortRole("EVP, Chief Legal Officer"), "VP");
  assertEquals(shortRole("10% Owner"), "10% owner");
  assertEquals(isOfficerOrDirector("Director"), true);
  assertEquals(isOfficerOrDirector("10% Owner"), false);
  assertEquals(isOfficerOrDirector(null), false);
  assertEquals(prettifyOwnerName("O'BRIEN JAMES JR"), "O'Brien James JR");
  assertEquals(prettifyOwnerName("Already Mixed"), "Already Mixed");
});

Deno.test("findInsiderBuys: open-market, discretionary, officer or director, recent", () => {
  const now = Date.parse("2026-10-29T00:00:00Z");
  const base = {
    company_id: "c1", accession_number: "a", filing_date: "2026-10-28T20:00:00Z", reporting_owner_name: "ANN",
    owner_title: "Director", transaction_code: "P", shares: 100, price_per_share: 10, is_10b5_1: false,
  };
  const rows = [
    base,
    { ...base, accession_number: "planned", is_10b5_1: true },
    { ...base, accession_number: "sale", transaction_code: "S" },
    { ...base, accession_number: "owner", owner_title: "10% Owner" },
    { ...base, accession_number: "old", filing_date: "2026-10-20T20:00:00Z" },
    { ...base, accession_number: "unknown-co", company_id: "zz" },
  ];
  const buys = findInsiderBuys(rows, (id) => (id === "c1" ? { ticker: "T", company_name: "T Co" } : undefined), { nowMs: now, maxAgeMs: 72 * 3600_000 });
  assertEquals(buys.map((b) => b.accessionNumber), ["a"]);
  assertEquals(buys[0].totalValue, 1000);
});

Deno.test("nextSessionDay skips weekends (Eastern time)", () => {
  assertEquals(nextSessionDay(new Date("2026-11-05T22:00:00Z")), "2026-11-06"); // Thu evening → Fri
  assertEquals(nextSessionDay(new Date("2026-11-06T22:00:00Z")), "2026-11-09"); // Fri evening → Mon
  assertEquals(nextSessionDay(new Date("2026-11-08T22:00:00Z")), "2026-11-09"); // Sun evening → Mon
  assertEquals(nextSessionDay(new Date("2026-11-07T03:30:00Z")), "2026-11-09"); // Fri 10:30pm ET → Mon
});

class MemoryAlerts implements AlertRepository {
  claimed: { kind: AlertKind; key: string; users: string[] }[] = [];
  cleared: string[] = [];
  constructor(
    private readonly who: Record<string, AlertRecipient[]>,
    public clusters: ClusterCandidate[] = [],
    private readonly already = new Set<string>(),
  ) {}
  recipients(kind: AlertKind, companyId?: string | null) {
    return Promise.resolve(this.who[`${kind}:${companyId ?? ""}`] ?? this.who[kind] ?? []);
  }
  claim(message: AlertMessage, recipients: AlertRecipient[]) {
    const fresh = recipients.filter((r) => {
      const k = `${r.userId}:${message.dedupeKey}`;
      if (this.already.has(k)) return false;
      this.already.add(k);
      return true;
    });
    this.claimed.push({ kind: message.kind, key: message.dedupeKey, users: fresh.map((r) => r.userId) });
    return Promise.resolve(fresh);
  }
  clearPushTokens(tokens: string[]) {
    this.cleared.push(...tokens);
    return Promise.resolve();
  }
  clusterCandidates() {
    return Promise.resolve(this.clusters);
  }
  earningsTomorrow() {
    return Promise.resolve([]);
  }
  earningsResults() {
    return Promise.resolve([]);
  }
  devicesOf() {
    return Promise.resolve([]);
  }
}

const fakeSend = (log: ExpoPushMessage[], invalid: string[] = []) => (messages: ExpoPushMessage[]): Promise<PushResult> => {
  log.push(...messages);
  const bad = messages.filter((m) => invalid.includes(m.to));
  return Promise.resolve({ sent: messages.length - bad.length, failed: bad.length, invalidTokens: bad.map((m) => m.to) });
};

Deno.test("deliver: only claimed devices are messaged, dead tokens are cleared", async () => {
  const u1 = { userId: "u1", token: "t1" };
  const u2 = { userId: "u2", token: "t2" };
  const repo = new MemoryAlerts({ "watched_buy:c1": [u1, u2] }, [], new Set(["u2:accession:0001-26-000001"]));
  const sent: ExpoPushMessage[] = [];
  const report = await deliver([watchedBuyMessage(buy)], { repo, send: fakeSend(sent, ["t1"]) });
  assertEquals(sent.map((m) => m.to), ["t1"]);
  assertEquals(report, { messages: 1, claimed: 1, sent: 0, failed: 1, invalidTokensRemoved: 1 });
  assertEquals(repo.cleared, ["t1"]);
  assertEquals(sent[0].data, { type: "watched_buy", companyId: "c1", ticker: "ACN", accessionNumber: "0001-26-000001" });
});

Deno.test("deliverInsiderAlerts: cluster first, then watched buys, then whales; no double sends", async () => {
  const watcher = { userId: "w", token: "tw" };     // watches ACN, also wants whales and clusters
  const whaleFan = { userId: "f", token: "tf" };    // market-wide whales only
  const clusterFan = { userId: "k", token: "tk" };  // clusters only
  const repo = new MemoryAlerts({
    "cluster_buy:c1": [watcher, clusterFan],
    "watched_buy:c1": [watcher],
    whale: [watcher, whaleFan],
  }, [{ company_id: "c1", ticker: "ACN", company_name: "Accenture", insiders: 3, total_value: 5e6, latest_accession: buy.accessionNumber }]);
  const small = { ...buy, accessionNumber: "0001-26-000002", ownerName: "PRICE PAULA", ownerTitle: "Director", shares: 100, pricePerShare: 200, totalValue: 20_000 };
  const sent: ExpoPushMessage[] = [];
  const result = await deliverInsiderAlerts([small, buy], { repo, send: fakeSend(sent) }, { whaleMinValueUsd: 1_000_000 });

  // The watcher got the cluster alert and nothing else for ACN this run.
  const toWatcher = sent.filter((m) => m.to === "tw");
  assertEquals(toWatcher.length, 1);
  assertStringIncludes(toWatcher[0].title, "3 insiders bought");
  // The cluster-only user got the cluster alert.
  assertEquals(sent.filter((m) => m.to === "tk").length, 1);
  // The whale fan got the $3.0M CEO buy and not the $20K director buy.
  const toFan = sent.filter((m) => m.to === "tf");
  assertEquals(toFan.map((m) => m.title), ["ACN  +$3.0M"]);
  assertEquals(toFan[0].data?.type, "whale_trade");
  assertEquals(result.clusters.sent, 2);
  assertEquals(result.watched.sent, 0);
  assertEquals(result.whales.sent, 1);
});

Deno.test("deliverInsiderAlerts: a watcher gets the watched copy, not a second whale push", async () => {
  const watcher = { userId: "w", token: "tw" };
  const repo = new MemoryAlerts({ "watched_buy:c1": [watcher], whale: [watcher] });
  const sent: ExpoPushMessage[] = [];
  await deliverInsiderAlerts([buy], { repo, send: fakeSend(sent) }, { whaleMinValueUsd: 1_000_000 });
  assertEquals(sent.length, 1);
  assertEquals(sent[0].data?.type, "watched_buy");
});

Deno.test("request: earnings-tomorrow is scheduler-only, test-alert is open to users", () => {
  assertEquals(parseAnalyzeRequest({ mode: "test-alert" }, "user").mode, "test-alert");
  assertEquals(parseAnalyzeRequest({ mode: "earnings-tomorrow" }, "service").mode, "earnings-tomorrow");
  let threw = false;
  try {
    parseAnalyzeRequest({ mode: "earnings-tomorrow" }, "user");
  } catch {
    threw = true;
  }
  assert(threw, "users may not run the evening job");
});
