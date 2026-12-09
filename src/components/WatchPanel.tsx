import { memo, type ReactNode } from "react";
import { StyleSheet, Text, useWindowDimensions, View } from "react-native";
import type { WatchNote } from "../lib/headline";
import { formatPrice } from "../lib/format";
import { dayChange, rangeChange } from "../lib/prices";
import { avatarGap, avatarSize, colors, gutter, themed } from "../theme";
import { AppText } from "./AppText";
import { type ChartMarker, Sparkline } from "./Charts";
import { LiveFigures } from "./LiveFigures";
import { RowPressable } from "./Touchable";
import { changeLabel, Skeleton, TickerAvatar } from "./ui";

/**
 * A note as the row shows it: its brass word, then only what the word does not already say
 * ("Insider" + "bought $250K on Oct 30", not "Insider An insider bought ..."; "Filing" +
 * "Oct 28, 2 new risks", not "Filing New report filed Oct 28"). Screen readers hear the note whole.
 */
export function noteShown(n: WatchNote): { tag: string; text: string } {
  const tag = `${n.tag.charAt(0).toUpperCase()}${n.tag.slice(1).toLowerCase()}`;
  if (n.kind === "insider") return { tag, text: n.text.replace(/^An insider /, "") };
  if (n.kind === "filing") return { tag, text: n.text.replace(/^New report filed /, "") };
  return { tag, text: n.text };
}

/** The small line between the words and the price, as on Today's watchlist rows (with the insiders' dots on it). */
const SPARK = { width: 56, height: 28 } as const;
/** Narrower than this (a 320pt phone), the row drops its small line so the name and the note keep their words. */
const NARROW = 360;

export interface WatchPanelProps {
  ticker: string;
  name: string;
  logoUrl?: string | null;
  /** Daily closes, oldest first; the line and the price come from these. */
  closes: number[];
  /** Insider buys and sales on the line. */
  markers?: ChartMarker[];
  /** How long the line covers: "2 months" (said to screen readers with the move over it). */
  window: string;
  /** What changed: an insider trade, an earnings date, a new filing. */
  notes: WatchNote[];
  /** Small marks after the ticker (pinned, alerts muted). */
  badges?: ReactNode;
  onPress: () => void;
  onLongPress?: () => void;
  accessibilityHint?: string;
  testID?: string;
}

/**
 * A watched company on the Watchlist tab, as compact as a row on Today: the
 * logo, ticker and name, a small line of its two months with insider trades
 * as dots, and the price over the day's move. What changed (an insider
 * trade, the next report, a new filing) is one small note under the name,
 * each led by its brass word; screen readers hear every note in full.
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
  const range = rangeChange(closes);
  const day = dayChange(closes);
  const label = [
    ticker,
    name,
    last !== null ? formatPrice(last) : null,
    day !== null ? `${day >= 0 ? "up" : "down"} ${Math.abs(day * 100).toFixed(2)}%` : null,
    range !== null ? `${changeLabel(range, 1)} over ${window}` : null,
    ...notes.map((n) => n.text),
  ].filter(Boolean).join(", ");
  return (
    <RowPressable
      onPress={onPress}
      onLongPress={onLongPress}
      delayLongPress={450}
      style={styles.row}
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
          {name ? <AppText variant="label" numberOfLines={1}>{name}</AppText> : null}
        </View>
        {/* On a small phone the words get the room the line would take; the price beside them still says the move. */}
        {closes.length >= 2 && width >= NARROW ? (
          <View style={styles.spark} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
            <Sparkline values={closes} width={SPARK.width} height={SPARK.height} color={colors.textFaint} markers={markers} />
          </View>
        ) : null}
        {last !== null ? (
          <View style={styles.right}>
            <LiveFigures ticker={ticker} closes={closes} />
          </View>
        ) : null}
      </View>
      {/* What changed runs the full width under the name, past the line and the price, so its words are not cut. */}
      {notes.length ? (
        <AppText variant="label" numberOfLines={1} color={colors.textSecondary} style={styles.note} testID={testID ? `${testID}-note` : undefined}>
          {notes.map((n, i) => {
            const shown = noteShown(n);
            return (
              <Text key={n.kind}>
                {i > 0 ? " · " : ""}
                <Text style={styles.tag}>{`${shown.tag} `}</Text>
                {shown.text}
              </Text>
            );
          })}
        </AppText>
      ) : null}
    </RowPressable>
  );
});

/** Watched companies that are loading: rows of the same size, so nothing moves when they land. */
export function WatchPanelSkeleton({ rows = 3 }: { rows?: number }) {
  return (
    <View accessible accessibilityLabel="Loading" accessibilityRole="progressbar">
      {Array.from({ length: rows }, (_, i) => (
        <View key={i} style={[styles.row, i > 0 && styles.skeletonGap]}>
          <View style={styles.top}>
            <Skeleton width={avatarSize} height={avatarSize} radius={avatarSize / 2} />
            <View style={[styles.body, styles.skeletonText]}>
              <Skeleton width={58} height={14} />
              <Skeleton width={130} height={12} />
            </View>
            <Skeleton width={SPARK.width} height={SPARK.height - 8} radius={6} />
            <View style={[styles.right, styles.skeletonText]}>
              <Skeleton width={66} height={14} />
              <Skeleton width={46} height={10} />
            </View>
          </View>
        </View>
      ))}
    </View>
  );
}

const styles = themed(() => StyleSheet.create({
  row: { paddingHorizontal: gutter, paddingVertical: 14, minHeight: 72, justifyContent: "center", backgroundColor: colors.background },
  top: { flexDirection: "row", alignItems: "center", gap: avatarGap },
  body: { flex: 1, gap: 2, minWidth: 0 },
  titleRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  ticker: { flexShrink: 1 },
  // Under the name, from the words' left edge to the row's right edge.
  note: { marginTop: 2, marginLeft: avatarSize + avatarGap },
  tag: { color: colors.accent },
  spark: { width: SPARK.width, height: SPARK.height },
  right: { alignItems: "flex-end", gap: 2, minWidth: 64 },
  skeletonGap: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
  skeletonText: { gap: 8 },
}));
