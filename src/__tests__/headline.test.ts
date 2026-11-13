import { buyHeadline, roleSubject, shortCompany, shortOwner, spelledAmount, stakePhrase, tradeHeadline } from "../lib/headline";

describe("headline wording", () => {
  it("drops legal suffixes from company names", () => {
    expect(shortCompany("Coca-Cola Co")).toBe("Coca-Cola");
    expect(shortCompany("JPMorgan Chase & Co")).toBe("JPMorgan Chase");
    expect(shortCompany("CATERPILLAR INC")).toBe("Caterpillar");
    expect(shortCompany("", "KO")).toBe("KO");
  });

  it("shortens funds but leaves people alone", () => {
    expect(shortOwner("Harbor Point Capital LP")).toBe("Harbor Point Capital");
    expect(shortOwner("Doe Jane")).toBe("Doe Jane");
  });

  it("spells out amounts", () => {
    expect(spelledAmount(48_200_000)).toBe("$48.2\u00A0million");
    expect(spelledAmount(2_000_000_000)).toBe("$2\u00A0billion");
    expect(spelledAmount(830_400)).toBe("$830,000");
  });

  it("names the insider by role", () => {
    expect(roleSubject("CEO")).toBe("The CEO");
    expect(roleSubject("Director")).toBe("A director");
    expect(roleSubject("10% owner")).toBe("A 10% owner");
    expect(roleSubject("Officer")).toBe("An officer");
    expect(roleSubject(null)).toBe("An insider");
  });

  it("writes the story of the day in three parts", () => {
    expect(buyHeadline({ role: "10% owner", value: 48_200_000, company: "Coca-Cola", recent: true }).join("")).toBe(
      "A 10% owner just put $48.2\u00A0million into Coca\u2011Cola.",
    );
  });

  it("writes list rows as headlines", () => {
    expect(tradeHeadline({ company: "Caterpillar", role: "Director", kind: "buy", action: "Bought" })).toBe("Caterpillar director buys");
    expect(tradeHeadline({ company: "Pfizer", role: "CEO", kind: "sell", action: "Sold" })).toBe("Pfizer's CEO sells");
    expect(tradeHeadline({ company: "Tesla", role: null, kind: "award", action: "Stock award" })).toBe("Tesla insider: stock award");
  });

  it("rephrases stake notes", () => {
    expect(stakePhrase("+51% stake")).toBe("stake up 51%");
    expect(stakePhrase("Sold 13% of stake")).toBe("sold 13% of stake");
    expect(stakePhrase(null)).toBeNull();
  });
});
