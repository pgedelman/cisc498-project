import { Children, createContext, type ReactNode, useContext, useState } from "react";
import { type DimensionValue, Platform, type StyleProp, StyleSheet, View, type ViewStyle } from "react-native";
import Animated, { type SharedValue, useAnimatedStyle } from "react-native-reanimated";
import { blockGap, colors, motion, spacing, themed } from "../../theme";
import { AppText } from "../AppText";
import { Skeleton } from "../ui";
import { toneColor, useArrival, type VizCommonProps, type VizTextTone } from "./shared";

export interface StatFigureProps extends VizCommonProps {
  /** The figure as the app writes it: "$305.7B", "4.8%", "Nov 13", or a plain count (35). Keep it short: it is set large. */
  value: string | number;
  /** What follows the figure on its line, set small: a unit ("days") or what it is out of ("of 35"). */
  unit?: string;
  /** What the figure is, in a few words, sentence case: "Typical wait to file", "Filed late". */
  label: string;
  /** One more quiet line under the label, only when it adds a fact the label cannot hold: "common stock". */
  note?: string;
  /**
   * The figure's colour. Ink by default. `buy` or `sell` only when the
   * figure is money moving, `warning` when it counts something late or a
   * risk. One coloured figure in a row of them, at most.
   */
  tone?: VizTextTone;
  /** The figure is still loading: a quiet bar holds its place, the label is already there. */
  loading?: boolean;
}

/** A figure's place in its row of figures, so each lands a beat after the one before it. */
const Place = createContext(0);

/** What a `StatFigure` says to a screen reader: "Filed late: 7 of 35". */
export function statFigureLabel({ label, value, unit, note }: Pick<StatFigureProps, "label" | "value" | "unit" | "note">): string {
  return `${label}: ${value}${unit ? ` ${unit}` : ""}${note ? `, ${note}` : ""}`;
}

function Landing({ progress, children }: { progress: SharedValue<number>; children: ReactNode }) {
  const land = useAnimatedStyle(() => ({ opacity: progress.value, transform: [{ translateY: 4 * (1 - progress.value) }] }));
  return <Animated.View style={land}>{children}</Animated.View>;
}

/** A figure never shrinks below this much of its size; one still too long for its column after that ends in "…". */
const SMALLEST = 0.5;

/**
 * Web only: the figure on one line, shrunk to fit its column. A phone's text
 * does this itself (`adjustsFontSizeToFit`); a browser would break the figure
 * in the middle of a number instead. The figure is laid out at its natural
 * width and scaled down as a whole, so nothing is measured twice.
 */
function ShrunkToFit({ children }: { children: ReactNode }) {
  const [room, setRoom] = useState(0);
  const [natural, setNatural] = useState(0);
  const scale = room > 0 && natural > room + 0.5 ? Math.max(SMALLEST, room / natural) : 1;
  return (
    <View onLayout={(e) => setRoom(e.nativeEvent.layout.width)}>
      <View style={styles.natural} onLayout={(e) => setNatural(e.nativeEvent.layout.width)}>
        <View style={scale < 1 ? [styles.shrunk, { transform: [{ scale }] }] : null}>{children}</View>
      </View>
    </View>
  );
}

/**
 * One headline stat: the figure in the serif over a small label, with an
 * optional unit beside the figure ("35 days", "7 of 35"). It replaces a cell
 * of a mono label-and-value grid at the top of a member, fund, insider or
 * stake page, for the two or three figures a reader should leave with.
 *
 * Lay figures out with `StatFigures`, two or three across. Everything else
 * a page knows belongs lower down, in rows, not in a fourth and fifth
 * figure. Never a score or a rating: a figure is a count, an amount or a
 * date from the records.
 *
 * The figure stays on one line: one too long for its column shrinks to fit
 * (to half its size at most), so a number is never broken in two and the
 * labels of a row stay level; give a long one ("November 2026") a row of
 * two. The label may take two lines. The figure lands once, a beat after
 * the one before it (still with Reduce Motion). Read as one element: "Filed
 * late: 7 of 35".
 */
export function StatFigure({ value, unit, label, note, tone = "ink", loading = false, accessibilityLabel, decorative, animate = true, delay = 0, style, testID }: StatFigureProps) {
  const place = useContext(Place);
  const { progress, moving } = useArrival(animate, delay + place * motion.stagger);
  const text = (
    <AppText variant="heading" numberOfLines={1} adjustsFontSizeToFit minimumFontScale={SMALLEST} style={{ color: toneColor(tone) }} testID="stat-figure-value">
      {value}
      {unit ? <AppText variant="caption" style={styles.unit}>{` ${unit}`}</AppText> : null}
    </AppText>
  );
  const figure = Platform.OS === "web" ? <ShrunkToFit>{text}</ShrunkToFit> : text;
  return (
    <View
      style={[styles.figure, style]}
      {...(decorative
        ? ({ accessibilityElementsHidden: true, importantForAccessibility: "no-hide-descendants", "aria-hidden": true } as const)
        : ({ accessible: true, accessibilityRole: "text", accessibilityLabel: accessibilityLabel ?? statFigureLabel({ label, value, unit, note }) } as const))}
      testID={testID}
    >
      {loading ? <Skeleton width={64} height={20} style={styles.loading} /> : moving ? <Landing progress={progress}>{figure}</Landing> : figure}
      <AppText variant="micro" numberOfLines={2}>{label}</AppText>
      {note ? <AppText variant="micro" numberOfLines={3}>{note}</AppText> : null}
    </View>
  );
}

export interface StatFiguresProps {
  /**
   * The figures, as direct children or an array (not wrapped in a fragment,
   * which would count as one). Null and false are left out, so a figure a
   * page cannot show leaves no hole.
   */
  children: ReactNode;
  /** Force two or three across. By default three or fewer sit on one line and four make two rows of two. */
  columns?: 2 | 3;
  /** Where the row sits: the page's gutter, the space above it. It has none of its own. */
  style?: StyleProp<ViewStyle>;
}

/**
 * A row of `StatFigure`s, two or three across, each the same width, on the
 * page with no box and no rules between them. Three or fewer sit on one
 * line; four make two rows of two; more wrap three to a row. It fills the
 * width it is given: add the page's gutter with `style`.
 */
export function StatFigures({ children, columns, style }: StatFiguresProps) {
  const figures = Children.toArray(children);
  if (figures.length === 0) return null;
  const across = columns ?? (figures.length === 4 ? 2 : Math.min(3, figures.length));
  return (
    <View style={[styles.row, style]} testID="stat-figures">
      {figures.map((figure, i) => (
        <View key={i} style={[styles.cell, { width: `${100 / across}%` as DimensionValue }]}>
          <Place.Provider value={i}>{figure}</Place.Provider>
        </View>
      ))}
    </View>
  );
}

const styles = themed(() => StyleSheet.create({
  figure: { gap: 2, minWidth: 0 },
  unit: { color: colors.textMuted },
  natural: { alignSelf: "flex-start" },
  shrunk: { transformOrigin: "left center" },
  // The bar sits where the figure's 28pt line will be, so the label under it does not move.
  loading: { marginVertical: 4 },
  row: { flexDirection: "row", flexWrap: "wrap", rowGap: blockGap },
  cell: { paddingRight: spacing.md },
}));
