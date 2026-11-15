import { Ionicons } from "@expo/vector-icons";
import { memo } from "react";
import { StyleSheet, View } from "react-native";
import {
  amountRange,
  assetTag,
  type CongressTrade,
  congressHeadline,
  delayPhrase,
  filingDelay,
  ownerNote,
  ownPageHeadline,
  partyState,
  partyWord,
  spokenRange,
  stateName,
  tradeKind,
} from "../lib/congress";
import { formatShortDay } from "../lib/format";
import { notableCongress } from "../lib/notable";
import type { Sparkline as SparkData } from "../lib/prices";
import type { Tone } from "../lib/signal";
import { avatarGap, avatarSize, colors, gutter, themed } from "../theme";
import { AppText } from "./AppText";
import { NotableSheen, NotableTag } from "./Notable";
import { RowChart } from "./RowChart";
import { RowPressable, Touchable } from "./Touchable";
import { MemberPhoto } from "./MemberPhoto";
import { AmountText, TickerAvatar } from "./ui";

export interface CongressRowProps {
  trade: CongressTrade;
  now: number;
  /**
   * feed     the Congress view: a headline, who, the ticker and dates, the stock's line
   * member   a member's own page: what was traded, without repeating the name
   * company  a company's page: who traded it, without repeating the company
   */
  variant: "feed" | "member" | "company";
  onPress?: () => void;
  /** Makes the member's name its own tap target (and a screen-reader action). */
  onOpenMember?: () => void;
  /** Feed rows: the stock's recent closes with the trade as a dot. `null` keeps the space while it loads. */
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

/** The member's name as a link inside a row. */
function MemberLink({ name, strong, onPress }: { name: string; strong?: boolean; onPress: () => void }) {
  return (
    <Touchable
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
      accessibilityLabel={`${name}, member of Congress`}
      testID="congress-member-link"
    >
      <AppText variant={strong ? "bodyStrong" : "caption"} color={strong ? colors.text : colors.textSecondary} numberOfLines={1} style={styles.nameText}>
        {name}
      </AppText>
      {strong ? <Ionicons name="chevron-forward" size={13} color={colors.textFaint} /> : null}
    </Touchable>
  );
}

/**
 * One trade reported by a member of Congress, as a list row. The amount is
 * the range as filed, in green for a purchase and red for a sale; the date
 * is the day of the trade, with how long the report took.
 */
function CongressRowComponent({ trade, now, variant, onPress, onOpenMember, chart }: CongressRowProps) {
  const kind = tradeKind(trade.action);
  const member = trade.member;
  const delay = delayPhrase(filingDelay(trade));
  const owner = ownerNote(trade.owner);
  const traded = formatShortDay(trade.transaction_date, now);
  const range = amountRange(trade.amount_min, trade.amount_max);
  const amount = <AmountText text={range} tone={tone(trade.action)} />;
  const ticker = trade.company?.ticker ?? trade.ticker;
  const tag = assetTag(trade.asset_class);
  const verb = kind === "buy" ? "Bought" : kind === "sell" ? (trade.partial ? "Sold part" : "Sold") : "Exchanged";

  // A stock trade in one of the highest ranges is rare: the row carries a brass marker and says why.
  const notable = notableCongress(trade);
  const sheen = notable ? <NotableSheen id={`congress-${trade.id}`} /> : null;
  const mark = notable ? <NotableTag notable={notable} /> : null;

  const a11y = [
    member ? `${member.full_name}${partyWord(member.party) ? `, ${partyWord(member.party)}, ${stateName(member.state)}` : ""}` : null,
    `${verb.toLowerCase()} ${spokenRange(trade.amount_min, trade.amount_max)} of ${trade.company?.company_name ?? trade.asset_name}`,
    owner ? `in the ${owner === "joint account" ? owner : `${owner}'s account`}` : null,
    `on ${traded}`,
    delay,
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
    const who = member ? [partyState(member), owner].filter(Boolean).join(" · ") : null;
    const meta = segments(ticker, traded, delay);
    const charted = chart !== undefined && !!trade.company;
    return (
      <RowPressable {...press} style={styles.row} testID={`congress-row-${trade.id}`}>
        {sheen}
        <TickerAvatar ticker={ticker} logoUrl={trade.company?.logo_url} size={avatarSize} />
        <View style={styles.body}>
          {mark}
          <View style={styles.top}>
            <AppText variant="rowTitle" numberOfLines={1} style={styles.topTitle}>{congressHeadline(trade)}</AppText>
            {amount}
          </View>
          <View style={styles.under}>
            <View style={styles.underText}>
              {member ? (
                <View style={styles.lineRow}>
                  <View style={styles.face}><MemberPhoto member={member} size={20} /></View>
                  {onOpenMember ? (
                    <MemberLink name={member.full_name} onPress={onOpenMember} />
                  ) : (
                    <AppText variant="caption" numberOfLines={1} style={styles.nameText}>{member.full_name}</AppText>
                  )}
                  {who ? (
                    <>
                      <AppText variant="caption" style={styles.lineDot}>{"·"}</AppText>
                      <AppText variant="caption" numberOfLines={1} style={styles.lineRest}>{who}</AppText>
                    </>
                  ) : null}
                </View>
              ) : null}
            </View>
            {charted ? <RowChart line={chart} marks={kind === "exchange" ? [] : [{ day: trade.transaction_date, kind }]} /> : null}
          </View>
          {/* The ticker, the day of the trade and how long the report took, on a line of their own so they are never cut. */}
          <AppText variant="mono" tabular numberOfLines={2} style={styles.meta}>{meta}</AppText>
        </View>
      </RowPressable>
    );
  }

  if (variant === "member") {
    const line = segments(traded, owner, delay);
    return (
      <RowPressable {...press} style={styles.row} testID={`congress-row-${trade.id}`}>
        {sheen}
        <TickerAvatar ticker={ticker ?? trade.asset_name} logoUrl={trade.company?.logo_url} size={avatarSize} />
        <View style={styles.body}>
          {mark}
          <AppText variant="rowTitle" numberOfLines={2} color={tag ? colors.textSecondary : colors.text}>{ownPageHeadline(trade)}</AppText>
          <AppText variant="caption">{line}</AppText>
        </View>
        <View style={styles.right}>
          {amount}
          <AppText variant="mono" tabular numberOfLines={1} style={styles.meta}>{[ticker, tag].filter(Boolean).join(" · ") || "\u00a0"}</AppText>
        </View>
      </RowPressable>
    );
  }

  // A company's page: the member leads, as a link to their page.
  const line = segments(`${verb} ${traded}`, owner, delay);
  return (
    <RowPressable {...press} style={styles.row} testID={`congress-row-${trade.id}`}>
      {sheen}
      {member ? <MemberPhoto member={member} size={avatarSize} /> : null}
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
        <AppText variant="caption">{line}</AppText>
      </View>
      <View style={styles.right}>{amount}</View>
    </RowPressable>
  );
}

export const CongressRow = memo(CongressRowComponent);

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
  body: { flex: 1, gap: 2, minWidth: 0 },
  right: { alignItems: "flex-end", gap: 3 },
  top: { flexDirection: "row", alignItems: "baseline", gap: 12 },
  topTitle: { flex: 1, minWidth: 0 },
  under: { flexDirection: "row", alignItems: "center", gap: 12 },
  underText: { flex: 1, minWidth: 0, gap: 3 },
  meta: { textTransform: "uppercase" },
  lineRow: { flexDirection: "row", alignItems: "center", flexWrap: "wrap", minWidth: 0 },
  nameLink: { flexDirection: "row", alignItems: "center", gap: 2, flexShrink: 1, maxWidth: "100%" },
  nameText: { flexShrink: 1 },
  face: { marginRight: 6 },
  lineDot: { marginHorizontal: 4 },
  lineRest: { flexShrink: 1, minWidth: 0 },
  partyRest: { flexShrink: 0, marginLeft: 7 },
}));
