/**
 * The parts of a tab's lead: the one story above the list on Insiders,
 * Filings and Watchlist. A brass small-caps label, a serif sentence with its
 * key number marked, a quiet byline, and (where there is a price) the stock's
 * line running edge to edge with the trade on it.
 */

import type { ReactNode } from "react";
import { StyleSheet, useWindowDimensions, View } from "react-native";
import type { Phrase, PhraseMark } from "../lib/headline";
import { changeSince, indexOnOrAfter, type Sparkline as SparkData } from "../lib/prices";
import { colors, gutter, spacing, themed, typeScale } from "../theme";
import { AppText, MetaLine, type TextVariant } from "./AppText";
import { Sparkline } from "./Charts";
import { changeLabel, Skeleton } from "./ui";

export const LEAD_CHART_H = 132;
/** The one picture a lead may carry above its kicker: a logo, or a member's portrait (larger, a face needs the room). */
export const LEAD_MARK = 56;
export const LEAD_PORTRAIT = 72;
/** The small mark on a lead's picture saying what was traded (a company's logo on a member's portrait). */
export const LEAD_BADGE = 26;
/** Space between a lead's picture and its kicker. */
const MARK_GAP = 14;
/** Space between a lead's supporting line and the one picture of its fact under it (`visual`): the same on every tab. */
export const LEAD_VISUAL_GAP = MARK_GAP;

/**
 * Every tab's hero is built the same way, top to bottom: optionally one
 * picture (`LeadMark`), the brass kicker in the Label role, the sentence in
 * the Headline role, one supporting line and, optionally, one picture of the
 * fact the sentence states (`visual`: a delay track, a split bar). This is
 * the room around it, the same on every tab.
 */
export const leadBox = themed(() => StyleSheet.create({
  box: { paddingTop: spacing.lg, paddingBottom: spacing.md },
}));

/**
 * A lead's picture: `main` at its size, and optionally a small `badge` on its
 * lower right, cut out of the page by a ring of the page's colour. Decoration:
 * the sentence under it says the same in words, so screen readers skip it.
 */
export function LeadMark({ main, badge, size = LEAD_MARK }: { main: ReactNode; badge?: ReactNode; size?: number }) {
  return (
    <View style={[styles.mark, { width: size, height: size }]} accessibilityElementsHidden importantForAccessibility="no-hide-descendants" testID="lead-mark">
      {main}
      {badge ? <View style={styles.badge}>{badge}</View> : null}
    </View>
  );
}

/**
 * A sentence whose key number is marked by its colour alone: green for money
 * in, red for money out, amber for a new risk. No stroke or tint behind it.
 */
export function PhraseText({ phrase, variant = "lead", style }: { phrase: Phrase; variant?: TextVariant; style?: object }) {
  return (
    <AppText variant={variant} style={style}>
      {phrase.map((part, i) =>
        part.mark ? (
          <AppText key={i} variant={variant} style={markStyle(part.mark)}>{part.text}</AppText>
        ) : (
          part.text
        ),
      )}
    </AppText>
  );
}

function markStyle(mark: PhraseMark) {
  return { color: mark === "buy" ? colors.buyInk : mark === "sell" ? colors.sellInk : colors.riskInk };
}

