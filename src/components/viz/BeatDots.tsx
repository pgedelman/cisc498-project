import type { ReactNode } from "react";
import { StyleSheet, View } from "react-native";
import Animated, { type SharedValue, useAnimatedStyle } from "react-native-reanimated";
import { spoken, toneColor, useArrival, type VizCommonProps, type VizTone } from "./shared";

/**
 * One quarter against its estimate: `beat`, `miss`, `inline` (within the
 * app's 1% band) or `unknown` (no estimate to compare with). The same four
 * words as `TrackRecord["marks"]` in `lib/earningsInsight`, so a record's
 * marks can be passed straight in.
 */
export type BeatMark = "beat" | "miss" | "inline" | "unknown";

export interface BeatDotsProps extends VizCommonProps {
  /** The quarters, oldest first (the newest is the last dot, at the right): `record.marks`. The newest eight are drawn. */
  marks: readonly BeatMark[];
  /** A dot's diameter in points: 8 by default, 6 in a tight line. */
  size?: number;
  /** The one colour of every mark. The muted grey of a row's small line by default: the shape says beat or miss, not a colour. */
  tone?: VizTone;
}

/** No more quarters than this are drawn; a record holds eight at most. */
const SHOWN = 8;
/** The thickness of a ring and of the dash. */
const STROKE = 1.5;

const WORD: Record<BeatMark, string> = { beat: "beat", miss: "missed", inline: "in line", unknown: "no estimate" };

/**
 * The sentence `BeatDots` says to a screen reader: "Last 4 quarters against
 * estimates: 3 beat, 1 missed. Most recent: beat." Null with no quarters.
 */
export function beatDotsLabel(marks: readonly BeatMark[]): string | null {
  const shown = marks.slice(-SHOWN);
  if (shown.length === 0) return null;
  const count = (mark: BeatMark) => shown.filter((m) => m === mark).length;
  if (shown.length === 1) return `Last quarter against estimates: ${WORD[shown[0]]}.`;
  const parts = [
    `${count("beat")} beat`,
    count("inline") ? `${count("inline")} in line` : null,
    count("miss") ? `${count("miss")} missed` : null,
    count("unknown") ? `${count("unknown")} with no estimate` : null,
  ].filter(Boolean);
  return `Last ${shown.length} quarters against estimates: ${parts.join(", ")}. Most recent: ${WORD[shown[shown.length - 1]]}.`;
}

/** One quarter's mark: full for a beat, half for in line, hollow for a miss, a dash where there was nothing to beat. */
function Mark({ mark, size, color }: { mark: BeatMark; size: number; color: string }) {
  if (mark === "unknown") {
    return (
      <View style={[styles.cell, { width: size, height: size }]} testID="beat-unknown">
        <View style={{ width: size * 0.75, height: STROKE, borderRadius: STROKE / 2, backgroundColor: color }} />
      </View>
    );
  }
  const round = { width: size, height: size, borderRadius: size / 2 };
  if (mark === "beat") return <View style={[round, { backgroundColor: color }]} testID="beat-beat" />;
  return (
    <View style={[round, styles.ring, { borderColor: color }]} testID={`beat-${mark}`}>
      {mark === "inline" ? <View style={[styles.half, { backgroundColor: color }]} /> : null}
    </View>
  );
}

function SettlingMark({ index, total, progress, children }: { index: number; total: number; progress: SharedValue<number>; children: ReactNode }) {
  // Oldest first: each mark arrives a beat after the one before it, growing a little as it lands.
  const turn = total > 1 ? (index / total) * 0.5 : 0;
  const settle = useAnimatedStyle(() => {
    const landed = Math.max(0, Math.min(1, (progress.value - turn) / 0.5));
    return { opacity: landed, transform: [{ scale: 0.4 + 0.6 * landed }] };
  });
  return <Animated.View style={settle}>{children}</Animated.View>;
}

/**
 * The last few quarters against estimates as a row of small marks, oldest
 * first: a filled dot for a beat, a hollow ring for a miss, a half-filled
 * ring for in line, a short dash where there was no estimate. Shape carries
 * the meaning, in one quiet colour, so a row keeps its single green or red
 * for money.
 *
 * Use it in an earnings row and on a company's earnings line, in place of
 * the words "Beat 3 of last 4" (which stay in the spoken label). Not for
 * anything that is not a run of quarters.
 *
 * No quarters draws nothing. The marks settle once, oldest to newest (still
 * with Reduce Motion): in a list, pass `animate={false}` to rows that mount
 * while scrolling. In a row that has its own label pass `decorative`;
 * alone, screen readers hear one sentence (`beatDotsLabel`).
 */
export function BeatDots({ marks, size = 8, tone = "muted", accessibilityLabel, decorative, animate = true, delay = 0, style, testID }: BeatDotsProps) {
  const { progress, moving } = useArrival(animate, delay);
  const shown = marks.slice(-SHOWN);
  if (shown.length === 0) return null;
  const color = toneColor(tone);
  return (
    <View style={[styles.row, { gap: size / 2, height: size }, style]} {...spoken(accessibilityLabel ?? beatDotsLabel(marks), decorative)} testID={testID}>
      {shown.map((mark, i) =>
        moving ? (
          <SettlingMark key={i} index={i} total={shown.length} progress={progress}>
            <Mark mark={mark} size={size} color={color} />
          </SettlingMark>
        ) : (
          <Mark key={i} mark={mark} size={size} color={color} />
        ),
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center" },
  cell: { alignItems: "center", justifyContent: "center" },
  ring: { borderWidth: STROKE, overflow: "hidden", justifyContent: "flex-end" },
  half: { height: "50%" },
});
