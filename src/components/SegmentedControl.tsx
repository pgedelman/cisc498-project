import { Pressable, ScrollView, StyleSheet, View } from "react-native";
import { colors, fonts, radius, spacing } from "../theme";
import { AppText } from "./AppText";

export interface SegmentOption<T extends string> {
  value: T;
  label: string;
}

/**
 * "tabs": text tabs with a white underline (feed filters, sections).
 * "pills": compact chips (chart ranges and toggles).
 * "segmented": the iOS segmented control, a sunken track with a raised thumb,
 * for a two- or three-way switch of what a section shows.
 */
export function SegmentedControl<T extends string>({
  options,
  value,
  onChange,
  scrollable = false,
  variant = "pills",
  inset = 0,
}: {
  options: SegmentOption<T>[];
  value: T;
  onChange: (value: T) => void;
  scrollable?: boolean;
  variant?: "tabs" | "pills" | "segmented";
  /** Horizontal padding inside a scrollable row, so it scrolls edge to edge. */
  inset?: number;
}) {
  const tabs = variant === "tabs";
  if (variant === "segmented") {
    return (
      <View style={styles.track} accessibilityRole="tablist">
        {options.map((option) => {
          const selected = option.value === value;
          return (
            <Pressable
              key={option.value}
              accessibilityRole="tab"
              accessibilityState={{ selected }}
              onPress={() => onChange(option.value)}
              hitSlop={{ top: 8, bottom: 8 }}
              style={[styles.segment, selected && styles.segmentSelected]}
            >
              <AppText style={[styles.segmentText, selected && styles.segmentTextSelected]} numberOfLines={1}>
                {option.label}
              </AppText>
            </Pressable>
          );
        })}
      </View>
    );
  }
  const items = options.map((option) => {
    const selected = option.value === value;
    return (
      <Pressable
        key={option.value}
        accessibilityRole="tab"
        accessibilityState={{ selected }}
        onPress={() => onChange(option.value)}
        hitSlop={6}
        style={tabs ? styles.tab : [styles.pill, selected && styles.pillSelected]}
      >
        <AppText
          style={[
            tabs ? styles.tabText : styles.pillText,
            selected ? (tabs ? styles.tabTextSelected : styles.pillTextSelected) : null,
          ]}
        >
          {option.label}
        </AppText>
        {tabs ? <View style={[styles.underline, selected && styles.underlineSelected]} /> : null}
      </Pressable>
    );
  });

  if (scrollable) {
    return (
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={[styles.row, tabs && styles.tabsRow, { paddingHorizontal: inset }]}
      >
        {items}
      </ScrollView>
    );
  }
  return <View style={[styles.row, tabs && styles.tabsRow, { paddingHorizontal: inset }]}>{items}</View>;
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", gap: spacing.xs, alignItems: "center" },
  tabsRow: { gap: spacing.xl },
  tab: { paddingTop: 6, gap: 8, minHeight: 40 },
  tabText: { ...fonts.semibold, fontSize: 15, color: colors.textMuted },
  tabTextSelected: { color: colors.text },
  underline: { height: 2, borderRadius: 1, backgroundColor: "transparent" },
  underlineSelected: { backgroundColor: colors.primary },
  pill: { paddingHorizontal: 14, minHeight: 34, justifyContent: "center", borderRadius: radius.pill },
  pillSelected: { backgroundColor: colors.primary },
  pillText: { ...fonts.semibold, fontSize: 13.5, color: colors.textMuted },
  pillTextSelected: { color: colors.onPrimary },
  track: {
    flexDirection: "row",
    alignSelf: "flex-start",
    backgroundColor: colors.surface,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: colors.border,
    padding: 2,
  },
  segment: { height: 30, paddingHorizontal: 12, borderRadius: 8, alignItems: "center", justifyContent: "center" },
  segmentSelected: { backgroundColor: colors.neutralFill },
  segmentText: { ...fonts.semibold, fontSize: 13, color: colors.textSecondary },
  segmentTextSelected: { color: colors.text },
});
