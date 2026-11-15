/**
 * The parts of a tab's lead: the one story above the list on Insiders,
 * Filings and Watchlist. A brass small-caps label, a serif sentence with its
 * key number marked, a quiet byline, and (where there is a price) the stock's
 * line running edge to edge with the trade on it.
 */

import type { ReactNode } from "react";
import { Platform, StyleSheet, useWindowDimensions, View } from "react-native";
import type { Phrase, PhraseMark } from "../lib/headline";
import { changeSince, indexOnOrAfter, type Sparkline as SparkData } from "../lib/prices";
import { colors, gutter, spacing, themed } from "../theme";
import { AppText, type TextVariant } from "./AppText";
import { Sparkline } from "./Charts";
import { changeLabel, Skeleton } from "./ui";

export const LEAD_CHART_H = 132;

/**
 * A sentence whose key number is marked. Dark mode colours the number (green
 * in, red out, amber for a new risk); light mode keeps it ink and runs a
 * highlighter under it, because coloured text on paper reads weaker.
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
  const ink = mark === "buy" ? colors.buyInk : mark === "sell" ? colors.sellInk : colors.riskInk;
  const stroke = mark === "buy" ? colors.buyHighlight : mark === "sell" ? colors.sellHighlight : colors.riskHighlight;
  if (stroke === "transparent") return { color: ink };
  // A half-height stroke on the web; a full tint on phones, where text cannot carry a gradient.
  return Platform.OS === "web"
    ? ({ color: ink, backgroundImage: `linear-gradient(transparent 58%, ${stroke} 58%)` } as object)
    : { color: ink, backgroundColor: stroke };
}

/** The text block of a lead: label, sentence, byline. */
export function LeadText({ label, phrase, byline, mark, children }: { label: string; phrase: Phrase; byline?: string | null; /** A small drawing above the label, for a lead that says there is nothing yet. */ mark?: ReactNode; children?: ReactNode }) {
  return (
    <View style={styles.text}>
      {mark}
      <AppText variant="eyebrow" color={colors.accent} numberOfLines={1}>{label}</AppText>
      <PhraseText phrase={phrase} style={styles.sentence} />
      {byline ? (
        <AppText variant="body" color={colors.textSecondary} numberOfLines={2} bind style={styles.byline}>{byline}</AppText>
      ) : null}
      {children}
    </View>
  );
}

/**
 * The stock's last three months, edge to edge, with one day marked and
 * captioned, and a mono footer: the ticker and the window on the left, the
 * move since the marked day on the right. Draws nothing without prices.
 */
export function LeadChart({
  line,
  ticker,
  markDay,
  markKind,
  markLabel,
  window = "3 months",
}: {
  line?: SparkData;
  ticker?: string | null;
  /** YYYY-MM-DD of the trade to mark on the line. */
  markDay?: string | null;
  markKind?: "buy" | "sell";
  markLabel?: string;
  window?: string;
}) {
  const { width } = useWindowDimensions();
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
      <View style={styles.footer}>
        <AppText variant="eyebrow" numberOfLines={1}>{[ticker, window].filter(Boolean).join(" · ")}</AppText>
        {since !== null ? (
          <AppText variant="eyebrow" tabular>
            <AppText variant="eyebrow" tabular color={since >= 0 ? colors.buy : colors.sell}>{changeLabel(since, 1)}</AppText> since
          </AppText>
        ) : null}
      </View>
    </View>
  );
}

/** A lead that is loading: the label, two lines of sentence, the byline and (optionally) the chart. */
export function LeadSkeleton({ chart = true, lines = 2 }: { chart?: boolean; lines?: number }) {
  return (
    <View accessible style={styles.skeleton} accessibilityLabel="Loading" accessibilityRole="progressbar">
      <Skeleton width={190} height={12} />
      {Array.from({ length: lines }, (_, i) => (
        <Skeleton key={i} width={i === lines - 1 ? "64%" : "94%"} height={30} radius={9} style={i === 0 ? styles.skeletonFirst : undefined} />
      ))}
      <Skeleton width={230} height={14} style={styles.skeletonFirst} />
      {chart ? <Skeleton width="100%" height={LEAD_CHART_H - 36} radius={12} style={styles.skeletonChart} /> : null}
    </View>
  );
}

const styles = themed(() => StyleSheet.create({
  text: { paddingHorizontal: gutter },
  sentence: { marginTop: 10 },
  byline: { marginTop: 10, fontSize: 15, lineHeight: 21 },
  chart: { marginTop: spacing.sm, height: LEAD_CHART_H },
  footer: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", paddingHorizontal: gutter, paddingTop: 6 },
  skeleton: { paddingHorizontal: gutter, gap: spacing.sm },
  skeletonFirst: { marginTop: 6 },
  skeletonChart: { marginTop: spacing.lg },
}));
