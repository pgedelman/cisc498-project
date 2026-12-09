/**
 * Push alerts: what to say, who gets it, and the one gate every send goes
 * through. Six kinds:
 *
 *   whale              CEO / CFO open-market buy over the threshold (market-wide)
 *   watched_buy        an officer or director bought a company the user watches
 *   cluster_buy        three or more insiders bought the same stock in 10 days
 *   earnings_tomorrow  a watched company reports next session
 *   earnings_result    a watched company just reported
 *   filing_report      a watched company's 10-K / 10-Q report is ready
 *
 * The database decides who is eligible (`alert_recipients`) and whether a given
 * device should get a given event right now (`claim_alerts`: dedupe key, quiet
 * hours, daily cap). The log row is written before the push leaves, so a crash
 * can lose a push but never double it.
 *
 * Copy rule: one sentence, ticker first, number second, reason third. No emoji.
 */

import type { SupabaseClient } from "@supabase/supabase-js";
import { addDays, easternDate, isWeekend } from "./edgar.ts";
import { type ExpoPushMessage, type PushResult } from "./push.ts";

export type AlertKind =
  | "whale"
  | "watched_buy"
  | "cluster_buy"
  | "earnings_tomorrow"
  | "earnings_result"
  | "filing_report"
  | "test";

export interface AlertRecipient {
  userId: string;
  token: string;
}

export interface AlertMessage {
  kind: AlertKind;
  /** Identifies the event; a user gets each dedupe key at most once, whatever the kind. */
  dedupeKey: string;
  companyId: string | null;
  title: string;
  body: string;
  data: Record<string, unknown>;
  channelId: string;
  priority?: "default" | "high";
}

export interface InsiderBuy {
  companyId: string;
  ticker: string;
  companyName: string;
  accessionNumber: string;
  ownerName: string;
  ownerTitle: string | null;
  shares: number;
  pricePerShare: number;
  totalValue: number;
  filingDate: string;
}

export interface ClusterCandidate {
  company_id: string;
  ticker: string;
  company_name: string;
  insiders: number;
  total_value: number;
  latest_accession: string;
}

export interface EarningsTomorrowCandidate {
  company_id: string;
  ticker: string;
  company_name: string;
  hour: string | null;
  eps_estimate: number | null;
  insider_buys_30d: number;
}

export interface EarningsResultCandidate {
  company_id: string;
  ticker: string;
  company_name: string;
  fiscal_year: number;
  fiscal_quarter: number;
  report_date: string | null;
  eps_actual: number | null;
  eps_estimate: number | null;
  eps_surprise_pct: number | null;
}

export interface AlertRepository {
  recipients(kind: AlertKind, companyId?: string | null): Promise<AlertRecipient[]>;
  /** Writes the log rows and returns the devices that should actually be messaged. */
  claim(message: AlertMessage, recipients: AlertRecipient[]): Promise<AlertRecipient[]>;
  clearPushTokens(tokens: string[]): Promise<void>;
  clusterCandidates(companyIds: string[], days: number, minInsiders: number): Promise<ClusterCandidate[]>;
  earningsTomorrow(day: string): Promise<EarningsTomorrowCandidate[]>;
  earningsResults(sinceIso: string): Promise<EarningsResultCandidate[]>;
  /** The caller's own devices, for a test alert. */
  devicesOf(userId: string): Promise<AlertRecipient[]>;
}

// ---------------------------------------------------------------------------
// Copy

export function formatUsdShort(value: number): string {
  if (value >= 1e9) return `$${(value / 1e9).toFixed(1)}B`;
  if (value >= 1e6) return `$${(value / 1e6).toFixed(1)}M`;
  if (value >= 1e3) return `$${Math.round(value / 1e3)}K`;
  return `$${Math.round(value)}`;
}

