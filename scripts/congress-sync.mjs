#!/usr/bin/env node
/**
 * Congress trades sync: reads the House's Periodic Transaction Reports and
 * sends the rows to the backend.
 *
 *   node scripts/congress-sync.mjs --dry-run --out trades.json   read only; nothing is sent
 *   node scripts/congress-sync.mjs                               send new reports to sync-congress
 *
 * Options
 *   --year 2026        the index year (default: the current year)
 *   --dry-run          download and read, send nothing
 *   --out <file>       also write what was read as JSON
 *   --cache <dir>      keep downloads here (default: a temp folder); a cached PDF is not fetched again
 *   --limit <n>        read at most n reports this run (newest first)
 *   --delay <ms>       pause between downloads (default 1500)
 *   --retry-unparsed   read again reports stored as unparsed or by an older parser
 *
 * Environment (not needed with --dry-run)
 *   SUPABASE_URL   https://<project-ref>.supabase.co
 *   INGEST_SECRET  the same value as the Edge Functions' INGEST_SECRET
 *
 * Needs Node 22.18+ (it imports the TypeScript parser directly) and
 * poppler's `pdftotext` and `unzip` on the PATH. The Clerk's server is asked
 * for one file at a time with a pause in between.
 */

import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {
  CONGRESS_PARSER_VERSION,
  filingRecord,
  housePtrUrl,
  matchMember,
  memberRecord,
  parseHouseIndex,
  parseHouseMembers,
  parsePtrText,
  periodicReports,
} from "../src/lib/congressParse.ts";

const USER_AGENT = process.env.CONGRESS_USER_AGENT || "Mozilla/5.0 (compatible; congress-disclosure-reader/1.0)";
const INDEX_URL = (year) => `https://disclosures-clerk.house.gov/public_disc/financial-pdfs/${year}FD.zip`;
const MEMBERS_URL = "https://clerk.house.gov/xml/lists/MemberData.xml";
const BATCH_FILINGS = 20;
const BATCH_TRANSACTIONS = 1500;

function options(argv) {
  const o = { year: new Date().getUTCFullYear(), dryRun: false, out: null, cache: null, limit: Infinity, delay: 1500, retryUnparsed: false };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--year") o.year = Number(argv[++i]);
    else if (a === "--dry-run") o.dryRun = true;
    else if (a === "--out") o.out = argv[++i];
    else if (a === "--cache") o.cache = argv[++i];
    else if (a === "--limit") o.limit = Number(argv[++i]);
    else if (a === "--delay") o.delay = Number(argv[++i]);
    else if (a === "--retry-unparsed") o.retryUnparsed = true;
    else throw new Error(`Unknown option ${a}`);
  }
  if (!Number.isInteger(o.year) || o.year < 2012) throw new Error("--year must be a year");
  return o;
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function download(url, file, { fresh = false } = {}) {
  if (!fresh && fs.existsSync(file) && fs.statSync(file).size > 0) return false;
  const res = await fetch(url, { headers: { "User-Agent": USER_AGENT } });
  if (!res.ok) throw new Error(`GET ${url} answered ${res.status}`);
  fs.writeFileSync(file, Buffer.from(await res.arrayBuffer()));
  return true;
}

async function callFunction(body) {
  const base = process.env.SUPABASE_URL?.replace(/\/+$/, "");
  const secret = process.env.INGEST_SECRET;
  if (!base || !secret) throw new Error("SUPABASE_URL and INGEST_SECRET must be set (or use --dry-run)");
  const res = await fetch(`${base}/functions/v1/sync-congress`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-ingest-secret": secret },
    body: JSON.stringify(body),
  });
  const text = await res.text();
  let data = null;
  try {
    data = JSON.parse(text);
  } catch {
    // not JSON: reported below
  }
  if (!res.ok || !data?.success) throw new Error(`sync-congress answered ${res.status}: ${data?.error ?? text.slice(0, 300)}`);
  return data;
}

