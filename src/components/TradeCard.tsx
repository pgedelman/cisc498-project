import { dayOf, dayWordInline } from "../lib/dates";
import { Ionicons } from "@expo/vector-icons";
import { memo } from "react";
import { StyleSheet, View } from "react-native";
import type { CompanySummary, InsiderTransaction } from "../lib/api";
import {
  formatCompactCurrency,
  formatCompactNumber,
  formatPrice,
  formatShares,
  prettifyName,
  timeAgo,
} from "../lib/format";
import { tap } from "../lib/haptics";
import { rowStake, shortOwner, stakePhrase, tradeAction } from "../lib/headline";
import type { Sparkline as SparkData } from "../lib/prices";
import { type Notable, notableTrade } from "../lib/notable";
import { describeTrade, shortRole, type TradeStory, tradeTone } from "../lib/signal";
import { avatarGap, avatarSize, colors, gutter, rowPad, themed } from "../theme";
import { RowPressable, Touchable } from "./Touchable";
import { AmountText, feedRow, RowLines, rowTitle, TickerAvatar } from "./ui";
import { AppText, MetaLine } from "./AppText";
import { NotableTag } from "./Notable";

export interface TradeCardProps {
  trade: InsiderTransaction;
  /** Shown in market-wide lists; omitted on a company's own page. */
  company?: CompanySummary | null;
  now: number;
  highlighted?: boolean;
  /** Other group members who filed the same trade (fund, general partner, ...). */
  relatedFilers?: number;
  onPress?: () => void;
  /** Touch and hold (and a screen-reader action): share this trade. */
  onShare?: () => void;
  /**
   * Kept for older callers: any value (`null` included) asks for the two-line
   * feed row, as `feed` does. Rows no longer draw a chart; the stock's line
   * is on the company's page.
   */
  chart?: SparkData | null;
  /** The two-line feed row ("PKG · CEO sold" over the person and their stake), for market-wide lists. */
  feed?: boolean;
  /**
   * "Why this matters": one more quiet line under the row's own, where a
   * trade is read in detail (a company's trades, an insider's profile).
   * Feed rows never carry one.
   */
  note?: string | null;
  /**
   * Makes the insider's name its own tap target (and a screen-reader action)
   * that opens their profile. The rest of the row keeps its own tap.
   */
  onOpenInsider?: () => void;
  /**
   * On a page that is already about the insider (their profile): the second
   * line says what was traded and when, as on a company's page, instead of
   * repeating their name.
   */
  ownPage?: boolean;
  /**
   * Whether the row is a rare event, as the list worked it out (`notableRow`:
   * a $10M+ purchase, or part of a cluster buy among the rows loaded). Left
   * out, only a $10M+ purchase is.
   */
  notable?: Notable | null;
}

/** The insider's name as a link inside a row, with room around it for a finger. A headline name carries a faint chevron; a name in a caption line is only a shade brighter than the words after it. */
function NameLink({ text, strong, small, onPress }: { text: string; strong?: boolean; /** On a feed row's small second line. */ small?: boolean; onPress: () => void }) {
  return (
    <Touchable
      // On the web a click would also reach the row around it: the name's tap is its own.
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
      accessibilityLabel={`${text}, insider profile`}
      testID="trade-insider"
    >
      <AppText variant={strong ? "bodyStrong" : small ? "micro" : "caption"} color={strong ? colors.text : colors.textSecondary} numberOfLines={1} style={styles.nameText}>
        {text}
      </AppText>
      {strong ? <Ionicons name="chevron-forward" size={13} color={colors.textFaint} /> : null}
    </Touchable>
  );
}

/** "+$2.1M" for buys, "−$450K" for sales, the plain amount (or share count) for everything else. */
export function amountText(trade: InsiderTransaction, story: TradeStory): string {
  if (story.kind === "suspect" || !(trade.total_value > 0)) return `${formatCompactNumber(trade.shares)} sh`;
  const amount = formatCompactCurrency(trade.total_value);
  if (story.kind === "buy") return `+${amount}`;
  if (story.kind === "sell") return `−${amount}`;
  return amount;
}

/**
 * One insider trade as a list row, three things: who and what ("PKG · CEO
 * sold"), how much (the amount at the right, the row's one colour), and a
 * small line with the person and their stake.
 */
