import { useEffect, useRef, useState } from "react";
import { Pressable, ScrollView, StyleSheet, View } from "react-native";
import Animated, { useAnimatedStyle, useReducedMotion, useSharedValue, withSpring } from "react-native-reanimated";
import { tick } from "../lib/haptics";
import { colors, fonts, motion, radius, spacing, themed } from "../theme";
import { AppText } from "./AppText";
import { Touchable } from "./Touchable";

export interface SegmentOption<T extends string> {
  value: T;
  label: string;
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
  /** Horizontal padding inside a chips row, so it scrolls edge to edge. */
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
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={[styles.chips, { paddingHorizontal: inset }]}
        accessibilityRole="tablist"
      >
        {options.map((option) => {
          const selected = option.value === value;
          return (
            <Touchable
              key={option.value}
              accessibilityRole="tab"
              accessibilityState={{ selected }}
              onPress={() => select(option.value)}
              hitSlop={{ top: 4, bottom: 4 }}
              scale={0.95}
              style={[styles.chip, selected && styles.chipSelected]}
            >
              <AppText style={[styles.chipText, selected && styles.chipTextSelected]}>{option.label}</AppText>
            </Touchable>
          );
        })}
      </ScrollView>
    );
  }
  return <Sliding options={options} value={value} onSelect={select} variant={variant} tint={tint} />;
}

/** A row of labels with one indicator that slides (and resizes) to the selected label. */
function Sliding<T extends string>({
  options,
  value,
  onSelect,
  variant,
  tint,
}: {
  options: SegmentOption<T>[];
  value: T;
  onSelect: (value: T) => void;
  variant: "tabs" | "pills" | "segmented";
  tint?: string;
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

  return (
    <View style={look.row} accessibilityRole="tablist">
      <Animated.View style={[look.indicator, tint ? { backgroundColor: tint } : null, indicator]} pointerEvents="none" />
      {options.map((option) => {
        const selected = option.value === value;
        return (
          <Pressable
            key={option.value}
            accessibilityRole="tab"
            accessibilityState={{ selected }}
            onPress={() => onSelect(option.value)}
            hitSlop={{ top: 8, bottom: 8 }}
            onLayout={(e) => {
              const { x: lx, width } = e.nativeEvent.layout;
              setLayouts((prev) => (prev[option.value]?.x === lx && prev[option.value]?.w === width ? prev : { ...prev, [option.value]: { x: lx, w: width } }));
            }}
            style={look.item}
          >
            <AppText numberOfLines={1} style={[look.text, selected ? look.textSelected : null]}>
              {option.label}
            </AppText>
          </Pressable>
        );
      })}
    </View>
  );
}

const PILL_H = 32;
const SEGMENT_H = 30;

const styles = themed(() => StyleSheet.create({
  chips: { flexDirection: "row", gap: spacing.sm, alignItems: "center" },
  chip: { height: 36, paddingHorizontal: 15, borderRadius: radius.pill, justifyContent: "center", backgroundColor: colors.surface },
  chipSelected: { backgroundColor: colors.primary },
  chipText: { ...fonts.medium, fontSize: 13.5, color: colors.textSecondary },
  chipTextSelected: { color: colors.onPrimary },

  tabsRow: { flexDirection: "row", gap: 24, alignItems: "flex-start" },
  tabsIndicator: { position: "absolute", left: 0, bottom: 0, height: 2, borderRadius: 1, backgroundColor: colors.accent },
  tab: { height: 34, justifyContent: "flex-start" },
  tabText: { ...fonts.medium, fontSize: 15, lineHeight: 22, color: colors.textMuted },
  tabTextSelected: { color: colors.text },

  pillsRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  pillsIndicator: { position: "absolute", left: 0, top: 2, height: PILL_H - 4, borderRadius: PILL_H / 2, backgroundColor: colors.primary },
  pill: { minWidth: 52, height: PILL_H, paddingHorizontal: 12, alignItems: "center", justifyContent: "center" },
  pillText: { ...fonts.monoMedium, fontSize: 12, letterSpacing: 0.7, color: colors.textMuted },
  pillTextSelected: { color: colors.onPrimary },

  track: { flexDirection: "row", alignSelf: "flex-start", backgroundColor: colors.surfaceRaised, borderRadius: 10, padding: 2 },
  thumb: { position: "absolute", left: 0, top: 2, height: SEGMENT_H, borderRadius: 8, backgroundColor: colors.borderStrong },
  segment: { height: SEGMENT_H, paddingHorizontal: 12, alignItems: "center", justifyContent: "center" },
  segmentText: { ...fonts.medium, fontSize: 13, color: colors.textSecondary },
  segmentTextSelected: { color: colors.text },
}));

const LOOK = () => ({
  tabs: { row: styles.tabsRow, indicator: styles.tabsIndicator, item: styles.tab, text: styles.tabText, textSelected: styles.tabTextSelected },
  pills: { row: styles.pillsRow, indicator: styles.pillsIndicator, item: styles.pill, text: styles.pillText, textSelected: styles.pillTextSelected },
  segmented: { row: styles.track, indicator: styles.thumb, item: styles.segment, text: styles.segmentText, textSelected: styles.segmentTextSelected },
}) as const;
