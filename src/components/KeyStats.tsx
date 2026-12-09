/**
 * Key stats: one compact card under the company chart, read top to bottom in
 * a few seconds (`src/lib/keyStats.ts` writes the words):
 *
 *   52-week range   the bar from the low to the high, the price on it, both dates
 *   Moving averages "50-day $12.40 · 200-day $15.10", each green above / red below,
 *                   and a recent cross in a short muted line ("Death cross Nov 11")
 *   Four stats      Market cap · P/E · Dividend · 1 year (the S&P 500 under it), two by two
 *   Analysts        one quiet row ("Analysts · 12 of 15 say buy ›") that opens a small
 *                   sheet with the buy, hold and sell bar and counts
 *
 * One level of labels, no headings inside, no sub-captions under the figures:
 * what a figure means is in the card's one ⓘ. A stat whose figure is missing
 * is left out, never shown as "N/A". The card holds a skeleton of its own
 * size until every read it needs has come in (or given up), then shows
 * everything at once, so nothing in it moves as the figures land. Memoised:
 * a finger on the chart above never redraws it.
 */

import { Ionicons } from "@expo/vector-icons";
import { memo, useMemo, useState } from "react";
import { StyleSheet, Text, useWindowDimensions, View } from "react-native";
import { stillLoading, useAnalystRatings, useKeyMetrics } from "../hooks/useKeyStats";
import { useMarketLine, usePriceHistory } from "../hooks/usePrices";
import { shortDay } from "../lib/dates";
import { formatPrice } from "../lib/format";
import {
  analystView,
  type AnalystView,
  averageWords,
  dividendWords,
  marketCapWords,
  NO_DIVIDEND,
  peReading,
  peWords,
  type Phrase,
  returnWords,
  yearRange,
  yearReturn,
  type YearRangeReading,
} from "../lib/keyStats";
import { marketCapFor } from "../lib/marketCap";
import { INSIDER_LIGHT_NOTE } from "../lib/mood";
import { averageReading, FAST_DAYS, movingAverageSeries } from "../lib/movingAverage";
import { RANGE_DAYS } from "../lib/prices";
import { card, colors, fonts, gutter, lift, spacing, themed } from "../theme";
import { AppText } from "./AppText";
import { blockGap, rowPad } from "./DetailSection";
import { InfoButton } from "./InfoButton";
import { Sheet } from "./Sheet";
import { RowPressable } from "./Touchable";
import { Skeleton } from "./ui";

/**
 * What the ⓘ says: the terms the card no longer spells out under its figures, in plain English.
 * Short enough for a content sheet (which does not scroll) on a 320pt phone.
 */
export const KEY_STATS_NOTES = [
  "A moving average is the average closing price of the last 50 or 200 trading days. A price above it has been rising lately; one below it, falling.",
  "When the 50-day crosses above the 200-day, traders call it a “golden cross”; when it crosses below, a “death cross”. Neither says what comes next.",
  "P/E is the price against the past year's profit per share: at 18×, a share costs $18 for each $1 earned. A company that lost money has no P/E. Dividend is a year of the latest payment, against the price.",
];

/** The ⓘ's lines, the crosses led by this stock's own when it has had one lately. */
export function keyStatsInfo(cross: string | null): string[] {
  const [averages, crosses, pe] = KEY_STATS_NOTES;
  // The card's ⓘ is the page's one: it also says what the light behind the top of the page means.
  return [averages, cross ? `${cross} ${crosses}` : crosses, pe, INSIDER_LIGHT_NOTE];
}

/** Below this width (in points of text at the phone's size) the range's words take a line of their own. */
const ROOMY_FROM = 360;

interface Stat {
  id: string;
  label: string;
  value: Phrase;
  note?: Phrase | null;
  spoken: string;
}

const said = (p: Phrase | null | undefined) => (p ? p.map((x) => x.text).join("") : "");

/** Words with their figures in the mono face (and a move in its colour). */
function Words({ phrase, small, testID }: { phrase: Phrase; small?: boolean; testID?: string }) {
  return (
    <AppText variant={small ? "micro" : "body"} style={small ? null : styles.value} testID={testID}>
      {phrase.map((p, i) => (
        <Text key={i} style={[p.mono ? (small ? styles.noteMono : styles.valueMono) : null, p.tone ? { color: p.tone === "up" ? colors.buy : colors.sell } : null]}>
          {p.text}
        </Text>
      ))}
    </AppText>
  );
}

