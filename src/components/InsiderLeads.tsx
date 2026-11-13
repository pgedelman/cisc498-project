import { StyleSheet, View } from "react-native";
import { useSparklines } from "../hooks/usePrices";
import type { FeedItem, LeaderboardEntry, SignalDirection } from "../lib/api";
import { formatCompactCurrency, formatPrice, formatShortDay, prettifyName } from "../lib/format";
import { leaderLead, phraseText, pickLeadTrade, shortCompany, shortOwner, stakePhrase, tradeLead } from "../lib/headline";
import { describeTrade, shortRole } from "../lib/signal";
import { spacing, themed } from "../theme";
import { LeadChart, LeadSkeleton, LeadText } from "./Lead";
import { Touchable } from "./Touchable";

/** Three months of closes for a lead's chart. */
const LEAD_POINTS = 63;

/** "Today", "Yesterday" or "Oct 27" for the day a trade was filed. */
function filedDay(iso: string, now: number): string {
  const start = (ms: number) => new Date(ms).setHours(0, 0, 0, 0);
  const days = Math.round((start(now) - start(Date.parse(iso))) / 86_400_000);
  if (days <= 0) return "today";
  if (days === 1) return "yesterday";
  return new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric" });
}

/**
 * The lead of Live trades: the biggest open-market trade among the latest
 * filings in the current filter, sales included, as a sentence with the
 * stock's three months and the trade marked on the line. Tapping opens the
 * company. Nothing leads a list that has no open-market trade in it.
 */
export function TradeLead({
  items,
  loading,
  now,
  onOpen,
}: {
  /** The newest page of the feed, already filtered. */
  items: FeedItem[];
  loading: boolean;
  now: number;
  onOpen: (item: FeedItem) => void;
}) {
  const lead = pickLeadTrade(items.filter((t) => t.company));
  const sparks = useSparklines(lead ? [lead.company_id] : [], LEAD_POINTS);
  if (loading) return <View style={styles.lead}><LeadSkeleton /></View>;
  if (!lead || !lead.company) return null;

  const kind = lead.signal_direction > 0 ? "buy" : "sell";
  const role = shortRole(lead.owner_title);
  const owner = shortOwner(prettifyName(lead.reporting_owner_name));
  const story = describeTrade(lead);
  const phrase = tradeLead({ role, kind, value: lead.total_value, company: shortCompany(lead.company.company_name, lead.company.ticker) });
  const byline = [
    owner,
    `${kind === "buy" ? "bought" : "sold"} ${formatShortDay(lead.transaction_date, now)}${lead.price_per_share > 0 ? ` at ${formatPrice(lead.price_per_share)}` : ""}`,
    stakePhrase(story.stakeNote),
  ].filter(Boolean).join(" · ");

  return (
    <Touchable
      style={styles.lead}
      scale={0.99}
      onPress={() => onOpen(lead)}
      accessibilityRole="button"
      accessibilityLabel={`${phraseText(phrase)} ${byline}`}
      accessibilityHint={`Opens ${lead.company.ticker}`}
      testID={`trade-lead-${lead.company.ticker}`}
    >
      <LeadText
        label={`Biggest recent ${kind === "buy" ? "buy" : "sale"} · filed ${filedDay(lead.filing_date, now)}`}
        phrase={phrase}
        byline={byline}
      />
      <LeadChart
        line={sparks.data?.[lead.company_id]}
        ticker={lead.company.ticker}
        markDay={lead.transaction_date}
        markKind={kind}
        markLabel={kind === "buy" ? "Bought here" : "Sold here"}
      />
    </Touchable>
  );
}

/**
 * The lead of the leaderboard: the company at the top, as a sentence with
 * the dollars insiders put in (or took out), who is next, and the stock's
 * three months with the latest trade marked.
 */
export function LeaderLead({
  rows,
  direction,
  loading,
  onOpen,
}: {
  rows: LeaderboardEntry[];
  direction: SignalDirection;
  loading: boolean;
  onOpen: (row: LeaderboardEntry) => void;
}) {
  const top = rows[0];
  const sparks = useSparklines(top ? [top.company_id] : [], LEAD_POINTS);
  if (loading) return <View style={styles.lead}><LeadSkeleton /></View>;
  if (!top) return null;

  const buying = direction === "buying";
  const value = (r: LeaderboardEntry) => (buying ? r.buy_value : r.sell_value);
  const people = buying ? top.buyers : top.sellers;
  const phrase = leaderLead({ direction, people, value: value(top), company: shortCompany(top.company_name, top.ticker) });
  const next = rows[1];
  const byline = [
    `Last ${buying ? "buy" : "sale"} ${formatShortDay(top.last_trade_date)}.`,
    next ? `${shortCompany(next.company_name, next.ticker)} is next at ${formatCompactCurrency(value(next))}.` : null,
  ].filter(Boolean).join(" ");

  return (
    <Touchable
      style={styles.lead}
      scale={0.99}
      onPress={() => onOpen(top)}
      accessibilityRole="button"
      accessibilityLabel={`${phraseText(phrase)} ${byline}`}
      accessibilityHint={`Opens ${top.ticker}`}
      testID={`leader-lead-${top.ticker}`}
    >
      <LeadText label={buying ? "Most bought \u00b7 last 90 days" : "Most sold \u00b7 last 90 days"} phrase={phrase} byline={byline} />
      <LeadChart
        line={sparks.data?.[top.company_id]}
        ticker={top.ticker}
        markDay={top.last_trade_date}
        markKind={buying ? "buy" : "sell"}
        markLabel={buying ? "Last buy" : "Last sale"}
      />
    </Touchable>
  );
}

const styles = themed(() => StyleSheet.create({
  lead: { paddingTop: spacing.lg, paddingBottom: spacing.sm },
}));
