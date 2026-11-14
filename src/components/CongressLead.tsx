import { StyleSheet, View } from "react-native";
import { useCongressLead } from "../hooks/useCongress";
import { useSparklines } from "../hooks/usePrices";
import { congressLead, type CongressFilters, type CongressTrade, delayPhrase, filingDelay, memberLine, pickCongressLead, tradeKind } from "../lib/congress";
import { formatShortDay } from "../lib/format";
import { phraseText } from "../lib/headline";
import { spacing, themed } from "../theme";
import { LeadChart, LeadSkeleton, LeadText } from "./Lead";
import { Touchable } from "./Touchable";

/** Three months of closes for the lead's chart. */
const LEAD_POINTS = 63;

/**
 * The lead of the Congress view: the trade in the highest range among the
 * reports of the 30 days up to the newest one, in the current filter, as a
 * sentence with the range marked, who they are, and the stock's three months
 * with the trade on the line. Tapping opens the company. Nothing leads an
 * empty list.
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
  const sparks = useSparklines(lead?.company ? [lead.company.id] : [], LEAD_POINTS);
  if (loading || (newest && candidates.isPending && !candidates.isPaused)) return <View style={styles.lead}><LeadSkeleton /></View>;
  if (!lead || !lead.company) return null;

  const kind = tradeKind(lead.action);
  const phrase = congressLead(lead);
  const byline = [
    lead.member ? memberLine(lead.member) : null,
    `traded ${formatShortDay(lead.transaction_date, now)}`,
    delayPhrase(filingDelay(lead)),
  ].filter(Boolean).join(" · ");

  return (
    <Touchable
      style={styles.lead}
      scale={0.99}
      onPress={() => onOpen(lead)}
      accessibilityRole="button"
      accessibilityLabel={`${phraseText(phrase)} ${byline}`}
      accessibilityHint={`Opens ${lead.company.ticker}`}
      testID={`congress-lead-${lead.company.ticker}`}
    >
      <LeadText label={`Largest ${kind === "sell" ? "sale" : "buy"} in 30 days · filed ${formatShortDay(lead.filed_date, now)}`} phrase={phrase} byline={byline} />
      <LeadChart
        line={sparks.data?.[lead.company.id]}
        ticker={lead.company.ticker}
        markDay={lead.transaction_date}
        markKind={kind === "sell" ? "sell" : "buy"}
        markLabel={kind === "sell" ? "Sold here" : "Bought here"}
      />
    </Touchable>
  );
}

const styles = themed(() => StyleSheet.create({
  lead: { paddingTop: spacing.lg, paddingBottom: spacing.sm },
}));
