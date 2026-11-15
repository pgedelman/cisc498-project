#!/usr/bin/env node
/**
 * Funds loader: reads the listed firms' Form 13F reports from EDGAR and writes
 * what the backend stores, as files. Nothing is sent anywhere: the batches are
 * loaded afterwards (see the end of this comment), and the daily sync-funds
 * Edge Function keeps the data current from then on.
 *
 *   SEC_USER_AGENT="<the value the Edge Functions use>" \
 *     node scripts/funds-load.mjs --out /path/to/funds
 *
 * Options
 *   --out <dir>        where the batches and funds-demo.json go (required)
 *   --quarters <n>     quarters to load, newest first (default 8; one more is
 *                      read so the oldest has something to compare with)
 *   --cache <dir>      keep downloads here (default: <out>/cache); a cached
 *                      file is not fetched again
 *   --only a,b         only these slugs (for a quick look at one firm)
 *   --offline          never touch the network: read the cache only
 *   --seed <file>      a JSON list of firms instead of the built-in one (tests)
 *   --today YYYY-MM-DD pretend it is this day (tests)
 *
 * Environment
 *   SEC_USER_AGENT     required unless --offline. The SEC refuses automated
 *                      requests that do not name who is asking: use the same
 *                      value as the Edge Functions' secret.
 *   OPENFIGI_API_KEY   optional: lifts OpenFIGI's limit from 10 to 100 CUSIPs
 *                      a request (it works without a key, more slowly)
 *
 * Output (in --out)
 *   batch-000-funds.json            the list of firms
 *   batch-001-securities.json ...   CUSIP to ticker, type and sector
 *   batch-0NN-quarters.json ...     quarters with their filings and holdings
 *   batch-999-selection.json        which firms the rule keeps
 *   funds-demo.json                 the same data as the five tables' rows,
 *                                   followed firms only (for the screenshot rig)
 *   report.txt                      what was read, and the checks
 *
 * Loading the batches, in file-name order, either way:
 *   * through the Edge Function:
 *       for f in batch-*.json; do
 *         curl -sS -X POST "$SUPABASE_URL/functions/v1/sync-funds" \
 *           -H "x-ingest-secret: $INGEST_SECRET" -H "Content-Type: application/json" \
 *           --data-binary @<(jq '. + {mode:"ingest"}' "$f"); done
 *   * or straight to the database (service role):
 *       select public.ingest_fund_filings('<contents of the file>'::jsonb);
 *
 * Needs Node 22.18+ (it imports the TypeScript parser directly).
 */

import fs from "node:fs";
import path from "node:path";
import { FUND_SEED } from "../supabase/functions/_shared/fundSeed.ts";
import { buildPayloads, listFundFilings, mapSecurities, readQuarters } from "../supabase/functions/_shared/fundSync.ts";
import {
  FORM13F_PARSER_VERSION,
  SELECTION_RULE,
  quarterLabel,
  recentPeriods,
  sectorBreakdown,
  selectFunds,
  tickerForm,
} from "../supabase/functions/_shared/form13f.ts";

const SEC_DELAY_MS = 220;
const BATCH_QUARTERS = 20;
const BATCH_HOLDINGS = 8000;
const BATCH_SECURITIES = 4000;

function options(argv) {
  const o = { out: null, quarters: 8, cache: null, only: null, offline: false, seed: null, today: new Date().toISOString().slice(0, 10) };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--out") o.out = argv[++i];
    else if (a === "--quarters") o.quarters = Number(argv[++i]);
    else if (a === "--cache") o.cache = argv[++i];
    else if (a === "--only") o.only = argv[++i].split(",").map((s) => s.trim()).filter(Boolean);
    else if (a === "--offline") o.offline = true;
    else if (a === "--seed") o.seed = argv[++i];
    else if (a === "--today") o.today = argv[++i];
    else throw new Error(`Unknown option ${a}`);
  }
  if (!o.out) throw new Error("--out <dir> is required");
  if (!Number.isInteger(o.quarters) || o.quarters < 1 || o.quarters > 16) throw new Error("--quarters must be 1 to 16");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(o.today)) throw new Error("--today must be YYYY-MM-DD");
  return o;
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const readJson = (file, fallback) => (fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, "utf8")) : fallback);

