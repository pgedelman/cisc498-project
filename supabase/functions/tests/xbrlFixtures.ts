/** Loads the gzipped SEC company facts in fixtures/xbrl (see its README). */

import type { CompanyFacts } from "../_shared/xbrl.ts";

const XBRL = new URL("./fixtures/xbrl/", import.meta.url);

export async function loadCompanyFacts(ticker: string): Promise<CompanyFacts> {
  const bytes = await Deno.readFile(new URL(`companyfacts_${ticker}.json.gz`, XBRL));
  return JSON.parse(await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream("gzip"))).text());
}
