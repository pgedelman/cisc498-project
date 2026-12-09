import { insidersLead, sameStory, todayHero } from "../lib/leadStories";

const trade = (id: string, company_id: string, signal_direction: number, total_value: number) => ({ id, company_id, signal_direction, total_value });

describe("lead stories", () => {
  // Today's story: the CEO's $14.7M buy of Starwood (STWD), the largest buy of the week.
  const hero = trade("hero", "stwd", 1, 14_700_000);

  it("Today leads with the first of the week's biggest buys", () => {
    expect(todayHero([hero, trade("b", "x", 1, 2_000_000)])?.id).toBe("hero");
    expect(todayHero([])).toBeNull();
    expect(todayHero(undefined)).toBeNull();
  });

  it("a buy at the same company is the same story; a sale there is not", () => {
    expect(sameStory(trade("a", "stwd", 1, 1_249_000), hero)).toBe(true);
    expect(sameStory(trade("a", "stwd", -1, 5_000_000), hero)).toBe(false);
    expect(sameStory(trade("a", "pkg", 1, 20_000_000), hero)).toBe(false);
    expect(sameStory(trade("a", "stwd", 1, 1), null)).toBe(false);
  });

  it("Insiders skips Today's story and leads with the next biggest trade", () => {
    // The feed's newest page: the same Starwood buy filed in two lots, a director's buy there too, and other trades.
    const items = [
      trade("lot1", "stwd", 1, 12_000_000),
      trade("lot2", "stwd", 1, 2_700_000),
      trade("dir", "stwd", 1, 2_000_000),
      trade("pkg", "pkg", -1, 330_000),
      trade("nxst", "nxst", 1, 4_150_000),
      trade("award", "msft", 0, 90_000_000),
    ];
    const { lead, skipped } = insidersLead(items, hero);
    expect(lead?.id).toBe("nxst");
    expect(skipped).toBe(true);
  });

  it("never picks a trade that tells Today's story, whatever the list", () => {
    // A seeded shuffle of trades at a handful of companies, both directions.
    let seed = 7;
    const rand = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    for (let run = 0; run < 200; run++) {
      const companies = ["stwd", "pkg", "nxst", "road", "wmt"];
      const items = Array.from({ length: 1 + Math.floor(rand() * 12) }, (_, i) =>
        trade(`t${i}`, companies[Math.floor(rand() * companies.length)], [1, -1, 0][Math.floor(rand() * 3)], Math.round(rand() * 20_000_000)),
      );
      const { lead } = insidersLead(items, hero);
      if (lead) expect(sameStory(lead, hero)).toBe(false);
    }
  });

  it("leads with the biggest trade when it is bigger than Today's story, and does not call it 'next'", () => {
    const { lead, skipped } = insidersLead([trade("sale", "talo", -1, 45_800_000), trade("lot", "stwd", 1, 14_700_000)], hero);
    expect(lead?.id).toBe("sale");
    expect(skipped).toBe(false);
  });

  it("with no hero known, it is the plain biggest trade", () => {
    const { lead, skipped } = insidersLead([trade("lot", "stwd", 1, 14_700_000), trade("b", "x", 1, 1_000_000)], null);
    expect(lead?.id).toBe("lot");
    expect(skipped).toBe(false);
  });

  it("nothing leads a list with only Today's story or no open-market trade", () => {
    expect(insidersLead([trade("lot", "stwd", 1, 14_700_000)], hero).lead).toBeNull();
    expect(insidersLead([trade("award", "x", 0, 1_000_000)], hero).lead).toBeNull();
    expect(insidersLead([], hero).lead).toBeNull();
  });
});