function TradeCardComponent({ trade, company, now, highlighted, relatedFilers = 0, onPress, onShare, chart, feed, note, onOpenInsider, ownPage, notable: rare }: TradeCardProps) {
  const owner = prettifyName(trade.reporting_owner_name);
  // Touch and hold shares; screen readers get sharing and the insider's profile as actions of the row.
  const actions = [
    onShare ? { name: "share", label: "Share this trade" } : null,
    onOpenInsider ? { name: "insider", label: `Open ${owner}'s profile` } : null,
  ].filter((a): a is { name: string; label: string } => !!a);
  const sharing = {
    ...(onShare
      ? {
          onLongPress: () => {
            tap();
            onShare();
          },
        }
      : null),
    ...(actions.length
      ? {
          accessibilityActions: actions,
          onAccessibilityAction: (e: { nativeEvent: { actionName: string } }) => {
            if (e.nativeEvent.actionName === "share") onShare?.();
            if (e.nativeEvent.actionName === "insider") onOpenInsider?.();
          },
        }
      : null),
  };
  const feedLayout = (feed || chart !== undefined) && !!company;
  const story = describeTrade(trade);
  const role = shortRole(trade.owner_title);
  const who = role ? `${owner} · ${role}` : owner;
  const when = timeAgo(trade.filing_date, now);
  // "2h ago" → "2h": the row is already about when.
  const brief = when.replace(/ ago$/, "");
  // In the feed the row sits under its day's heading: the time of day is in the row's spoken label and on the company's page.
  const extras = relatedFilers > 0 ? `+${relatedFilers} related filer${relatedFilers === 1 ? "" : "s"}` : null;
  const shares = trade.shares > 0 && story.kind !== "suspect"
    ? `${formatShares(trade.shares)} sh${trade.price_per_share > 0 ? ` @ ${formatPrice(trade.price_per_share)}` : ""}`
    : null;

  // A rare event (a $10M+ purchase, a cluster buy) carries one plain word, "Rare", and says why to a screen reader.
  const notable = rare === undefined ? notableTrade(trade) : rare;
  const a11y = [
    company ? `${company.ticker}, ${company.company_name}` : null,
    `${who}: ${story.headline}`,
    story.routine ? `${story.tag}, routine` : story.tag,
    `filed ${when}`,
    note ? note.replace(/\.$/, "") : null,
    notable ? notable.reason : null,
  ].filter(Boolean).join(". ");

  // Market-wide list: "PKG · CEO sold", then who and how it changed their stake.
  // Company page: the person, then "Bought Sep 18, 2026 · 10,000 sh @ $125.00".
  const title = company ? rowTitle(company.ticker, tradeAction({ role, kind: story.kind, action: story.action })) : owner;
  const stake = rowStake(story.stakeNote);
  const line = company && !ownPage
    ? [shortOwner(owner), stake, extras].filter(Boolean).join(" · ")
    : company
      ? [`traded ${dayWordInline(trade.transaction_date, dayOf(now))}`, shares, stake].filter(Boolean).join(" · ")
      : [`${story.action} ${dayWordInline(trade.transaction_date, dayOf(now))}`, shares, stakePhrase(story.stakeNote)].filter(Boolean).join(" · ");

  // With a profile to open, the name leads the line as its own link and the rest follows it.
  const rest = [stake, extras].filter(Boolean).join(" · ");

  // Green and red are for open-market trades an insider chose to make; a routine sale is never red.
  const tone = story.routine ? "neutral" : tradeTone(trade);
  const amount = <AmountText text={amountText(trade, story)} tone={tone} />;
  const rareWord = notable ? <NotableTag notable={notable} inline /> : null;

  // Feed rows, two lines and three things: who and what with the amount at the right, then the person and their stake.
  if (feedLayout && company) {
    return (
      <RowPressable
        onPress={onPress}
        {...sharing}
        disabled={!onPress && !onShare}
        accessibilityRole={onPress ? "button" : "summary"}
        accessibilityLabel={a11y}
        style={[feedRow.row, highlighted && styles.highlighted]}
      >
        <TickerAvatar ticker={company.ticker} logoUrl={company.logo_url} size={avatarSize} />
        <RowLines
          title={title}
          titleColor={story.routine ? colors.textSecondary : colors.text}
          amount={amount}
          meta={
            <View style={feedRow.meta}>
              {rareWord}
              {onOpenInsider ? (
                <NameLink text={shortOwner(owner)} small onPress={onOpenInsider} />
              ) : (
                <AppText variant="micro" color={colors.textSecondary} numberOfLines={1} style={styles.nameText}>{shortOwner(owner)}</AppText>
              )}
              {rest ? (
                <>
                  <AppText variant="micro" style={feedRow.dot}>{"·"}</AppText>
                  <AppText variant="micro" numberOfLines={1} style={feedRow.rest}>{rest}</AppText>
                </>
              ) : null}
            </View>
          }
        />
      </RowPressable>
    );
  }

  const who_ = company && onOpenInsider && !ownPage ? (
    <View style={styles.lineRow}>
      {rareWord}
      <NameLink text={shortOwner(owner)} onPress={onOpenInsider} />
      {rest ? (
        <>
          {/* The dot stays with the name, so the line never opens with it. */}
          <AppText variant="caption" style={styles.lineDot}>{"·"}</AppText>
          <AppText variant="caption" numberOfLines={1} style={styles.lineRest}>{rest}</AppText>
        </>
      ) : null}
    </View>
  ) : (
    <View style={styles.lineRow}>
      {rareWord}
      <AppText variant="caption" numberOfLines={1} style={styles.lineRest}>{line}</AppText>
    </View>
  );

  return (
    <RowPressable
      onPress={onPress}
      {...sharing}
      disabled={!onPress && !onShare}
      accessibilityRole={onPress ? "button" : "summary"}
      accessibilityLabel={a11y}
      style={[styles.row, highlighted && styles.highlighted]}
    >
      {company ? <TickerAvatar ticker={company.ticker} logoUrl={company.logo_url} size={avatarSize} /> : null}
      <View style={styles.body}>
        {company ? (
          <AppText variant="rowTitle" numberOfLines={1} color={story.routine ? colors.textSecondary : colors.text}>
            {title}
          </AppText>
        ) : onOpenInsider ? (
          <View style={styles.lineRow}>
            <NameLink text={title} strong onPress={onOpenInsider} />
            {role ? <AppText variant="caption" color={colors.textMuted} numberOfLines={1} style={styles.roleRest}>{role}</AppText> : null}
          </View>
        ) : (
          <AppText variant="bodyStrong" numberOfLines={1}>
            {title}
            {role ? <AppText variant="caption" color={colors.textMuted}>{`  ${role}`}</AppText> : null}
          </AppText>
        )}
        {who_}
        {note ? (
          <AppText variant="caption" color={colors.textSecondary} numberOfLines={2} style={styles.note} testID="row-note">
            {note}
          </AppText>
        ) : null}
      </View>
      <View style={styles.right}>
        {amount}
        <MetaLine parts={company ? [brief] : [`filed ${brief}`]} />
      </View>
    </RowPressable>
  );
}

export const TradeCard = memo(TradeCardComponent);

const styles = themed(() => StyleSheet.create({
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: avatarGap,
    paddingHorizontal: gutter,
    paddingVertical: rowPad,
    minHeight: 70,
    backgroundColor: colors.background,
  },
  highlighted: { backgroundColor: colors.buyMuted },
  body: { flex: 1, gap: 2, minWidth: 0 },
  right: { alignItems: "flex-end", gap: 3 },
  note: { marginTop: 2 },
  // A name and what follows it, on one line: what follows is cut with an ellipsis before the name is.
  lineRow: { flexDirection: "row", alignItems: "center", minWidth: 0 },
  nameLink: { flexDirection: "row", alignItems: "center", gap: 2, flexShrink: 1, maxWidth: "100%" },
  nameText: { flexShrink: 1 },
  // A margin, not a leading space: the web drops a space that opens a block of text.
  lineDot: { marginHorizontal: 4 },
  lineRest: { flexShrink: 1, minWidth: 0 },
  roleRest: { flexShrink: 1, minWidth: 0, marginLeft: 7 },
}));
