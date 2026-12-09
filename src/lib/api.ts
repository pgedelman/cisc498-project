/**
 * Data access layer. All reads go through the public (RLS-protected) API;
 * the only privileged operation — importing a new ticker from SEC EDGAR — is
 * delegated to the fetch-sec-filings Edge Function with the user's token.
 */

import { knownMarketCap } from "./marketCap";
import { guestRowId, readGuestWatchlist } from "./guestWatchlist";
import { FunctionsHttpError } from "@supabase/supabase-js";
import type { Database, Json, Tables } from "../types/database";
import { ApiError, toApiError } from "./errors";
import { type InsiderRef, insiderKey } from "./insider";
import { collapseGroupFilings, MIN_SIGNAL_VALUE } from "./signal";
import { supabase } from "./supabase";

/**
 * key    discretionary open-market buys and sells of $10k+ (the default)
 * buys   discretionary open-market buys
 * sells  discretionary open-market sales (no 10b5-1 plan or tax sales)
 * whales discretionary buys and sells of $1M+
 * all    every Form 4, including awards, exercises and routine sales
 */
export type FeedFilter = "key" | "buys" | "sells" | "whales" | "all";
export const FEED_PAGE_SIZE = 25;
export const WHALE_MIN_VALUE = 1_000_000;

const TRANSACTION_COLUMNS =
  "id, company_id, accession_number, filing_date, transaction_date, reporting_owner_name, owner_title, transaction_code, shares, price_per_share, total_value, is_direct, post_transaction_shares, insider_cik, is_10b5_1, is_sell_to_cover, is_option_sale, price_suspect, parser_version, signal_direction, stake_change_pct";

export type Company = Tables<"companies">;
export type SentimentScore = Tables<"sentiment_scores">;
export type CompanySummary = Pick<Company, "id" | "ticker" | "company_name" | "cik"> & {
  logo_url?: string | null;
  in_universe?: boolean;
};
export type InsiderTransaction = Omit<Tables<"insider_transactions">, "created_at">;
export type FeedItem = InsiderTransaction & { company: CompanySummary | null };
export type CompanyDetail = Company & { sentiment: SentimentScore | null };
export type LeaderboardEntry = Database["public"]["Functions"]["get_insider_leaders"]["Returns"][number];
export type Profile = Tables<"profiles">;
export type SignalContribution = Database["public"]["Functions"]["company_signal_breakdown"]["Returns"][number];
export type BigBuy = FeedItem & { relatedFilers: number };
export type SignalDirection = "buying" | "selling";
export type TradeScope = "key" | "all";

export interface WatchlistItem {
  id: string;
  created_at: string;
  /** Watched without alerts. */
  muted: boolean;
  company: CompanySummary | null;
}

/** All six alert switches plus quiet hours and the daily cap, as the backend stores them. */
export interface AlertPreferences {
  whale_alerts: boolean;
  filing_reports: boolean;
  watched_buys: boolean;
  earnings_tomorrow: boolean;
  earnings_results: boolean;
  cluster_buys: boolean;
  quiet_hours: boolean;
  quiet_start: number;
  quiet_end: number;
  timezone: string;
  daily_cap: number;
}

export interface ActivityPoint {
  month: string;
  label: string;
  buys: number;
  sells: number;
  buyCount: number;
  sellCount: number;
  /** 10b5-1 plan and sell-to-cover sales. */
  routineSells: number;
  routineSellCount: number;
}

