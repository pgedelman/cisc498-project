import { Ionicons } from "@expo/vector-icons";
import { memo } from "react";
import { StyleSheet, View } from "react-native";
import type { CompanySummary, InsiderTransaction } from "../lib/api";
import {
  formatCompactCurrency,
  formatCompactNumber,
  formatShortDay,
  formatPrice,
  formatShares,
  prettifyName,
  timeAgo,
} from "../lib/format";
import { tap } from "../lib/haptics";
import { shortCompany, shortOwner, stakePhrase, tradeHeadline } from "../lib/headline";
import type { Sparkline as SparkData } from "../lib/prices";
import { notableTrade } from "../lib/notable";
import { describeTrade, shortRole, type TradeStory, tradeTone } from "../lib/signal";
import { avatarGap, avatarSize, colors, gutter, themed } from "../theme";
import { RowPressable, Touchable } from "./Touchable";
import { AmountText, TickerAvatar } from "./ui";
import { AppText } from "./AppText";
import { NotableSheen, NotableTag } from "./Notable";
import { RowChart } from "./RowChart";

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
   * Feed rows: the stock's recent closes with this trade as a dot, under the
   * amount. Pass `null` while the line is loading (the space is kept), leave
   * undefined for a row without a chart.
   */
  chart?: SparkData | null;
  /**
   * "Why this matters": one more quiet line under the row's own, where a
   * trade is read in detail (a company's trades, an insider's profile).
   * Feed rows with a chart never carry one.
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
}

/** The insider's name as a link inside a row, with room around it for a finger. A headline name carries a faint chevron; a name in a caption line is only a shade brighter than the words after it. */
function NameLink({ text, strong, onPress }: { text: string; strong?: boolean; onPress: () => void }) {
  return (
    <Touchable
      // On the web a click would also reach the row around it: the name's tap is its own.
      onPress={(e) => {
        e?.stopPropagation?.();
        onPress();
      }}
      haptic="tick"
      scale={0.98}
      // 19pt of text and 13pt above and below it: a 45pt target that does not change the row.
      hitSlop={{ top: 13, bottom: 13, left: 6, right: 10 }}
      style={styles.nameLink}
      accessibilityRole="link"
      accessibilityLabel={`${text}, insider profile`}
      testID="trade-insider"
    >
      <AppText variant={strong ? "bodyStrong" : "caption"} color={strong ? colors.text : colors.textSecondary} numberOfLines={1} style={styles.nameText}>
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
 * One insider trade as a list row: logo, ticker and what happened, the amount
 * in green or red on the right with the time under it.
 */
function TradeCardComponent({ trade, company, now, highlighted, relatedFilers = 0, onPress, onShare, chart, note, onOpenInsider, ownPage }: TradeCardProps) {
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
  const charted = chart !== undefined && !!company;
  const story = describeTrade(trade);
  const role = shortRole(trade.owner_title);
  const who = role ? `${owner} · ${role}` : owner;
  const when = timeAgo(trade.filing_date, now);
  // "2h ago" → "2h": the row is already about when.
  const brief = when.replace(/ ago$/, "");
  const extras = [
    story.stakeNote,
    relatedFilers > 0 ? `+${relatedFilers} related filer${relatedFilers === 1 ? "" : "s"}` : null,
  ].filter(Boolean);
  const shares = trade.shares > 0 && story.kind !== "suspect"
    ? `${formatShares(trade.shares)} sh${trade.price_per_share > 0 ? ` @ ${formatPrice(trade.price_per_share)}` : ""}`
    : null;

  // A rare, large purchase carries a brass marker and says why.
  const notable = notableTrade(trade);
  const a11y = [
    company ? `${company.ticker}, ${company.company_name}` : null,
    `${who}: ${story.headline}`,
    story.routine ? `${story.tag}, routine` : story.tag,
    `filed ${when}`,
    note ? note.replace(/\.$/, "") : null,
    notable ? notable.reason : null,
  ].filter(Boolean).join(". ");

  // Market-wide list: a headline ("Caterpillar director buys"), then who and how it changed their stake.
  // Company page: the person, then "Bought Sep 18, 2026 · 10,000 sh @ $125.00".
  const title = company
    ? tradeHeadline({ company: shortCompany(company.company_name, company.ticker), role, kind: story.kind, action: story.action })
    : owner;
  const line = company && !ownPage
    ? [shortOwner(owner), stakePhrase(story.stakeNote), relatedFilers > 0 ? extras[extras.length - 1] : null].filter(Boolean).join(" · ")
    : [`${story.action} ${formatShortDay(trade.transaction_date, now)}`, shares, stakePhrase(story.stakeNote)].filter(Boolean).join(" · ");

  // With a profile to open, the name leads the line as its own link and the rest follows it.
  const rest = [stakePhrase(story.stakeNote), relatedFilers > 0 ? extras[extras.length - 1] : null].filter(Boolean).join(" · ");
  const who_ = company && onOpenInsider ? (
    <View style={styles.lineRow}>
      <NameLink text={shortOwner(owner)} onPress={onOpenInsider} />
      {rest ? (
        <>
          {/* The dot stays with the name, so a line that wraps never opens with it. */}
          <AppText variant="caption" style={styles.lineDot}>{"\u00b7"}</AppText>
          <AppText variant="caption" numberOfLines={1} style={styles.lineRest}>{rest}</AppText>
        </>
      ) : null}
    </View>
  ) : (
    // Three short facts at most (when, how many, the stake): they wrap rather than lose their end.
    <AppText variant="caption">{line}</AppText>
  );

  // Green and red are for open-market trades an insider chose to make; a routine sale is never red.
  const tone = story.routine ? "neutral" : tradeTone(trade);
  const amount = <AmountText text={amountText(trade, story)} tone={tone} />;

  // Feed rows: the headline and amount share the first line; who, ticker and time sit beside the chart.
  if (charted) {
    return (
      <RowPressable
        onPress={onPress}
        {...sharing}
        disabled={!onPress && !onShare}
        accessibilityRole={onPress ? "button" : "summary"}
        accessibilityLabel={a11y}
        style={[styles.row, highlighted && styles.highlighted]}
      >
        {notable ? <NotableSheen id={`trade-${trade.id}`} /> : null}
        <TickerAvatar ticker={company.ticker} logoUrl={company.logo_url} size={avatarSize} />
        <View style={styles.body}>
          {notable ? <NotableTag notable={notable} /> : null}
          <View style={styles.top}>
            <AppText variant="rowTitle" numberOfLines={1} color={story.routine ? colors.textSecondary : colors.text} style={styles.topTitle}>
              {title}
            </AppText>
            {amount}
          </View>
          <View style={styles.under}>
            <View style={styles.underText}>
              {who_}
              <AppText variant="mono" tabular numberOfLines={1} style={styles.meta}>{`${company.ticker} · ${brief}`}</AppText>
            </View>
            <RowChart line={chart} marks={tone === "buy" || tone === "sell" ? [{ day: trade.transaction_date, kind: tone }] : []} />
          </View>
        </View>
      </RowPressable>
    );
  }

  return (
    <RowPressable
      onPress={onPress}
      {...sharing}
      disabled={!onPress && !onShare}
      accessibilityRole={onPress ? "button" : "summary"}
      accessibilityLabel={a11y}
      style={[styles.row, highlighted && styles.highlighted]}
    >
      {notable ? <NotableSheen id={`trade-${trade.id}`} /> : null}
      {company ? <TickerAvatar ticker={company.ticker} logoUrl={company.logo_url} size={avatarSize} /> : null}
      <View style={styles.body}>
        {notable ? <NotableTag notable={notable} /> : null}
        {company ? (
          <AppText variant="rowTitle" numberOfLines={2} color={story.routine ? colors.textSecondary : colors.text}>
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
        {company ? who_ : (
          <AppText variant="caption">
            {line}
          </AppText>
        )}
        {note ? (
          <AppText variant="caption" color={colors.textSecondary} numberOfLines={2} style={styles.note} testID="row-note">
            {note}
          </AppText>
        ) : null}
      </View>
      <View style={styles.right}>
        {amount}
        <AppText variant="mono" tabular numberOfLines={1} style={styles.meta}>
          {company ? `${company.ticker} · ${brief}` : `filed ${brief}`}
        </AppText>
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
    paddingVertical: 13,
    minHeight: 70,
    backgroundColor: colors.background,
  },
  highlighted: { backgroundColor: colors.buyMuted },
  body: { flex: 1, gap: 2, minWidth: 0 },
  right: { alignItems: "flex-end", gap: 3 },
  top: { flexDirection: "row", alignItems: "baseline", gap: 12 },
  topTitle: { flex: 1, minWidth: 0 },
  under: { flexDirection: "row", alignItems: "flex-end", gap: 12 },
  underText: { flex: 1, minWidth: 0, gap: 3 },
  meta: { textTransform: "uppercase" },
  note: { marginTop: 2 },
  // A name and what follows it. When both do not fit, what follows moves to the next line whole instead of both being cut.
  lineRow: { flexDirection: "row", alignItems: "center", flexWrap: "wrap", minWidth: 0 },
  nameLink: { flexDirection: "row", alignItems: "center", gap: 2, flexShrink: 1, maxWidth: "100%" },
  nameText: { flexShrink: 1 },
  // A margin, not a leading space: the web drops a space that opens a block of text.
  lineDot: { marginHorizontal: 4 },
  lineRest: { flexShrink: 1, minWidth: 0 },
  roleRest: { flexShrink: 1, minWidth: 0, marginLeft: 7 },
}));
