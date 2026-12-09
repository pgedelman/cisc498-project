import { View } from "react-native";
import { dayWordInline } from "../lib/dates";
import { shortCompany } from "../lib/headline";
import { filerName, type Stake, stakeHeadline } from "../lib/stakes";
import { FundLogo } from "./FundLogo";
import { LEAD_BADGE, LEAD_MARK, LeadMark, LeadSkeleton, LeadText, leadBox } from "./Lead";
import { Touchable } from "./Touchable";
import { TickerAvatar } from "./ui";
import { ringOuter, ShareRing } from "./viz";

/** The lead's mark: the company's logo at the size every lead draws one, and the ring of the stake around it. */
export const STAKE_LEAD_RING = ringOuter(LEAD_MARK);

/**
 * The stake that leads the list: the newest activist's (a 13D) first filing,
 * else its newest amendment, else (a list of passive holders only) the
 * newest filing. Null for an empty list.
 */
export function pickStakeLead(rows: readonly Stake[]): Stake | null {
  return (
    rows.find((s) => s.schedule === "13D" && !s.is_amendment) ??
    rows.find((s) => s.schedule === "13D") ??
    rows.find((s) => !s.is_amendment) ??
    rows[0] ??
    null
  );
}

/**
 * The lead of the Stakes view, built like every tab's hero: one picture, the
 * kicker, the filing's sentence and one supporting line. The picture is the
 * fact itself: the company's logo inside a ring whose arc is the stake the
 * sentence states (`ShareRing`; it draws itself round once), with the
 * filer's monogram on its corner. Tapping opens the filing's page.
 */
export function StakesLead({ rows, loading, onOpen }: { rows: readonly Stake[]; loading: boolean; onOpen: (stake: Stake) => void }) {
  if (loading) return <View style={leadBox.box}><LeadSkeleton chart={false} mark={STAKE_LEAD_RING} /></View>;
  const lead = pickStakeLead(rows);
  if (!lead) return null;
  const who = filerName(lead.filer_name);
  const activist = lead.schedule === "13D";
  const sentence = `${stakeHeadline(lead)}.`;
  const byline = [
    lead.company ? shortCompany(lead.company.company_name, lead.company.ticker) : null,
    activist ? "May seek to influence the company" : "A passive holder",
    lead.event_date ? `as of ${dayWordInline(lead.event_date)}` : null,
  ].filter(Boolean).join(" · ");
  return (
    <Touchable
      haptic="tick"
      style={leadBox.box}
      scale={0.99}
      onPress={() => onOpen(lead)}
      accessibilityRole="button"
      accessibilityLabel={`${sentence} ${byline}`}
      accessibilityHint="Opens the filing"
      testID={`stakes-lead-${lead.accession_number}`}
    >
      <LeadMark
        size={STAKE_LEAD_RING}
        main={
          // The sentence says the percentage: the ring is its picture, so screen readers skip it.
          <ShareRing percent={lead.percent_of_class} size={STAKE_LEAD_RING} decorative testID="stakes-lead-ring">
            <TickerAvatar ticker={lead.company?.ticker ?? lead.subject_name} logoUrl={lead.company?.logo_url} size={LEAD_MARK} />
          </ShareRing>
        }
        badge={<FundLogo name={who} size={LEAD_BADGE} />}
      />
      <LeadText
        label={`Newest ${activist ? "activist" : "5%"} stake${lead.is_amendment ? " update" : ""} · filed ${dayWordInline(lead.filed_date)}`}
        phrase={[{ text: sentence }]}
        byline={byline}
      />
    </Touchable>
  );
}