export const queryKeys = {
  feed: (filter: FeedFilter) => ["feed", filter] as const,
  biggestBuys: (days: number) => ["feed", "biggest-buys", days] as const,
  company: (id: string) => ["company", id] as const,
  companyTransactions: (id: string, scope: TradeScope) => ["company", id, "transactions", scope] as const,
  signalBreakdown: (id: string) => ["company", id, "signal"] as const,
  activity: (id: string, months: number) => ["company", id, "activity", months] as const,
  leaderboard: (direction: SignalDirection) => ["leaderboard", direction] as const,
  /** Prefix of every user's watchlist key (for invalidation). */
  watchlists: ["watchlist"] as const,
  watchlist: (userId: string) => ["watchlist", userId] as const,
  search: (term: string) => ["search", term] as const,
  quote: (symbol: string) => ["quote", symbol] as const,
  /** Finnhub's company figures (52-week range, P/E, dividend, market cap) and analyst ratings, by ticker. */
  keyMetrics: (symbol: string) => ["finnhub", "metric", symbol] as const,
  analystRatings: (symbol: string) => ["finnhub", "recommendation", symbol] as const,
  largestCompanies: (limit: number) => ["companies", "largest", limit] as const,
  profile: (userId: string) => ["profile", userId] as const,
  alertPreferences: (userId: string) => ["alert-preferences", userId] as const,
  reportFeed: ["reports", "feed"] as const,
  companyReport: (companyId: string) => ["company", companyId, "report"] as const,
  filingReport: (reportId: string) => ["reports", reportId] as const,
  earningsCalendar: (from: string, to: string) => ["earnings", from, to] as const,
  companyEarnings: (companyId: string) => ["company", companyId, "earnings"] as const,
  watchlistExtras: (companyIds: string) => ["watchlist", "extras", companyIds] as const,
  watchlistTrades: (companyIds: string) => ["watchlist", "trades", companyIds] as const,
  insider: (ref: InsiderRef) => ["insider", insiderKey(ref)] as const,
  /** Prefix of every Congress query (for invalidation). */
  congress: ["congress"] as const,
  congressFeed: (filters: string) => ["congress", "feed", filters] as const,
  congressMember: (memberId: string) => ["congress", "member", memberId] as const,
  congressMemberTrades: (memberId: string) => ["congress", "member", memberId, "trades"] as const,
  congressMemberFilings: (memberId: string) => ["congress", "member", memberId, "filings"] as const,
  companyCongress: (companyId: string) => ["company", companyId, "congress"] as const,
  congressSearch: (term: string) => ["congress", "search", term] as const,
  insiderSearch: (term: string) => ["insider-search", term] as const,
  inbox: (companyIds: string) => ["inbox", companyIds] as const,
  /** Prefix of every Funds (13F) query (for invalidation). */
  funds: ["funds"] as const,
  fundList: ["funds", "list"] as const,
  fund: (fundId: string) => ["funds", "fund", fundId] as const,
  fundQuarters: (fundId: string) => ["funds", "fund", fundId, "quarters"] as const,
  fundHoldings: (fundId: string, period: string) => ["funds", "fund", fundId, "holdings", period] as const,
  fundFilings: (fundId: string) => ["funds", "fund", fundId, "filings"] as const,
  fundInsiders: (fundId: string, period: string) => ["funds", "fund", fundId, "insiders", period] as const,
  companyFunds: (companyId: string) => ["company", companyId, "funds"] as const,
  fundSearch: (term: string) => ["funds", "search", term] as const,
};

/** PostgREST returns one-to-one embeds as objects, but tolerate arrays too. */
function one<T>(value: T | T[] | null | undefined): T | null {
  if (Array.isArray(value)) return value[0] ?? null;
  return value ?? null;
}

export async function fetchFeedPage(filter: FeedFilter, page: number): Promise<FeedItem[]> {
  let query = supabase
    .from("insider_transactions")
    .select(`${TRANSACTION_COLUMNS}, company:companies!inner(id, ticker, company_name, cik, logo_url, in_universe)`)
    .eq("company.in_universe", true);
  if (filter === "key") query = query.neq("signal_direction", 0).gte("total_value", MIN_SIGNAL_VALUE);
  if (filter === "buys") query = query.eq("signal_direction", 1);
  if (filter === "sells") query = query.eq("signal_direction", -1);
  if (filter === "whales") query = query.neq("signal_direction", 0).gte("total_value", WHALE_MIN_VALUE);

  const from = page * FEED_PAGE_SIZE;
  const { data, error, status } = await query
    .order("filing_date", { ascending: false })
    .order("id", { ascending: false })
    .range(from, from + FEED_PAGE_SIZE - 1);
  if (error) throw toApiError(error, status);
  return (data ?? []).map((row) => ({ ...row, company: one(row.company) }));
}

/** Does a realtime row belong in the feed for this filter? */
export function matchesFeedFilter(
  item: Pick<InsiderTransaction, "signal_direction" | "total_value">,
  filter: FeedFilter,
) {
  switch (filter) {
    case "key":
      return item.signal_direction !== 0 && item.total_value >= MIN_SIGNAL_VALUE;
    case "buys":
      return item.signal_direction === 1;
    case "sells":
      return item.signal_direction === -1;
    case "whales":
      return item.signal_direction !== 0 && item.total_value >= WHALE_MIN_VALUE;
    default:
      return true;
  }
}

