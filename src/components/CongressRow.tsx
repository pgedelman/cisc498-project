import { Ionicons } from "@expo/vector-icons";
import { dayOf, dayWord } from "../lib/dates";
import { memo, useEffect } from "react";
import { StyleSheet, View } from "react-native";
import Animated, { useAnimatedStyle, useReducedMotion, useSharedValue, withTiming } from "react-native-reanimated";
import { tick } from "../lib/haptics";
import { Collapsible } from "./Collapsible";
import {
  amountRange,
  assetTag,
  type CongressTrade,
  assetLabel,
  delayPhrase,
  filingDelay,
  ownerNote,
  ownPageHeadline,
  partyState,
  partyWord,
  REPORTING_LIMIT_DAYS,
  spokenRange,
  stateName,
  tradeKind,
} from "../lib/congress";
import { notableCongress } from "../lib/notable";
import type { Sparkline as SparkData } from "../lib/prices";
import type { Tone } from "../lib/signal";
import { avatarGap, avatarSize, colors, gutter, motion, rowPad, themed } from "../theme";
import { AppText, MetaLine, type MetaPart } from "./AppText";
import { NotableTag } from "./Notable";
import { RowPressable, Touchable } from "./Touchable";
import { MemberPhoto } from "./MemberPhoto";
import { AmountText, feedRow, RowLines, TickerAvatar } from "./ui";
import { HeroSourceMark, heroKey } from "./HeroFlight";

export interface CongressRowProps {
  trade: CongressTrade;
  now: number;
  /**
   * feed     the Congress view: "AAPL · Pete Sessions sold", then party, whose account and the dates
   * member   a member's own page: what was traded, without repeating the name
   * company  a company's page: who traded it, without repeating the company
   */
  variant: "feed" | "member" | "company";
  onPress?: () => void;
  /** Makes the member's name its own tap target (and a screen-reader action). */
  onOpenMember?: () => void;
  /** Kept for older callers; rows no longer draw a chart (the stock's line is on the company's page). */
  chart?: SparkData | null;
}

/**
 * Short facts joined by middle dots. The words of one fact stay together, so
 * a line that is too long breaks between facts, never inside "filed 12 days later".
 */
export function segments(...parts: (string | null | undefined)[]): string {
  return parts
    .filter((p): p is string => !!p)
    .map((p) => p.replace(/ /g, "\u00a0"))
    .join(" · ");
}

function tone(action: string): Tone {
  const kind = tradeKind(action);
  return kind === "buy" ? "buy" : kind === "sell" ? "sell" : "neutral";
}

/** Reported after the law's 45 days: the row says how long it took in amber, and "past the limit" to a screen reader. */
export const filedLate = (days: number | null): boolean => days !== null && days > REPORTING_LIMIT_DAYS;

/**
 * A caption line of facts with how long the report took last ("Oct 2 · spouse
 * · filed 12 days later"), that last fact in amber when the report came
 * after the limit. Colour is not the only cue: the days are written out, and
 * the limit is on the member's page and in the ⓘ.
 */
function FactsLine({ facts, delay, late }: { facts: (string | null | undefined)[]; delay: string | null; late: boolean }) {
  if (!delay || !late) return <AppText variant="caption">{segments(...facts, delay)}</AppText>;
  const head = segments(...facts);
  return (
    <AppText variant="caption" testID="congress-facts">
      {head ? `${head} · ` : ""}
      <AppText variant="caption" color={colors.warning} testID="congress-late">{segments(delay)}</AppText>
    </AppText>
  );
}

