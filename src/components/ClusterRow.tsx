import { Ionicons } from "@expo/vector-icons";
import { memo, useEffect } from "react";
import { StyleSheet, View } from "react-native";
import Animated, { useAnimatedStyle, useReducedMotion, useSharedValue, withTiming } from "react-native-reanimated";
import type { FeedItem } from "../lib/api";
import { clusterHeadline, clusterRoles, type TradeCluster } from "../lib/clusters";
import { dayOf, dayWordInline } from "../lib/dates";
import { formatCompactCurrency } from "../lib/format";
import { tap, tick } from "../lib/haptics";
import { shortCompany } from "../lib/headline";
import type { Sparkline as SparkData } from "../lib/prices";
import { notableCluster } from "../lib/notable";
import { shortRole } from "../lib/signal";
import { avatarSize, colors, gutter, motion, themed } from "../theme";
import { AppText, MetaLine } from "./AppText";
import { Collapsible } from "./Collapsible";
import { NotableTag } from "./Notable";
import { RowPressable } from "./Touchable";
import { TradeCard } from "./TradeCard";
import { AmountText, feedRow, RowLines, rowTitle, TickerAvatar } from "./ui";

type Item = FeedItem & { relatedFilers: number };

/**
 * Several insiders of one company trading the same way within a few days,
 * told once: "STWD · 2 insiders bought", the total, and who they are
 * ("CEO and director"). Tapping opens the row in place to the individual
 * trades, each the usual row and each still opening the company.
 */
function ClusterRowComponent({
  cluster,
  now,
  open,
  onToggle,
  onOpenTrade,
  onShareTrade,
  onOpenInsider,
  chart,
  freshIds,
}: {
  cluster: TradeCluster<Item>;
  now: number;
  open: boolean;
  onToggle: (id: string) => void;
  onOpenTrade: (item: Item) => void;
  /** Touch and hold one of the trades inside: share it. */
  onShareTrade?: (item: Item) => void;
  /** Makes each member's name a link to that insider's profile. */
  onOpenInsider?: (item: Item) => void;
  /** Kept for older callers; the row no longer draws a chart. */
  chart?: SparkData | null;
  freshIds: ReadonlySet<string>;
}) {
  const first = cluster.items[0];
  const company = first.company;
  const reduceMotion = useReducedMotion();
  const turn = useSharedValue(open ? 1 : 0);
  useEffect(() => {
    turn.value = reduceMotion ? (open ? 1 : 0) : withTiming(open ? 1 : 0, { duration: motion.expand });
  }, [open, reduceMotion, turn]);
  const chevron = useAnimatedStyle(() => ({ transform: [{ rotate: `${turn.value * 180}deg` }] }));
  if (!company) return null;

  const name = shortCompany(company.company_name, company.ticker);
  const headline = clusterHeadline({ company: name, people: cluster.people, kind: cluster.kind });
  // "STWD · 2 insiders bought": the ticker, then who and what; the company's name is on its page.
  const title = rowTitle(company.ticker, `${cluster.people} insiders ${cluster.kind === "buy" ? "bought" : "sold"}`);
  const biggestFirst = [...cluster.items].sort((a, b) => b.total_value - a.total_value);
  const seen = new Set<string>();
  const roles = biggestFirst.filter((t) => !seen.has(t.reporting_owner_name) && !!seen.add(t.reporting_owner_name)).map((t) => shortRole(t.owner_title));
  const span = cluster.firstDay === cluster.lastDay
    ? dayWordInline(cluster.lastDay, dayOf(now))
    : `${dayWordInline(cluster.firstDay, dayOf(now))} to ${dayWordInline(cluster.lastDay, dayOf(now))}`;
  const who = clusterRoles(roles);
  const trades = `${cluster.items.length} trades`;
  const amount = `${cluster.kind === "buy" ? "+" : "−"}${formatCompactCurrency(cluster.total)}`;
  const highlighted = cluster.items.some((t) => freshIds.has(t.id));
  // Three or more insiders buying $1M+ within 10 days, or one of them buying $10M+, is rare: the row says so in a word.
  const notable = notableCluster({ ...cluster, largest: biggestFirst[0]?.total_value ?? 0 });

  return (
    <View>
      <RowPressable
        onPress={() => {
          tick();
          onToggle(cluster.id);
        }}
        // Touch and hold: share the biggest trade of the group.
        onLongPress={onShareTrade ? () => {
          tap();
          onShareTrade(biggestFirst[0]);
        } : undefined}
        accessibilityActions={onShareTrade ? [{ name: "share", label: "Share the biggest of these trades" }] : undefined}
        onAccessibilityAction={(e) => {
          if (e.nativeEvent.actionName === "share") onShareTrade?.(biggestFirst[0]);
        }}
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        accessibilityLabel={`${company.ticker}. ${headline}, ${formatCompactCurrency(cluster.total)} ${span}. ${who} · ${trades}.${notable ? ` ${notable.reason}.` : ""}`}
        accessibilityHint={open ? "Hides the individual trades" : "Shows the individual trades"}
        testID={`cluster-${company.ticker}`}
        style={[feedRow.row, highlighted && styles.highlighted]}
      >
        <TickerAvatar ticker={company.ticker} logoUrl={company.logo_url} size={avatarSize} />
        <RowLines
          title={title}
          amount={<AmountText text={amount} tone={cluster.kind} />}
          meta={
            <View style={feedRow.meta}>
              {notable ? <NotableTag notable={notable} inline /> : null}
              <AppText variant="micro" numberOfLines={1} style={feedRow.rest}>{who}</AppText>
              <Animated.View style={[styles.chevron, chevron]}>
                <Ionicons name="chevron-down" size={13} color={colors.textMuted} />
              </Animated.View>
            </View>
          }
        />
      </RowPressable>
      <Collapsible open={open}>
        <View style={styles.members}>
          {/* What the row leaves out, said once where the trades are: how many and over which days. */}
          <MetaLine parts={[trades, span]} style={styles.span} testID="cluster-span" />
          {cluster.items.map((item) => (
            <TradeCard
              key={item.id}
              trade={item}
              company={item.company}
              now={now}
              highlighted={freshIds.has(item.id)}
              relatedFilers={item.relatedFilers}
              feed
              onPress={() => onOpenTrade(item)}
              onShare={onShareTrade ? () => onShareTrade(item) : undefined}
              onOpenInsider={onOpenInsider ? () => onOpenInsider(item) : undefined}
            />
          ))}
          <View style={styles.rule} pointerEvents="none" />
        </View>
      </Collapsible>
    </View>
  );
}

export const ClusterRow = memo(ClusterRowComponent);

const styles = themed(() => StyleSheet.create({
  highlighted: { backgroundColor: colors.buyMuted },
  chevron: { marginLeft: 5 },
  members: { paddingBottom: 6 },
  span: { paddingLeft: gutter, paddingTop: 2 },
  rule: { position: "absolute", left: 10, top: 6, bottom: 14, width: 2, borderRadius: 1, backgroundColor: colors.borderStrong },
}));