/** The text block of a lead: label, sentence, byline, and the one picture of its fact when it has one. */
export function LeadText({
  label,
  phrase,
  byline,
  mark,
  figure,
  visual,
  children,
}: {
  label: string;
  phrase: Phrase;
  byline?: string | null;
  /** A small drawing above the label, for a lead that says there is nothing yet. */
  mark?: ReactNode;
  /** One big number between the kicker and the sentence (the Watchlist's day). */
  figure?: ReactNode;
  /**
   * The hero's one picture of the fact its sentence states, under the
   * supporting line and inside the gutter: a `DelayTrack`, a `SplitBar`
   * (`components/viz`). It sits `LEAD_VISUAL_GAP` below the words on every
   * tab. A hero that is one pressable with its own label should give the
   * picture `decorative` and fold its words into that label. A chart that
   * runs edge to edge (`LeadChart`) is not a `visual`: it goes after the text.
   */
  visual?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <View style={styles.text}>
      {mark}
      <AppText variant="tag" color={colors.accent} numberOfLines={2}>{label}</AppText>
      {figure}
      <PhraseText phrase={phrase} style={styles.sentence} />
      {byline ? (
        <AppText variant="body" color={colors.textSecondary} numberOfLines={2} bind style={styles.byline}>{byline}</AppText>
      ) : null}
      {visual ? <View style={styles.visual} testID="lead-visual">{visual}</View> : null}
      {children}
    </View>
  );
}

/**
 * The stock's last three months, edge to edge, with one day marked and
 * captioned, and a quiet footer: the ticker (mono) and the window on the
 * left, the move since the marked day (mono, in its colour) and its words on
 * the right. Draws nothing without prices.
 */
export function LeadChart({
  line,
  ticker,
  markDay,
  markKind,
  markLabel,
  window = "3 months",
  loading = false,
}: {
  /** The closes are on their way: the chart's room is kept, so the list under the lead does not jump when they land. */
  loading?: boolean;
  line?: SparkData;
  ticker?: string | null;
  /** YYYY-MM-DD of the trade to mark on the line. */
  markDay?: string | null;
  markKind?: "buy" | "sell";
  markLabel?: string;
  window?: string;
}) {
  const { width } = useWindowDimensions();
  if (!line && loading) {
    return (
      <View testID="lead-chart-loading">
        <View style={styles.chart} />
        <View style={styles.footer}>
          <MetaLine parts={[ticker ? { text: ticker, mono: true } : null, window]} style={styles.footText} />
        </View>
      </View>
    );
  }
  if (!line || line.closes.length < 2) return null;
  const at = markDay ? indexOnOrAfter(line.days, markDay) : -1;
  const kind = markKind ?? "buy";
  const since = markDay ? changeSince(line, markDay) : null;
  return (
    <View>
      <View style={styles.chart}>
        <Sparkline
          values={line.closes}
          width={width}
          height={LEAD_CHART_H}
          captionInset={gutter}
          markers={at >= 0 ? [{ index: at, kind }] : []}
          captions={at >= 0 && markLabel ? [{ index: at, kind, label: markLabel }] : []}
          strokeWidth={2}
          wash
          drawIn
        />
      </View>
      {/* The ticker and the move in the mono face (data), the words in Geist. */}
      <View style={styles.footer}>
        <MetaLine parts={[ticker ? { text: ticker, mono: true } : null, window]} style={styles.footText} />
        {since !== null ? (
          <AppText variant="micro" style={styles.footText}>
            <AppText variant="figure" tabular style={styles.footFigure} color={since >= 0 ? colors.buy : colors.sell}>{changeLabel(since, 1)}</AppText>{` since the ${kind === "sell" ? "sale" : "buy"}`}
          </AppText>
        ) : null}
      </View>
    </View>
  );
}

/**
 * A lead that is loading: the label, the sentence, the byline and (optionally) the chart, each in
 * the room the lead itself takes (the sentence's and byline's lines, the chart and its footer), so
 * the list under it does not move when the lead arrives. `pair` adds the two discs a Congress lead
 * opens with; `visual` keeps the room of the picture under the supporting line.
 */