async function main() {
  const o = options(process.argv.slice(2));
  const cache = o.cache ? path.resolve(o.cache) : fs.mkdtempSync(path.join(os.tmpdir(), "congress-"));
  for (const dir of ["", "pdf", "txt"]) fs.mkdirSync(path.join(cache, dir), { recursive: true });

  // 1. The year's index and the Clerk's member list (always fetched fresh: both change).
  const zip = path.join(cache, `${o.year}FD.zip`);
  await download(INDEX_URL(o.year), zip, { fresh: true });
  const index = parseHouseIndex(execFileSync("unzip", ["-p", zip, `${o.year}FD.txt`], { maxBuffer: 64 * 1024 * 1024 }).toString("utf8"));
  const reports = periodicReports(index);
  const membersFile = path.join(cache, "MemberData.xml");
  await download(MEMBERS_URL, membersFile, { fresh: true });
  const members = parseHouseMembers(fs.readFileSync(membersFile, "utf8"));
  console.log(`[congress] ${o.year}: ${index.length} filings in the index, ${reports.length} periodic transaction reports, ${members.length} sitting members`);
  if (reports.length === 0) throw new Error("The index lists no periodic transaction reports: its format may have changed");

  // 2. What the backend already holds.
  let todo = reports;
  if (!o.dryRun) {
    const known = await callFunction({ mode: "known", chamber: "house", year: o.year });
    // Done: read by this parser version (or a newer one). A report an older parser stored is read again.
    // With --retry-unparsed, reports that could not be read are fetched again too.
    const done = new Set(
      known.filings
        .filter((f) => f.parser_version >= CONGRESS_PARSER_VERSION && (!o.retryUnparsed || f.status === "parsed"))
        .map((f) => f.doc_id),
    );
    todo = reports.filter((r) => !done.has(r.docId));
    console.log(`[congress] ${known.filings.length} already stored, ${todo.length} to read`);
  }
  todo = todo.slice(0, o.limit);

  // 3. Download and read each report.
  const stats = { tried: 0, parsed: 0, unparsed: {}, transactions: 0, withTicker: 0, stocks: 0, skipped: 0 };
  const memberRecords = new Map();
  const filings = [];
  for (const entry of todo) {
    const pdf = path.join(cache, "pdf", `${entry.docId}.pdf`);
    const txt = path.join(cache, "txt", `${entry.docId}.txt`);
    try {
      if (await download(housePtrUrl(entry.year, entry.docId), pdf)) await sleep(o.delay);
      execFileSync("pdftotext", ["-layout", pdf, txt]);
    } catch (err) {
      // A report that cannot be fetched now is tried again next run; nothing is stored for it.
      console.warn(`[congress] ${entry.docId}: ${err.message}`);
      stats.skipped++;
      continue;
    }
    const parsed = parsePtrText(fs.readFileSync(txt, "utf8"));
    const record = filingRecord(entry, parsed);
    if (!record) {
      console.warn(`[congress] ${entry.docId}: no filing date in the index`);
      stats.skipped++;
      continue;
    }
    stats.tried++;
    if (parsed.failure) {
      stats.unparsed[parsed.failure] = (stats.unparsed[parsed.failure] ?? 0) + 1;
      if (parsed.failure !== "scanned") console.warn(`[congress] ${entry.docId} unparsed (${parsed.failure}): ${parsed.failureDetail}`);
    } else {
      stats.parsed++;
      stats.transactions += record.transactions.length;
      stats.withTicker += record.transactions.filter((t) => t.ticker).length;
      stats.stocks += record.transactions.filter((t) => t.asset_class === "stock").length;
    }
    const member = memberRecord(entry, matchMember(entry, members));
    memberRecords.set(member.member_key, member);
    filings.push(record);
  }
  console.log(`[congress] read ${stats.tried}: ${stats.parsed} parsed, unparsed ${JSON.stringify(stats.unparsed)}, ${stats.transactions} transactions (${stats.stocks} stocks, ${stats.withTicker} with a ticker), ${stats.skipped} skipped`);

  if (o.out) {
    fs.writeFileSync(o.out, JSON.stringify({ generated_at: new Date().toISOString(), year: o.year, parser_version: CONGRESS_PARSER_VERSION, stats, members: [...memberRecords.values()], filings }, null, 1));
    console.log(`[congress] wrote ${o.out}`);
  }
  if (o.dryRun) return;

  // 4. Send in batches the Edge Function accepts.
  let batch = [];
  let rows = 0;
  const totals = { filings: 0, transactions: 0, linked: 0 };
  const flush = async () => {
    if (batch.length === 0) return;
    const keys = new Set(batch.map((f) => f.member_key));
    const result = await callFunction({ mode: "ingest", members: [...memberRecords.values()].filter((m) => keys.has(m.member_key)), filings: batch });
    totals.filings += result.filings ?? 0;
    totals.transactions += result.transactions ?? 0;
    totals.linked += result.linked ?? 0;
    batch = [];
    rows = 0;
  };
  for (const f of filings) {
    if (batch.length >= BATCH_FILINGS || rows + f.transactions.length > BATCH_TRANSACTIONS) await flush();
    batch.push(f);
    rows += f.transactions.length;
  }
  await flush();
  console.log(`[congress] stored ${totals.filings} filings, ${totals.transactions} transactions, ${totals.linked} linked to companies`);
}

main().catch((err) => {
  console.error(`[congress] failed: ${err.message}`);
  process.exit(1);
});
