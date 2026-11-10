import { useEffect, useRef, useState } from "react";
import { Pressable, ScrollView, StyleSheet, View } from "react-native";
import Animated, { useAnimatedStyle, useReducedMotion, useSharedValue, withSpring } from "react-native-reanimated";
import { tick } from "../lib/haptics";
import { colors, fonts, motion, radius, spacing } from "../theme";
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
   * "segmented": the iOS segmented control, a sunken track whose raised thumb
   * slides to the choice. Switches what a screen or section shows.
   * "pills": the same sliding thumb as a white pill with no track (chart ranges).
   * "chips": a scrolling row of filter chips; the selected one is white.
   */
  variant?: "segmented" | "pills" | "chips";
  /** Fill the available width (segments share it equally). */
  stretch?: boolean;
  /** Horizontal padding inside a chips row, so it scrolls edge to edge. */
  inset?: number;
}

export function SegmentedControl<T extends string>({ options, value, onChange, variant = "segmented", stretch = false, inset = 0 }: Props<T>) {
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
  return <Sliding options={options} value={value} onSelect={select} pills={variant === "pills"} stretch={stretch} />;
}

/** A row of segments with one thumb that slides (and resizes) to the selected segment. */
function Sliding<T extends string>({
  options,
  value,
  onSelect,
  pills,
  stretch,
}: {
  options: SegmentOption<T>[];
  value: T;
  onSelect: (value: T) => void;
  pills: boolean;
  stretch: boolean;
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

  const thumb = useAnimatedStyle(() => ({ width: w.value, opacity: w.value > 0 ? 1 : 0, transform: [{ translateX: x.value }] }));

  return (
    <View style={[pills ? styles.pillsRow : styles.track, stretch && styles.stretch]} accessibilityRole="tablist">
      <Animated.View style={[pills ? styles.pillThumb : styles.thumb, thumb]} pointerEvents="none" />
      {options.map((option) => {
        const selected = option.value === value;
        return (
          <Pressable
            key={option.value}
            accessibilityRole="tab"
            accessibilityState={{ selected }}
            onPress={() => onSelect(option.value)}
            hitSlop={{ top: 6, bottom: 6 }}
            onLayout={(e) => {
              const { x: lx, width } = e.nativeEvent.layout;
              setLayouts((prev) => (prev[option.value]?.x === lx && prev[option.value]?.w === width ? prev : { ...prev, [option.value]: { x: lx, w: width } }));
            }}
            style={[pills ? styles.pill : styles.segment, stretch && !pills && styles.flex]}
          >
            <AppText
              numberOfLines={1}
              style={[
                pills ? styles.pillText : styles.segmentText,
                selected ? (pills ? styles.pillTextSelected : styles.segmentTextSelected) : null,
              ]}
            >
              {option.label}
            </AppText>
          </Pressable>
        );
      })}
    </View>
  );
}

const SEGMENT_H = 34;

const styles = StyleSheet.create({
  flex: { flex: 1 },
  stretch: { alignSelf: "stretch" },
  chips: { flexDirection: "row", gap: spacing.sm, alignItems: "center" },
  chip: { height: 36, paddingHorizontal: 14, borderRadius: radius.pill, justifyContent: "center", backgroundColor: colors.surface },
  chipSelected: { backgroundColor: colors.primary },
  chipText: { ...fonts.semibold, fontSize: 14, color: colors.textSecondary },
  chipTextSelected: { color: colors.onPrimary },
  track: { flexDirection: "row", alignSelf: "flex-start", backgroundColor: colors.surface, borderRadius: 12, padding: 3 },
  thumb: { position: "absolute", left: 0, top: 3, height: SEGMENT_H, borderRadius: 9, backgroundColor: colors.neutralFill },
  segment: { height: SEGMENT_H, paddingHorizontal: 14, alignItems: "center", justifyContent: "center" },
  segmentText: { ...fonts.semibold, fontSize: 13.5, color: colors.textSecondary },
  segmentTextSelected: { color: colors.text },
  pillsRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  pillThumb: { position: "absolute", left: 0, top: 0, height: SEGMENT_H, borderRadius: SEGMENT_H / 2, backgroundColor: colors.primary },
  pill: { minWidth: 54, height: SEGMENT_H, paddingHorizontal: 12, alignItems: "center", justifyContent: "center" },
  pillText: { ...fonts.semibold, fontSize: 13.5, color: colors.textMuted },
  pillTextSelected: { color: colors.onPrimary },
});
