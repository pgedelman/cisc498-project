import { clusterFeed, type ClusterInput } from "../lib/clusters";
import { buyWindows, clusterBuyIds, CONGRESS_LARGE_MIN, LARGE_BUY_MIN, notableCluster, notableCongress, notableRow, notableTrade, withinClusterDays } from "../lib/notable";
import { signalDirection } from "../lib/signal";

describe("notableTrade", () => {
  it("marks an open-market purchase of $10 million or more", () => {
    expect(notableTrade({ signal_direction: 1, total_value: LARGE_BUY_MIN })).toMatchObject({ kind: "large-buy", tag: "Rare: $10M+ buy" });
    expect(notableTrade({ signal_direction: 1, total_value: 48_200_000 })?.reason).toMatch(/\$10 million or more/);
  });

  it("leaves an ordinary purchase alone", () => {
    expect(notableTrade({ signal_direction: 1, total_value: LARGE_BUY_MIN - 1 })).toBeNull();
    expect(notableTrade({ signal_direction: 1, total_value: 250_000 })).toBeNull();
  });

  it("never marks a sale, however large", () => {
    expect(notableTrade({ signal_direction: -1, total_value: 900_000_000 })).toBeNull();
  });

  it("never marks a routine filing: plan trades, tax sales, option sales, awards, implausible prices", () => {
    const big = 50_000_000;
    const rows = [
      { transaction_code: "S", is_10b5_1: true, parser_version: 2 },
      { transaction_code: "S", is_sell_to_cover: true, parser_version: 2 },
      { transaction_code: "S", is_option_sale: true, parser_version: 2 },
      { transaction_code: "P", is_10b5_1: true, parser_version: 2 },
      { transaction_code: "A", parser_version: 2 },
      { transaction_code: "M", parser_version: 2 },
      { transaction_code: "F", parser_version: 2 },
      { transaction_code: "P", price_suspect: true, parser_version: 2 },
      { transaction_code: "P", parser_version: 1 },
    ];
    for (const row of rows) expect(notableTrade({ signal_direction: signalDirection(row), total_value: big })).toBeNull();
    expect(notableTrade({ signal_direction: signalDirection({ transaction_code: "P", parser_version: 2 }), total_value: big })).not.toBeNull();
  });
});

describe("notableCluster", () => {
  it("marks three or more insiders buying $1 million or more within 10 days, and says how many", () => {
    expect(notableCluster({ kind: "buy", people: 3, total: 1_000_000, firstDay: "2026-11-03", lastDay: "2026-11-12" })).toMatchObject({
      kind: "cluster-buy",
      tag: "Cluster buy",
      reason: "Rare: three insiders bought $1 million or more between them within 10 days",
    });
    expect(notableCluster({ kind: "buy", people: 5, total: 4_000_000 })?.reason).toMatch(/five insiders/);
  });

  it("the same buyers spread over more than 10 days are not a cluster buy", () => {
    expect(notableCluster({ kind: "buy", people: 4, total: 9_000_000, firstDay: "2026-11-02", lastDay: "2026-11-12" })).toBeNull();
  });

  it("three small buyers are not notable", () => {
    expect(notableCluster({ kind: "buy", people: 3, total: 400_000 })).toBeNull();
    expect(notableCluster({ kind: "buy", people: 6, total: 999_999 })).toBeNull();
  });

  it("a group is a rare $10M+ buy only when one of them bought $10 million or more", () => {
    expect(notableCluster({ kind: "buy", people: 2, total: 2_000_000 })).toBeNull();
    expect(notableCluster({ kind: "buy", people: 2, total: 12_000_000, largest: 6_000_000 })).toBeNull();
    expect(notableCluster({ kind: "buy", people: 2, total: 16_700_000, largest: 14_700_000 })).toMatchObject({ kind: "large-buy", tag: "Rare: $10M+ buy" });
  });

  it("never marks insiders selling together", () => {
    expect(notableCluster({ kind: "sell", people: 9, total: 500_000_000 })).toBeNull();
  });
});

describe("notableCongress", () => {
  const trade = (over: Partial<{ action: string; asset_class: string; amount_min: number | null }> = {}) => ({ action: "purchase", asset_class: "stock", amount_min: CONGRESS_LARGE_MIN, ...over });

  it("marks a stock purchase or sale in a range starting above $500,000", () => {
    expect(notableCongress(trade())).toMatchObject({ kind: "congress-large", tag: "Rare: $500K+ trade" });
    expect(notableCongress(trade({ action: "sale", amount_min: 1_000_001 }))).not.toBeNull();
    expect(notableCongress(trade({ amount_min: 5_000_001 }))).not.toBeNull();
  });

  it("leaves the usual ranges alone", () => {
    for (const amount_min of [1_001, 15_001, 50_001, 100_001, 250_001]) expect(notableCongress(trade({ amount_min }))).toBeNull();
    expect(notableCongress(trade({ amount_min: null }))).toBeNull();
  });

  it("leaves exchanges and anything that is not a stock alone", () => {
    expect(notableCongress(trade({ action: "exchange", amount_min: 5_000_001 }))).toBeNull();
    for (const asset_class of ["bond", "option", "fund", "crypto", "other"]) expect(notableCongress(trade({ asset_class, amount_min: 5_000_001 }))).toBeNull();
  });
});

