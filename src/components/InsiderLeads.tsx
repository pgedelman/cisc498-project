import { dayOf, daysBetween, dayWordInline } from "../lib/dates";
import { Ionicons } from "@expo/vector-icons";
import { StyleSheet, View } from "react-native";
import { useTodayHero } from "../hooks/useBiggestBuys";
import { useCompanyTransactions } from "../hooks/useCompany";
import { useSparklines } from "../hooks/usePrices";
import type { FeedItem, LeaderboardEntry, SignalDirection } from "../lib/api";
import { formatCompactCurrency, formatPrice, prettifyName } from "../lib/format";
import { leaderLead, phraseText, shortCompany, shortOwner, spelledPercent, stakePhrase, tradeLead } from "../lib/headline";
import { insidersLead } from "../lib/leadStories";
import { type InsiderRef, insiderName, topInsider } from "../lib/insider";
import { changeSince, indexOnOrAfter, type Sparkline } from "../lib/prices";
import { describeTrade, shortRole } from "../lib/signal";
import { colors, gutter, themed } from "../theme";
import { AppText } from "./AppText";
import { LEAD_MARK, LeadChart, LeadMark, LeadSkeleton, LeadText, leadBox } from "./Lead";
import { Touchable } from "./Touchable";
import { Skeleton, TickerAvatar } from "./ui";

/** Three months of closes for the lead's chart: the window Today's story draws. */
const LEAD_POINTS = 63;

/** "Today", "Yesterday" or "Oct 27" for the day a trade was filed. */
function filedDay(iso: string, now: number): string {
  return dayWordInline(dayOf(Date.parse(iso)), dayOf(now));
}

/** How far past the newest close a trade may be and still be marked at the line's end: a weekend and a market holiday. */
const MARK_LAG_DAYS = 4;

/**
 * The day on a line of closes where a trade is marked, or null when it
 * cannot be. Its own day, when that falls inside the line. The newest close,
 * when the trade is just past it: closes are stored a session behind, so a
 * trade filed the day it was made is newer than any of them; it belongs at
 * the line's end, and its caption says its own day and price. Nothing for a
 * trade older than the line (a dot at the line's start would claim a day it
 * was not made on), or one the closes have fallen days behind.
 */
export function markDayOn(line: Sparkline | undefined, day: string): string | null {
  if (!line || line.closes.length < 2 || line.days.length < 2) return null;
  const first = line.days[0];
  const last = line.days[line.days.length - 1];
  if (day < first) return null;
  if (day <= last) return indexOnOrAfter(line.days, day) >= 0 ? day : null;
  return daysBetween(last, day) <= MARK_LAG_DAYS ? last : null;
}

/**
 * The words of the Live trades lead, around its chart. With the trade marked
 * on the line, the dot's caption says when and at what price ("Sold Fri at
 * $9.22": the figures of that point), so the byline keeps only what the
 * chart cannot show (who, and what it did to their stake). Without the mark
 * the byline says it all, as it always has. `spoken` is every fact for a
 * screen reader, whichever way it is drawn.
 */
export function tradeLeadWords(input: { owner: string; kind: "buy" | "sell"; day: string; price: number; stake: string | null; marked: boolean }): { byline: string; caption: string; spoken: string } {
  const at = `${input.day}${input.price > 0 ? ` at ${formatPrice(input.price)}` : ""}`;
  const when = `${input.kind === "buy" ? "bought" : "sold"} ${at}`;
  const spoken = [input.owner, when, input.stake].filter(Boolean).join(" · ");
  return {
    byline: input.marked ? [input.owner, input.stake].filter(Boolean).join(" · ") : spoken,
    caption: `${input.kind === "buy" ? "Bought" : "Sold"} ${at}`,
    spoken,
  };
}