/** The largest discretionary insider purchases filed in the last `days` days. */
export async function fetchBiggestBuys(days = 7, limit = 10): Promise<BigBuy[]> {
  const since = new Date(Date.now() - days * 24 * 60 * 60 * 1000).toISOString();
  const { data, error, status } = await supabase
    .from("insider_transactions")
    .select(`${TRANSACTION_COLUMNS}, company:companies!inner(id, ticker, company_name, cik, logo_url, in_universe)`)
    .eq("company.in_universe", true)
    .eq("signal_direction", 1)
    .gte("filing_date", since)
    .gte("total_value", MIN_SIGNAL_VALUE)
    .order("total_value", { ascending: false })
    .limit(limit * 3);
  if (error) throw toApiError(error, status);
  const rows = (data ?? []).map((row) => ({ ...row, company: one(row.company) }));
  return collapseGroupFilings(rows).slice(0, limit);
}

const companySummaryCache = new Map<string, CompanySummary>();

/** Company ticker/name for realtime rows (which arrive without joins). */
export async function fetchCompanySummary(id: string): Promise<CompanySummary | null> {
  const cached = companySummaryCache.get(id);
  if (cached) return cached;
  const { data, error, status } = await supabase
    .from("companies")
    .select("id, ticker, company_name, cik, logo_url, in_universe")
    .eq("id", id)
    .maybeSingle();
  if (error) throw toApiError(error, status);
  if (data) companySummaryCache.set(id, data);
  return data;
}

/** The largest companies in the universe by market value (for the tape on Today). */
export async function fetchLargestCompanies(limit = 20): Promise<CompanySummary[]> {
  const { data, error, status } = await supabase
    .from("companies")
    .select("id, ticker, company_name, cik, logo_url, in_universe")
    .eq("in_universe", true)
    .not("market_cap", "is", null)
    // A company the market-cap job never reached still carries the column's placeholder.
    .not("market_cap_updated_at", "is", null)
    .order("market_cap", { ascending: false })
    .limit(limit);
  if (error) throw toApiError(error, status);
  return data ?? [];
}

export async function fetchCompany(id: string): Promise<CompanyDetail> {
  const { data, error, status } = await supabase
    .from("companies")
    .select("*, sentiment:sentiment_scores(*)")
    .eq("id", id)
    .maybeSingle();
  if (error) throw toApiError(error, status);
  if (!data) throw new ApiError("Company not found", 404);
  return { ...data, market_cap: knownMarketCap(data.market_cap, data.market_cap_updated_at), sentiment: one(data.sentiment) };
}

export async function fetchCompanyTransactions(
  companyId: string,
  scope: TradeScope = "key",
  limit = 20,
): Promise<InsiderTransaction[]> {
  let query = supabase.from("insider_transactions").select(TRANSACTION_COLUMNS).eq("company_id", companyId);
  if (scope === "key") query = query.neq("signal_direction", 0);
  const { data, error, status } = await query.order("filing_date", { ascending: false }).limit(limit);
  if (error) throw toApiError(error, status);
  return data ?? [];
}

/** Per-insider contributions to the Insider Signal ("Why this score"). */
export async function fetchSignalBreakdown(companyId: string): Promise<SignalContribution[]> {
  const { data, error, status } = await supabase.rpc("company_signal_breakdown", { target_company_id: companyId });
  if (error) throw toApiError(error, status);
  return (data ?? []).map((row) => ({
    ...row,
    total_value: Number(row.total_value) || 0,
    weighted_value: Number(row.weighted_value) || 0,
    avg_price: row.avg_price === null ? null : Number(row.avg_price),
    stake_change_pct: row.stake_change_pct === null ? null : Number(row.stake_change_pct),
    role_weight: Number(row.role_weight),
    size_factor: Number(row.size_factor),
    conviction: Number(row.conviction),
    points: Number(row.points) || 0,
  }));
}

const monthLabel = new Intl.DateTimeFormat("en-US", { month: "short" });

