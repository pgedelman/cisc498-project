import { memo } from "react";
import { StyleSheet, View } from "react-native";
import { formatUsualMove, type InsidersBefore, insiderWords, type RecordPart, recordWords, type TrackRecord, type UsualMove } from "../lib/earningsInsight";
import { colors, fonts, themed } from "../theme";
import { AppText } from "./AppText";
import { Skeleton } from "./ui";

/**
 * In a list row the beats stay quiet (the text grey) so green is left to
 * money in, insiders who bought; a miss is named in the loss colour. Neither
 * colour says something its words do not.
 */
const toneColor = (tone: RecordPart["tone"]) => (tone === "miss" ? colors.sell : tone === "beat" ? colors.textSecondary : colors.textMuted);

/**
 * The one line of context under an upcoming report, in words, chosen by
 * priority: insiders who bought before it ("7 insiders bought $5.6M in the
 * last 90 days", the amount alone in green), else the record against estimates ("Beat estimates 3
 * of last 4 · 1 missed", a miss in the loss colour), else nothing.
 * A stock that has moved a lot after its reports adds "Usually moves ±9%
 * after reports". The row's own label says the same (`trackSentence`).
 */
export const EarningsTrack = memo(function EarningsTrack({
  insiders,
  buys30d = 0,
  record,
  bigMove,
  loading = false,
}: {
  /** The line's facts are still on their way: a quiet bar keeps its room, so the row does not grow when they land. */
  loading?: boolean;
  /** Purchases in the 90 days before; undefined while they load (the 30-day count stands in). */
  insiders?: InsidersBefore | null;
  buys30d?: number;
  record: TrackRecord | null;
  bigMove?: UsualMove | null;
}) {
  const bought = insiderWords(insiders, buys30d);
  const words = bought ? null : recordWords(record);
  if (!bought && !words && !bigMove) {
    return loading ? (
      <View style={[styles.line, styles.placeholder]} accessibilityElementsHidden importantForAccessibility="no-hide-descendants" testID="earnings-context-loading">
        <Skeleton width={150} height={10} radius={5} />
      </View>
    ) : null;
  }
  return (
    <View style={styles.line} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      {bought ? (
        <AppText style={[styles.text, styles.boughtWords]} numberOfLines={2} testID="earnings-context-insiders">
          {/* Green once, on the money: the words around it stay grey. */}
          {bought.split(/(\$[\d.,]+[KMB]?)/).map((piece, i) =>
            i % 2 === 1 ? <AppText key={i} style={[styles.text, styles.bought]} tabular>{piece}</AppText> : piece,
          )}
        </AppText>
      ) : words && record ? (
        // The words (the row's right column carries the same quarters as a track, under the estimate).
        <AppText style={styles.text} tabular numberOfLines={2} testID="earnings-context-record">
          {words.parts.map((p, i) => (
            <AppText key={i} style={[styles.text, { color: toneColor(p.tone) }]} tabular>
              {/* "2 of last 4" holds together, so a narrow row breaks after "Beat estimates", never before the "4". */}
              {i === 0 ? p.text.replace(/ (\d+) of (last|recent) (\d+)$/, "\u00a0$1\u00a0of\u00a0$2\u00a0$3").replace(/^Beat estimates\u00a0/, "Beat estimates ") : p.text}
            </AppText>
          ))}
        </AppText>
      ) : null}
      {bigMove ? (
        <View style={styles.chip}>
          <AppText style={styles.chipText} tabular numberOfLines={1}>Usually moves {formatUsualMove(bigMove.average)} after reports</AppText>
        </View>
      ) : null}
    </View>
  );
});

/** True when a row's context line is its record in words (no insider buying leads it): the row then also draws the track. */
export function showsRecord(insiders: InsidersBefore | null | undefined, buys30d: number, record: TrackRecord | null | undefined): boolean {
  return !insiderWords(insiders, buys30d) && !!recordWords(record);
}

/**
 * The record as a small track under the estimate, oldest quarter first: a
 * filled dot for a beat (grey, as the words are), a filled dot in the loss
 * colour for a miss, a ring for in line, a dash where there was no estimate.
 * The words beside it say the same; screen readers get the words.
 */
export function RecordDots({ marks }: { marks: TrackRecord["marks"] }) {
  return (
    <View style={styles.dots} accessibilityElementsHidden importantForAccessibility="no-hide-descendants" testID="earnings-record-dots">
      {marks.map((m, i) => (
        <View
          key={i}
          style={[
            styles.dot,
            m === "beat" ? { backgroundColor: colors.textSecondary } : m === "miss" ? { backgroundColor: colors.sell } : m === "inline" ? styles.ring : styles.unknown,
          ]}
          testID={`record-${m}`}
        />
      ))}
    </View>
  );
}

/** The same line in words, for the row's accessibility label. */
export function trackSentence(insiders: InsidersBefore | null | undefined, buys30d: number, record: TrackRecord | null, bigMove?: UsualMove | null): string {
  const parts: string[] = [];
  const bought = insiderWords(insiders, buys30d);
  if (bought) parts.push(`${bought}.`);
  else {
    const words = recordWords(record);
    if (words) parts.push(words.sentence);
  }
  if (bigMove) parts.push(`After its last ${bigMove.reports} reports the stock moved ${formatUsualMove(bigMove.average).replace("±", "")} on average, either way.`);
  return parts.length ? ` ${parts.join(" ")}` : "";
}

const styles = themed(() => StyleSheet.create({
  line: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", columnGap: 8, rowGap: 4, marginTop: 4 },
  dots: { flexDirection: "row", alignItems: "center", gap: 3, marginTop: 5 },
  dot: { width: 7, height: 7, borderRadius: 3.5 },
  ring: { borderWidth: 1.25, borderColor: colors.textMuted },
  unknown: { width: 5, height: 1.5, borderRadius: 1, marginHorizontal: 1, backgroundColor: colors.textFaint },
  text: { ...fonts.regular, fontSize: 13, lineHeight: 18, color: colors.textMuted, flexShrink: 1 },
  placeholder: { height: 18 },
  boughtWords: { color: colors.textSecondary },
  bought: { ...fonts.monoMedium, color: colors.buy },
  chip: { paddingHorizontal: 7, height: 20, borderRadius: 10, justifyContent: "center", backgroundColor: colors.surfaceRaised },
  chipText: { ...fonts.medium, fontSize: 12, lineHeight: 16, color: colors.textSecondary },
}));
