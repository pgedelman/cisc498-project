import { useEffect, useRef, useState } from "react";
import { type ScrollViewInstance, StyleSheet, useWindowDimensions, View } from "react-native";
import Animated, { useAnimatedStyle, useReducedMotion, useSharedValue, withSpring } from "react-native-reanimated";
import { quietText, secondaryText, useIncreaseContrast } from "../lib/accessibilitySettings";
import { tick } from "../lib/haptics";
import { colors, fonts, motion, radius, spacing, themed, lift, typeScale } from "../theme";
import { AppText } from "./AppText";
import { FADE_WIDTH, FadeScroll, SnapItem } from "./FadeScroll";
import { Touchable } from "./Touchable";

export interface SegmentOption<T extends string> {
  value: T;
  label: string;
  /** What a screen reader says, when the label is short for something longer. */
  accessibilityLabel?: string;
}

interface Props<T extends string> {
  options: SegmentOption<T>[];
  value: T;
  onChange: (value: T) => void;
  /**
   * "tabs": plain text tabs with a short white rule under the current one.
   * Switches what a screen shows.
   * "chips": a scrolling row of filter chips; the selected one is white.
   * "pills": chart ranges; one white pill slides to the selection.
   * "segmented": a compact two- or three-way toggle beside a section heading.
   */
  variant?: "tabs" | "chips" | "pills" | "segmented";
  /** Horizontal padding inside a chips (or tabs) row, so it scrolls edge to edge. */
  inset?: number;
  /** Colour of the sliding pill ("pills" only): the chart's direction colour. */
  tint?: string;
}

export function SegmentedControl<T extends string>({ options, value, onChange, variant = "segmented", inset = 0, tint }: Props<T>) {
  const select = (next: T) => {
    if (next === value) return;
    tick();
    onChange(next);
  };

  if (variant === "chips") {
    return (
      <FadeScroll inset={inset} contentContainerStyle={styles.chips} accessibilityRole="tablist">
        {options.map((option) => {
          const selected = option.value === value;
          return (
            <SnapItem key={option.value} id={option.value}>
              <Touchable
                accessibilityRole="tab"
                accessibilityState={{ selected }}
                accessibilityLabel={option.accessibilityLabel}
                onPress={() => select(option.value)}
                hitSlop={{ top: 4, bottom: 4 }}
                scale={0.95}
                style={[styles.chip, selected && styles.chipSelected]}
              >
                <AppText style={[styles.chipText, selected && styles.chipTextSelected]}>{option.label}</AppText>
              </Touchable>
            </SnapItem>
          );
        })}
      </FadeScroll>
    );
  }
  if (variant === "tabs") return <ScrollingTabs options={options} value={value} onSelect={select} inset={inset} />;
  return <Sliding options={options} value={value} onSelect={select} variant={variant} tint={tint} />;
}

/**
 * Where a row of tabs should rest so the selected one is whole and clear of
 * the faded edges: where it already is when the tab is in full view, else the
 * nearest tab's start that shows it (a tab at the gutter, so the tab before
 * it is gone rather than left as "ides" under the fade). The row may need a
 * little room after its last tab to rest there (`extra`). Pure.
 */
export function revealOffset(
  spot: { x: number; w: number },
  current: number,
  view: { width: number; inset: number; fade: number; room: number },
  starts: number[],
): { to: number; extra: number } {
  // The part of the row that is in full view: inside the gutter on the left, clear of the fade on the right.
  const from = current;
  const to = current + view.width - view.inset - view.fade;
  if (spot.x >= from && spot.x + spot.w <= to) return { to: current, extra: Math.max(0, current - view.room) };
  const places = [...new Set([0, ...starts.filter((s) => s > 0)])].sort((a, b) => a - b);
  if (spot.x < from) {
    const at = [...places].reverse().find((p) => p <= spot.x) ?? 0;
    return { to: at, extra: Math.max(0, at - view.room) };
  }
  // The last tab needs no room for a fade after it: nothing follows it.
  const last = Math.max(...starts) === spot.x;
  const need = spot.x + spot.w - (view.width - view.inset - (last ? 0 : view.fade));
  const at = places.find((p) => p >= need) ?? places[places.length - 1] ?? 0;
  return { to: at, extra: Math.max(0, at - view.room) };
}

/** The room between two text tabs, and how far it may close up for a row that would otherwise run off the screen. */
export const TAB_GAP = 24;
export const TAB_GAP_MIN = 14;

/** How a row of text tabs is set: the room between two of them, and whether they are a step smaller (Label for Body). */
export interface TabFit {
  gap: number;
  compact: boolean;
}

