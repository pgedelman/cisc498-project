/**
 * Finnhub market data: a shared WebSocket for live trades plus a REST quote
 * fallback (last price / previous close) for when markets are closed, the
 * socket is down, or the device is offline.
 *
 * One socket is shared by every screen (the company page, and the tape on
 * Today, which streams at most 22 symbols and only while Today is in front).
 * Symbols are reference-counted: the
 * first listener subscribes, the last one unsubscribes, and the socket closes
 * after a short idle period. Dropped connections reconnect with exponential
 * backoff and re-subscribe automatically.
 */

import { env } from "../config/env";
import { ApiError } from "./errors";
import { type AnalystRatings, type KeyMetrics, parseAnalystRatings, parseKeyMetrics } from "./keyStats";

export interface Trade {
  symbol: string;
  price: number;
  volume: number;
  timestamp: number;
}

export interface Quote {
  current: number;
  change: number | null;
  percentChange: number | null;
  high: number | null;
  low: number | null;
  open: number | null;
  previousClose: number | null;
  timestamp: number | null;
}

export type SocketStatus = "idle" | "connecting" | "open" | "reconnecting" | "paused" | "unavailable";

type TradeListener = (trade: Trade) => void;
type StatusListener = (status: SocketStatus) => void;

interface SocketLike {
  readyState: number;
  send(data: string): void;
  close(code?: number, reason?: string): void;
  onopen: ((event: unknown) => void) | null;
  onmessage: ((event: { data: unknown }) => void) | null;
  onerror: ((event: unknown) => void) | null;
  onclose: ((event: { code?: number; reason?: string }) => void) | null;
}

const OPEN = 1;
const FINNHUB_WS_URL = "wss://ws.finnhub.io";
const FINNHUB_REST_URL = "https://finnhub.io/api/v1";

/** SEC share-class tickers use dashes (BRK-B); Finnhub uses dots (BRK.B). */
export function toFinnhubSymbol(ticker: string): string {
  return ticker.trim().toUpperCase().replace(/-/g, ".");
}

export interface FinnhubSocketOptions {
  apiKey: string;
  createSocket?: (url: string) => SocketLike;
  log?: (message: string) => void;
  idleCloseMs?: number;
  maxBackoffMs?: number;
  /** Most symbols streamed at once; a subscription past it is refused. */
  maxSymbols?: number;
}

/** Finnhub's free plan streams at most 50 symbols on one connection. */
export const FINNHUB_MAX_SYMBOLS = 50;

export class FinnhubSocket {
  private socket: SocketLike | null = null;
  private readonly listeners = new Map<string, Set<TradeListener>>();
  private readonly statusListeners = new Set<StatusListener>();
  private status: SocketStatus = "idle";
  private paused = false;
  private attempt = 0;
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private idleTimer: ReturnType<typeof setTimeout> | null = null;
  private tradeLogCount = 0;
  private readonly createSocket: (url: string) => SocketLike;
  private readonly log: (message: string) => void;
  private readonly idleCloseMs: number;
  private readonly maxBackoffMs: number;
  private readonly maxSymbols: number;

  constructor(private readonly options: FinnhubSocketOptions) {
    this.createSocket = options.createSocket ?? ((url) => new WebSocket(url) as unknown as SocketLike);
    this.log = options.log ?? (() => {});
    this.idleCloseMs = options.idleCloseMs ?? 15_000;
    this.maxBackoffMs = options.maxBackoffMs ?? 30_000;
    this.maxSymbols = options.maxSymbols ?? FINNHUB_MAX_SYMBOLS;
    if (!options.apiKey) this.status = "unavailable";
  }

  getStatus(): SocketStatus {
    return this.status;
  }

  onStatus(listener: StatusListener): () => void {
    this.statusListeners.add(listener);
    return () => this.statusListeners.delete(listener);
  }

  subscribe(ticker: string, listener: TradeListener): () => void {
    const symbol = toFinnhubSymbol(ticker);
    let set = this.listeners.get(symbol);
    if (!set) {
      // The plan's limit: one more symbol would be refused by the server (or drop the connection), so it is not asked for.
      if (this.listeners.size >= this.maxSymbols) {
        this.log(`[finnhub] not streaming ${symbol}: ${this.maxSymbols} symbols already subscribed`);
        return () => {};
      }
      set = new Set();
      this.listeners.set(symbol, set);
      this.send({ type: "subscribe", symbol });
    }
    set.add(listener);
    this.clearIdleTimer();
    this.ensureConnected();

    return () => {
      const current = this.listeners.get(symbol);
      if (!current) return;
      current.delete(listener);
      if (current.size === 0) {
        this.listeners.delete(symbol);
        this.send({ type: "unsubscribe", symbol });
        this.log(`[finnhub] unsubscribed ${symbol}`);
        if (this.listeners.size === 0) this.scheduleIdleClose();
      }
    };
  }

