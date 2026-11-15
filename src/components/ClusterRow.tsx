import { Ionicons } from "@expo/vector-icons";
import { memo, useEffect, useMemo } from "react";
import { StyleSheet, View } from "react-native";
import Animated, { useAnimatedStyle, useReducedMotion, useSharedValue, withTiming } from "react-native-reanimated";
import type { FeedItem } from "../lib/api";
import { clusterHeadline, clusterRoles, type TradeCluster } from "../lib/clusters";
import { formatCompactCurrency, formatShortDay, timeAgo } from "../lib/format";
import { tap, tick } from "../lib/haptics";
import { shortCompany } from "../lib/headline";
import type { Sparkline as SparkData } from "../lib/prices";
import { notableCluster } from "../lib/notable";
import { shortRole } from "../lib/signal";
import { avatarGap, avatarSize, colors, fonts, gutter, motion, themed } from "../theme";
import { AppText } from "./AppText";
import { Collapsible } from "./Collapsible";
import { NotableSheen, NotableTag } from "./Notable";
import { RowChart } from "./RowChart";
import { RowPressable } from "./Touchable";
import { TradeCard } from "./TradeCard";
import { AmountText, TickerAvatar } from "./ui";

type Item = FeedItem & { relatedFilers: number };

/**
 * Several insiders of one company trading the same way within a few days,
 * told once: "Three Accenture insiders buy", the total, and the stock's line
 * with each trade on it. Tapping opens the row in place to the individual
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
  chart: SparkData | null;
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
  const marks = useMemo(() => cluster.items.map((t) => ({ day: t.transaction_date, kind: cluster.kind })), [cluster.items, cluster.kind]);
  if (!company) return null;

  const name = shortCompany(company.company_name, company.ticker);
  const title = clusterHeadline({ company: name, people: cluster.people, kind: cluster.kind });
  const biggestFirst = [...cluster.items].sort((a, b) => b.total_value - a.total_value);
  const seen = new Set<string>();
  const roles = biggestFirst.filter((t) => !seen.has(t.reporting_owner_name) && !!seen.add(t.reporting_owner_name)).map((t) => shortRole(t.owner_title));
  const span = cluster.firstDay === cluster.lastDay
    ? formatShortDay(cluster.lastDay, now)
    : `${formatShortDay(cluster.firstDay, now)} to ${formatShortDay(cluster.lastDay, now)}`;
  const line = `${clusterRoles(roles)} · ${cluster.items.length} trades`;
  const amount = `${cluster.kind === "buy" ? "+" : "−"}${formatCompactCurrency(cluster.total)}`;
  const brief = timeAgo(cluster.filing_date, now).replace(/ ago$/, "");
  const highlighted = cluster.items.some((t) => freshIds.has(t.id));
  // Three or more insiders buying together (or $10 million between them) is rare: the row says so.
  const notable = notableCluster(cluster);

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
        accessibilityLabel={`${company.ticker}. ${title}, ${formatCompactCurrency(cluster.total)} ${span}. ${line}.${notable ? ` ${notable.reason}.` : ""}`}
        accessibilityHint={open ? "Hides the individual trades" : "Shows the individual trades"}
        testID={`cluster-${company.ticker}`}
        style={[styles.row, highlighted && styles.highlighted]}
      >
        {notable ? <NotableSheen id={cluster.id} /> : null}
        <View>
          <TickerAvatar ticker={company.ticker} logoUrl={company.logo_url} size={avatarSize} />
          <View style={styles.count}>
            <AppText allowFontScaling={false} style={styles.countText}>{cluster.people}</AppText>
          </View>
        </View>
        <View style={styles.body}>
          {notable ? <NotableTag notable={notable} /> : null}
          <View style={styles.top}>
            <AppText variant="rowTitle" numberOfLines={1} style={styles.topTitle}>{title}</AppText>
            <AmountText text={amount} tone={cluster.kind} />
          </View>
          <View style={styles.under}>
            <View style={styles.underText}>
              <AppText variant="caption" numberOfLines={2}>{line}</AppText>
              <View style={styles.metaRow}>
                <AppText variant="mono" tabular numberOfLines={1} style={styles.meta}>{`${company.ticker} · ${brief}`}</AppText>
                <Animated.View style={chevron}>
                  <Ionicons name="chevron-down" size={13} color={colors.textMuted} />
                </Animated.View>
              </View>
            </View>
            <RowChart line={chart} marks={marks} />
          </View>
        </View>
      </RowPressable>
      <Collapsible open={open}>
        <View style={styles.members}>
          {cluster.items.map((item) => (
            <TradeCard
              key={item.id}
              trade={item}
              company={item.company}
              now={now}
              highlighted={freshIds.has(item.id)}
              relatedFilers={item.relatedFilers}
              chart={chart}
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
  count: {
    position: "absolute",
    right: -5,
    bottom: -3,
    minWidth: 19,
    height: 19,
    borderRadius: 10,
    paddingHorizontal: 4,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.primary,
    borderWidth: 2,
    borderColor: colors.background,
  },
  countText: { ...fonts.monoMedium, fontSize: 10, lineHeight: 13, color: colors.onPrimary },
  body: { flex: 1, gap: 2, minWidth: 0 },
  top: { flexDirection: "row", alignItems: "baseline", gap: 12 },
  topTitle: { flex: 1, minWidth: 0 },
  under: { flexDirection: "row", alignItems: "flex-end", gap: 12 },
  underText: { flex: 1, minWidth: 0, gap: 3 },
  metaRow: { flexDirection: "row", alignItems: "center", gap: 5 },
  meta: { textTransform: "uppercase", flexShrink: 1 },
  members: { paddingBottom: 6 },
  rule: { position: "absolute", left: 10, top: 6, bottom: 14, width: 2, borderRadius: 1, backgroundColor: colors.borderStrong },
}));
