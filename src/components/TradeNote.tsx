import { StyleSheet, View, type ViewStyle } from "react-native";
import { useCompanyTransactions } from "../hooks/useCompany";
import { tradeContext, type ContextTrade, type TradeNote as Note } from "../lib/tradeContext";
import { colors, spacing, themed } from "../theme";
import { AppText } from "./AppText";
import { Skeleton } from "./ui";

/** How many of a company's open-market trades a note is worked out from (the company page's own query). */
export const NOTE_HISTORY = 200;

/**
 * "Why this matters" where a trade is read in full: a small-caps label and
 * one plain sentence. A routine filing is labelled as one, in grey.
 */
export function TradeNote({ note, style }: { note: Note; style?: ViewStyle }) {
  return (
    <View style={[styles.note, style]} accessible accessibilityLabel={`${note.routine ? "Routine filing" : "Why this matters"}. ${note.text}`} testID="trade-note">
      <AppText variant="eyebrow" color={note.routine ? colors.textMuted : colors.accent}>
        {note.routine ? "Routine filing" : "Why this matters"}
      </AppText>
      <AppText variant="body" color={colors.text} style={styles.text}>{note.text}</AppText>
    </View>
  );
}

/**
 * The note for a trade shown away from its company's page (the buy story):
 * reads the company's open-market trades, the same cached query the company
 * page uses, and holds the space while they load.
 */
export function CompanyTradeNote({ trade, style }: { trade: ContextTrade & { company_id: string }; style?: ViewStyle }) {
  const history = useCompanyTransactions(trade.company_id, "key", NOTE_HISTORY);
  if (history.isPending) {
    return (
      <View accessible style={[styles.note, style]} accessibilityLabel="Loading" accessibilityRole="progressbar">
        <Skeleton width={132} height={12} />
        <Skeleton width="86%" height={15} style={styles.skeleton} />
      </View>
    );
  }
  // Without the history nothing about the past can be said, and nothing is.
  if (!history.data) return null;
  const note = tradeContext(trade, history.data);
  return note ? <TradeNote note={note} style={style} /> : null;
}

const styles = themed(() => StyleSheet.create({
  note: { paddingVertical: spacing.md, minHeight: 66 },
  text: { marginTop: 4, fontSize: 16, lineHeight: 22 },
  skeleton: { marginTop: 10 },
}));