  /** Disconnects without forgetting subscriptions (app backgrounded / offline). */
  pause(): void {
    if (this.paused) return;
    this.paused = true;
    this.clearReconnectTimer();
    this.clearIdleTimer();
    this.closeSocket("paused");
    if (this.options.apiKey) this.setStatus("paused");
  }

  resume(): void {
    if (!this.paused) return;
    this.paused = false;
    this.attempt = 0;
    if (this.listeners.size > 0) this.ensureConnected();
    else if (this.options.apiKey) this.setStatus("idle");
  }

  private setStatus(status: SocketStatus) {
    if (this.status === status) return;
    this.status = status;
    this.statusListeners.forEach((l) => l(status));
  }

  private ensureConnected() {
    if (!this.options.apiKey) {
      this.setStatus("unavailable");
      return;
    }
    if (this.paused || this.socket || this.reconnectTimer) return;
    this.connect();
  }

  private connect() {
    this.setStatus(this.attempt > 0 ? "reconnecting" : "connecting");
    this.log(`[finnhub] connecting (attempt ${this.attempt + 1})`);
    const socket = this.createSocket(`${FINNHUB_WS_URL}?token=${encodeURIComponent(this.options.apiKey)}`);
    this.socket = socket;

    socket.onopen = () => {
      if (this.socket !== socket) return;
      this.attempt = 0;
      this.setStatus("open");
      this.log(`[finnhub] connected; subscribing ${[...this.listeners.keys()].join(", ") || "(none)"}`);
      for (const symbol of this.listeners.keys()) this.send({ type: "subscribe", symbol });
    };
    socket.onmessage = (event) => this.handleMessage(event.data);
    socket.onerror = () => {
      this.log("[finnhub] socket error");
    };
    socket.onclose = (event) => {
      if (this.socket !== socket) return;
      this.socket = null;
      this.log(`[finnhub] closed (code ${event?.code ?? "?"})`);
      if (!this.paused && this.listeners.size > 0) this.scheduleReconnect();
      else if (!this.paused) this.setStatus("idle");
    };
  }

  private handleMessage(raw: unknown) {
    let message: { type?: string; data?: { s: string; p: number; v: number; t: number }[]; msg?: string };
    try {
      message = JSON.parse(String(raw));
    } catch {
      return;
    }
    if (message.type === "trade" && Array.isArray(message.data)) {
      for (const d of message.data) {
        const listeners = this.listeners.get(d.s);
        if (!listeners || !Number.isFinite(d.p)) continue;
        const trade: Trade = { symbol: d.s, price: d.p, volume: d.v, timestamp: d.t };
        if (this.tradeLogCount++ % 25 === 0) this.log(`[finnhub] trade ${d.s} ${d.p} x${d.v}`);
        listeners.forEach((l) => l(trade));
      }
    } else if (message.type === "error") {
      this.log(`[finnhub] server error: ${message.msg ?? "unknown"}`);
    }
  }

  private scheduleReconnect() {
    this.clearReconnectTimer();
    const base = Math.min(this.maxBackoffMs, 1000 * 2 ** this.attempt);
    const delay = Math.round(base * (0.8 + Math.random() * 0.4));
    this.attempt++;
    this.setStatus("reconnecting");
    this.log(`[finnhub] reconnecting in ${delay} ms`);
    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null;
      if (!this.paused && this.listeners.size > 0) this.connect();
    }, delay);
  }

  private scheduleIdleClose() {
    this.clearIdleTimer();
    this.idleTimer = setTimeout(() => {
      this.idleTimer = null;
      if (this.listeners.size === 0) {
        this.clearReconnectTimer();
        this.closeSocket("idle");
        if (!this.paused) this.setStatus("idle");
      }
    }, this.idleCloseMs);
  }

  private send(message: { type: "subscribe" | "unsubscribe"; symbol: string }) {
    if (this.socket?.readyState === OPEN) {
      this.socket.send(JSON.stringify(message));
      if (message.type === "subscribe") this.log(`[finnhub] subscribed ${message.symbol}`);
    }
  }

  private closeSocket(reason: string) {
    const socket = this.socket;
    this.socket = null;
    if (socket) {
      socket.onclose = null;
      socket.onmessage = null;
      try {
        socket.close(1000, reason);
      } catch {
        // already closed
      }
    }
  }

  private clearReconnectTimer() {
    if (this.reconnectTimer) clearTimeout(this.reconnectTimer);
    this.reconnectTimer = null;
  }

  private clearIdleTimer() {
    if (this.idleTimer) clearTimeout(this.idleTimer);
    this.idleTimer = null;
  }
}

export const finnhubSocket = new FinnhubSocket({
  apiKey: env.finnhubApiKey,
  log: __DEV__ ? (message) => console.log(message) : undefined,
});

const nullable = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : null);

