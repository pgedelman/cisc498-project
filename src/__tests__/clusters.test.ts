import { rowMarkers } from "../components/RowChart";
import { clusterFeed, clusterHeadline, clusterRoles } from "../lib/clusters";

const trade = (id: string, company: string, owner: string, filed: string, direction = 1, value = 100_000) => ({
  id,
  company_id: company,
  filing_date: `${filed}T15:00:00Z`,
  transaction_date: filed,
  reporting_owner_name: owner,
  owner_title: "Director",
  signal_direction: direction,
  total_value: value,
});

describe("clusterFeed", () => {
  it("folds insiders of one company buying within a few days into one row, where the newest trade was", () => {
    const rows = clusterFeed([
      trade("a", "acn", "Sweet Julie", "2026-10-28", 1, 3_000_000),
      trade("b", "ko", "Doe Jane", "2026-10-28"),
      trade("c", "acn", "Price Paula", "2026-10-27", 1, 200_000),
      trade("d", "acn", "Lee Sam", "2026-10-25", 1, 200_000),
    ]);
    expect(rows.map((r) => r.id)).toEqual(["cluster-a", "b"]);
    const cluster = rows[0];
    if (cluster.type !== "cluster") throw new Error("expected a cluster");
    expect(cluster.items.map((t) => t.id)).toEqual(["a", "c", "d"]);
    expect(cluster).toMatchObject({ kind: "buy", people: 3, total: 3_400_000, firstDay: "2026-10-25", lastDay: "2026-10-28" });
  });

  it("keeps every trade: nothing is dropped or repeated", () => {
    const items = [
      trade("a", "acn", "A", "2026-10-28"),
      trade("b", "acn", "B", "2026-10-28", -1),
      trade("c", "acn", "C", "2026-10-27"),
      trade("d", "ko", "D", "2026-10-27", 0),
      trade("e", "acn", "E", "2026-10-10"),
    ];
    const ids = clusterFeed(items).flatMap((r) => (r.type === "cluster" ? r.items.map((t) => t.id) : [r.item.id]));
    expect([...ids].sort()).toEqual(["a", "b", "c", "d", "e"]);
  });

  it("never mixes buys with sales, or companies", () => {
    const rows = clusterFeed([
      trade("a", "acn", "A", "2026-10-28", 1),
      trade("b", "acn", "B", "2026-10-28", -1),
      trade("c", "ko", "C", "2026-10-28", 1),
    ]);
    expect(rows.every((r) => r.type === "trade")).toBe(true);
  });

  it("leaves one person's repeated trades as single rows, in order", () => {
    const rows = clusterFeed([
      trade("a", "acn", "Sweet Julie", "2026-10-28"),
      trade("b", "ko", "Doe Jane", "2026-10-28"),
      trade("c", "acn", "SWEET JULIE ", "2026-10-27"),
    ]);
    expect(rows.map((r) => `${r.type}:${r.id}`)).toEqual(["trade:a", "trade:b", "trade:c"]);
  });

  it("starts a new cluster once trades are more than the window apart", () => {
    const rows = clusterFeed([
      trade("a", "acn", "A", "2026-10-28"),
      trade("b", "acn", "B", "2026-10-26"),
      trade("c", "acn", "C", "2026-10-20"),
      trade("d", "acn", "D", "2026-10-19"),
    ]);
    expect(rows.map((r) => r.id)).toEqual(["cluster-a", "cluster-c"]);
  });

  it("never clusters routine filings (awards, planned sales)", () => {
    const rows = clusterFeed([trade("a", "acn", "A", "2026-10-28", 0), trade("b", "acn", "B", "2026-10-28", 0)]);
    expect(rows.map((r) => r.type)).toEqual(["trade", "trade"]);
  });
});

describe("cluster wording", () => {
  it("writes the headline with the count as a word", () => {
    expect(clusterHeadline({ company: "Accenture", people: 3, kind: "buy" })).toBe("Three Accenture insiders buy");
    expect(clusterHeadline({ company: "Pfizer", people: 14, kind: "sell" })).toBe("14 Pfizer insiders sell");
  });

  it("lists who is in it by role", () => {
    expect(clusterRoles(["CEO", "Director"])).toBe("CEO and director");
    expect(clusterRoles(["Director", "Director"])).toBe("2 directors");
    expect(clusterRoles(["CEO", "Director", "CFO", "Director", null])).toBe("CEO, 2 directors and 2 others");
    expect(clusterRoles(["10% owner", null])).toBe("10% owner and insider");
  });
});

describe("rowMarkers", () => {
  const days = ["2026-10-01", "2026-10-02", "2026-10-05", "2026-10-06"];
  it("puts a trade on its day, or the next trading day", () => {
    expect(rowMarkers(days, [{ day: "2026-10-03", kind: "buy" }])).toEqual([{ index: 2, kind: "buy" }]);
  });
  it("leaves off a trade older than the line and puts a newer one on the last close", () => {
    expect(rowMarkers(days, [{ day: "2026-09-01", kind: "sell" }])).toEqual([]);
    expect(rowMarkers(days, [{ day: "2026-10-09", kind: "sell" }])).toEqual([{ index: 3, kind: "sell" }]);
  });
  it("draws one dot for trades on the same day", () => {
    expect(rowMarkers(days, [{ day: "2026-10-02", kind: "buy" }, { day: "2026-10-02", kind: "buy" }])).toHaveLength(1);
  });
});