/** The analysts' ratings as one bar: buy in ink, hold in grey, sell faint. Never green or red: those mean insiders' money. */
function Split({ buy, hold, sell }: { buy: number; hold: number; sell: number }) {
  return (
    <View style={styles.split} testID="analysts-split">
      {buy ? <View style={[styles.splitPart, { flex: buy, backgroundColor: colors.text }]} /> : null}
      {hold ? <View style={[styles.splitPart, { flex: hold, backgroundColor: colors.textMuted }]} /> : null}
      {sell ? <View style={[styles.splitPart, { flex: sell, backgroundColor: colors.textFaint }]} /> : null}
    </View>
  );
}

/** One count under the bar, its swatch the bar's own shade. */
function SplitCount({ shade, count, word }: { shade: string; count: number; word: string }) {
  return (
    <View style={styles.countItem}>
      <View style={[styles.countSwatch, { backgroundColor: shade }]} />
      <AppText variant="body">
        <Text style={styles.valueMono}>{String(count)}</Text>
        {` ${word}`}
      </AppText>
    </View>
  );
}

/**
 * The analysts as one quiet row at the foot of the card ("Analysts · 12 of 15 say buy ›"). A tap
 * opens a small sheet with the month, the bar and the buy, hold and sell counts.
 */
function AnalystsRow({ view }: { view: AnalystView }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <RowPressable
        onPress={() => setOpen(true)}
        style={styles.analysts}
        accessibilityRole="button"
        accessibilityLabel={view.spoken}
        accessibilityHint="Opens the analysts' ratings"
        testID="key-stat-analysts"
      >
        <AppText variant="body" numberOfLines={1} style={styles.flex} testID="key-stat-analysts-text">
          <Text style={styles.analystsLabel}>{"Analysts · "}</Text>
          {view.value.map((p, i) => <Text key={i} style={p.mono ? styles.valueMono : null}>{p.text}</Text>)}
        </AppText>
        <Ionicons name="chevron-forward" size={16} color={colors.textFaint} />
      </RowPressable>
      <Sheet visible={open} onClose={() => setOpen(false)} detent="content" testID="analysts-sheet">
        <View style={styles.sheet}>
          <AppText variant="heading" accessibilityRole="header">{`Analysts in ${view.month}`}</AppText>
          <Words phrase={view.value} />
          <Split buy={view.buy} hold={view.hold} sell={view.sell} />
          <View style={styles.counts} accessible accessibilityLabel={`${view.buy} buy, ${view.hold} hold, ${view.sell} sell`} testID="analysts-counts">
            <SplitCount shade={colors.text} count={view.buy} word="buy" />
            <SplitCount shade={colors.textMuted} count={view.hold} word="hold" />
            <SplitCount shade={colors.textFaint} count={view.sell} word="sell" />
          </View>
          <AppText variant="caption">Strong buy is counted as buy, strong sell as sell.</AppText>
        </View>
      </Sheet>
    </>
  );
}

function Cell({ stat }: { stat: Stat }) {
  return (
    <View accessible accessibilityLabel={stat.spoken} style={styles.cell} testID={`key-stat-${stat.id}`}>
      <AppText variant="micro" numberOfLines={1}>{stat.label}</AppText>
      <Words phrase={stat.value} />
      {stat.note ? <Words phrase={stat.note} small /> : null}
    </View>
  );
}

/**
 * The year as a line from the low to the high, the price a dot on it, the dates under the ends.
 * The words sit between the ends; on a narrow card they take a line of their own under them,
 * so the high and its date are never pushed off the card.
 */
function RangeLine({ range, today, stacked }: { range: YearRangeReading; today: string; stacked: boolean }) {
  const words = (
    <AppText variant="micro" style={stacked ? styles.rangeWordsBelow : styles.rangeWords} numberOfLines={2} testID="year-range-words">
      {range.words}
    </AppText>
  );
  return (
    <View style={styles.block} accessible accessibilityLabel={range.spoken} testID="year-range">
      <AppText variant="micro" style={styles.besideInfo}>
        {range.source === "closes" ? "52-week range, from closing prices" : "52-week range"}
      </AppText>
      <View style={styles.track}>
        <View style={[styles.trackFill, { width: `${range.at * 100}%` }]} />
        <View style={[styles.trackDot, { left: `${range.at * 100}%` }]} />
      </View>
      <View style={styles.ends}>
        <View>
          <AppText style={styles.endValue} tabular>{formatPrice(range.low)}</AppText>
          {range.lowDay ? <AppText variant="mono">{shortDay(range.lowDay, today)}</AppText> : null}
        </View>
        {stacked ? null : words}
        <View style={styles.endRight}>
          <AppText style={styles.endValue} tabular>{formatPrice(range.high)}</AppText>
          {range.highDay ? <AppText variant="mono">{shortDay(range.highDay, today)}</AppText> : null}
        </View>
      </View>
      {stacked ? words : null}
    </View>
  );
}