/** Latest quote from Finnhub REST. Throws ApiError(404) for unknown symbols, 429 when rate limited. */
export async function fetchQuote(ticker: string, apiKey: string = env.finnhubApiKey): Promise<Quote> {
  if (!apiKey) throw new ApiError("Live prices are not configured", 503);
  let res: Response;
  try {
    res = await fetch(`${FINNHUB_REST_URL}/quote?symbol=${encodeURIComponent(toFinnhubSymbol(ticker))}`, {
      headers: { "X-Finnhub-Token": apiKey },
    });
  } catch {
    throw new ApiError("Network unavailable", 0);
  }
  if (res.status === 429) {
    spentUntil = Date.now() + REST_COOLDOWN_MS;
    throw new ApiError("Price feed rate limit reached", 429);
  }
  if (!res.ok) throw new ApiError(`Quote request failed (${res.status})`, res.status);
  const body = (await res.json()) as Record<string, unknown>;
  const current = nullable(body.c);
  // Finnhub answers unknown symbols with all-zero quotes.
  if (!current) throw new ApiError(`No quote available for ${ticker}`, 404);
  return {
    current,
    change: nullable(body.d),
    percentChange: nullable(body.dp),
    high: nullable(body.h),
    low: nullable(body.l),
    open: nullable(body.o),
    previousClose: nullable(body.pc),
    timestamp: nullable(body.t),
  };
}

/** A REST answer that has not come in this long is given up on: a stat waits for it, and a stat can go without. */
const REST_TIMEOUT_MS = 8000;

/**
 * The free plan allows 60 REST calls a minute, and the live quotes come first. After any 429 the
 * minute is spent: reads that can wait (the Key stats card's) stay away until it has passed, and
 * they never take more than `OPTIONAL_PER_MINUTE` of any minute themselves (a dozen company pages).
 */
const REST_COOLDOWN_MS = 60_000;
export const OPTIONAL_PER_MINUTE = 24;
let spentUntil = 0;
const optionalCalls: number[] = [];

/** For tests: a fresh minute. */
export function resetFinnhubBudget() {
  spentUntil = 0;
  optionalCalls.length = 0;
}

/** Whether a read that can wait may be made now; counts it when it may. */
function optionalAllowed(now: number): boolean {
  if (now < spentUntil) return false;
  while (optionalCalls.length && now - optionalCalls[0] >= 60_000) optionalCalls.shift();
  if (optionalCalls.length >= OPTIONAL_PER_MINUTE) return false;
  optionalCalls.push(now);
  return true;
}

/**
 * One GET from Finnhub's REST API, the key in a header (never in the address). Throws ApiError:
 * 503 without a key, 0 offline or timed out, 429 rate limited (the free plan allows 60 a minute,
 * shared with the quotes), otherwise the status. An `optional` read is refused as a 429 without
 * asking when the minute is spent or its share of it is used, so the live quotes always have room.
 */
export async function finnhubGet(
  path: string,
  params: Record<string, string>,
  apiKey: string = env.finnhubApiKey,
  { optional = false }: { optional?: boolean } = {},
): Promise<unknown> {
  if (!apiKey) throw new ApiError("Market data is not configured", 503);
  if (optional && !optionalAllowed(Date.now())) throw new ApiError("Market data budget spent for this minute", 429);
  const query = Object.entries(params)
    .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v)}`)
    .join("&");
  const controller = typeof AbortController === "function" ? new AbortController() : null;
  const timer = controller ? setTimeout(() => controller.abort(), REST_TIMEOUT_MS) : null;
  let res: Response;
  try {
    res = await fetch(`${FINNHUB_REST_URL}${path}?${query}`, { headers: { "X-Finnhub-Token": apiKey }, signal: controller?.signal });
  } catch {
    throw new ApiError("Network unavailable", 0);
  } finally {
    if (timer) clearTimeout(timer);
  }
  if (res.status === 429) {
    spentUntil = Date.now() + REST_COOLDOWN_MS;
    throw new ApiError("Market data rate limit reached", 429);
  }
  if (!res.ok) throw new ApiError(`Market data request failed (${res.status})`, res.status);
  try {
    return await res.json();
  } catch {
    throw new ApiError("Market data could not be read", 502);
  }
}

/** A company's 52-week high and low, P/E, dividend yield and market value (`parseKeyMetrics`), or null when Finnhub has none. */
export async function fetchKeyMetrics(ticker: string, apiKey: string = env.finnhubApiKey): Promise<KeyMetrics | null> {
  return parseKeyMetrics(await finnhubGet("/stock/metric", { symbol: toFinnhubSymbol(ticker), metric: "all" }, apiKey, { optional: true }));
}

/** The latest month of analyst ratings (`parseAnalystRatings`), or null when nobody rates the stock. */
export async function fetchAnalystRatings(ticker: string, apiKey: string = env.finnhubApiKey): Promise<AnalystRatings | null> {
  return parseAnalystRatings(await finnhubGet("/stock/recommendation", { symbol: toFinnhubSymbol(ticker) }, apiKey, { optional: true }));
}
