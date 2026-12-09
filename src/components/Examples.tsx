import type { ReactNode } from "react";
import { StyleSheet, useWindowDimensions, View } from "react-native";
import { edgeGradient } from "./FadeScroll";
import { notableCluster } from "../lib/notable";
import { avatarGap, avatarSize, colors, gutter, radius, spacing, themed } from "../theme";
import { AppText, MetaLine } from "./AppText";
import { Sparkline } from "./Charts";
import { Monogram } from "./Monogram";
import { NotableTag, RareEdge } from "./Notable";
import { RowDivider } from "./ui";

/**
 * What an empty page will look like once it has something on it, shown
 * faded under a clear "Example" label: a page that explains itself by
 * showing, not by a paragraph. Nothing in it is real or tappable: the
 * companies are made up (Acme, Northwind) and drawn with the app's own
 * monogram, never a real logo or a real person's name. Screen readers hear
 * one sentence saying it is an example and what it shows.
 */
export function ExamplePreview({ summary, children, testID = "example-preview" }: { summary: string; children: ReactNode; testID?: string }) {
  return (
    <View style={styles.preview} accessible accessibilityRole="image" accessibilityLabel={`Example, not real data: ${summary}`} testID={testID}>
      <View style={styles.badge} pointerEvents="none">
        <AppText variant="tag" color={colors.accent} style={styles.badgeText}>Example</AppText>
      </View>
      <View style={styles.faded} pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
        {children}
      </View>
      {/* The example dissolves into the page under it, so it reads as a glimpse and not as content. */}
      <View pointerEvents="none" style={[styles.fadeOut, edgeGradient("bottom")]} />
    </View>
  );
}

/** One made-up inbox row, set like the real ones (`InboxScreen`). */
function ExampleInboxRow({ ticker, text, kind, tone, when, rare }: { ticker: string; text: string; kind: string; tone?: "buy" | "sell"; when?: string; rare?: boolean }) {
  const notable = rare ? notableCluster({ kind: "buy", people: 3, total: 4_200_000 }) : null;
  return (
    <View style={styles.row}>
      {notable ? <RareEdge id={`example-${ticker}-${kind}`} /> : null}
      <Monogram letters={ticker.charAt(0)} size={avatarSize} />
      <View style={styles.rowText}>
        {notable ? <NotableTag notable={notable} /> : null}
        <AppText variant="body" numberOfLines={2}>{text}</AppText>
        <MetaLine parts={[{ text: kind, color: tone === "buy" ? colors.buy : tone === "sell" ? colors.sell : undefined }, { text: ticker, mono: true }, when]} />
      </View>
    </View>
  );
}

/** The inbox once something is watched: a day, an insider buy, a cluster buy (with its gold edge), results. */
export function InboxExample() {
  return (
    <ExamplePreview summary="an insider buy, a cluster buy and a set of results at companies you watch, newest first under the day.">
      <AppText variant="tag" style={styles.day}>Today</AppText>
      <ExampleInboxRow ticker="ACME" text="CEO Jane Doe bought $2.1M of ACME" kind="Insider buy" tone="buy" when="2h" />
      <RowDivider />
      <ExampleInboxRow ticker="NWND" text="3 insiders bought $4.2M of NWND within 10 days" kind="Cluster buy" tone="buy" when="5h" rare />
      <RowDivider />
      <ExampleInboxRow ticker="ACME" text="ACME reported Q3 earnings: $1.85 a share, beat the $1.78 estimate" kind="Results" />
    </ExamplePreview>
  );
}

/** A made-up stock's two months, gently up, with one insider buy on the line. */
const EXAMPLE_CLOSES = [41.2, 41.6, 41.1, 40.7, 40.9, 40.2, 39.8, 40.1, 39.6, 39.9, 40.4, 40.1, 40.8, 41.3, 41.0, 41.6, 42.1, 41.8, 42.4, 42.9, 42.6, 43.1, 43.6, 43.2, 43.9, 44.3, 44.1, 44.8, 45.2, 44.9, 45.5, 45.9, 45.6, 46.2, 46.0, 46.6, 47.1, 46.8, 47.4, 47.9];

/** The Watchlist once a company is on it: a panel with its price, its two months and what changed, set like `WatchPanel`. */
export function WatchlistExample() {
  const { width } = useWindowDimensions();
  return (
    <ExamplePreview summary="a company you follow, with its price, its last two months with an insider's buy marked on the line, and what changed: an insider buy and its next report.">
      <View style={styles.panel}>
        <View style={styles.panelTop}>
          <Monogram letters="A" size={avatarSize} />
          <View style={styles.rowText}>
            <AppText variant="bodyStrong">ACME</AppText>
            <AppText variant="caption" numberOfLines={1}>Acme Corp</AppText>
          </View>
          <View style={styles.right}>
            <AppText variant="figure" tabular>$47.90</AppText>
            <AppText variant="mono" tabular color={colors.buy}>+1.06%</AppText>
          </View>
        </View>
        <View style={styles.chart}>
          <Sparkline values={EXAMPLE_CLOSES} width={width} height={64} color={colors.buy} markers={[{ index: 7, kind: "buy" }]} strokeWidth={1.75} wash />
        </View>
        <View style={styles.notes}>
          <View style={styles.note}>
            <AppText variant="tag" color={colors.accent} style={styles.noteTag}>Insider</AppText>
            <AppText variant="caption" color={colors.textSecondary} style={styles.noteText}>The CEO bought $1.0M on Oct 2</AppText>
          </View>
          <View style={styles.note}>
            <AppText variant="tag" color={colors.accent} style={styles.noteTag}>Earnings</AppText>
            <AppText variant="caption" color={colors.textSecondary} style={styles.noteText}>Reports Thu after the close</AppText>
          </View>
        </View>
      </View>
    </ExamplePreview>
  );
}

const styles = themed(() => StyleSheet.create({
  preview: { marginTop: spacing.lg },
  faded: { opacity: 0.5 },
  fadeOut: { position: "absolute", left: 0, right: 0, bottom: 0, height: 56 },
  badge: {
    alignSelf: "flex-start",
    marginLeft: gutter,
    marginBottom: spacing.xs,
    paddingHorizontal: 10,
    height: 24,
    borderRadius: radius.pill,
    justifyContent: "center",
    borderWidth: 1,
    borderColor: colors.accent,
    backgroundColor: colors.background,
  },
  badgeText: { fontSize: 12, lineHeight: 15 },
  day: { paddingHorizontal: gutter, paddingTop: spacing.sm, paddingBottom: spacing.sm },
  row: { flexDirection: "row", alignItems: "flex-start", paddingVertical: 13, minHeight: 70, gap: avatarGap, paddingHorizontal: gutter },
  rowText: { flex: 1, gap: 4, minWidth: 0 },
  panel: { paddingTop: spacing.sm, paddingBottom: spacing.lg },
  panelTop: { flexDirection: "row", alignItems: "center", gap: avatarGap, paddingHorizontal: gutter },
  right: { alignItems: "flex-end", gap: 2 },
  chart: { height: 64, marginTop: 12 },
  notes: { paddingHorizontal: gutter, paddingTop: 12, gap: 6 },
  note: { flexDirection: "row", alignItems: "flex-start", gap: spacing.md },
  noteTag: { width: 78, paddingTop: 1 },
  noteText: { flex: 1, minWidth: 0 },
}));
