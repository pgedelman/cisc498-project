import { Ionicons } from "@expo/vector-icons";
import { StyleSheet, View } from "react-native";
import { useCompanyTransactions } from "../hooks/useCompany";
import { useSparklines } from "../hooks/usePrices";
import type { FeedItem, LeaderboardEntry, SignalDirection } from "../lib/api";
import { formatCompactCurrency, formatPrice, formatShortDay, prettifyName } from "../lib/format";
import { leaderLead, phraseText, pickLeadTrade, shortCompany, shortOwner, stakePhrase, tradeLead } from "../lib/headline";
import { type InsiderRef, insiderName, topInsider } from "../lib/insider";
import { describeTrade, shortRole } from "../lib/signal";
import { colors, gutter, spacing, themed } from "../theme";
import { AppText } from "./AppText";
import { LeadChart, LeadSkeleton, LeadText } from "./Lead";
import { Touchable } from "./Touchable";
import { Skeleton } from "./ui";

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
  onOpenInsider,
}: {
  rows: LeaderboardEntry[];
  direction: SignalDirection;
  loading: boolean;
  onOpen: (row: LeaderboardEntry) => void;
  /** Adds a line under the lead naming who bought (or sold) most there, opening their profile. */
  onOpenInsider?: (ref: InsiderRef) => void;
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
    <View>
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
    {onOpenInsider ? <LeaderInsider companyId={top.company_id} direction={direction} onOpen={onOpenInsider} /> : null}
    </View>
  );
}

/** The leaderboard counts trades from this many days back. */
const LEADER_DAYS = 90;

/**
 * Under the leaderboard's lead: who put the most money into the company at
 * the top (or took the most out), as a link to their profile. Read from the
 * company's open-market trades, the same cached query its page uses.
 */
function LeaderInsider({ companyId, direction, onOpen }: { companyId: string; direction: SignalDirection; onOpen: (ref: InsiderRef) => void }) {
  const trades = useCompanyTransactions(companyId, "key", 200);
  if (trades.isPending) {
    return (
      <View accessible style={styles.insider} accessibilityLabel="Loading" accessibilityRole="progressbar">
        <Skeleton width={210} height={13} />
      </View>
    );
  }
  const since = new Date(Date.now() - LEADER_DAYS * 86_400_000).toISOString().slice(0, 10);
  const best = topInsider(trades.data ?? [], direction, since);
  if (!best) return null;
  const buying = direction === "buying";
  const name = insiderName(best.ref.name);
  const detail = `${formatCompactCurrency(best.total)} over ${best.days} ${best.days === 1 ? "day" : "days"}`;
  return (
    <Touchable
      onPress={() => onOpen(best.ref)}
      haptic="tick"
      scale={0.99}
      style={styles.insider}
      accessibilityRole="link"
      accessibilityLabel={`${buying ? "Biggest buyer" : "Biggest seller"}: ${name}, ${detail}. Insider profile`}
      testID="leader-insider"
    >
      <AppText variant="eyebrow" numberOfLines={1} style={styles.insiderLabel}>{buying ? "Biggest buyer" : "Biggest seller"}</AppText>
      <AppText variant="body" numberOfLines={1} style={styles.insiderName}>{name}</AppText>
      <Ionicons name="chevron-forward" size={15} color={colors.textFaint} />
    </Touchable>
  );
}

const styles = themed(() => StyleSheet.create({
  lead: { paddingTop: spacing.lg, paddingBottom: spacing.sm },
  insider: { flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: gutter, minHeight: 44 },
  // The label keeps its width; a long name is the part that shortens.
  insiderLabel: { flexShrink: 0 },
  insiderName: { flexShrink: 1, fontSize: 15, lineHeight: 21 },
}));
