#!/usr/bin/env node
/**
 * Flags the companies the app shows: S&P 500, S&P MidCap 400, S&P SmallCap 600,
 * Nasdaq-100 and Dow 30 members, read from Wikipedia's constituent tables (the
 * Nasdaq-100 from Nasdaq's own list) and matched to SEC CIKs. Companies not in
 * the database yet are created.
 *
 *   SUPABASE_URL=https://<ref>.supabase.co SUPABASE_SERVICE_ROLE_KEY=<secret key> \
 *   SEC_USER_AGENT="InsiderPulse Senior Design you@example.com" node scripts/update-index-members.mjs
 *
 *   --dry-run   print the counts and unmatched tickers without writing
 *
 * Run again when the index lists change (S&P rebalances quarterly).
 */

const INDEXES = [
  { code: "SP500", page: "List_of_S%26P_500_companies", min: 490 },
  { code: "SP400", page: "List_of_S%26P_400_companies", min: 390 },
  { code: "SP600", page: "List_of_S%26P_600_companies", min: 590 },
  { code: "NDX", nasdaq: "nasdaq100", min: 98 },
  // Every Dow stock is also in the S&P 500, so the tag is informational; skipped if the page changes.
  { code: "DJIA", page: "Dow_Jones_Industrial_Average", min: 30, optional: true },
];

const dryRun = process.argv.includes("--dry-run");
const userAgent = process.env.SEC_USER_AGENT ?? "InsiderPulse Senior Design cadenkeen@gmail.com";

const text = (html) =>
  html
    .replace(/<sup[\s\S]*?<\/sup>/gi, "")
    .replace(/<[^>]+>/g, "")
    .replace(/&amp;/g, "&")
    .replace(/&#160;|&nbsp;/g, " ")
    .replace(/&#\d+;/g, "")
    .trim();

/** Tickers from the page's table that has a "Symbol" or "Ticker" column (the one with the most rows). */
export function tickersFromPage(html) {
  let best = [];
  for (const table of html.match(/<table[^>]*class="[^"]*wikitable[\s\S]*?<\/table>/gi) ?? []) {
    const rows = table.match(/<tr[\s\S]*?<\/tr>/gi) ?? [];
    if (rows.length < 2) continue;
    const header = (rows[0].match(/<t[hd][\s\S]*?<\/t[hd]>/gi) ?? []).map(text);
    const col = header.findIndex((h) => /^(symbol|ticker|ticker symbol)$/i.test(h));
    if (col < 0) continue;
    const tickers = rows.slice(1).flatMap((row) => {
      const cells = (row.match(/<t[hd][\s\S]*?<\/t[hd]>/gi) ?? []).map(text);
      const t = (cells[col] ?? "").toUpperCase().replace(/\./g, "-").replace(/\s+/g, "");
      return /^[A-Z][A-Z0-9-]{0,9}$/.test(t) ? [t] : [];
    });
    if (tickers.length > best.length) best = tickers;
  }
  return [...new Set(best)];
}

async function get(url, headers = {}) {
  const res = await fetch(url, { headers: { "User-Agent": userAgent, ...headers } });
  if (!res.ok) throw new Error(`${url} -> HTTP ${res.status}`);
  return res;
}

/** Nasdaq's index member list (Wikipedia no longer has a Nasdaq-100 components table). */
async function nasdaqList(list) {
  const res = await fetch(`https://api.nasdaq.com/api/quote/list-type/${list}`, {
    headers: { "User-Agent": "Mozilla/5.0", Accept: "application/json" },
  });
  if (!res.ok) throw new Error(`Nasdaq ${list} -> HTTP ${res.status}`);
  const body = await res.json();
  const rows = body?.data?.data?.rows ?? [];
  return [...new Set(rows.map((r) => String(r.symbol).toUpperCase().replace(/[./]/g, "-")))];
}

async function rpc(name, body) {
  const url = process.env.SUPABASE_URL?.replace(/\/+$/, "");
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error("Set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY (or use --dry-run)");
  const res = await fetch(`${url}/rest/v1/rpc/${name}`, {
    method: "POST",
    headers: { apikey: key, Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  if (!res.ok) throw new Error(`${name} -> HTTP ${res.status}: ${await res.text()}`);
  return res.json();
}

async function main() {
  const members = new Map(); // ticker -> Set of index codes
  for (const index of INDEXES) {
    const tickers = index.nasdaq ? await nasdaqList(index.nasdaq) : tickersFromPage(
      await (await get(`https://en.wikipedia.org/wiki/${index.page}`)).text(),
    );
    console.log(`${index.code}: ${tickers.length} tickers`);
    if (tickers.length < index.min) {
      if (index.optional) {
        console.warn(`${index.code}: skipped (the page has no member table)`);
        continue;
      }
      throw new Error(`${index.code}: only ${tickers.length} tickers parsed; the page layout changed`);
    }
    for (const t of tickers) {
      if (!members.has(t)) members.set(t, new Set());
      members.get(t).add(index.code);
    }
  }

  const sec = await (await get("https://www.sec.gov/files/company_tickers.json")).json();
  const byTicker = new Map();
  for (const e of Object.values(sec)) {
    const ticker = String(e.ticker).toUpperCase().replace(/\./g, "-");
    if (!byTicker.has(ticker)) byTicker.set(ticker, { cik: String(e.cik_str).padStart(10, "0"), title: e.title });
  }

  const rows = [];
  const unmatched = [];
  for (const [ticker, codes] of members) {
    const hit = byTicker.get(ticker);
    if (!hit) unmatched.push(ticker);
    else rows.push({ cik: hit.cik, ticker, company_name: hit.title, indexes: [...codes].sort() });
  }
  console.log(`${members.size} unique tickers, ${rows.length} matched to SEC CIKs, unmatched: ${unmatched.join(", ") || "none"}`);
  if (dryRun) return;

  // Companies with no Form 4 yet are created; existing ones are left as they are.
  for (let i = 0; i < rows.length; i += 500) {
    await rpc("ensure_companies", {
      p_companies: rows.slice(i, i + 500).map(({ cik, ticker, company_name }) => ({ cik, ticker, company_name })),
    });
  }
  const inUniverse = await rpc("set_index_members", { p_members: rows.map(({ cik, indexes }) => ({ cik, indexes })) });
  console.log(`${inUniverse} companies are now in the app's universe`);
}

if (import.meta.url === `file://${process.argv[1]}`) {
  main().catch((err) => {
    console.error(err.message);
    process.exit(1);
  });
}
