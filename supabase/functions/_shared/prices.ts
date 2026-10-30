/**
 * End-of-day prices for the charts, from Massive (formerly Polygon.io): the
 * "grouped daily" endpoint returns every US stock's bar for one date in one
 * call, so a day costs one request whatever the number of companies. The free
 * plan allows 5 calls a minute and about two years of history.
 */

const MASSIVE_BASE = "https://api.massive.com";

export interface DayBar {
  ticker: string;
  close: number;
  volume: number | null;
}

export interface PriceRepository {
  /** Days already fetched (holidays included, with 0 bars). */
  fetchedDays(from: string): Promise<Set<string>>;
  saveDay(day: string, bars: DayBar[]): Promise<number>;
}

export class MassiveClient {
  calls = 0;
  private last = 0;

  constructor(
    private readonly apiKey: string,
    private readonly fetchFn: typeof fetch = fetch,
    /** 5 calls a minute on the free plan. */
    private readonly spacingMs = 12_500,
  ) {}

  /** Every stock's bar for a date; [] on a market holiday; null when the call failed. */
  async groupedDaily(day: string): Promise<DayBar[] | null> {
    const wait = this.last + this.spacingMs - Date.now();
    if (this.last > 0 && wait > 0) await new Promise((r) => setTimeout(r, wait));
    this.last = Date.now();
    this.calls++;
    const url = `${MASSIVE_BASE}/v2/aggs/grouped/locale/us/market/stocks/${day}?adjusted=true`;
    try {
      const res = await this.fetchFn(url, { headers: { Authorization: `Bearer ${this.apiKey}` } });
      if (!res.ok) {
        console.warn(`[massive] grouped ${day} -> HTTP ${res.status}: ${(await res.text()).slice(0, 200)}`);
        return null;
      }
      const body = await res.json() as { results?: { T?: unknown; c?: unknown; v?: unknown }[] };
      return (body.results ?? []).flatMap((r) =>
        typeof r.T === "string" && typeof r.c === "number" && r.c > 0
          ? [{ ticker: r.T, close: r.c, volume: typeof r.v === "number" ? Math.round(r.v) : null }]
          : []
      );
    } catch (err) {
      console.warn(`[massive] grouped ${day} failed: ${(err as Error).message}`);
      return null;
    }
  }
}

const iso = (d: Date) => d.toISOString().slice(0, 10);

/**
 * Weekdays from `days` days ago to the last completed session, newest first.
 * Today counts once the US market has closed (after 21:30 UTC).
 */
export function sessionDays(now: Date, days: number): string[] {
  const out: string[] = [];
  const closed = now.getUTCHours() * 60 + now.getUTCMinutes() >= 21 * 60 + 30;
  for (let i = closed ? 0 : 1; i <= days; i++) {
    const d = new Date(now.getTime() - i * 86_400_000);
    const dow = d.getUTCDay();
    if (dow !== 0 && dow !== 6) out.push(iso(d));
  }
  return out;
}

export interface PriceRunReport {
  missing: number;
  fetched: string[];
  holidays: string[];
  failed: string[];
  rows: number;
  calls: number;
}

/** Fetches the newest missing session days first until the deadline or `maxCalls`. */
export async function runPrices(
  deps: { massive: MassiveClient; repo: PriceRepository },
  options: { days: number; maxCalls: number; deadline: number; now?: Date },
): Promise<PriceRunReport> {
  const days = sessionDays(options.now ?? new Date(), options.days);
  const fetched = await deps.repo.fetchedDays(days[days.length - 1] ?? iso(new Date()));
  const missing = days.filter((d) => !fetched.has(d));
  const report: PriceRunReport = { missing: missing.length, fetched: [], holidays: [], failed: [], rows: 0, calls: 0 };
  for (const day of missing) {
    // Leave room for the wait before the next call.
    if (report.calls >= options.maxCalls || Date.now() + 13_000 >= options.deadline) break;
    const bars = await deps.massive.groupedDaily(day);
    report.calls++;
    if (bars === null) {
      report.failed.push(day);
      // A rejected key or exhausted plan fails every day the same way: stop.
      if (report.failed.length >= 2 && report.fetched.length === 0) break;
      continue;
    }
    report.rows += await deps.repo.saveDay(day, bars);
    (bars.length === 0 ? report.holidays : report.fetched).push(day);
  }
  return report;
}
