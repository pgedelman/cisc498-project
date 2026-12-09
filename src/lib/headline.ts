/**
 * Turns a trade into a sentence. Home's story of the day and the Insiders
 * list read as headlines ("A 10% owner just put $48.2 million into
 * Coca-Cola.", "Tesla director sells"), so the words are built here.
 */

const LEGAL_SUFFIX = /[,\s]+(incorporated|inc|corporation|corp|company|co|ltd|limited|plc|llc|llp|n\.?v|s\.?a|lp|gp|trust)\.?$/i;

/** "Coca-Cola Co" → "Coca-Cola"; "CATERPILLAR INC" → "Caterpillar"; "JPMorgan Chase & Co" → "JPMorgan Chase". */
export function shortCompany(name: string | null | undefined, ticker?: string | null): string {
  let out = (name ?? "").trim();
  if (!out) return ticker ?? "the company";
  for (let i = 0; i < 2; i++) out = out.replace(LEGAL_SUFFIX, "").replace(/\s*&$/, "").trim();
  if (out.length > 3 && out === out.toUpperCase()) {
    out = out.toLowerCase().replace(/(^|[\s-])([a-z])/g, (_, gap: string, c: string) => gap + c.toUpperCase());
  }
  return out || (ticker ?? "the company");
}

/** A person as written, or a fund without its legal tail: "Harbor Point Capital LP" → "Harbor Point Capital". */
export function shortOwner(name: string): string {
  return /\b(LP|LLC|LLP|GP|Inc|Corp|Ltd|Trust)\.?$/i.test(name) ? shortCompany(name) : name;
}

/** Keeps a name on one line in a headline: "Coca-Cola" never breaks at its hyphen. */
const unbreakable = (text: string) => text.replace(/-/g, "\u2011");

/** $48,200,000 → "$48.2 million"; $2,000,000,000 → "$2 billion"; $830,400 → "$830,000". */
export function spelledAmount(value: number): string {
  const abs = Math.abs(value);
  const trim = (n: number) => n.toFixed(1).replace(/\.0$/, "");
  if (abs >= 1e9) return `$${trim(abs / 1e9)}\u00A0billion`;
  if (abs >= 1e6) return `$${trim(abs / 1e6)}\u00A0million`;
  if (abs >= 1e3) return `$${(Math.round(abs / 1e3) * 1e3).toLocaleString("en-US")}`;
  return `$${Math.round(abs).toLocaleString("en-US")}`;
}

const UNIQUE_ROLE = /^(CEO|CFO|COO|CTO|President|Chairman|Chair|General Counsel|Chief .+)$/i;

function roleWords(role: string): string {
  // Keep initialisms ("CEO") as written; lower-case the rest ("Director" → "director").
  return /^[A-Z0-9%]{2,4}$/.test(role) ? role : role.replace(/\b[A-Z][a-z]/g, (m) => m.toLowerCase());
}

/** "The CEO", "A director", "A 10% owner", "An officer", "An insider". */
export function roleSubject(role: string | null): string {
  if (!role) return "An insider";
  const words = roleWords(role);
  if (UNIQUE_ROLE.test(role)) return `The ${words}`;
  return `${/^[aeio]/i.test(words) ? "An" : "A"} ${words}`;
}

/** The story of a big purchase in three parts, so the amount can be marked: before, amount, after. */
export function buyHeadline(input: { role: string | null; value: number; company: string; recent: boolean }): [string, string, string] {
  return [`${roleSubject(input.role)} ${input.recent ? "just put" : "put"} `, spelledAmount(input.value), ` into ${unbreakable(input.company)}.`];
}

/** A list row as a headline: "Caterpillar director buys", "Pfizer's CEO sells", "Tesla director: stock award". */
export function tradeHeadline(input: { company: string; role: string | null; kind: string; action: string }): string {
  const who = input.role
    ? UNIQUE_ROLE.test(input.role) || /owner/i.test(input.role)
      ? `${input.company}'s ${roleWords(input.role)}`
      : `${input.company} ${roleWords(input.role)}`
    : `${input.company} insider`;
  if (input.kind === "buy") return `${who} buys`;
  if (input.kind === "sell") return `${who} sells`;
  return `${who}: ${input.action.charAt(0).toLowerCase()}${input.action.slice(1)}`;
}

