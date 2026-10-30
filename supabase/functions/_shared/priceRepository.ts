/** Supabase (PostgREST) access for the price job. */

import type { SupabaseClient } from "@supabase/supabase-js";
import type { DayBar, PriceRepository } from "./prices.ts";

export class SupabasePriceRepository implements PriceRepository {
  constructor(private readonly db: SupabaseClient) {}

  async fetchedDays(from: string): Promise<Set<string>> {
    const { data, error } = await this.db.rpc("fetched_price_days", { p_from: from });
    if (error) throw new Error(`Loading fetched price days: ${error.message}`);
    return new Set((data ?? []) as string[]);
  }

  async saveDay(day: string, bars: DayBar[]): Promise<number> {
    const { data, error } = await this.db.rpc("upsert_daily_prices", { p_day: day, p_bars: bars });
    if (error) throw new Error(`Saving prices for ${day}: ${error.message}`);
    return data as number;
  }
}