/** The member's name as a link inside a row. */
function MemberLink({ name, strong, small, title, onPress }: { name: string; strong?: boolean; /** On a feed row's small second line. */ small?: boolean; /** Inside a feed row's first line ("AAPL · Pete Sessions sold"): the line's own type, no chevron. */ title?: boolean; onPress: () => void }) {
  if (title) {
    return (
      <Touchable
        onPress={(e) => {
          e?.stopPropagation?.();
          onPress();
        }}
        haptic="tick"
        scale={0.98}
        hitSlop={{ top: 12, bottom: 12, left: 4, right: 4 }}
        style={styles.nameLink}
        accessibilityRole="link"
        accessibilityLabel={`${name}, member of Congress`}
        testID="congress-member-link"
      >
        <AppText variant="bodyStrong" numberOfLines={1} style={styles.nameText}>{name}</AppText>
      </Touchable>
    );
  }
  return (
    <Touchable
      onPress={(e) => {
        e?.stopPropagation?.();
        onPress();
      }}
      haptic="tick"
      scale={0.98}
      // The text and room above and below it: a 44pt target that does not change the row.
      hitSlop={small ? { top: 14, bottom: 14, left: 6, right: 10 } : { top: 13, bottom: 13, left: 6, right: 10 }}
      style={styles.nameLink}
      accessibilityRole="link"
      accessibilityLabel={`${name}, member of Congress`}
      testID="congress-member-link"
    >
      <AppText variant={strong ? "bodyStrong" : small ? "micro" : "caption"} color={strong ? colors.text : colors.textSecondary} numberOfLines={1} style={styles.nameText}>
        {name}
      </AppText>
      {strong ? <Ionicons name="chevron-forward" size={13} color={colors.textFaint} /> : null}
    </Touchable>
  );
}

/** Who traded, with what they traded as a badge on the portrait; the company's logo alone when the member is unknown. */
function MemberMark({ member, memberId, ticker, logoUrl }: { member: CongressTrade["member"]; memberId: string; ticker: string | null; logoUrl?: string | null }) {
  if (!member) return <TickerAvatar ticker={ticker} logoUrl={logoUrl} size={avatarSize} />;
  return (
    <View style={styles.portrait}>
      {/* The portrait flies to the member's page when the name is tapped (HeroFlight). */}
      <HeroSourceMark heroKey={heroKey("member", memberId)} size={avatarSize} draw={(size) => <MemberPhoto member={member} size={size} />} />
      {ticker || logoUrl ? (
        <View style={styles.badge}>
          <TickerAvatar ticker={ticker} logoUrl={logoUrl} size={BADGE} />
        </View>
      ) : null}
    </View>
  );
}

/**
 * One trade reported by a member of Congress, as a list row. The amount is
 * the range as filed, in green for a purchase and red for a sale; the date
 * is the day of the trade, with how long the report took.
 */