export function LeadSkeleton({
  chart = true,
  lines = 2,
  bylines = 1,
  pair = false,
  mark,
  figure,
  visual,
}: {
  chart?: boolean;
  lines?: number;
  bylines?: number;
  pair?: boolean;
  /** The size of the lead's picture, when it has one (`LeadMark`). */
  mark?: number;
  /** The height the lead's big number takes, when it has one. */
  figure?: number;
  /** The height the lead's `visual` takes, when it has one: a quiet line holds its room. */
  visual?: number;
}) {
  return (
    <View accessible style={styles.skeleton} accessibilityLabel="Loading" accessibilityRole="progressbar">
      {mark ? <Skeleton width={mark} height={mark} radius={mark / 2} style={styles.skeletonMark} /> : null}
      {pair ? (
        <View style={styles.skeletonPair}>
          <Skeleton width={40} height={40} radius={20} />
          <Skeleton width={40} height={40} radius={20} style={styles.skeletonPairSecond} />
        </View>
      ) : null}
      <Skeleton width={190} height={12} style={styles.skeletonLabel} />
      {figure ? <View style={[styles.skeletonFigure, { height: figure }]}><Skeleton width={150} height={figure - 20} radius={12} /></View> : null}
      {Array.from({ length: lines }, (_, i) => (
        <Skeleton key={i} width={i === lines - 1 ? "64%" : "94%"} height={30} radius={9} style={i === 0 ? styles.skeletonFirstLine : styles.skeletonLine} />
      ))}
      {Array.from({ length: bylines }, (_, i) => (
        <Skeleton key={`b${i}`} width={i === bylines - 1 ? 180 : 260} height={14} style={i === 0 ? styles.skeletonFirstByline : styles.skeletonByline} />
      ))}
      {visual ? (
        <View style={[styles.skeletonVisual, { height: visual }]} testID="lead-skeleton-visual">
          <Skeleton width="100%" height={Math.min(visual, 4)} radius={2} />
        </View>
      ) : null}
      {chart ? (
        <>
          <Skeleton width="100%" height={LEAD_CHART_H} radius={12} style={styles.skeletonChart} />
          <Skeleton width={110} height={12} style={styles.skeletonFooter} />
        </>
      ) : null}
    </View>
  );
}

const styles = themed(() => StyleSheet.create({
  mark: { marginLeft: gutter, marginBottom: MARK_GAP },
  badge: {
    position: "absolute",
    right: -4,
    bottom: -4,
    padding: 2,
    borderRadius: LEAD_BADGE,
    backgroundColor: colors.background,
  },
  skeletonMark: { marginBottom: MARK_GAP },
  skeletonFigure: { justifyContent: "center" },
  text: { paddingHorizontal: gutter },
  sentence: { marginTop: 10 },
  byline: { marginTop: 10 },
  visual: { marginTop: LEAD_VISUAL_GAP },
  chart: { marginTop: spacing.sm, height: LEAD_CHART_H },
  footer: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", paddingHorizontal: gutter, paddingTop: 6 },
  // One 16pt line, as the small caps it replaced, so the lead keeps its height.
  footText: { lineHeight: 16 },
  footFigure: { fontSize: typeScale.small.fontSize, lineHeight: typeScale.small.lineHeight },
  // Each bar sits in the line it stands for: label 16, sentence 10 + 38 a line, byline 10 + 21 a line,
  // chart 8 + LEAD_CHART_H, footer 6 + 16 (see LeadText, LeadChart and the lead and eyebrow type).
  skeleton: { paddingHorizontal: gutter },
  skeletonPair: { flexDirection: "row", marginBottom: 14 },
  skeletonPairSecond: { marginLeft: 46 },
  skeletonLabel: { marginVertical: 2 },
  skeletonFirstLine: { marginTop: 14 },
  skeletonLine: { marginTop: 8 },
  skeletonFirstByline: { marginTop: 18, marginBottom: 3 },
  skeletonByline: { marginTop: 4, marginBottom: 3 },
  // The visual's own room (LEAD_VISUAL_GAP + its height), with one quiet line in the middle of it.
  skeletonVisual: { marginTop: LEAD_VISUAL_GAP, justifyContent: "center" },
  skeletonChart: { marginTop: spacing.sm },
  skeletonFooter: { marginTop: 8, marginBottom: 2 },
}));