const ROW_VERBS: Record<string, string> = {
  buy: "bought",
  sell: "sold",
  "planned-buy": "bought on a 10b5-1 plan",
  "planned-sale": "sold on a 10b5-1 plan",
  "tax-sale": "sold to cover taxes",
  "option-sale": "exercised and sold",
  "tax-withholding": "had shares withheld",
  award: "got a stock award",
  exercise: "exercised options",
  gift: "gave shares",
  suspect: "traded, price looks wrong",
};

/**
 * What a list row says after the ticker: "CEO sold", "Director bought",
 * "10% owner sold on a 10b5-1 plan", "Insider got a stock award". The
 * company is the ticker before it (`rowTitle`), never repeated.
 */
export function tradeAction(input: { role: string | null; kind: string; action: string }): string {
  const role = input.role ? roleWords(input.role) : "insider";
  const who = role.charAt(0).toUpperCase() + role.slice(1);
  const verb = input.action === "Converted" ? "converted shares" : ROW_VERBS[input.kind] ?? `filed: ${input.action.charAt(0).toLowerCase()}${input.action.slice(1)}`;
  return `${who} ${verb}`;
}

/** A row's stake words once the first line already says the verb: "Sold 0.3% of stake" → "0.3% of stake", "+51% stake" → "stake up 51%". */
export function rowStake(note: string | null): string | null {
  if (!note) return null;
  const sold = /^Sold (.+)$/.exec(note);
  return sold ? sold[1] : stakePhrase(note);
}

/** "+51% stake" → "stake up 51%"; "Sold 13% of stake" → "sold 13% of stake"; "New position" → "new position". */
export function stakePhrase(note: string | null): string | null {
  if (!note) return null;
  const up = /^\+(.+)% stake$/.exec(note);
  if (up) return `stake up ${up[1]}%`;
  return note.charAt(0).toLowerCase() + note.slice(1);
}

// ---------------------------------------------------------------------------
// Leads: the one sentence at the top of Insiders, Filings and Watchlist.

/** What a marked number in a lead means: money in, money out, or a new risk. */
export type PhraseMark = "buy" | "sell" | "risk";
/** A sentence in pieces, so the key number can be marked. */
export type Phrase = { text: string; mark?: PhraseMark }[];

/** The sentence as plain text (screen readers, tests). */
export const phraseText = (phrase: Phrase) => phrase.map((p) => p.text).join("");