function CongressRowComponent({ trade, now, variant, onPress, onOpenMember }: CongressRowProps) {
  const kind = tradeKind(trade.action);
  const member = trade.member;
  const days = filingDelay(trade);
  const delay = delayPhrase(days);
  const late = filedLate(days);
  const owner = ownerNote(trade.owner);
  const traded = dayWord(trade.transaction_date, dayOf(now));
  const range = amountRange(trade.amount_min, trade.amount_max);
  const amount = <AmountText text={range} tone={tone(trade.action)} />;
  const ticker = trade.company?.ticker ?? trade.ticker;
  const tag = assetTag(trade.asset_class);
  const verb = kind === "buy" ? "Bought" : kind === "sell" ? (trade.partial ? "Sold part" : "Sold") : "Exchanged";

  // A stock trade in one of the highest ranges is rare: the row says so in a plain word, and why to a screen reader.
  const notable = notableCongress(trade);
  const mark = notable ? <NotableTag notable={notable} /> : null;

  const a11y = [
    member ? `${member.full_name}${partyWord(member.party) ? `, ${partyWord(member.party)}, ${stateName(member.state)}` : ""}` : null,
    `${verb.toLowerCase()} ${spokenRange(trade.amount_min, trade.amount_max)} of ${trade.company?.company_name ?? trade.asset_name}`,
    owner ? `in the ${owner === "joint account" ? owner : `${owner}'s account`}` : null,
    `on ${traded}`,
    delay && late ? `${delay}, past the ${REPORTING_LIMIT_DAYS}-day limit` : delay,
    notable ? notable.reason : null,
  ].filter(Boolean).join(", ");

  const actions = onOpenMember && member ? [{ name: "member", label: `Open ${member.full_name}'s page` }] : [];
  const press = {
    onPress,
    disabled: !onPress,
    accessibilityRole: (onPress ? "button" : "summary") as "button" | "summary",
    accessibilityLabel: a11y,
    ...(actions.length
      ? {
          accessibilityActions: actions,
          onAccessibilityAction: (e: { nativeEvent: { actionName: string } }) => {
            if (e.nativeEvent.actionName === "member") onOpenMember?.();
          },
        }
      : null),
  };

  if (variant === "feed") {
    // Two lines, three things: "AAPL · Pete Sessions sold" with the range at the right, then party · whose account · the days.
    const label = ticker ?? assetLabel(trade);
    const tradedWord = /^(Today|Yesterday)$/.test(traded) ? traded.toLowerCase() : traded;
    // A report past the 45 days says how long it took in amber: the one late thing in the row.
    const meta: MetaPart[] = [member ? partyState(member) : null, owner, `traded ${tradedWord}`, delay && late ? { text: delay, color: colors.warning } : delay, tag];
    return (
      <RowPressable {...press} style={feedRow.row} testID={`congress-row-${trade.id}`}>
        <MemberMark member={member} memberId={trade.member_id} ticker={ticker} logoUrl={trade.company?.logo_url} />
        <RowLines
          titleNode={
            // The spaces between the three pieces are non-breaking: a browser drops a plain one at a piece's edge.
            <>
              <AppText variant="bodyStrong" numberOfLines={1} style={ticker ? styles.titleFixed : styles.nameText}>{`${label} ·\u00a0`}</AppText>
              {member && onOpenMember ? (
                <MemberLink name={member.full_name} title onPress={onOpenMember} />
              ) : (
                <AppText variant="bodyStrong" numberOfLines={1} style={styles.nameText}>{member?.full_name ?? "A member"}</AppText>
              )}
              <AppText variant="bodyStrong" numberOfLines={1} style={styles.titleFixed}>{`\u00a0${verb.toLowerCase()}`}</AppText>
            </>
          }
          titleTestID="congress-title"
          amount={amount}
          meta={
            <View style={feedRow.meta}>
              {notable ? <NotableTag notable={notable} inline /> : null}
              <MetaLine parts={meta} style={feedRow.rest} />
            </View>
          }
        />
      </RowPressable>
    );
  }

  if (variant === "member") {
    return (
      <RowPressable {...press} style={styles.row} testID={`congress-row-${trade.id}`}>
        <TickerAvatar ticker={ticker ?? trade.asset_name} logoUrl={trade.company?.logo_url} size={avatarSize} />
        <View style={styles.body}>
          {mark}
          <AppText variant="rowTitle" numberOfLines={2} color={tag ? colors.textSecondary : colors.text}>{ownPageHeadline(trade)}</AppText>
          <FactsLine facts={[traded, owner]} delay={delay} late={late} />
        </View>
        <View style={styles.right}>
          {amount}
          {ticker || tag ? <MetaLine parts={[ticker ? { text: ticker, mono: true } : null, tag]} /> : <AppText variant="micro">{"\u00a0"}</AppText>}
        </View>
      </RowPressable>
    );
  }

  // A company's page: the member leads, as a link to their page.
  return (
    <RowPressable {...press} style={styles.row} testID={`congress-row-${trade.id}`}>
      {member ? <HeroSourceMark heroKey={heroKey("member", trade.member_id)} size={avatarSize} draw={(size) => <MemberPhoto member={member} size={size} />} /> : null}
      <View style={styles.body}>
        {mark}
        <View style={styles.lineRow}>
          {member && onOpenMember ? (
            <MemberLink name={member.full_name} strong onPress={onOpenMember} />
          ) : (
            <AppText variant="bodyStrong" numberOfLines={1} style={styles.nameText}>{member?.full_name ?? "A member of Congress"}</AppText>
          )}
          {member ? <AppText variant="caption" color={colors.textMuted} numberOfLines={1} style={styles.partyRest}>{partyState(member)}</AppText> : null}
        </View>
        <FactsLine facts={[`${verb} ${traded}`, owner]} delay={delay} late={late} />
      </View>
      <View style={styles.right}>{amount}</View>
    </RowPressable>
  );
}

/** The company logo on a member's portrait. */
const BADGE = 22;

export const CongressRow = memo(CongressRowComponent);

// ---------------------------------------------------------------------------
// One report, many trades

/** A run of trades one member reported in one filing, told once (see `groupCongressFeed`). */
export interface CongressGroup {
  type: "group";
  /** Stable while the group keeps its first trade. */
  id: string;
  member_id: string;
  filing_id: string;
  /** Where the group sits in the list: the report's day. */
  filed_date: string;
  /** Every trade, in the order the feed gave them. */
  trades: CongressTrade[];
}

export type CongressFeedRow = { type: "trade"; id: string; filed_date: string; trade: CongressTrade } | CongressGroup;

/**
 * Folds the Congress feed into rows: consecutive trades one member reported
 * in the same filing become one row (a report often lists a dozen or more
 * trades), the way insider clusters are told once. A lone trade stays a row
 * of its own. Nothing is dropped: each group keeps every trade, in order.
 */
