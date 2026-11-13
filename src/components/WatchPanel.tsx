import { Ionicons } from "@expo/vector-icons";
import { memo, type ReactNode } from "react";
import { Pressable, StyleSheet, useWindowDimensions, View } from "react-native";
import type { WatchNote } from "../lib/headline";
import { formatPrice } from "../lib/format";
import { dayChange, rangeChange } from "../lib/prices";
import { avatarGap, avatarSize, colors, gutter, spacing, themed } from "../theme";
import { AppText } from "./AppText";
import { type ChartMarker, Sparkline, trendColor } from "./Charts";
import { ChangeText, changeLabel, Skeleton, TickerAvatar } from "./ui";

const CHART_H = 76;

export interface WatchPanelProps {
  ticker: string;
  name: string;
  logoUrl?: string | null;
  /** Daily closes, oldest first; the chart and the price come from these. */
  closes: number[];
  /** Insider buys and sales on the line. */
  markers?: ChartMarker[];
  /** How long the line covers: "2 months". */
  window: string;
  /** What changed: an insider trade, an earnings date, a new filing. */
  notes: WatchNote[];
  /** Small marks after the ticker (earnings this week, new filing, alerts muted). */
  badges?: ReactNode;
  onPress: () => void;
  onLongPress?: () => void;
  accessibilityHint?: string;
  testID?: string;
}

/**
 * A watched company on the Watchlist tab: the row everyone knows (logo,
 * ticker, name, last close and the day's move), then its own chart running
 * edge to edge with insider trades as dots, the move over the window, and
 * what changed in plain lines.
 */
export const WatchPanel = memo(function WatchPanel({
  ticker,
  name,
  logoUrl,
  closes,
  markers = [],
  window,
  notes,
  badges,
  onPress,
  onLongPress,
  accessibilityHint,
  testID,
}: WatchPanelProps) {
  const { width } = useWindowDimensions();
  const last = closes.length ? closes[closes.length - 1] : null;
  const hasChart = closes.length >= 2;
  const range = rangeChange(closes);
  const day = dayChange(closes);
  const label = [
    ticker,
    name,
    last !== null ? formatPrice(last) : null,
    day !== null ? `${day >= 0 ? "up" : "down"} ${Math.abs(day * 100).toFixed(2)}%` : null,
    ...notes.map((n) => n.text),
  ].filter(Boolean).join(", ");
  return (
    <Pressable
      onPress={onPress}
      onLongPress={onLongPress}
      delayLongPress={450}
      style={({ pressed }) => [styles.panel, pressed && styles.pressed]}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityHint={accessibilityHint}
      testID={testID}
    >
      <View style={styles.top}>
        <TickerAvatar ticker={ticker} logoUrl={logoUrl} size={avatarSize} />
        <View style={styles.body}>
          <View style={styles.titleRow}>
            <AppText variant="bodyStrong" numberOfLines={1} style={styles.ticker}>{ticker}</AppText>
            {badges}
          </View>
          {name ? <AppText variant="caption" numberOfLines={1}>{name}</AppText> : null}
        </View>
        {last !== null ? (
          <View style={styles.right}>
            <AppText variant="figure" tabular style={styles.price}>{formatPrice(last)}</AppText>
            <ChangeText change={day} />
          </View>
        ) : (
          <Ionicons name="chevron-forward" size={18} color={colors.textFaint} />
        )}
      </View>

      {hasChart ? (
        <>
          <View style={styles.chart}>
            <Sparkline values={closes} width={width} height={CHART_H} color={trendColor(closes)} markers={markers} strokeWidth={1.75} wash />
          </View>
          <View style={styles.footer}>
            <AppText variant="eyebrow" tabular numberOfLines={1}>
              {window}
              {range !== null ? (
                <AppText variant="eyebrow" tabular color={range >= 0 ? colors.buy : colors.sell}>{`  ${changeLabel(range, 1)}`}</AppText>
              ) : null}
            </AppText>
            {markers.length ? (
              <View style={styles.legend}>
                {markers.some((m) => m.kind === "buy") ? <Key color={colors.buy} text="Bought" /> : null}
                {markers.some((m) => m.kind === "sell") ? <Key color={colors.sell} text="Sold" /> : null}
              </View>
            ) : null}
          </View>
        </>
      ) : null}

      {notes.length ? (
        <View style={styles.notes}>
          {notes.map((note) => (
            <View key={note.kind} style={styles.note}>
              <AppText variant="eyebrow" color={colors.accent} style={styles.tag}>{note.tag}</AppText>
              <AppText variant="caption" color={colors.textSecondary} numberOfLines={2} style={styles.noteText}>{note.text}</AppText>
            </View>
          ))}
        </View>
      ) : null}
    </Pressable>
  );
});

/** A dot and a word: what the dots on the line mean. */
function Key({ color, text }: { color: string; text: string }) {
  return (
    <View style={styles.key}>
      <View style={[styles.keyDot, { backgroundColor: color }]} />
      <AppText variant="eyebrow">{text}</AppText>
    </View>
  );
}

/** Watched companies that are loading: the row, the chart and one note, like the real thing. */
export function WatchPanelSkeleton({ rows = 3 }: { rows?: number }) {
  return (
    <View accessibilityLabel="Loading" accessibilityRole="progressbar">
      {Array.from({ length: rows }, (_, i) => (
        <View key={i} style={[styles.panel, i > 0 && styles.skeletonGap]}>
          <View style={styles.top}>
            <Skeleton width={avatarSize} height={avatarSize} radius={avatarSize / 2} />
            <View style={[styles.body, styles.skeletonText]}>
              <Skeleton width={58} height={14} />
              <Skeleton width={130} height={12} />
            </View>
            <View style={[styles.right, styles.skeletonText]}>
              <Skeleton width={66} height={14} />
              <Skeleton width={46} height={10} />
            </View>
          </View>
          <View style={styles.skeletonChart}>
            <Skeleton width="100%" height={CHART_H - 22} radius={10} />
            <Skeleton width={150} height={10} style={styles.skeletonFoot} />
          </View>
        </View>
      ))}
    </View>
  );
}

const styles = themed(() => StyleSheet.create({
  panel: { paddingTop: 18, paddingBottom: 18, backgroundColor: colors.background },
  pressed: { backgroundColor: colors.surface },
  top: { flexDirection: "row", alignItems: "center", gap: avatarGap, paddingHorizontal: gutter },
  body: { flex: 1, gap: 2, minWidth: 0 },
  titleRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  ticker: { flexShrink: 1 },
  right: { alignItems: "flex-end", gap: 2 },
  price: { fontSize: 16 },
  chart: { height: CHART_H, marginTop: 12 },
  footer: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: gutter, paddingTop: 8 },
  legend: { flexDirection: "row", gap: 14 },
  key: { flexDirection: "row", alignItems: "center", gap: 6 },
  keyDot: { width: 7, height: 7, borderRadius: 4 },
  notes: { paddingHorizontal: gutter, paddingTop: 12, gap: 6 },
  note: { flexDirection: "row", alignItems: "flex-start", gap: spacing.md },
  tag: { width: 78, paddingTop: 2 },
  noteText: { flex: 1, minWidth: 0 },
  skeletonGap: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
  skeletonText: { gap: 8 },
  skeletonChart: { paddingHorizontal: gutter, marginTop: 18 },
  skeletonFoot: { marginTop: 12 },
}));