/** The card's own size while it waits: the range, the averages, two rows of two and the analysts' row. */
function KeyStatsSkeleton() {
  return (
    <View style={styles.card} accessible accessibilityLabel="Loading key stats" accessibilityRole="progressbar" testID="key-stats-loading">
      <View style={styles.block}>
        <Skeleton width={96} height={11} style={styles.skLabel} />
        <Skeleton width="100%" height={4} radius={2} style={styles.skTrack} />
        <View style={styles.ends}>
          <Skeleton width={58} height={15} />
          <Skeleton width={58} height={15} />
        </View>
      </View>
      <View style={styles.averages}>
        <Skeleton width="80%" height={15} />
      </View>
      <View style={styles.grid}>
        {[0, 1, 2, 3].map((i) => (
          <View key={i} style={styles.cell}>
            <Skeleton width={76} height={11} style={styles.skLabel} />
            <Skeleton width={64} height={15} />
          </View>
        ))}
      </View>
      <View style={styles.analysts}>
        <Skeleton width={170} height={15} />
      </View>
    </View>
  );
}

export interface KeyStatsProps {
  companyId: string;
  ticker: string;
  /** The database's market value when it is real (null for the placeholder): Finnhub's stands in otherwise. */
  marketCap: number | null;
  /** The live price, or null (the latest close is used). */
  price: number | null;
  /** The phone's calendar day. */
  today: string;
}

export const KeyStats = memo(function KeyStats({ companyId, ticker, marketCap, price, today }: KeyStatsProps) {
  const closes = usePriceHistory(companyId, RANGE_DAYS["2Y"]);
  const market = useMarketLine();
  const metrics = useKeyMetrics(ticker);
  const ratings = useAnalystRatings(ticker);
  const { width, fontScale } = useWindowDimensions();
  const roomy = width / Math.max(1, fontScale) >= ROOMY_FROM;

  // Once per load of the closes: the averages, and the past year against the market.
  const reading = useMemo(() => (closes.data && closes.data.length >= FAST_DAYS ? averageReading(movingAverageSeries(closes.data)) : null), [closes.data]);
  const line = useMemo(() => (closes.data ? { days: closes.data.map((p) => p.day), closes: closes.data.map((p) => p.close) } : null), [closes.data]);
  const year = useMemo(() => returnWords(yearReturn(line, market.data)), [line, market.data]);

  const lastClose = closes.data?.length ? closes.data[closes.data.length - 1].close : null;
  const now = price !== null && price > 0 ? price : lastClose;
  const range = useMemo(() => yearRange(metrics.data ?? null, closes.data, now, today), [metrics.data, closes.data, now, today]);
  const averages = useMemo(() => averageWords(reading, now, today), [reading, now, today]);
  const analysts = useMemo(() => analystView(ratings.data ?? null, today), [ratings.data, today]);
  const cross = averages?.cross ?? null;
  const info = useMemo(() => keyStatsInfo(cross), [cross]);

  // Two by two, in this order: Market cap · P/E, then Dividend · 1 year.
  const stats = useMemo(() => {
    const out: Stat[] = [];
    const cap = marketCapWords(marketCapFor(marketCap, undefined, metrics.data?.marketCap));
    if (cap) out.push({ id: "cap", label: "Market cap", value: cap, spoken: `Market cap: ${said(cap)}` });
    const pe = peWords(peReading(metrics.data ?? null));
    if (pe) out.push({ id: "pe", label: "P/E", value: pe.value, spoken: pe.spoken });
    // With the company's figures in, no yield is no dividend; without them, nothing is said.
    const dividend = metrics.data ? dividendWords(metrics.data.dividendYield) ?? NO_DIVIDEND : null;
    if (dividend) out.push({ id: "dividend", label: "Dividend", value: dividend, spoken: dividend === NO_DIVIDEND ? "Dividend: none." : `Dividend: ${said(dividend)} a year.` });
    if (year) out.push({ id: "year", label: "1 year", value: year.value, note: year.note, spoken: year.spoken });
    return out;
  }, [year, marketCap, metrics.data]);

  if (stillLoading(closes) || stillLoading(market) || stillLoading(metrics) || stillLoading(ratings)) {
    return <KeyStatsSkeleton />;
  }
  if (!range && !averages && stats.length === 0 && !analysts) return null;
  return (
    <View style={styles.card} testID="key-stats">
      {range ? <RangeLine range={range} today={today} stacked={!roomy} /> : null}
      {averages ? (
        <View style={[styles.averages, !range ? styles.besideInfo : null]} accessible accessibilityLabel={averages.spoken} testID="key-stat-averages">
          <Words phrase={averages.value} />
          {averages.note ? <Words phrase={averages.note} small testID="key-stat-averages-note" /> : null}
        </View>
      ) : null}
      {stats.length ? (
        <View style={[styles.grid, !range && !averages ? styles.besideInfo : null]} testID="key-stats-grid">
          {stats.map((s) => <Cell key={s.id} stat={s} />)}
        </View>
      ) : null}
      {analysts ? <AnalystsRow view={analysts} /> : null}
      {/* One ⓘ for the card, in its top corner: what each term means. */}
      <View style={styles.info}>
        <InfoButton title="Key stats" lines={info} />
      </View>
    </View>
  );
});

