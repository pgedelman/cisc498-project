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
import { describeTrade, shortRole, type TradeStory } from "../lib/signal";
import { avatarGap, avatarSize, colors, gutter, themed } from "../theme";
import { RowPressable } from "./Touchable";
import { AmountText, TickerAvatar } from "./ui";
import { AppText } from "./AppText";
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
function TradeCardComponent({ trade, company, now, highlighted, relatedFilers = 0, onPress, onShare, chart, note }: TradeCardProps) {
  const sharing = onShare
    ? {
        onLongPress: () => {
          tap();
          onShare();
        },
        accessibilityActions: [{ name: "share", label: "Share this trade" }],
        onAccessibilityAction: (e: { nativeEvent: { actionName: string } }) => {
          if (e.nativeEvent.actionName === "share") onShare();
        },
      }
    : null;
  const charted = chart !== undefined && !!company;
  const story = describeTrade(trade);
  const owner = prettifyName(trade.reporting_owner_name);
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

  const a11y = [
    company ? `${company.ticker}, ${company.company_name}` : null,
    `${who}: ${story.headline}`,
    story.routine ? `${story.tag}, routine` : story.tag,
    `filed ${when}`,
    note ? note.replace(/\.$/, "") : null,
  ].filter(Boolean).join(". ");

  // Market-wide list: a headline ("Caterpillar director buys"), then who and how it changed their stake.
  // Company page: the person, then "Bought Sep 18, 2026 · 10,000 sh @ $125.00".
  const title = company
    ? tradeHeadline({ company: shortCompany(company.company_name, company.ticker), role, kind: story.kind, action: story.action })
    : owner;
  const line = company
    ? [shortOwner(owner), stakePhrase(story.stakeNote), relatedFilers > 0 ? extras[extras.length - 1] : null].filter(Boolean).join(" · ")
    : [`${story.action} ${formatShortDay(trade.transaction_date, now)}`, shares, stakePhrase(story.stakeNote)].filter(Boolean).join(" · ");

  const amount = <AmountText text={amountText(trade, story)} tone={story.routine ? "neutral" : story.tone} />;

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
        <TickerAvatar ticker={company.ticker} logoUrl={company.logo_url} size={avatarSize} />
        <View style={styles.body}>
          <View style={styles.top}>
            <AppText variant="rowTitle" numberOfLines={1} color={story.routine ? colors.textSecondary : colors.text} style={styles.topTitle}>
              {title}
            </AppText>
            {amount}
          </View>
          <View style={styles.under}>
            <View style={styles.underText}>
              <AppText variant="caption" numberOfLines={1}>{line}</AppText>
              <AppText variant="mono" tabular numberOfLines={1} style={styles.meta}>{`${company.ticker} · ${brief}`}</AppText>
            </View>
            <RowChart line={chart} marks={story.kind === "buy" || story.kind === "sell" ? [{ day: trade.transaction_date, kind: story.kind }] : []} />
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
      {company ? <TickerAvatar ticker={company.ticker} logoUrl={company.logo_url} size={avatarSize} /> : null}
      <View style={styles.body}>
        {company ? (
          <AppText variant="rowTitle" numberOfLines={1} color={story.routine ? colors.textSecondary : colors.text}>
            {title}
          </AppText>
        ) : (
          <AppText variant="bodyStrong" numberOfLines={1}>
            {title}
            {role ? <AppText variant="caption" color={colors.textMuted}>{`  ${role}`}</AppText> : null}
          </AppText>
        )}
        <AppText variant="caption" numberOfLines={1}>
          {line}
        </AppText>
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
}));
