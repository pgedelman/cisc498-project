import { View } from "react-native";
import { dayOf, dayWordInline } from "../lib/dates";
import { useCongressLead } from "../hooks/useCongress";
import { congressLead, type CongressFilters, type CongressTrade, memberLine, pickCongressLead, REPORTING_LIMIT_DAYS, tradeKind } from "../lib/congress";
import { phraseText } from "../lib/headline";
import { LEAD_BADGE, LEAD_PORTRAIT, LeadMark, LeadSkeleton, LeadText, leadBox } from "./Lead";
import { MemberPhoto } from "./MemberPhoto";
import { TickerAvatar } from "./ui";
import { Touchable } from "./Touchable";
import { HeroSourceMark, heroKey } from "./HeroFlight";
import { DELAY_TRACK_HEIGHT, delayDays, DelayTrack, delayTrackLabel } from "./viz";


/**
 * The lead of the Congress view: the trade in the highest range among the
 * reports of the 30 days up to the newest one, in the current filter, as a
 * sentence with the range marked and who they are. Its one picture is how
 * long the report took (`DelayTrack`): the day of the trade and the day it
 * was filed as two dots on a line, with the law's 45 days marked and
 * anything past them in amber. The track says both dates and the days, so
 * the kicker and the supporting line do not say them again. Tapping opens
 * the company. Nothing leads an empty list.
 */
export function CongressLead({
  filters,
  newest,
  loading,
  now,
  onOpen,
}: {
  filters: CongressFilters;
  /** The day of the newest report in the list (YYYY-MM-DD); null while the list is empty. */
  newest: string | null;
  /** The list itself is still loading. */
  loading: boolean;
  now: number;
  onOpen: (trade: CongressTrade) => void;
}) {
  const candidates = useCongressLead(filters, newest);
  const lead = pickCongressLead(candidates.data ?? []);
  if (loading || (newest && candidates.isPending && !candidates.isPaused)) {
    return <View style={leadBox.box}><LeadSkeleton chart={false} mark={LEAD_PORTRAIT} lines={3} bylines={1} visual={DELAY_TRACK_HEIGHT} /></View>;
  }
  if (!lead || !lead.company) return null;

  const kind = tradeKind(lead.action);
  const phrase = congressLead(lead);
  const today = dayOf(now);
  const dates = { traded: lead.transaction_date, filed: lead.filed_date, limit: REPORTING_LIMIT_DAYS, today };
  // A trade dated after its own report (a typing slip in the filing) has no delay to draw: the words carry the two days instead.
  const tracked = delayDays(dates.traded, dates.filed) !== null;
  const who = lead.member ? memberLine(lead.member) : null;
  const traded = `traded ${dayWordInline(lead.transaction_date, today)}`;
  const byline = tracked ? who : [who, traded].filter(Boolean).join(" · ");
  const label = `Largest recent ${kind === "sell" ? "sale" : "buy"}${tracked ? "" : ` · filed ${dayWordInline(lead.filed_date, today)}`}`;

  return (
    <Touchable
      haptic="tick"
      style={leadBox.box}
      scale={0.99}
      onPress={() => onOpen(lead)}
      accessibilityRole="button"
      // The track is hidden from screen readers, so its sentence is said here.
      accessibilityLabel={[phraseText(phrase), who ? `${who}.` : null, tracked ? delayTrackLabel(dates) : `${traded}, filed ${dayWordInline(lead.filed_date, today)}.`].filter(Boolean).join(" ")}
      accessibilityHint={`Opens ${lead.company.ticker}`}
      testID={`congress-lead-${lead.company.ticker}`}
    >
      {/* The member, large, with what they traded on the corner of the portrait. */}
      <LeadMark
        size={LEAD_PORTRAIT}
        main={
          lead.member ? (
            <HeroSourceMark heroKey={heroKey("member", lead.member_id)} size={LEAD_PORTRAIT} draw={(size) => <MemberPhoto member={lead.member!} size={size} />} />
          ) : (
            <TickerAvatar ticker={lead.company.ticker} logoUrl={lead.company.logo_url} size={LEAD_PORTRAIT} />
          )
        }
        badge={lead.member ? <TickerAvatar ticker={lead.company.ticker} logoUrl={lead.company.logo_url} size={LEAD_BADGE} /> : undefined}
      />
      <LeadText label={label} phrase={phrase} byline={byline || null} visual={tracked ? <DelayTrack {...dates} decorative testID="congress-lead-track" /> : undefined} />
    </Touchable>
  );
}