const TABS_AT_REST: TabFit = { gap: TAB_GAP, compact: false };

/**
 * How to set a row of text tabs so that every one of them is in view at
 * once. A tab hidden past the edge is a view nobody finds: the fade says
 * there is more, not what. So a row too wide for its room first closes up
 * the space between its tabs (24pt down to 14pt at the least), and if that
 * is not enough is set a step smaller, in the Label size, with what room
 * that leaves. Only a row that still does not fit (very large text) is left
 * to scroll sideways, and gets null. `widths` are the tabs' own widths at
 * the full size; `room` is the row's width between its gutters. Pure.
 */
export function fitTabs(widths: number[], room: number, smaller: number = typeScale.label.fontSize / typeScale.body.fontSize): TabFit | null {
  const n = widths.length;
  if (n < 2 || !(room > 0) || widths.some((w) => !(w > 0))) return null;
  const sum = widths.reduce((total, w) => total + w, 0);
  if (sum + TAB_GAP * (n - 1) <= room) return TABS_AT_REST;
  const gap = Math.floor((room - sum) / (n - 1));
  if (gap >= TAB_GAP_MIN) return { gap, compact: false };
  // A point is kept back for each label: a face does not scale to the exact fraction.
  const tight = Math.min(TAB_GAP, Math.floor((room - (sum * smaller + n)) / (n - 1)));
  return tight >= TAB_GAP_MIN ? { gap: tight, compact: true } : null;
}

/**
 * The fit worked out for a row, by what it is made of and the room it has:
 * the Insiders tabs are mounted again each time the view changes, and a row
 * that fitted itself a frame late on every mount would flicker.
 */
const fits = new Map<string, { fit: TabFit; widths: Record<string, number> }>();
/** For tests: forget every row's fit. */
export function resetTabFits() {
  fits.clear();
}

/**
 * Text tabs. Every tab is in view at once wherever that can be done: a row
 * too wide for the phone closes up, then is set a step smaller (`fitTabs`).
 * A row that still does not fit (very large text) scrolls sideways edge to
 * edge, fades at the edge that has more, and comes to rest with a tab at the
 * gutter; choosing a tab out of full view moves the row just enough to show
 * it whole, so no tab is ever cut off out of reach and no label is left
 * sliced at the edge.
 */
