declare const require: (id: string) => { readFileSync(file: string, encoding: "utf8"): string };
const fs = require("fs");
import { StyleSheet } from "react-native";
import { HERO, roleOf, type TextVariant, variantText } from "../components/AppText";
import { TYPE_SIZES, typeScale } from "../theme";

const VARIANTS: TextVariant[] = [
  "hero", "headline", "lead", "story", "rowTitle", "mono", "eyebrow", "display", "title", "heading",
  "subheading", "body", "bodyStrong", "caption", "label", "tag", "micro", "figure",
];

describe("the type scale", () => {
  it("has five roles and the figures, each a size on the scale", () => {
    expect(typeScale.display).toMatchObject({ fontSize: 34, lineHeight: 38, fontFamily: "InstrumentSerif-Regular" });
    expect(typeScale.headline).toMatchObject({ fontSize: 24, lineHeight: 28, fontFamily: "InstrumentSerif-Regular" });
    expect(typeScale.body).toMatchObject({ fontSize: 15, lineHeight: 21, fontFamily: "Geist-Regular" });
    expect(typeScale.label).toMatchObject({ fontSize: 13, lineHeight: 18, fontFamily: "Geist-Regular" });
    expect(typeScale.small).toMatchObject({ fontSize: 12, lineHeight: 16, fontFamily: "Geist-Regular" });
    expect(typeScale.number).toMatchObject({ fontSize: 15, fontFamily: "GeistMono-Medium" });
    expect(typeScale.numberSmall).toMatchObject({ fontSize: 13, fontFamily: "GeistMono-Regular" });
  });

  it("draws every old variant name in one of the roles", () => {
    const sizes = new Set<number>();
    for (const variant of VARIANTS) {
      const style = StyleSheet.flatten(variantText(variant).style) as { fontSize: number };
      sizes.add(style.fontSize);
      if (variant === "hero") expect(style.fontSize).toBe(HERO.size);
      else expect(TYPE_SIZES).toContain(style.fontSize);
    }
    // Hero, display, headline, body, label, small: six sizes in all (13 serves the small figures too).
    expect(sizes.size).toBeLessThanOrEqual(6);
    expect(roleOf("caption")).toBe("label");
    expect(roleOf("micro")).toBe("small");
    expect(roleOf("lead")).toBe("headline");
  });

  it("the lists and controls set no size off the scale", () => {
    const files = [
      "components/ui.tsx", "components/AppText.tsx", "components/TradeCard.tsx", "components/ClusterRow.tsx",
      "components/CongressRow.tsx", "components/FundRow.tsx", "components/StakeRow.tsx", "components/StockRow.tsx",
      "components/TransactionBadge.tsx", "components/TradeNote.tsx", "components/Lead.tsx", "components/InsiderLeads.tsx",
      "components/FilingLead.tsx", "components/BiggestBuys.tsx", "components/Notable.tsx", "components/FilterMenu.tsx",
      "components/SegmentedControl.tsx", "components/EarningsControls.tsx", "components/EarningsRow.tsx",
      "components/EarningsResultRow.tsx", "components/EarningsCalendar.tsx", "components/TickerTape.tsx",
      "components/SinceStrip.tsx", "components/StateViews.tsx", "components/TickerSearchModal.tsx",
      "components/HeaderActions.tsx", "components/SettingsRows.tsx", "screens/HomeScreen.tsx", "screens/EarningsScreen.tsx",
    ];
    for (const file of files) {
      const source = fs.readFileSync(`src/${file}`, "utf8");
      const literal = [...source.matchAll(/fontSize: (\d+(?:\.\d+)?)/g)].map((m) => Number(m[1]));
      for (const size of literal) expect({ file, size, onScale: TYPE_SIZES.includes(size) || size === HERO.size }).toEqual({ file, size, onScale: true });
    }
  });
});