export async function fetchInsiderActivity(companyId: string, months = 12): Promise<ActivityPoint[]> {
  const { data, error, status } = await supabase.rpc("get_insider_activity", {
    target_company_id: companyId,
    months,
  });
  if (error) throw toApiError(error, status);
  return (data ?? []).map((row) => {
    const [y, m] = row.period_start.split("-").map(Number);
    return {
      month: row.period_start,
      label: monthLabel.format(new Date(y, m - 1, 1)),
      buys: Number(row.buy_value) || 0,
      sells: Number(row.sell_value) || 0,
      buyCount: Number(row.buy_count) || 0,
      sellCount: Number(row.sell_count) || 0,
      routineSells: Number(row.routine_sell_value) || 0,
      routineSellCount: Number(row.routine_sell_count) || 0,
    };
  });
}

/** Index companies ranked by the dollars insiders bought (or sold) on the open market in the last 90 days. */
export async function fetchLeaderboard(direction: SignalDirection, limit = 40): Promise<LeaderboardEntry[]> {
  const { data, error, status } = await supabase.rpc("get_insider_leaders", {
    direction: direction === "buying" ? 1 : -1,
    days: 90,
    max_rows: limit,
  });
  if (error) throw toApiError(error, status);
  return (data ?? []).map((r) => ({ ...r, buy_value: Number(r.buy_value), sell_value: Number(r.sell_value) }));
}

export async function fetchWatchlist(): Promise<WatchlistItem[]> {
  const { data, error, status } = await supabase
    .from("watchlists")
    .select(
      "id, created_at, muted, company:companies(id, ticker, company_name, cik, logo_url, in_universe)",
    )
    .order("created_at", { ascending: false });
  if (error) throw toApiError(error, status);
  return (data ?? []).map((row) => {
    const company = one(row.company);
    return {
      id: row.id,
      created_at: row.created_at,
      muted: row.muted,
      company,
    };
  });
}

/** The watchlist kept on this phone for someone without an account, with each company read from the backend. */
export async function fetchGuestWatchlist(): Promise<WatchlistItem[]> {
  const entries = await readGuestWatchlist();
  if (entries.length === 0) return [];
  const { data, error, status } = await supabase
    .from("companies")
    .select("id, ticker, company_name, cik, logo_url, in_universe")
    .in("id", entries.map((e) => e.company_id));
  if (error) throw toApiError(error, status);
  const byId = new Map((data ?? []).map((c) => [c.id, c]));
  return entries.flatMap((e) => {
    const company = byId.get(e.company_id);
    return company ? [{ id: guestRowId(e.company_id), created_at: e.created_at, muted: false, company }] : [];
  });
}

export async function addToWatchlist(companyId: string): Promise<void> {
  const { error, status } = await supabase.from("watchlists").insert({ company_id: companyId });
  // 23505 = already on the watchlist; treat as success.
  if (error && error.code !== "23505") throw toApiError(error, status);
}

export async function removeFromWatchlist(watchlistId: string): Promise<void> {
  const { error, status } = await supabase.from("watchlists").delete().eq("id", watchlistId);
  if (error) throw toApiError(error, status);
}