describe("how often it fires", () => {
  // A feed shaped like the real one: mostly sales and small buys, the odd large purchase, the odd group of buyers.
  const feed: ClusterInput[] = [];
  const add = (i: number, over: Partial<ClusterInput>) =>
    feed.push({
      id: `t${i}`,
      company_id: `c${i}`,
      filing_date: new Date(Date.UTC(2026, 10, 14) - i * 3_600_000).toISOString(),
      transaction_date: "2026-11-10",
      reporting_owner_name: `OWNER ${i}`,
      owner_title: "Director",
      signal_direction: -1,
      total_value: 400_000 + (i % 7) * 2_000_000,
      ...over,
    });
  for (let i = 0; i < 200; i++) {
    if (i === 40) add(i, { signal_direction: 1, total_value: 48_200_000 });
    else if (i >= 90 && i < 93) add(i, { company_id: "cluster", signal_direction: 1, total_value: 450_000 });
    else if (i % 3 === 0) add(i, { signal_direction: 1, total_value: 20_000 + (i % 11) * 90_000 });
    else add(i, {});
  }

  it("marks only a small share of a feed's rows, and never a sale", () => {
    const rows = clusterFeed(feed);
    const marked = rows.filter((row) => (row.type === "cluster" ? notableCluster(row) : notableTrade(row.item)));
    expect(marked.length).toBe(2);
    expect(marked.length / rows.length).toBeLessThan(0.05);
    for (const row of marked) expect(row.type === "cluster" ? row.kind : row.item.signal_direction > 0 ? "buy" : "sell").toBe("buy");
  });
});

describe("cluster buys over 10 days, one rule for every list", () => {
  const buy = (id: string, company_id: string, who: string, day: string, total_value: number, signal_direction = 1) => ({
    id, company_id, reporting_owner_name: who, insider_cik: null, transaction_date: day, signal_direction, total_value,
  });

  it("counts 10 calendar days, both ends included", () => {
    expect(withinClusterDays("2026-11-03", "2026-11-12")).toBe(true);
    expect(withinClusterDays("2026-11-02", "2026-11-12")).toBe(false);
    expect(withinClusterDays("2026-11-12", "2026-11-03")).toBe(true);
  });

  it("marks every row of a window where three people bought $1M+ between them, and nothing else", () => {
    const rows = [
      buy("a", "acn", "SWEET JULIE", "2026-11-03", 600_000),
      buy("b", "acn", "SHOOK ANGIE", "2026-11-07", 250_000),
      buy("c", "acn", "ROWLAND KATE", "2026-11-12", 400_000),
      // The same people again, but a month earlier: outside the window.
      buy("d", "acn", "SWEET JULIE", "2026-10-01", 900_000),
      // Three buyers elsewhere, too small between them.
      buy("e", "x", "A", "2026-11-10", 50_000),
      buy("f", "x", "B", "2026-11-10", 50_000),
      buy("g", "x", "C", "2026-11-11", 50_000),
      // A sale in the same window never counts.
      buy("h", "acn", "OTHER", "2026-11-08", 5_000_000, -1),
    ];
    const ids = clusterBuyIds(rows);
    expect([...ids].sort()).toEqual(["a", "b", "c"]);
    expect(notableRow(rows[0], ids)).toMatchObject({ kind: "cluster-buy", tag: "Cluster buy" });
    expect(notableRow(rows[3], ids)).toBeNull();
    expect(notableRow(rows[7], ids)).toBeNull();
    // A single $10M+ purchase is rare by itself, cluster or not.
    expect(notableRow(buy("big", "stwd", "STERNLICHT BARRY S", "2026-11-12", 14_700_000), ids)).toMatchObject({ kind: "large-buy" });
  });

  it("one person buying three times is not a cluster", () => {
    const rows = [buy("a", "x", "SAME", "2026-11-03", 2_000_000), buy("b", "x", "SAME", "2026-11-04", 2_000_000), buy("c", "x", "SAME", "2026-11-05", 2_000_000)];
    expect(clusterBuyIds(rows).size).toBe(0);
    expect(buyWindows(rows)).toEqual([]);
  });

  it("the inbox's windows: the newest per company with three or more people, at any size", () => {
    const rows = [
      buy("a", "x", "A", "2026-11-10", 50_000),
      buy("b", "x", "B", "2026-11-10", 50_000),
      buy("c", "x", "C", "2026-11-11", 50_000),
    ];
    const [w] = buyWindows(rows);
    expect(w).toMatchObject({ companyId: "x", start: "2026-11-10", end: "2026-11-11", people: 3, total: 150_000 });
    // Listed, but not rare: three small buys.
    expect(notableCluster({ kind: "buy", people: w.people, total: w.total, firstDay: w.start, lastDay: w.end })).toBeNull();
  });
});
