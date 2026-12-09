import { retryKeyStats } from "../hooks/useKeyStats";
import { ApiError } from "../lib/errors";
import { fetchAnalystRatings, fetchKeyMetrics, fetchQuote, finnhubGet, FinnhubSocket, OPTIONAL_PER_MINUTE, resetFinnhubBudget, toFinnhubSymbol } from "../lib/finnhub";

class FakeSocket {
  static instances: FakeSocket[] = [];
  readyState = 0;
  sent: unknown[] = [];
  onopen: ((e: unknown) => void) | null = null;
  onmessage: ((e: { data: unknown }) => void) | null = null;
  onerror: ((e: unknown) => void) | null = null;
  onclose: ((e: { code?: number }) => void) | null = null;
  constructor(readonly url: string) {
    FakeSocket.instances.push(this);
  }
  send(data: string) {
    this.sent.push(JSON.parse(data));
  }
  close() {
    this.readyState = 3;
  }
  open() {
    this.readyState = 1;
    this.onopen?.({});
  }
  drop(code = 1006) {
    this.readyState = 3;
    this.onclose?.({ code });
  }
  receive(message: unknown) {
    this.onmessage?.({ data: JSON.stringify(message) });
  }
}

function makeSocket() {
  FakeSocket.instances = [];
  return new FinnhubSocket({
    apiKey: "test-key",
    createSocket: (url) => new FakeSocket(url),
    idleCloseMs: 1000,
    maxBackoffMs: 4000,
  });
}

beforeEach(() => jest.useFakeTimers());
afterEach(() => jest.useRealTimers());

it("maps SEC share classes to Finnhub symbols", () => {
  expect(toFinnhubSymbol("brk-b")).toBe("BRK.B");
});

it("connects lazily, subscribes on open and routes trades to listeners", () => {
  const socket = makeSocket();
  const trades: number[] = [];
  socket.subscribe("AAPL", (t) => trades.push(t.price));
  const ws = FakeSocket.instances[0];
  expect(ws.url).toBe("wss://ws.finnhub.io?token=test-key");

  ws.open();
  expect(ws.sent).toEqual([{ type: "subscribe", symbol: "AAPL" }]);
  expect(socket.getStatus()).toBe("open");

  ws.receive({ type: "trade", data: [{ s: "AAPL", p: 340.5, v: 10, t: 1 }, { s: "MSFT", p: 500, v: 1, t: 1 }] });
  ws.receive({ type: "ping" });
  expect(trades).toEqual([340.5]);
});

it("shares one subscription per symbol and unsubscribes after the last listener", () => {
  const socket = makeSocket();
  const unsubA = socket.subscribe("TSLA", () => {});
  const unsubB = socket.subscribe("TSLA", () => {});
  const ws = FakeSocket.instances[0];
  ws.open();
  expect(ws.sent).toEqual([{ type: "subscribe", symbol: "TSLA" }]);

  unsubA();
  expect(ws.sent).toHaveLength(1);
  unsubB();
  expect(ws.sent).toEqual([
    { type: "subscribe", symbol: "TSLA" },
    { type: "unsubscribe", symbol: "TSLA" },
  ]);

  jest.advanceTimersByTime(1000);
  expect(socket.getStatus()).toBe("idle");
});

it("reconnects with backoff and re-subscribes after a dropped connection", () => {
  const socket = makeSocket();
  socket.subscribe("NVDA", () => {});
  FakeSocket.instances[0].open();
  FakeSocket.instances[0].drop();
  expect(socket.getStatus()).toBe("reconnecting");
  expect(FakeSocket.instances).toHaveLength(1);

  jest.advanceTimersByTime(1500);
  expect(FakeSocket.instances).toHaveLength(2);
  FakeSocket.instances[1].open();
  expect(FakeSocket.instances[1].sent).toEqual([{ type: "subscribe", symbol: "NVDA" }]);
});

it("pauses while offline and resumes with the same subscriptions", () => {
  const socket = makeSocket();
  socket.subscribe("AMD", () => {});
  FakeSocket.instances[0].open();

  socket.pause();
  expect(socket.getStatus()).toBe("paused");
  jest.advanceTimersByTime(60_000);
  expect(FakeSocket.instances).toHaveLength(1);

  socket.resume();
  expect(FakeSocket.instances).toHaveLength(2);
  FakeSocket.instances[1].open();
  expect(FakeSocket.instances[1].sent).toEqual([{ type: "subscribe", symbol: "AMD" }]);
});

it("reports unavailable without an API key", () => {
  const socket = new FinnhubSocket({ apiKey: "", createSocket: (url) => new FakeSocket(url) });
  socket.subscribe("AAPL", () => {});
  expect(socket.getStatus()).toBe("unavailable");
});