/** EDGAR, one request at a time with a pause, every answer kept in the cache. */
function edgarClient({ cache, offline, userAgent, log }) {
  let last = 0;
  const get = async (url, file, { missingOk = false } = {}) => {
    if (fs.existsSync(file) && fs.statSync(file).size > 0) return fs.readFileSync(file, "utf8");
    if (offline) {
      if (missingOk) return null;
      throw new Error(`not in the cache (offline): ${path.basename(file)}`);
    }
    for (let attempt = 0; ; attempt++) {
      const wait = last + SEC_DELAY_MS - Date.now();
      if (wait > 0) await sleep(wait);
      const res = await fetch(url, { headers: { "User-Agent": userAgent, Accept: "application/json,text/plain,*/*" } });
      last = Date.now();
      if (res.ok) {
        const text = await res.text();
        fs.mkdirSync(path.dirname(file), { recursive: true });
        fs.writeFileSync(file, text);
        return text;
      }
      const body = await res.text();
      if (res.status === 404 && missingOk) return null;
      if (res.status === 403 && /Undeclared Automated Tool/i.test(body)) {
        throw new Error(`${new URL(url).host} refused the request as an undeclared automated tool: SEC_USER_AGENT must name who is asking, with a contact address`);
      }
      if ([403, 429, 500, 502, 503, 504].includes(res.status) && attempt < 3) {
        log(`[sec] HTTP ${res.status}; waiting ${2 ** attempt}s`);
        await sleep(1000 * 2 ** attempt);
        continue;
      }
      throw new Error(`GET ${url} answered ${res.status}`);
    }
  };
  const pad = (cik) => String(cik).replace(/\D/g, "").padStart(10, "0");
  let tickers = null;
  return {
    async getSubmissions(cik) {
      return JSON.parse(await get(`https://data.sec.gov/submissions/CIK${pad(cik)}.json`, path.join(cache, "submissions", `CIK${pad(cik)}.json`)));
    },
    getFullSubmission({ accession, cik }) {
      const url = `https://www.sec.gov/Archives/edgar/data/${Number(cik)}/${accession.replace(/-/g, "")}/${accession}.txt`;
      return get(url, path.join(cache, "filings", `${accession}.txt`), { missingOk: true });
    },
    async getTickerMap() {
      if (tickers) return tickers;
      const raw = JSON.parse(await get("https://www.sec.gov/files/company_tickers.json", path.join(cache, "company_tickers.json")));
      tickers = new Map();
      for (const row of Object.values(raw)) {
        const ticker = tickerForm(row.ticker);
        if (ticker && !tickers.has(ticker)) tickers.set(ticker, { cik: pad(row.cik_str), ticker, title: row.title });
      }
      return tickers;
    },
  };
}

