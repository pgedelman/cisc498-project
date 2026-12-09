import { affiliations, affiliationText, insiderKey, insiderName, insiderRef, topInsider } from "../lib/insider";

const row = (over: Record<string, unknown> = {}) => ({
  insider_cik: "0001" as string | null,
  reporting_owner_name: "DOE JANE",
  owner_title: "Director" as string | null,
  signal_direction: 1,
  total_value: 100_000,
  transaction_date: "2026-09-18",
  filing_date: "2026-09-19T12:00:00Z",
  company: { id: "c1", ticker: "CRM" } as { id: string; ticker: string } | null,
  ...over,
});

describe("insiders", () => {
  it("identifies a person by SEC number, or by exact name without one", () => {
    expect(insiderRef(row())).toEqual({ cik: "0001", name: "DOE JANE" });
    expect(insiderKey({ cik: "0001", name: "DOE JANE" })).toBe("cik:0001");
    expect(insiderKey({ cik: null, name: " Doe Jane" })).toBe("name:doe jane");
    expect(insiderRef({ reporting_owner_name: "X" })).toEqual({ cik: null, name: "X" });
  });

  it("writes names as the rest of the app does", () => {
    expect(insiderName("HUANG JEN HSUN")).toBe("Jen Hsun Huang");
    expect(insiderName("Harbor Point Capital LP")).toBe("Harbor Point Capital");
    expect(insiderName(null)).toBe("Unknown");
  });

  it("lists the companies someone files at, newest first, with the role at each", () => {
    const list = affiliations([
      row({ filing_date: "2026-08-01T00:00:00Z" }),
      row({ filing_date: "2026-10-01T00:00:00Z", owner_title: null }),
      row({ filing_date: "2026-09-01T00:00:00Z", company: { id: "c2", ticker: "KO" }, owner_title: "Chief Executive Officer" }),
      row({ company: null }),
    ]);
    expect(list.map((a) => [a.company.ticker, a.role, a.filings, a.latest.slice(0, 10)])).toEqual([
      ["CRM", "Director", 2, "2026-10-01"],
      ["KO", "CEO", 1, "2026-09-01"],
    ]);
  });

  it("says what they are there", () => {
    expect(affiliationText("Director", "Salesforce")).toBe("Director at Salesforce");
    expect(affiliationText("10% owner", "Republic Services")).toBe("10% owner of Republic Services");
    expect(affiliationText(null, "Intel")).toBe("Files at Intel");
  });

  it("finds who put the most money in, or took the most out", () => {
    const trades = [
      row({ total_value: 300_000 }),
      row({ total_value: 300_000, transaction_date: "2026-09-19" }),
      row({ insider_cik: "0002", reporting_owner_name: "ROE RICHARD", owner_title: "CEO", total_value: 500_000 }),
      row({ insider_cik: "0003", reporting_owner_name: "POE ANN", total_value: 9_000_000, signal_direction: -1 }),
      row({ insider_cik: "0004", reporting_owner_name: "OLD BUY", total_value: 9_000_000, transaction_date: "2026-01-02" }),
      row({ insider_cik: "0005", reporting_owner_name: "AWARD", total_value: 9_000_000, signal_direction: 0 }),
    ];
    expect(topInsider(trades, "buying", "2026-08-01")).toEqual({ ref: { cik: "0001", name: "DOE JANE" }, role: "Director", total: 600_000, days: 2 });
    expect(topInsider(trades, "selling")?.ref.name).toBe("POE ANN");
    expect(topInsider(trades, "buying")?.ref.name).toBe("OLD BUY");
    expect(topInsider([], "buying")).toBeNull();
  });
});
