import { routineNote, rowNote, samePerson, spanWords, tradeContext, type ContextTrade } from "../lib/tradeContext";

let n = 0;
const trade = (over: Partial<ContextTrade> = {}): ContextTrade => ({
  id: `t${++n}`,
  company_id: "c1",
  insider_cik: "0001",
  reporting_owner_name: "DOE JANE",
  transaction_date: "2026-09-18",
  transaction_code: "P",
  shares: 1000,
  price_per_share: 100,
  total_value: 100_000,
  signal_direction: 1,
  stake_change_pct: 5,
  parser_version: 2,
  ...over,
});
const sale = (over: Partial<ContextTrade> = {}) => trade({ transaction_code: "S", signal_direction: -1, ...over });

describe("why a trade matters", () => {
  it("calls planned, tax and option sales routine before anything else", () => {
    const history = [trade({ insider_cik: "0002", reporting_owner_name: "ROE RICHARD" })];
    expect(tradeContext(sale({ is_10b5_1: true, signal_direction: 0 }), history)).toEqual({
      kind: "routine",
      text: "Routine. Sold under a plan set up in advance, so the timing says little.",
      short: "Routine: a sale planned in advance.",
      routine: true,
    });
    expect(tradeContext(sale({ is_sell_to_cover: true, signal_direction: 0 }))?.text).toBe("Routine. Sold to pay the tax on shares that vested.");
    expect(tradeContext(sale({ is_option_sale: true, signal_direction: 0 }))?.text).toBe("Routine. Sold shares that came from exercising options.");
    expect(tradeContext(trade({ is_10b5_1: true, signal_direction: 0 }))?.text).toMatch(/^Routine\. Bought under a plan/);
  });

  it("explains awards, withholding, exercises and gifts, and stays quiet about odd codes", () => {
    expect(tradeContext(trade({ transaction_code: "A", signal_direction: 0 }))?.text).toBe("Routine. Shares granted as pay, not bought.");
    expect(tradeContext(trade({ transaction_code: "F", signal_direction: 0 }))?.routine).toBe(true);
    expect(tradeContext(trade({ transaction_code: "M", signal_direction: 0 }))?.kind).toBe("routine");
    expect(tradeContext(trade({ transaction_code: "G", signal_direction: 0 }))).toMatchObject({ kind: "routine", text: "A gift of shares, not a sale.", routine: false });
    expect(tradeContext(trade({ transaction_code: "J", signal_direction: 0 }))).toBeNull();
    expect(tradeContext(trade({ price_suspect: true, signal_direction: 0 }))).toBeNull();
  });

  it("says when several insiders bought within days of each other", () => {
    const t = trade();
    const history = [
      t,
      trade({ insider_cik: "0002", reporting_owner_name: "ROE RICHARD", transaction_date: "2026-09-16" }),
      trade({ insider_cik: "0002", reporting_owner_name: "ROE RICHARD", transaction_date: "2026-09-17" }),
      trade({ insider_cik: "0003", reporting_owner_name: "POE ANN", transaction_date: "2026-09-21" }),
      // Too far away, another company, the other direction: none of these count.
      trade({ insider_cik: "0004", reporting_owner_name: "A", transaction_date: "2026-09-01" }),
      trade({ insider_cik: "0005", reporting_owner_name: "B", company_id: "c2" }),
      sale({ insider_cik: "0006", reporting_owner_name: "C" }),
    ];
    expect(tradeContext(t, history)).toEqual({
      kind: "cluster",
      text: "One of three insiders who bought within days of each other.",
      short: "One of three who bought within days.",
      routine: false,
    });
    expect(tradeContext(sale(), [sale({ insider_cik: "0009", reporting_owner_name: "Z", shares: 500 })])?.text).toBe("One of two insiders who sold within days of each other.");
  });

  it("does not count a group's second filing of the same trade as another insider", () => {
    const t = trade({ shares: 688_370, price_per_share: 70.02 });
    const partner = trade({ insider_cik: "0007", reporting_owner_name: "Harbor Point GP LLC", shares: 688_370, price_per_share: 70.02 });
    expect(tradeContext(t, [t, partner])?.kind).toBe("first");
  });

  it("says when it is the first buy in a long while, only as far as the records go", () => {
    const history = [trade({ transaction_date: "2025-12-17" }), trade({ transaction_date: "2025-06-01", total_value: 900_000 })];
    expect(tradeContext(trade(), history)).toMatchObject({
      kind: "gap",
      text: "Their first buy in nine months, going by the app's records.",
      short: "First buy in nine months in the app's records.",
    });
    expect(tradeContext(trade(), [trade({ transaction_date: "2025-06-05" })])?.text).toBe("Their first buy in over a year, going by the app's records.");
  });

  it("says when it is the largest of several, adding up a day's lots", () => {
    const history = [
      trade({ transaction_date: "2026-08-01", total_value: 60_000 }),
      trade({ transaction_date: "2026-08-20", total_value: 90_000 }),
      trade({ transaction_date: "2026-08-20", total_value: 90_000 }),
    ];
    // $100K against a $180K day: not the largest, and nothing else to say.
    expect(tradeContext(trade(), history)).toBeNull();
    // A second lot the same day takes the day past it.
    const t = trade();
    expect(tradeContext(t, [...history, t, trade({ total_value: 100_000 })])).toMatchObject({
      kind: "largest",
      text: "Their largest buy in the app's records, of three.",
      short: "Their largest buy in the app's records.",
    });
    expect(tradeContext(trade(), [trade({ transaction_date: "2026-08-20", total_value: 10_000 })])?.text).toBe("Larger than their earlier buy in the app's records.");
  });

  it("calls a buy their largest only when nothing later on record is bigger", () => {
    const first = trade({ transaction_date: "2026-08-01", total_value: 60_000 });
    const second = trade({ transaction_date: "2026-08-20", total_value: 90_000 });
    const third = trade({ transaction_date: "2026-09-01", total_value: 200_000 });
    const fourth = trade({ transaction_date: "2026-09-10", total_value: 150_000 });
    const all = [first, second, third, fourth];
    expect(tradeContext(third, all)?.text).toBe("Their largest buy in the app's records, of four.");
    // Bigger than the one before it, but not their largest: the smaller claim, or none.
    expect(tradeContext(second, all)?.text).toBe("Larger than their earlier buy in the app's records.");
    expect(tradeContext(fourth, all)).toBeNull();
    const fifth = trade({ transaction_date: "2026-08-25", total_value: 120_000 });
    expect(tradeContext(fifth, [...all, fifth])?.text).toBe("Larger than any of their earlier buys in the app's records.");
  });

  it("says when the stake changed a lot", () => {
    const earlier = [trade({ transaction_date: "2026-08-20", total_value: 500_000 })];
    expect(tradeContext(trade({ stake_change_pct: 51.4 }), earlier)?.text).toBe("It raised their stake by 51%.");
    expect(tradeContext(trade({ stake_change_pct: 9999 }), earlier)?.text).toBe("A new position. They held no shares before this.");
    expect(tradeContext(trade({ stake_change_pct: 4000 }), earlier)?.text).toBe("It raised their stake by more than 1,000%.");
    expect(tradeContext(sale({ stake_change_pct: 40 }), [sale({ transaction_date: "2026-08-20", total_value: 500_000 })])?.text).toBe("They sold 40% of the shares they held.");
    expect(tradeContext(sale({ stake_change_pct: 100 }))?.text).toBe("They sold all of the shares they held.");
  });

  it("falls back to first on record, worded as the app's records", () => {
    expect(tradeContext(trade())).toMatchObject({ kind: "first", text: "Their first buy in the app's records.", routine: false });
    expect(tradeContext(sale({ stake_change_pct: null }))?.text).toBe("Their first sale in the app's records.");
    // Someone else's earlier buy is not theirs.
    expect(tradeContext(trade(), [trade({ insider_cik: "0002", reporting_owner_name: "ROE RICHARD", transaction_date: "2026-01-02" })])?.kind).toBe("first");
  });

  it("matches a person by SEC number, or by exact name when one is missing", () => {
    expect(samePerson({ insider_cik: "1", reporting_owner_name: "A" }, { insider_cik: "1", reporting_owner_name: "B" })).toBe(true);
    expect(samePerson({ insider_cik: "1", reporting_owner_name: "A" }, { insider_cik: "2", reporting_owner_name: "A" })).toBe(false);
    expect(samePerson({ insider_cik: null, reporting_owner_name: "Doe Jane " }, { insider_cik: "2", reporting_owner_name: "DOE JANE" })).toBe(true);
    const t = trade({ insider_cik: null });
    expect(tradeContext(t, [trade({ insider_cik: null, transaction_date: "2026-08-20", total_value: 500_000 })])).toBeNull();
  });

  it("spells a gap in months or years", () => {
    expect(spanWords(95)).toBe("three months");
    expect(spanWords(364)).toBe("eleven months");
    expect(spanWords(400)).toBe("over a year");
    expect(spanWords(800)).toBe("over two years");
  });

  it("keeps first on record and the stake out of list rows, which already show the stake", () => {
    expect(rowNote(trade())).toBeNull();
    expect(rowNote(sale({ is_sell_to_cover: true, signal_direction: 0 }))).toBe("Routine: sold to pay tax on vested shares.");
    expect(routineNote(sale({ is_sell_to_cover: true, signal_direction: 0 }))).toBe("Routine: sold to pay tax on vested shares.");
    expect(routineNote(trade())).toBeNull();
    expect(rowNote(trade({ stake_change_pct: 60 }), [trade({ transaction_date: "2026-08-20", total_value: 500_000 })])).toBeNull();
    expect(rowNote(trade(), [trade({ transaction_date: "2026-08-20", total_value: 10_000 })])).toBe("Larger than their earlier buy in the app's records.");
  });

  it("never uses an em dash", () => {
    const notes = [tradeContext(trade()), tradeContext(sale({ is_10b5_1: true })), tradeContext(trade({ stake_change_pct: 9999 }), [trade({ transaction_date: "2026-08-20", total_value: 1e9 })])];
    for (const note of notes) expect(note?.text).not.toMatch(/—/);
  });
});