const ROLE_PATTERNS: [RegExp, string][] = [
  [/chief executive|\bceo\b/i, "CEO"],
  [/chief financial|\bcfo\b/i, "CFO"],
  [/chief operating|\bcoo\b/i, "COO"],
  [/\bchair/i, "Chair"],
  [/\bpresident\b/i, "President"],
  [/\bdirector\b/i, "Director"],
  [/\b(evp|svp|vp|vice president)\b/i, "VP"],
  [/\bofficer\b/i, "Officer"],
  [/10%/, "10% owner"],
];

/** "Chief Executive Officer and Director" → "CEO". */
export function shortRole(title: string | null | undefined): string | null {
  if (!title) return null;
  for (const [pattern, role] of ROLE_PATTERNS) if (pattern.test(title)) return role;
  return title.length <= 24 ? title : null;
}

/** True for officers and directors; false for pure 10% owners and untitled filers. */
export function isOfficerOrDirector(title: string | null | undefined): boolean {
  const role = shortRole(title);
  return role !== null && role !== "10% owner";
}

const KEEP_UPPER = new Set(["II", "III", "IV", "JR", "SR", "LLC", "LP", "CEO", "CFO"]);

/** "SWEET JULIE SPELLMAN" → "Sweet Julie Spellman"; mixed-case names are kept. */
export function prettifyOwnerName(name: string): string {
  if (name !== name.toUpperCase()) return name;
  return name
    .toLowerCase()
    .split(/(\s+|-|')/)
    .map((part) => {
      const upper = part.toUpperCase().replace(/[.,]/g, "");
      if (KEEP_UPPER.has(upper)) return part.toUpperCase();
      return part.charAt(0).toUpperCase() + part.slice(1);
    })
    .join("");
}

function who(buy: InsiderBuy): string {
  const role = shortRole(buy.ownerTitle);
  const name = prettifyOwnerName(buy.ownerName);
  return role ? `${role} ${name}` : name;
}

export function watchedBuyMessage(buy: InsiderBuy): AlertMessage {
  const usd = formatUsdShort(buy.totalValue);
  return {
    kind: "watched_buy",
    dedupeKey: `accession:${buy.accessionNumber}`,
    companyId: buy.companyId,
    title: `${buy.ticker}  +${usd}`,
    body: `${who(buy)} bought ${usd} of ${buy.companyName} on the open market.`,
    data: { type: "watched_buy", companyId: buy.companyId, ticker: buy.ticker, accessionNumber: buy.accessionNumber },
    channelId: "whale-alerts",
    priority: "high",
  };
}

export function whaleMessage(buy: InsiderBuy): AlertMessage {
  return {
    ...watchedBuyMessage(buy),
    kind: "whale",
    data: { type: "whale_trade", companyId: buy.companyId, ticker: buy.ticker, accessionNumber: buy.accessionNumber },
  };
}

export function clusterMessage(c: ClusterCandidate, days = 10): AlertMessage {
  const usd = formatUsdShort(Number(c.total_value));
  return {
    kind: "cluster_buy",
    dedupeKey: `cluster:${c.company_id}:${c.latest_accession}`,
    companyId: c.company_id,
    title: `${c.ticker}  ${c.insiders} insiders bought`,
    body: `${c.insiders} insiders bought ${usd} of ${c.company_name} in the last ${days} days.`,
    data: { type: "cluster_buy", companyId: c.company_id, ticker: c.ticker, accessionNumber: c.latest_accession },
    channelId: "whale-alerts",
    priority: "high",
  };
}

const HOUR_PHRASE: Record<string, string> = {
  bmo: "before the open",
  amc: "after the close",
  dmh: "during the session",
};

export function earningsTomorrowMessage(c: EarningsTomorrowCandidate, day: string): AlertMessage {
  const when = c.hour && HOUR_PHRASE[c.hour] ? ` ${HOUR_PHRASE[c.hour]}` : "";
  const buys = c.insider_buys_30d > 0
    ? `, with ${c.insider_buys_30d} insider ${c.insider_buys_30d === 1 ? "buy" : "buys"} in the last 30 days`
    : "";
  return {
    kind: "earnings_tomorrow",
    dedupeKey: `earnings_tomorrow:${c.company_id}:${day}`,
    companyId: c.company_id,
    title: `${c.ticker} reports tomorrow`,
    body: `${c.company_name} reports tomorrow${when}${buys}.`,
    data: { type: "earnings_tomorrow", companyId: c.company_id, ticker: c.ticker, day },
    channelId: "filing-reports",
  };
}

const eps = (v: number | null | undefined) => (v === null || v === undefined ? "—" : `$${Number(v).toFixed(2)}`);

export function earningsResultMessage(c: EarningsResultCandidate): AlertMessage {
  const surprise = c.eps_surprise_pct === null || c.eps_surprise_pct === undefined ? null : Number(c.eps_surprise_pct);
  const pct = surprise === null ? null : Math.round(Math.abs(surprise) * 1000) / 10;
  const outcome = pct === null || surprise === null ? null : pct < 1 ? "in line" : surprise > 0 ? "beat" : "missed";
  const title = outcome === null
    ? `${c.ticker} reported`
    : outcome === "in line"
    ? `${c.ticker} in line`
    : `${c.ticker} ${outcome} by ${pct}%`;
  const body = c.eps_estimate === null || c.eps_estimate === undefined || c.eps_actual === null || c.eps_actual === undefined || outcome === null
    ? `${c.company_name} reported EPS of ${eps(c.eps_actual)}.`
    : `${c.company_name} reported EPS of ${eps(c.eps_actual)} against ${eps(c.eps_estimate)} expected${
      outcome === "in line" ? ", in line" : `, a ${outcome === "beat" ? "beat" : "miss"} of ${pct}%`
    }.`;
  return {
    kind: "earnings_result",
    dedupeKey: `earnings_result:${c.company_id}:${c.fiscal_year}:${c.fiscal_quarter}`,
    companyId: c.company_id,
    title,
    body,
    data: { type: "earnings_result", companyId: c.company_id, ticker: c.ticker, fiscalYear: c.fiscal_year, fiscalQuarter: c.fiscal_quarter },
    channelId: "filing-reports",
  };
}

export function filingReportMessage(r: { companyId: string; ticker: string; companyName: string; form: string; reportId: string }): AlertMessage {
  return {
    kind: "filing_report",
    dedupeKey: `report:${r.reportId}`,
    companyId: r.companyId,
    title: `${r.ticker} ${r.form} report`,
    body: `${r.companyName} filed its ${r.form}. See what changed.`,
    data: { type: "filing_report", reportId: r.reportId, companyId: r.companyId, ticker: r.ticker },
    channelId: "filing-reports",
  };
}

export function testMessage(nowMs: number): AlertMessage {
  return {
    kind: "test",
    dedupeKey: `test:${nowMs}`,
    companyId: null,
    title: "InsiderPulse test",
    body: "Alerts are working on this device.",
    data: { type: "test" },
    channelId: "whale-alerts",
  };
}

// ---------------------------------------------------------------------------
// Selecting trades

/** Recent discretionary open-market purchases by officers and directors. */
export function findInsiderBuys(
  rows: {
    company_id: string;
    accession_number: string;
    filing_date: string;
    reporting_owner_name: string;
    owner_title: string | null;
    transaction_code: string;
    shares: number;
    price_per_share: number;
    is_10b5_1: boolean;
  }[],
  companyFor: (companyId: string) => { ticker: string; company_name: string } | undefined,
  options: { nowMs: number; maxAgeMs: number },
): InsiderBuy[] {
  const buys: InsiderBuy[] = [];
  for (const row of rows) {
    const company = companyFor(row.company_id);
    const value = row.shares * row.price_per_share;
    if (
      company &&
      row.transaction_code === "P" &&
      !row.is_10b5_1 &&
      value > 0 &&
      isOfficerOrDirector(row.owner_title) &&
      options.nowMs - Date.parse(row.filing_date) <= options.maxAgeMs
    ) {
      buys.push({
        companyId: row.company_id,
        ticker: company.ticker,
        companyName: company.company_name,
        accessionNumber: row.accession_number,
        ownerName: row.reporting_owner_name,
        ownerTitle: row.owner_title,
        shares: row.shares,
        pricePerShare: row.price_per_share,
        totalValue: Math.round(value * 100) / 100,
        filingDate: row.filing_date,
      });
    }
  }
  return buys;
}

/** The next trading day (weekends skipped) after `now`, as an Eastern-time date. */
export function nextSessionDay(now: Date): string {
  let day = addDays(easternDate(now), 1);
  while (isWeekend(day)) day = addDays(day, 1);
  return day;
}

// ---------------------------------------------------------------------------
// Delivery

export interface DeliveryReport {
  messages: number;
  claimed: number;
  sent: number;
  failed: number;
  invalidTokensRemoved: number;
}

export interface DeliveryOptions {
  /** Skip a device for a message (e.g. the user already got a stronger alert this run). */
  skip?: (userId: string, message: AlertMessage) => boolean;
  /** Called for every device that was claimed. */
  onClaimed?: (userId: string, message: AlertMessage) => void;
}

/**
 * For each message: who wants it → who should get it right now (the database
 * gate) → one Expo push per device. Invalid tokens are removed afterwards.
 */
export async function deliver(
  messages: AlertMessage[],
  deps: { repo: AlertRepository; send: (messages: ExpoPushMessage[]) => Promise<PushResult> },
  options: DeliveryOptions = {},
): Promise<DeliveryReport> {
  const outbox: ExpoPushMessage[] = [];
  let claimed = 0;
  for (const message of messages) {
    const eligible = (await deps.repo.recipients(message.kind, message.companyId))
      .filter((r) => !options.skip?.(r.userId, message));
    if (eligible.length === 0) continue;
    const devices = await deps.repo.claim(message, eligible);
    for (const d of devices) {
      claimed++;
      options.onClaimed?.(d.userId, message);
      outbox.push({
        to: d.token,
        title: message.title,
        body: message.body,
        data: message.data,
        sound: "default",
        priority: message.priority ?? "default",
        channelId: message.channelId,
      });
    }
  }
  const report: DeliveryReport = { messages: messages.length, claimed, sent: 0, failed: 0, invalidTokensRemoved: 0 };
  if (outbox.length === 0) return report;
  const result = await deps.send(outbox);
  if (result.invalidTokens.length > 0) await deps.repo.clearPushTokens(result.invalidTokens);
  return { ...report, sent: result.sent, failed: result.failed, invalidTokensRemoved: result.invalidTokens.length };
}

/**
 * Insider alerts for one ingestion run, strongest first: cluster buys, then
 * buys at watched companies, then market-wide whales. A device that got the
 * cluster alert for a company is skipped for that company's single-trade
 * alerts in the same run; a watched-company buy and a whale alert for the same
 * filing share a dedupe key, so nobody gets both.
 */
export async function deliverInsiderAlerts(
  buys: InsiderBuy[],
  deps: { repo: AlertRepository; send: (messages: ExpoPushMessage[]) => Promise<PushResult> },
  options: { whaleMinValueUsd: number; maxWhales?: number; maxBuys?: number; clusterDays?: number; clusterMin?: number } = { whaleMinValueUsd: 1_000_000 },
): Promise<{ clusters: DeliveryReport; watched: DeliveryReport; whales: DeliveryReport }> {
  const clusterDays = options.clusterDays ?? 10;
  const companyIds = [...new Set(buys.map((b) => b.companyId))];
  const clusters = companyIds.length > 0
    ? await deps.repo.clusterCandidates(companyIds, clusterDays, options.clusterMin ?? 3)
    : [];
  const covered = new Set<string>();
  const clusterReport = await deliver(clusters.map((c) => clusterMessage(c, clusterDays)), deps, {
    onClaimed: (userId, m) => covered.add(`${userId}:${m.companyId}`),
  });
  const skip = (userId: string, m: AlertMessage) => covered.has(`${userId}:${m.companyId}`);

  const byValue = [...buys].sort((a, b) => b.totalValue - a.totalValue);
  const watched = await deliver(byValue.slice(0, options.maxBuys ?? 40).map(watchedBuyMessage), deps, { skip });
  const whales = await deliver(
    byValue.filter((b) => b.totalValue >= options.whaleMinValueUsd && /chief executive|chief financial|\bceo\b|\bcfo\b/i.test(b.ownerTitle ?? ""))
      .slice(0, options.maxWhales ?? 5)
      .map(whaleMessage),
    deps,
    { skip },
  );
  return { clusters: clusterReport, watched, whales };
}

// ---------------------------------------------------------------------------
// Supabase

function check<T>(res: { data: T; error: { message: string } | null }, what: string): T {
  if (res.error) throw new Error(`${what}: ${res.error.message}`);
  return res.data;
}

export class SupabaseAlertRepository implements AlertRepository {
  constructor(private readonly db: SupabaseClient) {}

  async recipients(kind: AlertKind, companyId?: string | null): Promise<AlertRecipient[]> {
    const rows = check(
      await this.db.rpc("alert_recipients", { p_kind: kind, p_company_id: companyId ?? null }),
      "Loading alert recipients",
    ) as { user_id: string; token: string }[];
    return rows.map((r) => ({ userId: r.user_id, token: r.token }));
  }

  async claim(message: AlertMessage, recipients: AlertRecipient[]): Promise<AlertRecipient[]> {
    const rows = check(
      await this.db.rpc("claim_alerts", {
        p_kind: message.kind,
        p_dedupe_key: message.dedupeKey,
        p_company_id: message.companyId,
        p_title: message.title,
        p_body: message.body,
        p_data: message.data,
        p_recipients: recipients.map((r) => ({ user_id: r.userId, token: r.token })),
      }),
      "Claiming alerts",
    ) as { user_id: string; token: string }[];
    return rows.map((r) => ({ userId: r.user_id, token: r.token }));
  }

  async clearPushTokens(tokens: string[]): Promise<void> {
    if (tokens.length === 0) return;
    check(
      await this.db.from("profiles").update({ expo_push_token: null, push_platform: null }).in("expo_push_token", tokens),
      "Clearing invalid push tokens",
    );
  }

  async clusterCandidates(companyIds: string[], days: number, minInsiders: number): Promise<ClusterCandidate[]> {
    return check(
      await this.db.rpc("cluster_buy_candidates", { p_company_ids: companyIds, p_days: days, p_min: minInsiders }),
      "Loading cluster buys",
    ) as ClusterCandidate[];
  }

  async earningsTomorrow(day: string): Promise<EarningsTomorrowCandidate[]> {
    return check(await this.db.rpc("earnings_tomorrow_candidates", { p_day: day }), "Loading tomorrow's reports") as EarningsTomorrowCandidate[];
  }

  async earningsResults(sinceIso: string): Promise<EarningsResultCandidate[]> {
    return check(await this.db.rpc("earnings_results_to_alert", { p_since: sinceIso }), "Loading new results") as EarningsResultCandidate[];
  }

  async devicesOf(userId: string): Promise<AlertRecipient[]> {
    const rows = check(
      await this.db.from("profiles").select("id, expo_push_token").eq("id", userId).not("expo_push_token", "is", null),
      "Loading the caller's devices",
    ) as { id: string; expo_push_token: string }[];
    return rows.map((r) => ({ userId: r.id, token: r.expo_push_token }));
  }
}