/** Deterministic ids for the demo tables, so the rig's links stay the same between runs. */
const demoId = (text) => {
  let h1 = 0x811c9dc5;
  let h2 = 0x01000193;
  for (let i = 0; i < text.length; i++) {
    h1 = Math.imul(h1 ^ text.charCodeAt(i), 0x01000193) >>> 0;
    h2 = Math.imul(h2 + text.charCodeAt(i), 0x85ebca6b) >>> 0;
  }
  const hex = (h1.toString(16).padStart(8, "0") + h2.toString(16).padStart(8, "0")).repeat(2);
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-4${hex.slice(13, 16)}-a${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
};

async function main() {
  const o = options(process.argv.slice(2));
  const out = path.resolve(o.out);
  const cache = path.resolve(o.cache ?? path.join(out, "cache"));
  fs.mkdirSync(out, { recursive: true });
  fs.mkdirSync(cache, { recursive: true });
  const userAgent = process.env.SEC_USER_AGENT?.trim();
  if (!o.offline && !userAgent) throw new Error("SEC_USER_AGENT must be set (the SEC refuses requests that do not say who is asking), or use --offline");
  const lines = [];
  const say = (line = "") => {
    console.log(line);
    lines.push(line);
  };
  const edgar = edgarClient({ cache, offline: o.offline, userAgent, log: (m) => console.warn(m) });

  const seeds = (o.seed ? JSON.parse(fs.readFileSync(o.seed, "utf8")) : FUND_SEED).filter((s) => !o.only || o.only.includes(s.slug));
  const periods = recentPeriods(o.today, o.quarters + 1);
  say(`Funds loader, ${o.today}. Parser version ${FORM13F_PARSER_VERSION}. ${seeds.length} firms, quarters ${quarterLabel(periods[periods.length - 1])} to ${quarterLabel(periods[0])}.`);

  // 1. Every firm's reports.
  const payloads = new Map(); // cik -> QuarterPayload[], oldest first
  const problems = [];
  for (const seed of seeds) {
    try {
      const refs = await listFundFilings(edgar, seed, periods);
      const { quarters, unread } = await readQuarters(edgar, refs, (m) => problems.push(m));
      for (const u of unread) problems.push(`${seed.name}: ${u.accession} (${u.form}, ${u.period}) could not be read`);
      const built = buildPayloads(seed, quarters);
      payloads.set(seed.cik, built);
      const latest = built[built.length - 1];
      console.log(`  ${seed.name}: ${built.length} quarters${latest ? `, latest ${latest.period} filed ${latest.filed_date}` : ""}`);
    } catch (err) {
      problems.push(`${seed.name}: ${err.message}`);
      payloads.set(seed.cik, []);
      if (/undeclared automated tool/i.test(err.message)) throw err;
    }
  }

  // 2. The rule.
  const exceptions = new Set(seeds.filter((s) => s.exception).map((s) => s.cik));
  const selection = selectFunds(
    seeds.map((s) => {
      const latest = (payloads.get(s.cik) ?? []).at(-1);
      return {
        cik: s.cik, name: s.name, exception: exceptions.has(s.cik),
        totalValue: latest?.total_value ?? null, positions: latest?.positions ?? null, top10: latest?.top10_pct ?? null, retained: latest?.retained_pct ?? null,
      };
    }),
  );
  const verdict = new Map(selection.map((s) => [s.cik, s]));
  const tracked = seeds.filter((s) => verdict.get(s.cik)?.tracked);

  // 3. Tickers and sectors for every CUSIP seen.
  const seen = new Map();
  for (const list of payloads.values()) for (const q of list) for (const h of q.holdings) if (!seen.has(h.cusip)) seen.set(h.cusip, { cusip: h.cusip, name: h.issuer_name });
  const figiCacheFile = path.join(cache, "figi.json");
  const sicCacheFile = path.join(cache, "sic.json");
  const figiCache = readJson(figiCacheFile, {});
  const sicCache = readJson(sicCacheFile, {});
  const figiKey = process.env.OPENFIGI_API_KEY?.trim();
  const securities = await mapSecurities([...seen.values()], {
    figi: async (jobs) => {
      const need = jobs.filter((j) => !(j.idValue in figiCache));
      if (need.length > 0) {
        if (o.offline) throw new Error("OpenFIGI answers not in the cache (offline)");
        const res = await fetch("https://api.openfigi.com/v3/mapping", {
          method: "POST",
          headers: { "Content-Type": "application/json", ...(figiKey ? { "X-OPENFIGI-APIKEY": figiKey } : {}) },
          body: JSON.stringify(need.map((j) => ({ ...j, exchCode: "US" }))),
        });
        if (res.status === 429) {
          await sleep(15_000);
          throw new Error("OpenFIGI's rate limit was reached; run again to carry on from the cache");
        }
        if (!res.ok) throw new Error(`OpenFIGI answered ${res.status}`);
        const answers = await res.json();
        need.forEach((j, i) => (figiCache[j.idValue] = answers[i] ?? { warning: "no answer" }));
        fs.writeFileSync(figiCacheFile, JSON.stringify(figiCache));
        await sleep(figiKey ? 300 : 2500);
      }
      return jobs.map((j) => figiCache[j.idValue]);
    },
    tickers: () => edgar.getTickerMap(),
    sic: async (cik) => {
      const subs = await edgar.getSubmissions(cik);
      return subs.sic || null;
    },
    knownSic: new Map(Object.entries(sicCache)),
    figiBatch: figiKey ? 100 : 10,
    log: (m) => problems.push(m),
  });
  for (const s of securities) if (s.issuer_cik && s.sic) sicCache[s.issuer_cik] = s.sic;
  fs.writeFileSync(sicCacheFile, JSON.stringify(sicCache));
  const security = new Map(securities.map((s) => [s.cusip, s]));

  // 4. The batches.
  for (const f of fs.readdirSync(out)) if (/^batch-\d+.*\.json$/.test(f)) fs.rmSync(path.join(out, f));
  let n = 0;
  const write = (name, payload) => {
    const file = `batch-${String(n++).padStart(3, "0")}-${name}.json`;
    fs.writeFileSync(path.join(out, file), JSON.stringify(payload));
    return file;
  };
  const files = [];
  const seedRow = (s) => ({ cik: s.cik, slug: s.slug, name: s.name, manager: s.manager, descriptor: s.descriptor, website: s.website, logo_url: s.logoUrl, kind: s.exception ? "exception" : "rule", note: s.exception?.note ?? null });
  files.push(write("funds", { funds: seeds.map(seedRow) }));
  for (let i = 0; i < securities.length; i += BATCH_SECURITIES) files.push(write("securities", { securities: securities.slice(i, i + BATCH_SECURITIES) }));
  let batch = [];
  let rows = 0;
  const flush = () => {
    if (batch.length) files.push(write("quarters", { quarters: batch }));
    batch = [];
    rows = 0;
  };
  // Oldest quarters first, so each is stored after the one it is compared with.
  const all = [...payloads.values()].flat().sort((a, b) => a.period.localeCompare(b.period) || a.cik.localeCompare(b.cik));
  for (const q of all) {
    if (batch.length >= BATCH_QUARTERS || rows + q.holdings.length > BATCH_HOLDINGS) flush();
    batch.push(q);
    rows += q.holdings.length;
  }
  flush();
  n = 999;
  files.push(write("selection", { selection: selection.map((s) => ({ cik: s.cik, tracked: s.tracked, rank: s.rank, reason: s.reason })) }));

  // 5. The demo file: the five tables' rows for the followed firms, as the app reads them.
  const generatedAt = new Date().toISOString();
  const tables = { funds: [], fund_quarters: [], fund_filings: [], securities: [], fund_holdings: [] };
  const usedCusips = new Set();
  let holdingId = 1;
  for (const s of tracked) {
    const list = payloads.get(s.cik) ?? [];
    const latest = list.at(-1);
    const fundId = demoId(`fund:${s.cik}`);
    const v = verdict.get(s.cik);
    tables.funds.push({
      id: fundId, ...seedRow(s), tracked: true, selection_rank: v.rank, selection_note: v.reason,
      latest_period: latest?.period ?? null, latest_filed: latest?.filed_date ?? null, total_value: latest?.total_value ?? null,
      positions: latest?.positions ?? null, top10_pct: latest?.top10_pct ?? null, headline: latest?.headline ?? null,
      top_holdings: (latest?.holdings ?? []).filter((h) => h.kind === "long").slice(0, 3).map((h) => ({
        cusip: h.cusip, ticker: security.get(h.cusip)?.ticker ?? null, name: h.issuer_name, weight: h.weight, value: h.value, company_id: null, logo_url: null,
      })),
      checked_at: generatedAt, created_at: generatedAt, updated_at: generatedAt,
    });
    for (const q of list) {
      const { filings, holdings, cik: _cik, ...figures } = q;
      tables.fund_quarters.push({ fund_id: fundId, ...figures, updated_at: generatedAt });
      for (const f of filings) tables.fund_filings.push({ id: demoId(`filing:${f.accession}`), fund_id: fundId, period: q.period, ...f, created_at: generatedAt, updated_at: generatedAt });
      for (const h of holdings) {
        usedCusips.add(h.cusip);
        tables.fund_holdings.push({ id: holdingId++, fund_id: fundId, period: q.period, ...h });
      }
    }
  }
  for (const s of securities) {
    if (!usedCusips.has(s.cusip)) continue;
    const { checked, ...row } = s;
    tables.securities.push({ ...row, company_id: null, checked_at: checked ? generatedAt : null, created_at: generatedAt, updated_at: generatedAt });
  }
  fs.writeFileSync(
    path.join(out, "funds-demo.json"),
    JSON.stringify({ generated_at: generatedAt, today: o.today, parser_version: FORM13F_PARSER_VERSION, rule: SELECTION_RULE, selection: selection.map((s) => ({ ...s, name: seeds.find((x) => x.cik === s.cik)?.name })), tables }),
  );

  // 6. The report.
  const money = (v) => (v >= 1e9 ? `$${(v / 1e9).toFixed(2)}B` : `$${(v / 1e6).toFixed(1)}M`);
  const pct = (v) => (v === null || v === undefined ? "n/a" : `${(v * 100).toFixed(1)}%`);
  say();
  say(`Rule: fewer than ${SELECTION_RULE.maxPositions} positions, top ten at least ${SELECTION_RULE.minTop10 * 100}% of value, at least ${SELECTION_RULE.minRetained * 100}% of last quarter's positions kept; the ${SELECTION_RULE.take} largest that pass, plus the named exceptions.`);
  say();
  say("FOLLOWED");
  const byValue = (a, b) => ((payloads.get(b.cik) ?? []).at(-1)?.total_value ?? 0) - ((payloads.get(a.cik) ?? []).at(-1)?.total_value ?? 0);
  for (const s of [...tracked].sort(byValue)) {
    const q = (payloads.get(s.cik) ?? []).at(-1);
    const v = verdict.get(s.cik);
    say(`  ${(v.rank ? `#${v.rank}` : "exc").padEnd(4)} ${s.name.padEnd(34)} ${money(q.total_value).padStart(10)}  ${String(q.positions).padStart(4)} positions  top10 ${pct(q.top10_pct).padStart(6)}  kept ${pct(q.retained_pct).padStart(6)}  as of ${q.period}, filed ${q.filed_date}  (${(payloads.get(s.cik) ?? []).length} quarters)${q.options_count ? `  +${q.options_count} option lines` : ""}`);
  }
  say();
  say("NOT FOLLOWED");
  for (const s of seeds.filter((x) => !verdict.get(x.cik)?.tracked).sort(byValue)) {
    const q = (payloads.get(s.cik) ?? []).at(-1);
    const v = verdict.get(s.cik);
    say(`  ${s.name.padEnd(34)} ${q ? `${money(q.total_value).padStart(10)}  ${String(q.positions).padStart(4)} positions  top10 ${pct(q.top10_pct).padStart(6)}  kept ${pct(q.retained_pct).padStart(6)}` : "".padStart(10)}  ${v.reason ?? `passes, but ${SELECTION_RULE.take} larger firms do too`}`);
  }

  // Checks: each filing's rows against its own summary page.
  say();
  say("CHECKS");
  const filings = all.flatMap((q) => q.filings.map((f) => ({ ...f, cik: q.cik, period: q.period })));
  const mismatched = filings.filter((f) => f.totals_match === false);
  const assumed = filings.filter((f) => f.thousands_assumed);
  say(`  ${filings.length} filings read; table total equals the summary page's in ${filings.filter((f) => f.totals_match).length}, differs in ${mismatched.length}, not stated in ${filings.filter((f) => f.totals_match === null).length}.`);
  for (const f of mismatched) say(`    differs: ${seeds.find((s) => s.cik === f.cik)?.name} ${f.period} ${f.accession}`);
  if (assumed.length) say(`  ${assumed.length} filing(s) wrote values in thousands after the 2023 change; multiplied by 1,000: ${assumed.map((f) => f.accession).join(", ")}`);

  // Coverage of tickers and sectors, by value, in the followed firms' latest quarters.
  let total = 0;
  let withTicker = 0;
  let withSector = 0;
  for (const s of tracked) {
    const q = (payloads.get(s.cik) ?? []).at(-1);
    for (const h of q?.holdings ?? []) {
      if (h.kind !== "long") continue;
      total += h.value;
      if (security.get(h.cusip)?.ticker) withTicker += h.value;
      if (security.get(h.cusip)?.sector) withSector += h.value;
    }
  }
  const mappedCount = securities.filter((s) => s.ticker).length;
  const sectorCount = securities.filter((s) => s.sector).length;
  say(`  ${securities.length} CUSIPs: ${mappedCount} with a ticker (${securities.filter((s) => s.mapped_by === "sec-name").length} by name), ${sectorCount} with a sector.`);
  say(`  Followed firms' latest quarters, by reported value: ${pct(total ? withTicker / total : null)} has a ticker, ${pct(total ? withSector / total : null)} has a sector.`);

  // The first firm in the list, in full, to compare with the filing itself.
  const first = tracked.find((s) => s.slug === "berkshire-hathaway") ?? tracked[0];
  if (first) {
    const q = (payloads.get(first.cik) ?? []).at(-1);
    const main = q.filings.filter((f) => f.in_effect);
    say();
    say(`SPOT CHECK: ${first.name}, ${quarterLabel(q.period)} (as of ${q.period}, filed ${q.filed_date})`);
    say(`  ${main.map((f) => `${f.form} ${f.accession}: ${f.row_count} rows, summary page says ${f.entry_total_filed ?? "?"} entries and a total of ${f.value_total_filed?.toLocaleString("en-US") ?? "?"}`).join("; ")}`);
    say(`  Long positions: ${q.positions}, reported value ${Math.round(q.total_value).toLocaleString("en-US")} dollars. Options (not in the total): ${q.options_count} lines.`);
    for (const h of q.holdings.filter((x) => x.kind === "long").slice(0, 12)) {
      say(`    ${(security.get(h.cusip)?.ticker ?? "").padEnd(7)} ${h.issuer_name.padEnd(30).slice(0, 30)} ${h.cusip}  ${Math.round(h.shares).toLocaleString("en-US").padStart(15)} sh  ${Math.round(h.value).toLocaleString("en-US").padStart(18)}  ${pct(h.weight).padStart(6)}  (${h.source_rows} rows)`);
    }
    say(`  Sectors: ${sectorBreakdown(q.holdings.map((h) => ({ kind: h.kind, value: h.value, sector: security.get(h.cusip)?.sector }))).map((x) => `${x.sector} ${pct(x.weight)}`).join(", ")}`);
    say(`  ${first.website ?? ""}  source: ${main[0]?.source_url ?? ""}`);
  }
  if (problems.length) {
    say();
    say("PROBLEMS");
    for (const p of [...new Set(problems)]) say(`  ${p}`);
  }
  say();
  say(`Wrote ${files.length} batch files (${files[0]} ... ${files.at(-1)}) and funds-demo.json to ${out}`);
  fs.writeFileSync(path.join(out, "report.txt"), `${lines.join("\n")}\n`);
}

main().catch((err) => {
  console.error(`[funds] failed: ${err.message}`);
  process.exit(1);
});