describe("Finnhub REST reads for Key stats", () => {
  const realFetch = globalThis.fetch;
  let calls: { url: string; init?: RequestInit }[] = [];
  const answer = (status: number, body: unknown) => {
    calls = [];
    globalThis.fetch = jest.fn(async (url: RequestInfo | URL, init?: RequestInit) => {
      calls.push({ url: String(url), init });
      return { status, ok: status >= 200 && status < 300, json: async () => body } as Response;
    }) as typeof fetch;
  };
  beforeEach(() => resetFinnhubBudget());
  afterEach(() => {
    globalThis.fetch = realFetch;
    jest.useRealTimers();
  });

  it("asks with the key in a header, never in the address, and the symbol in Finnhub's form", async () => {
    answer(200, { metric: { peTTM: 21.5, "52WeekHigh": 500, "52WeekLow": 400 } });
    const m = await fetchKeyMetrics("brk-b", "secret-key");
    expect(m).toMatchObject({ pe: 21.5, high: 500, low: 400 });
    expect(calls[0].url).toBe("https://finnhub.io/api/v1/stock/metric?symbol=BRK.B&metric=all");
    expect(calls[0].url).not.toMatch(/token=/);
    expect((calls[0].init?.headers as Record<string, string>)["X-Finnhub-Token"]).toBe("secret-key");
  });

  it("reads the latest month of ratings", async () => {
    answer(200, [{ buy: 9, hold: 3, period: "2026-11-01", sell: 0, strongBuy: 3, strongSell: 0, symbol: "STWD" }]);
    expect(await fetchAnalystRatings("STWD", "k")).toEqual({ period: "2026-11-01", strongBuy: 3, buy: 9, hold: 3, sell: 0, strongSell: 0 });
    expect(calls[0].url).toBe("https://finnhub.io/api/v1/stock/recommendation?symbol=STWD");
  });

  it("is null, not an error, when Finnhub has nothing for the symbol", async () => {
    answer(200, { metric: {}, metricType: "all", series: {}, symbol: "ZZZZ" });
    expect(await fetchKeyMetrics("ZZZZ", "k")).toBeNull();
    answer(200, []);
    expect(await fetchAnalystRatings("ZZZZ", "k")).toBeNull();
  });

  it("fails as an ApiError the cache can tell apart: no key, rate limit, refusal, offline", async () => {
    answer(200, {});
    await expect(finnhubGet("/stock/metric", { symbol: "X" }, "")).rejects.toMatchObject({ status: 503 });
    expect(calls).toHaveLength(0);
    answer(429, {});
    await expect(fetchKeyMetrics("X", "k")).rejects.toMatchObject({ status: 429 });
    resetFinnhubBudget(); // a 429 spends the minute (below)
    answer(403, { error: "You don't have access to this resource." });
    await expect(fetchAnalystRatings("X", "k")).rejects.toMatchObject({ status: 403 });
    globalThis.fetch = jest.fn(async () => {
      throw new TypeError("Network request failed");
    }) as typeof fetch;
    await expect(fetchKeyMetrics("X", "k")).rejects.toMatchObject({ status: 0 });
  });

  it("leaves the live quotes room: after any 429 the stats stay away for a minute", async () => {
    jest.useFakeTimers({ now: Date.parse("2026-11-20T15:00:00Z"), doNotFake: ["setTimeout", "clearTimeout"] });
    answer(429, {});
    await expect(fetchQuote("AAPL", "k")).rejects.toMatchObject({ status: 429 });
    answer(200, { metric: { peTTM: 10 } });
    await expect(fetchKeyMetrics("AAPL", "k")).rejects.toMatchObject({ status: 429 });
    await expect(fetchAnalystRatings("AAPL", "k")).rejects.toMatchObject({ status: 429 });
    expect(calls).toHaveLength(0);
    jest.setSystemTime(Date.parse("2026-11-20T15:01:01Z"));
    expect(await fetchKeyMetrics("AAPL", "k")).toMatchObject({ pe: 10 });
    expect(calls).toHaveLength(1);
  });

  it("takes at most its share of any minute, and the quotes are never held back", async () => {
    jest.useFakeTimers({ now: Date.parse("2026-11-20T15:00:00Z"), doNotFake: ["setTimeout", "clearTimeout"] });
    answer(200, { metric: { peTTM: 10 } });
    for (let i = 0; i < OPTIONAL_PER_MINUTE; i++) await fetchKeyMetrics(`T${i}`, "k");
    await expect(fetchKeyMetrics("ONE-MORE", "k")).rejects.toMatchObject({ status: 429 });
    expect(calls).toHaveLength(OPTIONAL_PER_MINUTE);
    answer(200, { c: 100, d: 1, dp: 1, h: 101, l: 99, o: 99, pc: 99, t: 1 });
    expect((await fetchQuote("AAPL", "k")).current).toBe(100);
    jest.setSystemTime(Date.parse("2026-11-20T15:01:00Z"));
    answer(200, { metric: { peTTM: 10 } });
    expect(await fetchKeyMetrics("ONE-MORE", "k")).toMatchObject({ pe: 10 });
  });

  it("tries again once for a dropped connection, never for a limit, a missing key or a refusal", () => {
    expect(retryKeyStats(0, new ApiError("offline", 0))).toBe(true);
    expect(retryKeyStats(0, new ApiError("server", 502))).toBe(true);
    expect(retryKeyStats(1, new ApiError("offline", 0))).toBe(false);
    for (const status of [401, 403, 404, 429, 503]) expect(retryKeyStats(0, new ApiError("no", status))).toBe(false);
  });
});