/**
 * The lead of Live trades: the biggest open-market trade among the latest
 * filings in the current filter, sales included, as a sentence, a byline and
 * its one picture: the stock's last three months, edge to edge, with the
 * trade a captioned dot on the line and the move since under it
 * (`LeadChart`). Tapping opens the company. Nothing leads a list that has
 * no open-market trade in it.
 *
 * The closes are one small read once the lead is settled, kept for an hour;
 * while they are on their way the chart keeps its room, so the list under
 * the lead does not move when the line lands.
 *
 * It never tells Today's story again: a buy at the company Today leads with
 * is passed over (`insidersLead`), and the label then says "Next biggest".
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
  const today = useTodayHero();
  const { lead, skipped } = insidersLead(items.filter((t) => t.company), today.hero);
  const settled = !loading && today.known;
  const sparks = useSparklines(settled && lead?.company ? [lead.company_id] : [], LEAD_POINTS);
  // Until Today's story is known the lead could still change: keep its room rather than show one story, then another.
  if (!settled) return <View style={leadBox.box}><LeadSkeleton mark={LEAD_MARK} /></View>;
  if (!lead || !lead.company) return null;

  const kind = lead.signal_direction > 0 ? "buy" : "sell";
  const role = shortRole(lead.owner_title);
  const owner = shortOwner(prettifyName(lead.reporting_owner_name));
  const story = describeTrade(lead);
  const phrase = tradeLead({ role, kind, value: lead.total_value, company: shortCompany(lead.company.company_name, lead.company.ticker) });
  const line = sparks.data?.[lead.company_id];
  const waiting = !line && sparks.isLoading;
  const markDay = markDayOn(line, lead.transaction_date);
  // While the closes are on their way the words already read as they will beside the chart, so nothing reflows when it lands.
  const words = tradeLeadWords({
    owner,
    kind,
    day: dayWordInline(lead.transaction_date, dayOf(now)),
    price: lead.price_per_share,
    stake: stakePhrase(story.stakeNote),
    marked: markDay !== null || waiting,
  });
  const since = markDay ? changeSince(line, markDay) : null;

  return (
    <Touchable
      haptic="tick"
      style={leadBox.box}
      scale={0.99}
      onPress={() => onOpen(lead)}
      accessibilityRole="button"
      // The chart is a picture: what it adds to the words (the move since the trade) is said here.
      accessibilityLabel={`${phraseText(phrase)} ${words.spoken}${since !== null ? `. The stock is ${since >= 0 ? "up" : "down"} ${spelledPercent(since)} since.` : ""}`}
      accessibilityHint={`Opens ${lead.company.ticker}`}
      testID={`trade-lead-${lead.company.ticker}`}
    >
      <LeadMark main={<TickerAvatar ticker={lead.company.ticker} logoUrl={lead.company.logo_url} size={LEAD_MARK} />} />
      <LeadText
        label={`${skipped && kind === "buy" ? "Next biggest" : "Biggest recent"} ${kind === "buy" ? "buy" : "sale"} · filed ${filedDay(lead.filing_date, now)}`}
        phrase={phrase}
        byline={words.byline}
      />
      <LeadChart
        line={line}
        loading={waiting}
        ticker={lead.company.ticker}
        markDay={markDay}
        markKind={kind}
        markLabel={words.caption}
      />
    </Touchable>
  );
}

/**
 * The lead of the leaderboard: the company at the top, as a sentence with
 * the dollars insiders put in (or took out) and who is next. No chart: the
 * company page has it, and the list starts near the top.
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
  if (loading) return <View style={leadBox.box}><LeadSkeleton chart={false} mark={LEAD_MARK} /></View>;
  if (!top) return null;

  const buying = direction === "buying";
  const value = (r: LeaderboardEntry) => (buying ? r.buy_value : r.sell_value);
  const people = buying ? top.buyers : top.sellers;
  const phrase = leaderLead({ direction, people, value: value(top), company: shortCompany(top.company_name, top.ticker) });
  const next = rows[1];
  const byline = [
    `Last ${buying ? "buy" : "sale"} ${dayWordInline(top.last_trade_date)}.`,
    next ? `${shortCompany(next.company_name, next.ticker)} is next at ${formatCompactCurrency(value(next))}.` : null,
  ].filter(Boolean).join(" ");

  return (
    <View>
    <Touchable
      haptic="tick"
      style={leadBox.box}
      scale={0.99}
      onPress={() => onOpen(top)}
      accessibilityRole="button"
      accessibilityLabel={`${phraseText(phrase)} ${byline}`}
      accessibilityHint={`Opens ${top.ticker}`}
      testID={`leader-lead-${top.ticker}`}
    >
      <LeadMark main={<TickerAvatar ticker={top.ticker} logoUrl={top.logo_url} size={LEAD_MARK} />} />
      <LeadText label={buying ? "Most bought \u00b7 last 90 days" : "Most sold \u00b7 last 90 days"} phrase={phrase} byline={byline} />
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
      <AppText variant="tag" numberOfLines={1} style={styles.insiderLabel}>{buying ? "Biggest buyer" : "Biggest seller"}</AppText>
      <AppText variant="body" numberOfLines={1} style={styles.insiderName}>{name}</AppText>
      <Ionicons name="chevron-forward" size={15} color={colors.textFaint} />
    </Touchable>
  );
}

const styles = themed(() => StyleSheet.create({
  insider: { flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: gutter, minHeight: 44 },
  // The label keeps its width; a long name is the part that shortens.
  insiderLabel: { flexShrink: 0 },
  insiderName: { flexShrink: 1 },
}));
