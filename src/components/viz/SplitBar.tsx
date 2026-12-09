import { StyleSheet, View, type ViewStyle } from "react-native";
import Animated, { type SharedValue, useAnimatedStyle } from "react-native-reanimated";
import { colors, fonts, themed } from "../../theme";
import { AppText } from "../AppText";
import { restColor, spoken, toneColor, useArrival, type VizCommonProps, type VizTone } from "./shared";

/** One part of the whole a `SplitBar` draws. */
export interface SplitPart {
  /**
   * How much of the whole this part is: dollars, a count, anything that adds
   * up with the other parts. Zero, a negative or a missing number draws nothing.
   */
  value: number | null | undefined;
  /**
   * What the part is, in a word or two, as it is read out and (with `labels`)
   * written under the bar: "bought", "sold", "beat", "missed", "hold".
   */
  name: string;
  /**
   * Its colour, by meaning: `buy` and `sell` for money in and out (and for a
   * beat and a miss); `ink`, `muted`, `faint` for parts that are not money
   * (analysts' buy, hold and sell are never green or red).
   */
  tone: VizTone;
  /**
   * The part's figure as the app writes it: "$2.1M", or a plain count (17).
   * Shown before the name in a label and read out with it. Without it the
   * spoken sentence gives the part's share ("bought 2%").
   */
  figure?: string | number;
}

export interface SplitBarProps extends VizCommonProps {
  /**
   * The parts, in the order they are drawn from the left. Two or three
   * (four at most). By the app's convention money in comes first: bought
   * before sold, beat before missed, up before down.
   */
  parts: readonly SplitPart[];
  /** The bar's thickness in points: 4 beside a sentence (the default), 6 where it leads a block. */
  height?: number;
  /**
   * Write each part's figure and name under the bar ("$2.1M bought" at the
   * left, "$118.5M sold" at the right; with three or more parts each gets a
   * dot of its colour). Off by default: beside a sentence that already gives
   * the numbers, the bar alone is the picture.
   */
  labels?: boolean;
}

/** Space of the page's colour between two parts: the gap does the separating, never a stroke. */
const GAP = 2;

const amount = (value: number | null | undefined) => (typeof value === "number" && Number.isFinite(value) && value > 0 ? value : 0);

/** A part's figure as words, or null when it has none (a count of 0 is a figure). */
const figureOf = (part: SplitPart) => (part.figure === undefined || part.figure === "" ? null : String(part.figure));

/** A part's share of the whole in words: "98%", "under 1%", "0%". */
function shareWords(value: number, total: number): string {
  if (total <= 0 || value <= 0) return "0%";
  const pct = (value / total) * 100;
  return pct < 1 ? "under 1%" : `${Math.round(pct)}%`;
}

/**
 * The sentence a `SplitBar` says to a screen reader: "$2.1M bought, $118.5M
 * sold." (or, without figures, "bought 2%, sold 98%."). Exported so a hero or
 * a row that hides the bar can fold the same words into its own label.
 */
export function splitBarLabel(parts: readonly SplitPart[]): string {
  const total = parts.reduce((sum, p) => sum + amount(p.value), 0);
  return `${parts.map((p) => (figureOf(p) !== null ? `${figureOf(p)} ${p.name}` : `${p.name} ${shareWords(amount(p.value), total)}`)).join(", ")}.`;
}

interface Drawn {
  key: string;
  share: number;
  color: string;
}

/** The shape of part `i` of `n`: the bar's own ends are round, the cuts between parts are square. */
function partShape(i: number, n: number, height: number, d: Drawn): ViewStyle {
  const end = height / 2;
  const cut = Math.min(1, end);
  return {
    flexGrow: d.share,
    flexShrink: 1,
    flexBasis: 0,
    // Never thinner than it is tall: the smallest part is still a mark you can see.
    minWidth: height,
    height,
    backgroundColor: d.color,
    borderTopLeftRadius: i === 0 ? end : cut,
    borderBottomLeftRadius: i === 0 ? end : cut,
    borderTopRightRadius: i === n - 1 ? end : cut,
    borderBottomRightRadius: i === n - 1 ? end : cut,
    // Each part grows from the bar's edge towards the cut, so the two sides meet where the whole splits.
    transformOrigin: i === 0 ? "left center" : i === n - 1 ? "right center" : "center",
  };
}