const styles = themed(() => StyleSheet.create({
  // The page's one card below the price: its tint sets it apart from the page.
  card: {
    ...lift("card"),
    borderRadius: card.radius,
    paddingTop: 18,
    paddingHorizontal: 18,
    // The analysts' row is the card's foot and brings its own room (a 44pt target).
    paddingBottom: 18,
    gap: blockGap + spacing.xs,
  },
  flex: { flex: 1, minWidth: 0 },
  info: { position: "absolute", top: 12, right: 12 },
  /** The first line on the card leaves room for the ⓘ. */
  besideInfo: { paddingRight: 32 },
  block: { gap: 4 },
  averages: { gap: 2 },
  // Always two by two: four short figures fit a 320pt phone side by side.
  grid: { flexDirection: "row", flexWrap: "wrap", rowGap: blockGap },
  cell: { width: "50%", paddingRight: spacing.md, gap: 2 },
  value: { ...fonts.regular, fontSize: 15, lineHeight: 20, color: colors.text },
  valueMono: { ...fonts.monoMedium },
  noteMono: { ...fonts.mono, fontSize: 12, letterSpacing: 0.3 },
  // One quiet row, the full width of the card, never shorter than a finger.
  analysts: { flexDirection: "row", alignItems: "center", gap: spacing.sm, minHeight: 44, paddingVertical: rowPad - spacing.sm, marginVertical: -(rowPad - spacing.sm) },
  analystsLabel: { color: colors.textMuted },
  sheet: { paddingHorizontal: gutter, paddingTop: spacing.xs, paddingBottom: spacing.xl, gap: spacing.md },
  counts: { flexDirection: "row", flexWrap: "wrap", columnGap: 18, rowGap: 6 },
  countItem: { flexDirection: "row", alignItems: "center", gap: 6 },
  countSwatch: { width: 8, height: 8, borderRadius: 4 },
  track: { height: 4, borderRadius: 2, backgroundColor: colors.surfaceRaised, marginTop: 10, marginBottom: 8, justifyContent: "center" },
  trackFill: { position: "absolute", left: 0, top: 0, bottom: 0, borderRadius: 2, backgroundColor: colors.textFaint },
  trackDot: { position: "absolute", width: 12, height: 12, borderRadius: 6, marginLeft: -6, backgroundColor: colors.text, borderWidth: 2, borderColor: colors.surface },
  ends: { flexDirection: "row", justifyContent: "space-between", alignItems: "flex-start", gap: spacing.sm },
  endRight: { alignItems: "flex-end", flexShrink: 0 },
  endValue: { ...fonts.monoMedium, fontSize: 15, lineHeight: 20, color: colors.text },
  rangeWords: { flex: 1, textAlign: "center", paddingTop: 1 },
  rangeWordsBelow: { marginTop: 4 },
  split: { flexDirection: "row", gap: 2, height: 6, marginVertical: 2 },
  splitPart: { height: 6, borderRadius: 3 },
  skLabel: { marginBottom: 4 },
  skTrack: { marginTop: 8, marginBottom: 8 },
}));
