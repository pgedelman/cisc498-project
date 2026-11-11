import * as Haptics from "expo-haptics";
import { Platform, Pressable, ScrollView, StyleSheet, View } from "react-native";
import { colors, fonts, spacing } from "../theme";
import { AppText } from "./AppText";

export interface SegmentOption<T extends string> {
  value: T;
  label: string;
}

const tick = () => {
  if (Platform.OS !== "web") Haptics.selectionAsync().catch(() => {});
};

/**
 * "tabs": text tabs with a white underline (feed filters, sections).
 * "pills": the iOS segmented control: a quiet track with a raised thumb under
 * the selected segment. `fill` stretches it to the full width with equal segments.
 */
export function SegmentedControl<T extends string>({
  options,
  value,
  onChange,
  scrollable = false,
  variant = "pills",
  inset = 0,
  fill = false,
}: {
  options: SegmentOption<T>[];
  value: T;
  onChange: (value: T) => void;
  scrollable?: boolean;
  variant?: "tabs" | "pills";
  /** Horizontal padding inside a scrollable row, so it scrolls edge to edge. */
  inset?: number;
  fill?: boolean;
}) {
  const tabs = variant === "tabs";
  const select = (next: T) => {
    if (next === value) return;
    tick();
    onChange(next);
  };
  const items = options.map((option) => {
    const selected = option.value === value;
    return (
      <Pressable
        key={option.value}
        accessibilityRole="tab"
        accessibilityState={{ selected }}
        onPress={() => select(option.value)}
        hitSlop={tabs ? 6 : { top: 6, bottom: 6 }}
        style={tabs ? styles.tab : [styles.segment, fill && styles.segmentFill, selected && styles.segmentSelected]}
      >
        <AppText
          numberOfLines={1}
          style={[
            tabs ? styles.tabText : styles.segmentText,
            selected ? (tabs ? styles.tabTextSelected : styles.segmentTextSelected) : null,
          ]}
        >
          {option.label}
        </AppText>
        {tabs ? <View style={[styles.underline, selected && styles.underlineSelected]} /> : null}
      </Pressable>
    );
  });

  if (tabs) {
    if (scrollable) {
      return (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={[styles.row, styles.tabsRow, { paddingHorizontal: inset }]}
        >
          {items}
        </ScrollView>
      );
    }
    return <View style={[styles.row, styles.tabsRow, { paddingHorizontal: inset }]}>{items}</View>;
  }
  return (
    <View style={[styles.track, fill ? styles.trackFill : styles.trackHug, { marginHorizontal: inset }]} accessibilityRole="tablist">
      {items}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", gap: spacing.xs, alignItems: "center" },
  tabsRow: { gap: spacing.xl },
  tab: { paddingTop: 6, gap: 8, minHeight: 40 },
  tabText: { ...fonts.semibold, fontSize: 16, color: colors.textMuted, letterSpacing: -0.2 },
  tabTextSelected: { color: colors.text },
  underline: { height: 2, borderRadius: 1, backgroundColor: "transparent" },
  underlineSelected: { backgroundColor: colors.primary },
  track: { flexDirection: "row", backgroundColor: colors.surface, borderRadius: 11, padding: 3, gap: 2 },
  trackHug: { alignSelf: "flex-start" },
  trackFill: { alignSelf: "stretch" },
  segment: { paddingHorizontal: 16, minHeight: 32, alignItems: "center", justifyContent: "center", borderRadius: 8 },
  segmentFill: { flex: 1, paddingHorizontal: 4 },
  segmentSelected: { backgroundColor: colors.surfaceRaised },
  segmentText: { ...fonts.medium, fontSize: 14, color: colors.textMuted, letterSpacing: -0.1 },
  segmentTextSelected: { ...fonts.semibold, color: colors.text },
});