export function sanitizeSearchTerm(term: string): string {
  // Characters with meaning in PostgREST filter syntax are removed.
  return term.replace(/[^A-Za-z0-9 .&'-]/g, "").replace(/\s+/g, " ").trim().slice(0, 40);
}

export async function searchCompanies(rawTerm: string): Promise<CompanySummary[]> {
  const term = sanitizeSearchTerm(rawTerm);
  if (!term) return [];
  const { data, error, status } = await supabase
    .from("companies")
    .select("id, ticker, company_name, cik, logo_url, in_universe")
    .or(`ticker.ilike.${term}%,company_name.ilike.%${term}%`)
    .order("ticker")
    .limit(25);
  if (error) throw toApiError(error, status);
  const upper = term.toUpperCase();
  // Exact ticker first, then index companies, then the rest.
  const rank = (c: CompanySummary) =>
    (c.ticker === upper ? 0 : c.ticker.startsWith(upper) ? 1 : 2) * 2 + (c.in_universe ? 0 : 1);
  return [...(data ?? [])].sort((a, b) => rank(a) - rank(b) || a.ticker.localeCompare(b.ticker));
}

interface IngestCompanyReport {
  ticker: string | null;
  companyId: string | null;
  status: "ok" | "partial" | "error" | "skipped";
  upserted: number;
  error?: string;
}

/** Imports a ticker that is not tracked yet (SEC lookup + recent Form 4 backfill). */
export async function trackTicker(ticker: string): Promise<{ companyId: string; ticker: string; imported: number }> {
  const { data, error } = await supabase.functions.invoke<{ companies: IngestCompanyReport[]; error?: string }>(
    "fetch-sec-filings",
    { body: { tickers: [ticker] } },
  );
  if (error) {
    let message = error.message;
    let status = 0;
    if (error instanceof FunctionsHttpError) {
      status = error.context.status;
      try {
        const body = await error.context.json();
        message = body?.error ?? body?.companies?.[0]?.error ?? message;
      } catch {
        // keep the generic message
      }
    }
    throw new ApiError(message, status);
  }
  const report = data?.companies?.[0];
  if (!report || !report.companyId || report.status === "error") {
    throw new ApiError(report?.error ?? `Could not import ${ticker}`, 422);
  }
  return { companyId: report.companyId, ticker: report.ticker ?? ticker, imported: report.upserted };
}

export async function fetchProfile(userId: string): Promise<Profile | null> {
  const { data, error, status } = await supabase.from("profiles").select("*").eq("id", userId).maybeSingle();
  if (error) throw toApiError(error, status);
  return data;
}

/** Clears the user's push token only if it is still this device's. */
export async function clearProfilePushToken(userId: string, token: string): Promise<void> {
  const { error, status } = await supabase
    .from("profiles")
    .update({ expo_push_token: null, push_platform: null })
    .eq("id", userId)
    .eq("expo_push_token", token);
  if (error) throw toApiError(error, status);
}

export async function updateProfile(
  userId: string,
  patch: Partial<Pick<Profile, "expo_push_token" | "push_platform" | "whale_alerts_enabled" | "report_alerts_enabled">>,
): Promise<void> {
  const { error, status } = await supabase.from("profiles").upsert({ id: userId, ...patch }, { onConflict: "id" });
  if (error) throw toApiError(error, status);
}

export async function setWatchlistMuted(watchlistId: string, muted: boolean): Promise<void> {
  const { error, status } = await supabase.rpc("set_watchlist_muted", { p_watchlist_id: watchlistId, p_muted: muted });
  if (error) throw toApiError(error, status);
}

export async function fetchAlertPreferences(): Promise<AlertPreferences> {
  const { data, error, status } = await supabase.rpc("get_alert_preferences", {});
  if (error) throw toApiError(error, status);
  return data as unknown as AlertPreferences;
}

export async function updateAlertPreferences(patch: Partial<AlertPreferences>): Promise<AlertPreferences> {
  const { data, error, status } = await supabase.rpc("set_alert_preferences", { p: patch as Json });
  if (error) throw toApiError(error, status);
  return data as unknown as AlertPreferences;
}

/** Asks the backend to push a test alert to this account's registered devices. */
export async function sendTestAlert(): Promise<{ sent: number; devices: number }> {
  const { data, error } = await supabase.functions.invoke<{ success: boolean; sent?: number; devices?: number; error?: string }>(
    "analyze-filings",
    { body: { mode: "test-alert" } },
  );
  if (error) {
    let message = error.message;
    if (error instanceof FunctionsHttpError) {
      const body = await error.context.json().catch(() => null) as { error?: string } | null;
      if (body?.error) message = body.error;
    }
    throw new ApiError(message, 0);
  }
  if (!data?.success) throw new ApiError(data?.error ?? "No device received the test alert", 0);
  return { sent: data.sent ?? 0, devices: data.devices ?? 0 };
}

export interface WatchlistExtras {
  /** Latest published filing report per company. */
  reports: Record<string, { reportId: string; createdAt: string; newRisks?: number }>;
  /** Next earnings date per company (YYYY-MM-DD) and its session. */
  earnings: Record<string, { date: string; hour: string | null }>;
}

/** Report scores and next earnings dates for the companies on a watchlist (two small reads). */
export async function fetchWatchlistExtras(companyIds: string[], today: string): Promise<WatchlistExtras> {
  const extras: WatchlistExtras = { reports: {}, earnings: {} };
  if (companyIds.length === 0) return extras;
  const [reports, earnings] = await Promise.all([
    supabase
      .from("filing_reports")
      .select("id, company_id, report_score, score_label, new_risks, created_at")
      .in("company_id", companyIds)
      .order("created_at", { ascending: false })
      .limit(companyIds.length * 6),
    supabase
      .from("earnings_events")
      .select("company_id, report_date, hour")
      .in("company_id", companyIds)
      .gte("report_date", today)
      .is("eps_actual", null)
      .order("report_date", { ascending: true }),
  ]);
  if (reports.error) throw toApiError(reports.error, reports.status);
  if (earnings.error) throw toApiError(earnings.error, earnings.status);
  for (const r of reports.data ?? []) {
    if (!extras.reports[r.company_id]) {
      extras.reports[r.company_id] = { reportId: r.id, createdAt: r.created_at, newRisks: r.new_risks };
    }
  }
  for (const e of earnings.data ?? []) {
    if (e.report_date && !extras.earnings[e.company_id]) {
      extras.earnings[e.company_id] = { date: e.report_date, hour: e.hour };
    }
  }
  return extras;
}

/** True when the company's next earnings fall within `days` days of `today`. */
export function earningsSoon(extras: WatchlistExtras | undefined, companyId: string, today: string, days = 7): boolean {
  const e = extras?.earnings[companyId];
  if (!e) return false;
  const limit = new Date(`${today}T12:00:00Z`).getTime() + days * 86_400_000;
  return new Date(`${e.date}T12:00:00Z`).getTime() <= limit;
}

/** True when a filing report arrived in the last `days` days. */
export function newFiling(extras: WatchlistExtras | undefined, companyId: string, now = Date.now(), days = 7): boolean {
  const r = extras?.reports[companyId];
  return !!r && now - Date.parse(r.createdAt) <= days * 86_400_000;
}

/** Open-market insider buys and sales at the watched companies, filed in the last `days` days, newest first. */
export async function fetchWatchlistTrades(companyIds: string[], days = 60): Promise<InsiderTransaction[]> {
  if (companyIds.length === 0) return [];
  const since = new Date(Date.now() - days * 86_400_000).toISOString();
  const { data, error, status } = await supabase
    .from("insider_transactions")
    .select(TRANSACTION_COLUMNS)
    .in("company_id", companyIds)
    .neq("signal_direction", 0)
    .gte("total_value", MIN_SIGNAL_VALUE)
    .gte("filing_date", since)
    .order("filing_date", { ascending: false })
    .limit(200);
  if (error) throw toApiError(error, status);
  return data ?? [];
}

/**
 * Open-market purchases at these companies traded in the last `days` days,
 * in brief: who bought where. Buys only, so a run of sales cannot crowd them
 * out of the page.
 */
export async function fetchRecentBuyers(
  companyIds: string[],
  days = 90,
): Promise<Pick<InsiderTransaction, "id" | "company_id" | "insider_cik" | "reporting_owner_name">[]> {
  if (companyIds.length === 0) return [];
  const since = new Date(Date.now() - days * 86_400_000).toISOString().slice(0, 10);
  const { data, error, status } = await supabase
    .from("insider_transactions")
    .select("id, company_id, insider_cik, reporting_owner_name")
    .in("company_id", companyIds)
    .eq("signal_direction", 1)
    .gte("transaction_date", since)
    .order("transaction_date", { ascending: false })
    .limit(1000);
  if (error) throw toApiError(error, status);
  return data ?? [];
}

/** The most filings one profile loads; the screen says so when someone has more. */
export const INSIDER_TRADES_LIMIT = 300;

/**
 * Every filing by one person at the companies the app covers, newest first:
 * by their SEC number, or by exact name for rows that carry none.
 */
export async function fetchInsiderTrades(ref: InsiderRef, limit = INSIDER_TRADES_LIMIT): Promise<FeedItem[]> {
  let query = supabase
    .from("insider_transactions")
    .select(`${TRANSACTION_COLUMNS}, company:companies!inner(id, ticker, company_name, cik, logo_url, in_universe)`)
    .eq("company.in_universe", true);
  query = ref.cik ? query.eq("insider_cik", ref.cik) : query.is("insider_cik", null).eq("reporting_owner_name", ref.name);
  const { data, error, status } = await query
    .order("filing_date", { ascending: false })
    .order("id", { ascending: false })
    .limit(limit);
  if (error) throw toApiError(error, status);
  return (data ?? []).map((row) => ({ ...row, company: one(row.company) }));
}
