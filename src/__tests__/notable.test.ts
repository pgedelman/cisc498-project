import { clusterFeed, type ClusterInput } from "../lib/clusters";
import { CONGRESS_LARGE_MIN, LARGE_BUY_MIN, notableCluster, notableCongress, notableTrade } from "../lib/notable";
import { signalDirection } from "../lib/signal";

describe("notableTrade", () => {
  it("marks an open-market purchase of $10 million or more", () => {
    expect(notableTrade({ signal_direction: 1, total_value: LARGE_BUY_MIN })).toMatchObject({ kind: "large-buy", tag: "Large buy" });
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
  it("marks three or more insiders buying $1 million or more together, and says how many", () => {
    expect(notableCluster({ kind: "buy", people: 3, total: 1_000_000 })).toMatchObject({
      kind: "cluster-buy",
      tag: "Cluster buy",
      reason: "Notable: three insiders bought $1 million or more between them within days of each other",
    });
    expect(notableCluster({ kind: "buy", people: 5, total: 4_000_000 })?.reason).toMatch(/five insiders/);
  });

  it("three small buyers are not notable", () => {
    expect(notableCluster({ kind: "buy", people: 3, total: 400_000 })).toBeNull();
    expect(notableCluster({ kind: "buy", people: 6, total: 999_999 })).toBeNull();
  });

  it("two buyers are notable only when they put in $10 million between them", () => {
    expect(notableCluster({ kind: "buy", people: 2, total: 2_000_000 })).toBeNull();
    expect(notableCluster({ kind: "buy", people: 2, total: 12_000_000 })).toMatchObject({ kind: "large-buy" });
  });

  it("never marks insiders selling together", () => {
    expect(notableCluster({ kind: "sell", people: 9, total: 500_000_000 })).toBeNull();
  });
});

describe("notableCongress", () => {
  const trade = (over: Partial<{ action: string; asset_class: string; amount_min: number | null }> = {}) => ({ action: "purchase", asset_class: "stock", amount_min: CONGRESS_LARGE_MIN, ...over });

  it("marks a stock purchase or sale in a range starting above $500,000", () => {
    expect(notableCongress(trade())).toMatchObject({ kind: "congress-large", tag: "Large trade" });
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
