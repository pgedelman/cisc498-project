import type { ReactNode } from "react";
import { type DimensionValue, type StyleProp, StyleSheet, View, type ViewStyle } from "react-native";
import Animated, { type SharedValue, useAnimatedStyle } from "react-native-reanimated";
import { dayOf, daysBetween, shortDay } from "../../lib/dates";
import { colors, fonts, themed } from "../../theme";
import { AppText } from "../AppText";
import { restColor, spoken, useArrival, type VizCommonProps } from "./shared";

export interface DelayTrackProps extends VizCommonProps {
  /** The day the clock starts, YYYY-MM-DD: a Congress trade's `transaction_date`. */
  traded: string;
  /** The day the report was filed, YYYY-MM-DD: `filed_date`. */
  filed: string;
  /** The law's limit in days, marked on the line: 45 for Congress (`REPORTING_LIMIT_DAYS`). */
  limit: number;
  /** Today (YYYY-MM-DD), so a date in the current year is written without its year. The phone's day by default. */
  today?: string;
  /**
   * Write the dates, the days and the limit around the line. On by default.
   * Off, it is the bare line and its marks, 10pt tall, for a place where
   * the words beside it already say the dates.
   */
  labels?: boolean;
  /** The word before the first date: "Traded" by default. */
  startWord?: string;
  /** The word before the second date: "Filed" by default. */
  endWord?: string;
}

/** Diameter of the two dots, thickness of the line, and the limit's tick. */
const DOT = 8;
const LINE = 2;
const TICK = { width: 1.5, height: 10 };
/** Space between the line and the words above and below it. */
const LABEL_GAP = 5;

/**
 * How tall a track is at the phone's standard text size: with its labels (a
 * 16pt line above and below the marks) and bare. For a skeleton that keeps
 * its room: `<LeadSkeleton visual={DELAY_TRACK_HEIGHT} />`.
 */
export const DELAY_TRACK_HEIGHT = 16 + LABEL_GAP + TICK.height + LABEL_GAP + 16;
export const DELAY_TRACK_BARE_HEIGHT = TICK.height;

const isDay = (day: unknown): day is string => typeof day === "string" && /^\d{4}-\d{2}-\d{2}/.test(day);

/**
 * Whole days from the trade to its report, or null when the two dates cannot
 * both be right (a trade dated after its own report is a typing slip in the
 * filing, so no delay is drawn or claimed). The same rule as `filingDelay`.
 */
export function delayDays(traded: string | null | undefined, filed: string | null | undefined): number | null {
  if (!isDay(traded) || !isDay(filed)) return null;
  const days = daysBetween(traded, filed);
  return Number.isFinite(days) && days >= 0 ? days : null;
}

const dayCount = (days: number) => `${days} day${days === 1 ? "" : "s"}`;

/**
 * The sentence a `DelayTrack` says to a screen reader: "Traded Oct 2, filed
 * Oct 27: 25 days later, inside the 45-day limit." Null when the dates cannot
 * both be right. Exported so a hero that hides the track can say the same.
 */
export function delayTrackLabel({
  traded,
  filed,
  limit,
  today = dayOf(),
  startWord = "Traded",
  endWord = "Filed",
}: Pick<DelayTrackProps, "traded" | "filed" | "limit" | "today" | "startWord" | "endWord">): string | null {
  const days = delayDays(traded, filed);
  if (days === null) return null;
  const end = endWord.toLowerCase();
  if (days === 0) return `${startWord} and ${end} ${shortDay(traded, today)}, the same day.${limit > 0 ? ` The limit is ${dayCount(limit)}.` : ""}`;
  const head = `${startWord} ${shortDay(traded, today)}, ${end} ${shortDay(filed, today)}: ${dayCount(days)} later`;
  if (limit <= 0) return `${head}.`;
  return days > limit ? `${head}, ${dayCount(days - limit)} past the ${limit}-day limit.` : `${head}, inside the ${limit}-day limit.`;
}

interface Geometry {
  days: number;
  late: boolean;
  /** Where the report and the limit sit along the line, 0 to 1. */
  filedAt: number;
  limitAt: number | null;
  /** How much of the drawn line is inside the limit, 0 to 1: the line runs to here in ink, then on in amber. */
  inside: number;
}