const COUNT_WORDS = ["Zero", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine", "Ten", "Eleven", "Twelve"];

/** 1 → "One", 12 → "Twelve", 13 → "13": small counts read better as words. */
export function countWord(n: number, lower = false): string {
  const word = Number.isInteger(n) && n >= 0 && n < COUNT_WORDS.length ? COUNT_WORDS[n] : String(n);
  return lower ? word.toLowerCase() : word;
}

/** 0.188 → "18.8%", 0.07 → "7%", −0.041 → "4.1%": the size of a move, without its sign. */
export function spelledPercent(fraction: number, digits = 1): string {
  return `${Math.abs(fraction * 100).toFixed(digits).replace(/\.0+$/, "")}%`;
}

/** The biggest open-market buy or sale in a list (routine filings never lead), or null. */
export function pickLeadTrade<T extends { signal_direction: number; total_value: number }>(items: T[]): T | null {
  let best: T | null = null;
  for (const item of items) {
    if (item.signal_direction === 0 || !(item.total_value > 0)) continue;
    if (!best || item.total_value > best.total_value) best = item;
  }
  return best;
}

/** Insiders' lead: "A 10% owner sold $45.8 million of Talos Energy." / "The CEO bought $3 million of Accenture." */
export function tradeLead(input: { role: string | null; kind: "buy" | "sell"; value: number; company: string }): Phrase {
  return [
    { text: `${roleSubject(input.role)} ${input.kind === "buy" ? "bought" : "sold"} ` },
    { text: spelledAmount(input.value), mark: input.kind },
    { text: ` of ${unbreakable(input.company)}.` },
  ];
}

/** The leaderboard's lead: "One insider put $1.2 billion into Republic Services." / "Seven insiders sold $3.7 billion of Diamondback Energy." */
export function leaderLead(input: { direction: "buying" | "selling"; people: number; value: number; company: string }): Phrase {
  const who = `${countWord(Math.max(1, input.people))} insider${input.people === 1 ? "" : "s"}`;
  const company = unbreakable(input.company);
  return input.direction === "buying"
    ? [{ text: `${who} put ` }, { text: spelledAmount(input.value), mark: "buy" }, { text: ` into ${company}.` }]
    : [{ text: `${who} sold ` }, { text: spelledAmount(input.value), mark: "sell" }, { text: ` of ${company}.` }];
}

/**
 * The filing that leads the Filings tab: among the reports filed in the week
 * up to the newest one, the one that added the most risks, then the one
 * whose revenue moved most. A sorted list (New risks, Growing, Shrinking) leads with its first row.
 */
export function pickLeadReport<T extends { filed_at: string; new_risks: number; revenue_yoy: number | null }>(rows: T[], sorted = false): T | null {
  if (rows.length === 0) return null;
  if (sorted) return rows[0];
  const newest = Math.max(...rows.map((r) => Date.parse(r.filed_at)).filter(Number.isFinite));
  const recent = rows.filter((r) => !(newest - Date.parse(r.filed_at) > 7 * 86_400_000));
  const score = (r: T) => r.new_risks * 1000 + Math.abs(r.revenue_yoy ?? 0);
  return [...(recent.length ? recent : rows)].sort((a, b) => score(b) - score(a) || Date.parse(b.filed_at) - Date.parse(a.filed_at))[0];
}

/**
 * A filing as a sentence, from the report's own fields:
 * "Microsoft added 7 new risks while revenue grew 18.8%."
 */
export function filingLead(input: { company: string; form: string; newRisks: number; removedRisks: number; revenueYoy: number | null }): Phrase {
  const company = unbreakable(input.company);
  const risks = input.newRisks > 0 ? `${input.newRisks} new risk${input.newRisks === 1 ? "" : "s"}` : null;
  const revenue: Phrase | null = input.revenueYoy === null || input.revenueYoy === 0
    ? null
    : [
        { text: input.revenueYoy > 0 ? "grew " : "fell " },
        { text: spelledPercent(input.revenueYoy), mark: input.revenueYoy > 0 ? "buy" : "sell" },
      ];
  if (risks && revenue) return [{ text: `${company} added ` }, { text: risks, mark: "risk" }, { text: " while revenue " }, ...revenue, { text: "." }];
  if (risks) return [{ text: `${company} added ` }, { text: risks, mark: "risk" }, { text: ` in its ${input.form}.` }];
  if (revenue) return [{ text: `${company}'s revenue ` }, ...revenue, { text: " and it added no new risks." }];
  if (input.removedRisks > 0) {
    return [{ text: `${company} dropped ${countWord(input.removedRisks, true)} risk${input.removedRisks === 1 ? "" : "s"} from its ${input.form}.` }];
  }
  return [{ text: `${company} filed its ${input.form}.` }];
}

/**
 * The watchlist as a sentence about the last close:
 * "Three of your four stocks fell. Palantir moved most, up 3.05%."
 */
export function watchlistLead(stocks: { name: string; change: number | null }[]): Phrase {
  const total = stocks.length;
  if (total === 0) return [{ text: "Nothing on your list yet." }];
  const priced = stocks.filter((s): s is { name: string; change: number } => s.change !== null && Number.isFinite(s.change));
  if (priced.length === 0) {
    return [{ text: total === 1 ? `You are watching ${unbreakable(stocks[0].name)}.` : `You are watching ${countWord(total, true)} stocks.` }];
  }
  const mover = [...priced].sort((a, b) => Math.abs(b.change) - Math.abs(a.change))[0];
  const move: Phrase = [
    { text: mover.change >= 0 ? "up " : "down " },
    { text: spelledPercent(mover.change, 2), mark: mover.change >= 0 ? "buy" : "sell" },
  ];
  if (priced.length === 1) {
    return [{ text: `${unbreakable(mover.name)} closed ` }, ...move, { text: "." }];
  }
  const up = priced.filter((s) => s.change >= 0).length;
  const down = priced.length - up;
  const all = priced.length === 2 ? "Both" : `All ${countWord(priced.length, true)}`;
  const first = up === priced.length
    ? `${all} of your stocks rose.`
    : down === priced.length
      ? `${all} of your stocks fell.`
      : down > up
        ? `${countWord(down)} of your ${countWord(priced.length, true)} stocks fell.`
        : `${countWord(up)} of your ${countWord(priced.length, true)} stocks rose.`;
  return [{ text: `${first} ${unbreakable(mover.name)} moved most, ` }, ...move, { text: "." }];
}

/** What changed for a watched company, newest first: an insider trade, an earnings date, a new filing. */
export interface WatchNote {
  kind: "insider" | "earnings" | "filing";
  /** "Insider", "Earnings", "Filing": the small-caps tag before the line. */
  tag: string;
  text: string;
  tone?: "buy" | "sell";
}

/**
 * One watched company's recent open-market trades, netted: which way the
 * money went, how many people, how much on that side, and the latest day.
 */
export function insiderSummary(
  trades: { signal_direction: number; total_value: number; reporting_owner_name: string; owner_title: string | null; transaction_date: string }[],
): { kind: "buy" | "sell"; people: number; title: string | null; total: number; lastDay: string } | null {
  const real = trades.filter((t) => t.signal_direction !== 0 && t.total_value > 0);
  if (real.length === 0) return null;
  const net = real.reduce((sum, t) => sum + t.signal_direction * t.total_value, 0);
  const kind = net >= 0 ? "buy" : "sell";
  const side = real.filter((t) => (kind === "buy" ? t.signal_direction > 0 : t.signal_direction < 0));
  const biggest = [...side].sort((a, b) => b.total_value - a.total_value)[0];
  return {
    kind,
    people: new Set(side.map((t) => t.reporting_owner_name)).size,
    title: biggest.owner_title,
    total: side.reduce((sum, t) => sum + t.total_value, 0),
    lastDay: side.map((t) => t.transaction_date).sort().pop()!,
  };
}

/** "Director bought $250K on Oct 30" / "3 insiders sold $4.2M, latest Oct 30". */
export function insiderNote(input: { kind: "buy" | "sell"; people: number; role: string | null; amount: string; when: string }): WatchNote {
  const who = input.people > 1 ? `${input.people} insiders` : input.role ?? "An insider";
  const verb = input.kind === "buy" ? "bought" : "sold";
  return {
    kind: "insider",
    tag: "Insider",
    text: input.people > 1 ? `${who} ${verb} ${input.amount}, latest ${input.when}` : `${who} ${verb} ${input.amount} ${/^(today|yesterday)$/.test(input.when) ? input.when : `on ${input.when}`}`,
    tone: input.kind,
  };
}

/** "Reports today, after the close" / "Reports Thu, Nov 19". */
export function earningsNote(input: { day: string; hour: string | null }): WatchNote {
  const session = input.hour === "bmo" ? ", before the open" : input.hour === "amc" ? ", after the close" : "";
  return { kind: "earnings", tag: "Earnings", text: `Reports ${input.day}${session}` };
}

/** "New report filed Oct 28, 7 new risks". */
export function filingNote(input: { when: string; newRisks?: number | null }): WatchNote {
  const risks = input.newRisks && input.newRisks > 0 ? `, ${input.newRisks} new risk${input.newRisks === 1 ? "" : "s"}` : "";
  return { kind: "filing", tag: "Filing", text: `New report filed ${input.when}${risks}` };
}

/** The line under the watchlist's sentence: "Two report this week · one new filing · insider trades at one". */
export function watchlistByline(counts: { reporting: number; filings: number; insiders: number }): string {
  const parts = [
    counts.reporting > 0 ? `${countWord(counts.reporting, true)} report${counts.reporting === 1 ? "s" : ""} this week` : null,
    counts.filings > 0 ? `${countWord(counts.filings, true)} new filing${counts.filings === 1 ? "" : "s"}` : null,
    counts.insiders > 0 ? `insider trades at ${countWord(counts.insiders, true)}` : null,
  ].filter((p): p is string => !!p);
  if (parts.length === 0) return "No insider trades, earnings or new filings this week.";
  const line = parts.join(" \u00b7 ");
  return line.charAt(0).toUpperCase() + line.slice(1);
}