export function groupCongressFeed(trades: CongressTrade[]): CongressFeedRow[] {
  const rows: CongressFeedRow[] = [];
  for (let i = 0; i < trades.length; ) {
    let j = i + 1;
    while (j < trades.length && trades[j].member_id === trades[i].member_id && trades[j].filing_id === trades[i].filing_id) j++;
    if (j - i >= 2) {
      const run = trades.slice(i, j);
      rows.push({ type: "group", id: `group-${run[0].id}`, member_id: run[0].member_id, filing_id: run[0].filing_id, filed_date: run[0].filed_date, trades: run });
    } else {
      rows.push({ type: "trade", id: trades[i].id, filed_date: trades[i].filed_date, trade: trades[i] });
    }
    i = j;
  }
  return rows;
}

/** "19 trades · 8 buys, 11 sells": the count and the split, the kinds that are there only. */
export function groupSummary(trades: Pick<CongressTrade, "action">[]): { count: string; split: string } {
  let buys = 0;
  let sells = 0;
  let other = 0;
  for (const t of trades) {
    const kind = tradeKind(t.action);
    if (kind === "buy") buys++;
    else if (kind === "sell") sells++;
    else other++;
  }
  const n = (count: number, one: string, many: string) => (count ? `${count} ${count === 1 ? one : many}` : null);
  return {
    count: `${trades.length} trades`,
    split: [n(buys, "buy", "buys"), n(sells, "sell", "sells"), n(other, "exchange", "exchanges")].filter(Boolean).join(", "),
  };
}

/** "NVDA, AAPL, MSFT +4": the stocks in a group, first three, then how many more. */
export function groupTickers(trades: Pick<CongressTrade, "ticker" | "company" | "asset_name">[], max = 3): string {
  const names: string[] = [];
  for (const t of trades) {
    const name = t.company?.ticker ?? t.ticker ?? t.asset_name;
    if (!names.includes(name)) names.push(name);
  }
  return names.length > max ? `${names.slice(0, max).join(", ")} +${names.length - max}` : names.join(", ");
}

/**
 * A member's report of many trades as one row: "David J. Taylor · 19 trades",
 * the total of the ranges at the right, then "8 buys, 11 sells · R-OH". The
 * stocks and days are in the trades themselves: tapping opens it in place to every trade, each the
 * usual row; the member's page is a screen-reader action and a link in each.
 */