function GrowingPart({ shape, progress }: { shape: ViewStyle; progress: SharedValue<number> }) {
  const grow = useAnimatedStyle(() => ({ transform: [{ scaleX: Math.max(0.0001, progress.value) }] }));
  return <Animated.View style={[shape, grow]} testID="split-part" />;
}

/**
 * Two or three parts of one whole as a single thin bar: bought against sold,
 * beat against missed, buy, hold and sell. The first part starts at the left;
 * parts are told apart by a 2pt gap, by their order and by their words, so
 * green and red are never the only cue. A part worth nothing is not drawn;
 * when every part is nothing the bar is a faint empty track that keeps its
 * room.
 *
 * Use it under (or beside) the one sentence that says the same thing in
 * words: it is the picture of that sentence, not a second thing to read.
 * Not for comparing rows of a list with each other: that is `MagnitudeBar`.
 *
 * The parts grow in once from the bar's two ends and meet at the split
 * (still with Reduce Motion). Screen readers hear the parts as one sentence
 * (`splitBarLabel`).
 */
export function SplitBar({ parts, height = 4, labels = false, accessibilityLabel, decorative, animate = true, delay = 0, style, testID }: SplitBarProps) {
  const { progress, moving } = useArrival(animate, delay);
  const total = parts.reduce((sum, p) => sum + amount(p.value), 0);
  const drawn: Drawn[] = parts
    .map((p, i) => ({ key: `${i}-${p.name}`, share: total > 0 ? amount(p.value) / total : 0, color: toneColor(p.tone) }))
    .filter((d) => d.share > 0);
  const swatches = parts.length > 2;
  return (
    <View style={[styles.root, style]} {...spoken(accessibilityLabel ?? splitBarLabel(parts), decorative)} testID={testID}>
      <View style={[styles.bar, { height }]}>
        {drawn.length === 0 ? (
          <View style={[styles.empty, { height, borderRadius: height / 2, backgroundColor: restColor() }]} testID="split-empty" />
        ) : (
          drawn.map((d, i) => {
            const shape = partShape(i, drawn.length, height, d);
            return moving ? <GrowingPart key={d.key} shape={shape} progress={progress} /> : <View key={d.key} style={shape} testID="split-part" />;
          })
        )}
      </View>
      {labels ? (
        <View style={styles.labels}>
          {parts.map((p, i) => (
            <View key={`${i}-${p.name}`} style={[styles.label, i > 0 ? styles.labelNext : null]}>
              {swatches ? <View style={[styles.swatch, { backgroundColor: toneColor(p.tone) }]} /> : null}
              <AppText variant="micro" numberOfLines={1} style={styles.labelText}>
                {figureOf(p) !== null ? <AppText variant="micro" style={styles.figure}>{figureOf(p)}</AppText> : null}
                {figureOf(p) !== null ? ` ${p.name}` : p.name}
              </AppText>
            </View>
          ))}
        </View>
      ) : null}
    </View>
  );
}

const styles = themed(() => StyleSheet.create({
  root: { alignSelf: "stretch" },
  bar: { flexDirection: "row", alignItems: "center", gap: GAP },
  empty: { flex: 1 },
  // The first label sits under the bar's left end and the last under its right, any others spaced between them.
  // Labels too long to share a line (a small phone, a large text size) each take their own rather than be cut.
  labels: { flexDirection: "row", flexWrap: "wrap", columnGap: 12, rowGap: 2, marginTop: 6 },
  label: { flexDirection: "row", alignItems: "center", gap: 5, maxWidth: "100%" },
  // The free space goes in front of every label but the first: spaced apart on one line, at the right when alone on its own.
  labelNext: { marginLeft: "auto" },
  labelText: { flexShrink: 1 },
  // The figure in the mono face at the line's own size, a step stronger than its word.
  figure: { ...fonts.mono, letterSpacing: 0.2, color: colors.textSecondary },
  swatch: { width: 6, height: 6, borderRadius: 3 },
}));