function geometry(days: number, limit: number): Geometry {
  const late = limit > 0 && days > limit;
  const span = Math.max(days, limit, 1);
  return { days, late, filedAt: days / span, limitAt: limit > 0 ? limit / span : null, inside: late ? limit / days : 1 };
}

const pct = (share: number) => `${share * 100}%` as DimensionValue;

/** The animated styles of the three parts that are drawn in, while the track is arriving. */
type Follow = ReturnType<typeof useAnimatedStyle<ViewStyle>>;
type Moving = Record<"elapsed" | "over" | "dot", Follow>;

/** One drawn part of the track: a plain view, or one that follows the arrival. */
function Part({ style, follow, testID, children }: { style: StyleProp<ViewStyle>; follow?: Follow; testID: string; children?: ReactNode }) {
  return follow ? (
    <Animated.View style={[style, follow]} testID={testID}>{children}</Animated.View>
  ) : (
    <View style={style} testID={testID}>{children}</View>
  );
}

/** The line and its marks. With `moving` each drawn part follows the arrival; without, it is plain views. */
function Track({ g, moving }: { g: Geometry; moving?: Moving }) {
  const ink = g.late ? colors.warning : colors.text;
  return (
    <View style={styles.track}>
      <View style={styles.scale}>
        {/* The time the law allows (or, once past it, the whole wait), faint under everything. */}
        <View style={[styles.line, styles.rail, { backgroundColor: restColor() }]} />
        {g.days > 0 ? <Part style={[styles.line, { width: pct(Math.min(g.filedAt, g.limitAt ?? 1)) }]} follow={moving?.elapsed} testID="delay-elapsed" /> : null}
        {g.late && g.limitAt !== null ? (
          <Part style={[styles.line, styles.over, { left: pct(g.limitAt), width: pct(g.filedAt - g.limitAt) }]} follow={moving?.over} testID="delay-over" />
        ) : null}
        {g.limitAt !== null ? <View style={[styles.tick, { left: pct(g.limitAt) }]} testID="delay-limit" /> : null}
        <View style={[styles.dot, styles.start]} />
        {/* The report's dot sits on the end of a carrier as long as the wait, so it can ride the tip of the line as it is drawn. */}
        <Part style={[styles.carrier, { width: pct(g.filedAt) }]} follow={moving?.dot} testID="delay-filed">
          <View style={[styles.dot, styles.tip, { backgroundColor: ink }]} testID="delay-filed-dot" />
        </Part>
      </View>
    </View>
  );
}

function MovingTrack({ g, progress }: { g: Geometry; progress: SharedValue<number> }) {
  const inside = g.inside;
  // One line drawn left to right, the report's dot riding its tip away from the trade: in ink as far as the limit, then on in amber.
  const elapsed = useAnimatedStyle<ViewStyle>(() => ({ transform: [{ scaleX: Math.max(0.0001, Math.min(1, progress.value / inside)) }] }));
  const over = useAnimatedStyle<ViewStyle>(() => ({ transform: [{ scaleX: Math.max(0.0001, Math.min(1, (progress.value - inside) / Math.max(0.0001, 1 - inside))) }] }));
  const dot = useAnimatedStyle<ViewStyle>(() => ({ transform: [{ translateX: `${-(1 - progress.value) * 100}%` }] }));
  return <Track g={g} moving={{ elapsed, over, dot }} />;
}

/** A label that leans towards a point on the line: flush left at 0, centred at the middle, flush right at 1, never off either end. */
function Floating({ at, children }: { at: number; children: ReactNode }) {
  return (
    <View style={styles.above}>
      <View style={{ flexGrow: at }} />
      <AppText variant="micro" numberOfLines={1} style={styles.floating}>{children}</AppText>
      <View style={{ flexGrow: 1 - at }} />
    </View>
  );
}

