import { useMemo } from "react";
import { StyleSheet, View, type ViewStyle } from "react-native";
import { useCompanyTransactions } from "../hooks/useCompany";
import { useInsiderResults, useInsiderTrades } from "../hooks/useInsider";
import { insiderRef } from "../lib/insider";
import { decisions, MIN_DECISIONS, pastBuysLine, pastTrades } from "../lib/insiderResults";
import { shortRole } from "../lib/signal";
import { tradeContext, type ContextTrade, type TradeNote as Note } from "../lib/tradeContext";
import { colors, spacing, themed, typeScale } from "../theme";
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
      <AppText variant="tag" color={note.routine ? colors.textMuted : colors.accent}>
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

type StoryTrade = ContextTrade & { company_id: string; owner_title: string | null };

/**
 * The buy story's note. One line, the most telling: a routine filing or a
 * group of insiders first; then, when this person has at least three past
 * buys with a result, how those did against the S&P 500 ("This CFO's past
 * buys beat the S&P 500 7 of 9 times after 30 days."); then the rest of the
 * company-history notes. The person's prices are read only when they have
 * enough past buys for a result to be possible.
 */
export function StoryTradeNote({ trade, style }: { trade: StoryTrade; style?: ViewStyle }) {
  const history = useCompanyTransactions(trade.company_id, "key", NOTE_HISTORY);
  const ref = useMemo(() => insiderRef(trade), [trade]);
  const mine = useInsiderTrades(ref);
  const past = useMemo(() => (mine.data ? pastTrades(mine.data, trade) : undefined), [mine.data, trade]);
  const enough = !!past && decisions(past).length >= MIN_DECISIONS;
  const results = useInsiderResults(past, enough);
  const waiting = history.isPending || (mine.isPending && !mine.isPaused) || (enough && results.pending);
  if (waiting) {
    return (
      <View accessible style={[styles.note, style]} accessibilityLabel="Loading" accessibilityRole="progressbar">
        <Skeleton width={132} height={12} />
        <Skeleton width="86%" height={15} style={styles.skeleton} />
      </View>
    );
  }
  const base = history.data ? tradeContext(trade, history.data) : null;
  if (base && (base.kind === "routine" || base.kind === "cluster")) return <TradeNote note={base} style={style} />;
  const line = enough && results.results ? pastBuysLine(results.results.windows, shortRole(trade.owner_title)) : null;
  if (line) return <TradeNote note={{ kind: "record", text: line, short: line, routine: false }} style={style} />;
  return base ? <TradeNote note={base} style={style} /> : null;
}

const styles = themed(() => StyleSheet.create({
  note: { paddingVertical: spacing.md, minHeight: 66 },
  text: { marginTop: 4 },
  skeleton: { marginTop: 10 },
}));
