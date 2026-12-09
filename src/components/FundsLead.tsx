import { View } from "react-native";
import { asOfLine, type Fund, fundMoveLead, pickFundMove, quarterLabel, type TopHolding } from "../lib/funds";
import { phraseText, shortCompany } from "../lib/headline";
import { holdingColor } from "../theme";
import { FundLogo } from "./FundLogo";
import { topShare } from "./FundRow";
import { MiniDonut, type MiniSlice } from "./MiniDonut";
import { TickerAvatar } from "./ui";
import { LEAD_BADGE, LEAD_MARK, LeadMark, LeadSkeleton, LeadText, leadBox } from "./Lead";
import { Touchable } from "./Touchable";
import { HeroSourceMark, heroKey } from "./HeroFlight";

/** The ring's thickness, and the clear space between it and the logo it frames. */
const RING = 3;
const RING_GAP = 3;
/** The lead's mark: the fund's logo at the size every lead draws one, and the ring of its portfolio around it. */
export const FUND_LEAD_RING = LEAD_MARK + 2 * (RING + RING_GAP);

/**
 * A fund's largest positions as the slices of the ring around its logo: the
 * same colours by rank as the donut on its page (brass for the largest), so
 * the mark is a thumbnail of the portfolio. The rest of the portfolio is the
 * ring's faint remainder. Positions with no known weight are left out.
 */
export function ringSlices(tops: TopHolding[] | null | undefined): MiniSlice[] {
  return (tops ?? [])
    .slice(0, 3)
    .map((h, i) => ({ weight: h.weight ?? 0, color: holdingColor(i) }))
    .filter((s) => s.weight > 0);
}

/** "Its three largest positions are 51% of what it reported.": the ring in words, for a screen reader. */
export function ringWords(tops: TopHolding[] | null | undefined): string | null {
  const top = topShare(tops ?? []);
  if (!top) return null;
  const names = (tops ?? []).slice(0, 3).filter((h) => h.weight !== null && h.weight > 0).map((h) => h.ticker ?? shortCompany(h.name)).join(", ");
  const share = `${Math.round(top.share * 100)}% of what it reported`;
  return top.count === 1 ? `Its largest position, ${names}, is ${share}.` : `Its ${top.count === 2 ? "two" : "three"} largest positions (${names}) are ${share}.`;
}

/**
 * The lead of the Funds view: the largest single move among the followed
 * funds in the newest quarter on record (a new position, an exit, an
 * addition or a cut), as a sentence with its figure marked, and the dates
 * that say how old it is. Its picture is the fund itself: its logo inside a
 * ring of its largest positions (`MiniDonut`, a thumbnail of the donut on
 * the fund's page), with the company it moved on the corner. Tapping opens
 * the fund. Nothing leads an empty list, or one where no fund has a quarter
 * to compare with.
 */
export function FundsLead({ funds, loading, onOpen }: { funds: Fund[]; loading: boolean; onOpen: (fund: Fund) => void }) {
  if (loading) return <View style={leadBox.box}><LeadSkeleton chart={false} mark={FUND_LEAD_RING} /></View>;
  const lead = pickFundMove(funds);
  if (!lead) return null;
  const top = lead.fund.top_holdings?.find((h) => h.cusip === lead.move.cusip);
  const phrase = fundMoveLead(lead, top?.name && top.company_id ? top.name : null);
  const byline = [lead.fund.manager, asOfLine(lead.fund.latest_period, lead.fund.latest_filed)].filter(Boolean).join(" · ");
  const slices = ringSlices(lead.fund.top_holdings);
  const ring = ringWords(lead.fund.top_holdings);
  const logo = <HeroSourceMark heroKey={heroKey("fund", lead.fund.id)} size={LEAD_MARK} draw={(size) => <FundLogo name={lead.fund.name} logoUrl={lead.fund.logo_url} size={size} />} />;
  return (
    <Touchable
      haptic="tick"
      style={leadBox.box}
      scale={0.99}
      onPress={() => onOpen(lead.fund)}
      accessibilityRole="button"
      // The ring is a picture: what it shows is said here, after the sentence.
      accessibilityLabel={[phraseText(phrase), ring ? `${byline}.` : byline, ring].filter(Boolean).join(" ")}
      accessibilityHint={`Opens ${lead.fund.name}`}
      testID={`funds-lead-${lead.fund.slug}`}
    >
      {/* The fund's logo in the ring of its largest positions, with the company it moved on the corner. */}
      <LeadMark
        size={FUND_LEAD_RING}
        main={slices.length ? <MiniDonut size={FUND_LEAD_RING} thickness={RING} slices={slices}>{logo}</MiniDonut> : <View style={{ width: FUND_LEAD_RING, height: FUND_LEAD_RING, alignItems: "center", justifyContent: "center" }}>{logo}</View>}
        badge={top?.company_id ? <TickerAvatar ticker={top.ticker ?? top.name} logoUrl={top.logo_url} size={LEAD_BADGE} /> : undefined}
      />
      <LeadText label={`Biggest move · ${lead.fund.latest_period ? quarterLabel(lead.fund.latest_period) : ""}`} phrase={phrase} byline={byline} />
    </Touchable>
  );
}
