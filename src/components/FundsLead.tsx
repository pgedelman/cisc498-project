import { StyleSheet, View } from "react-native";
import { asOfLine, type Fund, fundMoveLead, pickFundMove, quarterLabel } from "../lib/funds";
import { phraseText } from "../lib/headline";
import { gutter, spacing, themed } from "../theme";
import { FundLogo } from "./FundLogo";
import { LeadSkeleton, LeadText } from "./Lead";
import { Touchable } from "./Touchable";

/**
 * The lead of the Funds view: the largest single move among the followed
 * funds in the newest quarter on record (a new position, an exit, an
 * addition or a cut), as a sentence with its figure marked, and the dates
 * that say how old it is. Tapping opens the fund. Nothing leads an empty
 * list, or one where no fund has a quarter to compare with.
 */
export function FundsLead({ funds, loading, onOpen }: { funds: Fund[]; loading: boolean; onOpen: (fund: Fund) => void }) {
  if (loading) return <View style={styles.lead}><LeadSkeleton chart={false} /></View>;
  const lead = pickFundMove(funds);
  if (!lead) return null;
  const top = lead.fund.top_holdings?.find((h) => h.cusip === lead.move.cusip);
  const phrase = fundMoveLead(lead, top?.name && top.company_id ? top.name : null);
  const byline = [lead.fund.manager, asOfLine(lead.fund.latest_period, lead.fund.latest_filed)].filter(Boolean).join(" · ");
  return (
    <Touchable
      style={styles.lead}
      scale={0.99}
      onPress={() => onOpen(lead.fund)}
      accessibilityRole="button"
      accessibilityLabel={`${phraseText(phrase)} ${byline}`}
      accessibilityHint={`Opens ${lead.fund.name}`}
      testID={`funds-lead-${lead.fund.slug}`}
    >
      <View style={styles.logo}>
        <FundLogo name={lead.fund.name} logoUrl={lead.fund.logo_url} size={28} />
      </View>
      <LeadText label={`Biggest move · ${lead.fund.latest_period ? quarterLabel(lead.fund.latest_period) : ""}`} phrase={phrase} byline={byline} />
    </Touchable>
  );
}

const styles = themed(() => StyleSheet.create({
  lead: { paddingTop: spacing.lg, paddingBottom: spacing.md },
  logo: { paddingHorizontal: gutter, marginBottom: spacing.md },
}));