function ScrollingTabs<T extends string>({ options, value, onSelect, inset }: { options: SegmentOption<T>[]; value: T; onSelect: (value: T) => void; inset: number }) {
  const scroller = useRef<ScrollViewInstance>(null);
  const reduceMotion = useReducedMotion();
  const phone = useWindowDimensions();
  const width = useRef(0);
  const at = useRef(0);
  const spots = useRef<Record<string, { x: number; w: number }>>({});
  const [starts, setStarts] = useState<number[]>([]);
  // What the row is made of and the room it is in: the same row, mounted again, takes the fit it had.
  const made = `${options.map((o) => o.label).join("|")}|${inset}|${phone.fontScale}`;
  const known = `${made}|${Math.round(phone.width)}`;
  const [fit, setFit] = useState<TabFit>(() => fits.get(known)?.fit ?? TABS_AT_REST);
  /** Each tab's own width at the full size (measured while the row is not set smaller). */
  const full = useRef<Record<string, number>>(fits.get(known)?.widths ?? {});
  const compact = useRef(fit.compact);
  compact.current = fit.compact;
  const refit = () => {
    if (width.current === 0 || options.some((o) => !(full.current[o.value] > 0))) return;
    const next = fitTabs(options.map((o) => full.current[o.value]), width.current - inset * 2) ?? TABS_AT_REST;
    fits.set(known, { fit: next, widths: { ...full.current } });
    setFit((prev) => (prev.gap === next.gap && prev.compact === next.compact ? prev : next));
  };
  // Other words, or another text size: what was measured no longer holds. Start from the full size and measure again.
  const madeOf = useRef(made);
  useEffect(() => {
    if (madeOf.current === made) return;
    madeOf.current = made;
    const before = fits.get(known);
    full.current = before?.widths ?? {};
    setFit(before?.fit ?? TABS_AT_REST);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [made]);
  /** Room after the last tab, so the row can rest with a tab at the gutter at its end too. */
  const [extra, setExtra] = useState(0);
  /** Where the row is going, until the content is wide enough to rest there (the room after the last tab may still be on its way). */
  const pending = useRef<{ to: number; animated: boolean } | null>(null);
  const contentWidth = useRef(0);
  const go = (to: number, animated: boolean) => {
    // Not laid out yet, or the room after the last tab is still on its way: wait for the content's width.
    if (contentWidth.current === 0 || to > contentWidth.current - width.current + 0.5) {
      pending.current = { to, animated };
      return;
    }
    pending.current = null;
    scroller.current?.scrollTo({ x: to, animated: animated && !reduceMotion });
  };
  const reveal = (key: string, animated: boolean) => {
    const spot = spots.current[key];
    // Only once every tab has said where it is: a row measured in part would rest in the wrong place.
    if (!spot || width.current === 0 || Object.keys(spots.current).length < options.length) return;
    const all = Object.values(spots.current);
    const content = Math.max(...all.map((s) => s.x + s.w)) + inset * 2;
    const room = Math.max(0, content - width.current);
    const place = revealOffset(spot, at.current, { width: width.current, inset, fade: FADE_WIDTH, room }, all.map((s) => s.x));
    setExtra(place.extra);
    if (place.to === at.current) return;
    at.current = place.to;
    requestAnimationFrame(() => go(place.to, animated));
  };
  useEffect(() => {
    reveal(value, true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value]);
  return (
    <FadeScroll
      scrollRef={scroller}
      inset={inset}
      contentContainerStyle={styles.tabsContent}
      snapOffsets={starts}
      onSettle={(x) => {
        at.current = x;
      }}
      onContentWidth={(w) => {
        contentWidth.current = w;
        // The room after the last tab has been laid out: rest where the row was going.
        const next = pending.current;
        if (next) requestAnimationFrame(() => go(next.to, next.animated));
      }}
      onLayout={(e) => {
        width.current = e.nativeEvent.layout.width;
        refit();
        reveal(value, false);
      }}
    >
      <Sliding
        options={options}
        value={value}
        onSelect={onSelect}
        variant="tabs"
        gap={fit.gap}
        compact={fit.compact}
        onPlaced={(key, spot) => {
          spots.current[key] = spot;
          // A tab's own width counts only at the full size: set smaller, it says nothing about whether the row fits.
          if (!compact.current) full.current[key] = spot.w;
          const next = Object.values(spots.current).map((s) => s.x).sort((a, b) => a - b);
          setStarts((prev) => (prev.length === next.length && prev.every((p, i) => p === next[i]) ? prev : next));
          // Once every tab has said where it is, fit the row to its room and bring the selected one into view.
          if (Object.keys(spots.current).length >= options.length) {
            refit();
            reveal(value, false);
          }
        }}
      />
      {/* Room after the last tab, so the row can rest with a tab at the gutter at its end too (a spacer: its width is what the row measures). */}
      {extra ? <View style={{ width: extra }} /> : null}
    </FadeScroll>
  );
}

/** A row of labels with one indicator that slides (and resizes) to the selected label. */
function Sliding<T extends string>({
  options,
  value,
  onSelect,
  variant,
  tint,
  onPlaced,
  gap,
  compact = false,
}: {
  options: SegmentOption<T>[];
  value: T;
  onSelect: (value: T) => void;
  variant: "tabs" | "pills" | "segmented";
  tint?: string;
  /** Told where each option sits (tabs that scroll bring the selected one into view). */
  onPlaced?: (key: string, spot: { x: number; w: number }) => void;
  /** Text tabs fitted to a narrow row: the room between two of them, and a step smaller in type (`fitTabs`). */
  gap?: number;
  compact?: boolean;
}) {
  const [layouts, setLayouts] = useState<Record<string, { x: number; w: number }>>({});
  const reduceMotion = useReducedMotion();
  const x = useSharedValue(0);
  const w = useSharedValue(0);
  const placed = useRef(false);
  const target = layouts[value];
  const tx = target?.x;
  const tw = target?.w;

  useEffect(() => {
    if (tx === undefined || tw === undefined) return;
    if (!placed.current || reduceMotion) {
      placed.current = true;
      x.value = tx;
      w.value = tw;
    } else {
      x.value = withSpring(tx, motion.spring);
      w.value = withSpring(tw, motion.spring);
    }
  }, [tx, tw, reduceMotion, x, w]);

  const indicator = useAnimatedStyle(() => ({ width: w.value, opacity: w.value > 0 ? 1 : 0, transform: [{ translateX: x.value }] }));
  const look = LOOK()[variant];
  // With the phone's Increase Contrast on, the words at rest step up a tone.
  const more = useIncreaseContrast();
  const resting = more ? { color: variant === "segmented" ? secondaryText(true) : quietText(true) } : null;

  // A text tab is only as wide as its word ("Top" is 25pt): half the room to its neighbour on each side is its to touch too.
  const reach = gap !== undefined ? Math.floor(gap / 2) : 0;
  return (
    <View style={[look.row, gap !== undefined ? { gap } : null]} accessibilityRole="tablist">
      <Animated.View style={[look.indicator, tint ? { backgroundColor: tint } : null, indicator]} pointerEvents="none" />
      {options.map((option) => {
        const selected = option.value === value;
        return (
          // A word under the finger dims on the press spring, like everything pressed. It does not sink, so the row
          // never wobbles: the indicator sliding to it is the answer. The current one has nothing to say.
          <Touchable
            key={option.value}
            accessibilityRole="tab"
            accessibilityState={{ selected }}
            accessibilityLabel={option.accessibilityLabel}
            onPress={() => onSelect(option.value)}
            hitSlop={{ top: 8, bottom: 8, left: reach, right: reach }}
            scale={1}
            dim={selected ? 0 : SEGMENT_DIM}
            onLayout={(e) => {
              const { x: lx, width } = e.nativeEvent.layout;
              onPlaced?.(option.value, { x: lx, w: width });
              setLayouts((prev) => (prev[option.value]?.x === lx && prev[option.value]?.w === width ? prev : { ...prev, [option.value]: { x: lx, w: width } }));
            }}
            style={look.item}
          >
            <AppText numberOfLines={1} style={[look.text, compact ? styles.tabTextCompact : null, resting, selected ? look.textSelected : null]}>
              {option.label}
            </AppText>
          </Touchable>
        );
      })}
    </View>
  );
}

/** How much a word in a row of tabs, ranges or segments dims under the finger. */
const SEGMENT_DIM = 0.4;

const PILL_H = 32;
const SEGMENT_H = 30;

const styles = themed(() => StyleSheet.create({
  chips: { flexDirection: "row", gap: spacing.sm, alignItems: "center" },
  chip: { height: 36, paddingHorizontal: 15, borderRadius: radius.pill, justifyContent: "center", backgroundColor: colors.surface },
  chipSelected: { backgroundColor: colors.primary },
  chipText: { ...typeScale.labelStrong, color: colors.textSecondary },
  chipTextSelected: { color: colors.onPrimary },

  tabsRow: { flexDirection: "row", gap: TAB_GAP, alignItems: "flex-start" },
  tabsContent: { flexDirection: "row" },
  tabsIndicator: { position: "absolute", left: 0, bottom: 0, height: 2, borderRadius: 1, backgroundColor: colors.accent },
  tab: { height: 34, justifyContent: "flex-start" },
  tabText: { ...fonts.medium, fontSize: typeScale.body.fontSize, lineHeight: typeScale.body.lineHeight, color: colors.textMuted },
  // A row too wide for a small phone is set a step smaller, on the line the larger words stood on (`fitTabs`).
  tabTextCompact: { fontSize: typeScale.label.fontSize, lineHeight: typeScale.body.lineHeight },
  tabTextSelected: { color: colors.text },

  pillsRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  pillsIndicator: { position: "absolute", left: 0, top: 2, height: PILL_H - 4, borderRadius: PILL_H / 2, backgroundColor: colors.primary },
  pill: { minWidth: 52, height: PILL_H, paddingHorizontal: 12, alignItems: "center", justifyContent: "center" },
  pillText: { ...fonts.monoMedium, fontSize: typeScale.small.fontSize, letterSpacing: 0.7, color: colors.textMuted },
  pillTextSelected: { color: colors.onPrimary },

  // One control family: the track and its thumb are pills, like chips and the range pill.
  track: { flexDirection: "row", alignSelf: "flex-start", backgroundColor: colors.surfaceRaised, borderRadius: radius.pill, padding: 2 },
  thumb: { position: "absolute", left: 0, top: 2, height: SEGMENT_H, borderRadius: radius.pill, ...lift("card"), backgroundColor: colors.neutralFill },
  segment: { height: SEGMENT_H, paddingHorizontal: 14, alignItems: "center", justifyContent: "center" },
  segmentText: { ...typeScale.labelStrong, color: colors.textSecondary },
  segmentTextSelected: { color: colors.text },
}));

const LOOK = () => ({
  tabs: { row: styles.tabsRow, indicator: styles.tabsIndicator, item: styles.tab, text: styles.tabText, textSelected: styles.tabTextSelected },
  pills: { row: styles.pillsRow, indicator: styles.pillsIndicator, item: styles.pill, text: styles.pillText, textSelected: styles.pillTextSelected },
  segmented: { row: styles.track, indicator: styles.thumb, item: styles.segment, text: styles.segmentText, textSelected: styles.segmentTextSelected },
}) as const;
