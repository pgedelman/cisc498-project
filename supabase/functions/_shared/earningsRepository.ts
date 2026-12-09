/** Supabase (PostgREST) access for the earnings job. */

import type { SupabaseClient } from "@supabase/supabase-js";
import type { CompanyRef, EarningsRepository, EarningsRow } from "./earnings.ts";

function check<T>(result: { data: T | null; error: { message: string } | null }, what: string): T {
  if (result.error) throw new Error(`${what}: ${result.error.message}`);
  return result.data as T;
}

const CHUNK = 200;

export class SupabaseEarningsRepository implements EarningsRepository {
  constructor(private readonly db: SupabaseClient) {}

  async companiesByTicker(tickers: string[]): Promise<CompanyRef[]> {
    const out: CompanyRef[] = [];
    for (let i = 0; i < tickers.length; i += CHUNK) {
      out.push(...check(
        await this.db.from("companies").select("id, ticker").in("ticker", tickers.slice(i, i + CHUNK)),
        "Loading companies by ticker",
      ) as CompanyRef[]);
    }
    return out;
  }

  async upsertEarnings(rows: EarningsRow[]): Promise<number> {
    let n = 0;
    for (let i = 0; i < rows.length; i += 500) {
      n += check(
        await this.db.rpc("upsert_earnings_events", { p_rows: rows.slice(i, i + 500) }),
        "Saving earnings",
      ) as number;
    }
    return n;
  }

  async refreshCandidates(kind: "profile" | "history", limit: number): Promise<CompanyRef[]> {
    return check(
      await this.db.rpc("earnings_refresh_candidates", { p_kind: kind, p_limit: limit }),
      "Loading companies to refresh",
    ) as CompanyRef[];
  }

  async saveProfile(companyId: string, profile: { logo_url: string | null; industry: string | null }): Promise<void> {
    check(
      await this.db.from("companies")
        .update({ ...profile, profile_checked_at: new Date().toISOString() })
        .eq("id", companyId),
      "Saving the company profile",
    );
  }

  async markEarningsChecked(companyIds: string[]): Promise<void> {
    if (companyIds.length === 0) return;
    check(
      await this.db.from("companies").update({ earnings_checked_at: new Date().toISOString() }).in("id", companyIds),
      "Updating earnings_checked_at",
    );
  }
}