function CongressGroupRowComponent({
  group,
  now,
  open,
  onToggle,
  onOpenTrade,
  onOpenMember,
  chartFor,
}: {
  group: CongressGroup;
  now: number;
  open: boolean;
  onToggle: (id: string) => void;
  onOpenTrade: (trade: CongressTrade) => void;
  onOpenMember?: (memberId: string) => void;
  /** Kept for older callers; rows no longer draw a chart. */
  chartFor?: (trade: CongressTrade) => SparkData | null | undefined;
}) {
  const reduceMotion = useReducedMotion();
  const turn = useSharedValue(open ? 1 : 0);
  useEffect(() => {
    turn.value = reduceMotion ? (open ? 1 : 0) : withTiming(open ? 1 : 0, { duration: motion.expand });
  }, [open, reduceMotion, turn]);
  const chevron = useAnimatedStyle(() => ({ transform: [{ rotate: `${turn.value * 180}deg` }] }));

  const first = group.trades[0];
  const member = first.member;
  const name = member?.full_name ?? "A member of Congress";
  const { count, split } = groupSummary(group.trades);
  const min = group.trades.reduce((sum, t) => sum + t.amount_min, 0);
  const open_ = group.trades.some((t) => t.amount_max === null);
  const max = open_ ? null : group.trades.reduce((sum, t) => sum + (t.amount_max ?? 0), 0);
  const kinds = new Set(group.trades.map((t) => tradeKind(t.action)));
  const tone_: Tone = kinds.size === 1 && kinds.has("buy") ? "buy" : kinds.size === 1 && kinds.has("sell") ? "sell" : "neutral";
  const range = amountRange(min, max);
  const days = group.trades.map((t) => t.transaction_date).sort();
  const today = dayOf(now);
  const span = days[0] === days[days.length - 1] ? dayWord(days[0], today) : `${dayWord(days[0], today)} to ${dayWord(days[days.length - 1], today)}`;
  const delays = group.trades.map(filingDelay).filter((d): d is number => d !== null);
  const delay = delays.length ? delayPhrase(Math.max(...delays)) : null;
  // How many of the report's trades were older than the law's 45 days when it was filed: said in amber, like a late trade's own row.
  const lateCount = delays.filter(filedLate).length;
  const lateWords = lateCount === 0 ? null : lateCount === group.trades.length ? "all filed late" : `${lateCount} filed late`;
  const tickers = groupTickers(group.trades);
  const memberAction = onOpenMember && member ? [{ name: "member", label: `Open ${member.full_name}'s page` }] : [];

  return (
    <View>
      <RowPressable
        onPress={() => {
          tick();
          onToggle(group.id);
        }}
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        accessibilityLabel={[
          `${name}${member && partyWord(member.party) ? `, ${partyWord(member.party)}, ${stateName(member.state)}` : ""}`,
          `${count} in one report: ${split}`,
          `${spokenRange(min, max)} in all`,
          tickers,
          `traded ${span}`,
          delay,
          lateCount ? `${lateCount === group.trades.length ? "all" : lateCount} past the ${REPORTING_LIMIT_DAYS}-day limit` : null,
        ].filter(Boolean).join(", ")}
        accessibilityHint={open ? "Hides the trades" : "Shows the trades"}
        accessibilityActions={memberAction.length ? memberAction : undefined}
        onAccessibilityAction={(e) => {
          if (e.nativeEvent.actionName === "member") onOpenMember?.(group.member_id);
        }}
        style={feedRow.row}
        testID={`congress-group-${group.id}`}
      >
        <MemberMark member={member} memberId={group.member_id} ticker={null} />
        <RowLines
          titleNode={
            // The count is the row's point, so it is never the part cut: a long name gives way before it does.
            <>
              <AppText variant="bodyStrong" numberOfLines={1} style={styles.nameText}>{name}</AppText>
              <AppText variant="bodyStrong" numberOfLines={1} style={styles.titleFixed}>{` · ${count}`}</AppText>
            </>
          }
          titleTestID="group-title"
          amount={<AmountText text={range} tone={tone_} />}
          meta={
            <View style={feedRow.meta}>
              <MetaLine
                parts={[split, member ? partyState(member) : null, lateWords ? { text: lateWords, color: colors.warning } : null]}
                style={feedRow.rest}
              />
              <Animated.View style={[styles.chevron, chevron]}>
                <Ionicons name="chevron-down" size={13} color={colors.textMuted} />
              </Animated.View>
            </View>
          }
        />
      </RowPressable>
      <Collapsible open={open}>
        <View style={styles.members}>
          {group.trades.map((trade) => (
            <CongressRow
              key={trade.id}
              trade={trade}
              now={now}
              variant="feed"
              onPress={() => onOpenTrade(trade)}
              onOpenMember={onOpenMember ? () => onOpenMember(trade.member_id) : undefined}
            />
          ))}
          <View style={styles.rule} pointerEvents="none" />
        </View>
      </Collapsible>
    </View>
  );
}

export const CongressGroupRow = memo(CongressGroupRowComponent);

const styles = themed(() => StyleSheet.create({
  chevron: { marginLeft: 5 },
  members: { paddingBottom: 6 },
  rule: { position: "absolute", left: 10, top: 6, bottom: 14, width: 2, borderRadius: 1, backgroundColor: colors.borderStrong },
  portrait: { width: avatarSize + 4, height: avatarSize + 4 },
  // The company's logo on a ring of the page colour, over the portrait's lower right.
  badge: { position: "absolute", right: -4, bottom: -4, borderRadius: (BADGE + 4) / 2, borderWidth: 2, borderColor: colors.background },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: avatarGap,
    paddingHorizontal: gutter,
    paddingVertical: rowPad,
    minHeight: 70,
    backgroundColor: colors.background,
  },
  body: { flex: 1, gap: 2, minWidth: 0 },
  right: { alignItems: "flex-end", gap: 3 },
  lineRow: { flexDirection: "row", alignItems: "center", flexWrap: "wrap", minWidth: 0 },
  nameLink: { flexDirection: "row", alignItems: "center", gap: 2, flexShrink: 1, maxWidth: "100%" },
  nameText: { flexShrink: 1 },
  titleFixed: { flexShrink: 0 },
  partyRest: { flexShrink: 0, marginLeft: 7 },
}));