/**
 * A trade and its report as two dots on a line, with the law's limit marked:
 * how long it took, against how long is allowed. Inside the limit the line
 * is ink and the rest of the allowed time runs on faintly to the limit's
 * tick; past it, the line carries on in amber to an amber dot, and the scale
 * stretches so a very late report still fits.
 *
 * Use it once, where one trade is the subject: the Congress hero (in the
 * lead's `visual` slot) and a Congress trade's detail. For how a member
 * files across all their trades, use `DelayStrip`.
 *
 * It draws nothing when the dates cannot both be right (a trade dated after
 * its own report): check `delayDays` before giving it a slot, so no empty
 * room is left. The line draws itself once, the report's dot riding its tip
 * away from the trade (still with Reduce Motion). Screen readers hear one
 * sentence (`delayTrackLabel`).
 */
export function DelayTrack({
  traded,
  filed,
  limit,
  today = dayOf(),
  labels = true,
  startWord = "Traded",
  endWord = "Filed",
  accessibilityLabel,
  decorative,
  animate = true,
  delay = 0,
  style,
  testID,
}: DelayTrackProps) {
  const { progress, moving } = useArrival(animate, delay);
  const days = delayDays(traded, filed);
  if (days === null) return null;
  const g = geometry(days, limit);
  const limitWords = limit > 0 ? `${limit}-day limit` : null;
  const filedWords = `${endWord} ${shortDay(filed, today)}`;
  const count = <AppText variant="micro" style={[styles.figure, g.late ? { color: colors.warning } : null]}>{dayCount(days)}</AppText>;
  return (
    <View
      style={[styles.root, style]}
      {...spoken(accessibilityLabel ?? delayTrackLabel({ traded, filed, limit, today, startWord, endWord }), decorative)}
      testID={testID}
    >
      {labels ? (
        // Above the line: whichever mark is not at its end. The report, or once it is late, the limit it passed.
        g.late ? (
          <Floating at={g.limitAt ?? 1}>{limitWords}</Floating>
        ) : (
          <Floating at={g.filedAt}>{days === 0 ? `${endWord} the same day` : <>{filedWords} · {count}</>}</Floating>
        )
      ) : null}
      {moving ? <MovingTrack g={g} progress={progress} /> : <Track g={g} />}
      {labels ? (
        <View style={styles.below}>
          <AppText variant="micro" numberOfLines={1} style={styles.end}>{`${startWord} ${shortDay(traded, today)}`}</AppText>
          <AppText variant="micro" numberOfLines={1} style={[styles.end, styles.endRight]}>
            {g.late ? <>{filedWords} · {count}</> : limitWords}
          </AppText>
        </View>
      ) : null}
    </View>
  );
}

const styles = themed(() => StyleSheet.create({
  root: { alignSelf: "stretch" },
  above: { flexDirection: "row", marginBottom: LABEL_GAP },
  floating: { flexShrink: 1 },
  // The dots' centres sit on the ends of the scale, so the track keeps half a dot of room either side.
  track: { height: TICK.height, justifyContent: "center", paddingHorizontal: DOT / 2 },
  scale: { height: TICK.height, justifyContent: "center" },
  line: { position: "absolute", left: 0, height: LINE, borderRadius: LINE / 2, backgroundColor: colors.text, transformOrigin: "left center" },
  rail: { right: 0 },
  over: { backgroundColor: colors.warning },
  tick: { position: "absolute", top: 0, width: TICK.width, height: TICK.height, marginLeft: -TICK.width / 2, borderRadius: TICK.width / 2, backgroundColor: colors.textMuted },
  dot: { position: "absolute", top: (TICK.height - DOT) / 2, width: DOT, height: DOT, borderRadius: DOT / 2 },
  start: { left: -DOT / 2, backgroundColor: colors.text },
  carrier: { position: "absolute", left: 0, top: 0, bottom: 0 },
  tip: { right: -DOT / 2 },
  // The two ends under the line; on a narrow phone at a large text size the second drops to a line of its own, still at the right.
  below: { flexDirection: "row", flexWrap: "wrap", justifyContent: "space-between", columnGap: 12, marginTop: LABEL_GAP },
  end: { flexShrink: 1 },
  endRight: { marginLeft: "auto", textAlign: "right" },
  // The days in the mono face at the line's own size, in ink (amber once past the limit).
  figure: { ...fonts.monoMedium, letterSpacing: 0.2, color: colors.text },
}));
