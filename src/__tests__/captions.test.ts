import type { InsiderTransaction } from "../lib/api";
import { tradeCaptions } from "../lib/prices";

const trade = (over: Partial<InsiderTransaction>): InsiderTransaction =>
  ({
    reporting_owner_name: "DOE JANE",
    owner_title: "Chief Executive Officer",
    signal_direction: 1,
    total_value: 1_000_000,
    ...over,
  }) as InsiderTransaction;

describe("trade captions on the price line", () => {
  it("names the role, the verb and the amount", () => {
    const captions = tradeCaptions(new Map([[4, [trade({ total_value: 10_000_000 })]]]));
    expect(captions).toEqual([{ index: 4, kind: "buy", label: "CEO bought $10.0M", weight: 10_000_000 }]);
  });

  it("captions sales in the sell colour", () => {
    const [caption] = tradeCaptions(new Map([[2, [trade({ owner_title: "Chief Financial Officer", signal_direction: -1, total_value: 1_200_000 })]]]));
    expect(caption.kind).toBe("sell");
    expect(caption.label).toBe("CFO sold $1.2M");
  });

  it("counts several insiders on the same day as one caption", () => {
    const [caption] = tradeCaptions(
      new Map([[7, [trade({ reporting_owner_name: "A", total_value: 400_000 }), trade({ reporting_owner_name: "B", total_value: 351_000 })]]]),
    );
    expect(caption.label).toBe("2 insiders bought $751K");
  });

  it("keeps only the biggest trades, largest first", () => {
    const byIndex = new Map([
      [1, [trade({ total_value: 50_000 })]],
      [2, [trade({ total_value: 9_000_000 })]],
      [3, [trade({ signal_direction: -1, total_value: 2_000_000 })]],
    ]);
    expect(tradeCaptions(byIndex, 2).map((c) => c.index)).toEqual([2, 3]);
  });

  it("falls back to 'Insider' when the role is unknown", () => {
    const [caption] = tradeCaptions(new Map([[0, [trade({ owner_title: null })]]]));
    expect(caption.label).toBe("Insider bought $1.0M");
  });
});
