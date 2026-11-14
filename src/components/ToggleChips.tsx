import { ScrollView, StyleSheet, View } from "react-native";
import { tick } from "../lib/haptics";
import { colors, fonts, radius, spacing, themed } from "../theme";
import { AppText } from "./AppText";
import { Touchable } from "./Touchable";

export interface ChipGroup<K extends string> {
  /** Which filter this group sets. */
  key: K;
  /** What a screen reader calls the group: "Direction", "Party", "Size". */
  label: string;
  options: { value: string; label: string; accessibilityLabel?: string }[];
}

/**
 * Filter chips that can be combined: one scrolling row of small groups
 * (direction, party, size). Within a group one chip is on at most; tapping
 * the chip that is on turns it off again. Nothing selected means everything.
 * They look like the app's other chips: the selected chip is ink.
 */
export function ToggleChips<K extends string>({
  groups,
  value,
  onChange,
  inset = 0,
  testID,
}: {
  groups: ChipGroup<K>[];
  value: Record<K, string | null>;
  onChange: (key: K, next: string | null) => void;
  /** Horizontal padding inside the row, so it scrolls edge to edge. */
  inset?: number;
  testID?: string;
}) {
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={[styles.row, { paddingHorizontal: inset }]} testID={testID}>
      {groups.map((group, g) => (
        <View key={group.key} style={[styles.group, g > 0 && styles.groupGap]} accessibilityRole="radiogroup" accessibilityLabel={group.label}>
          {group.options.map((option) => {
            const selected = value[group.key] === option.value;
            return (
              <Touchable
                key={option.value}
                accessibilityRole="checkbox"
                accessibilityState={{ checked: selected }}
                accessibilityLabel={option.accessibilityLabel ?? option.label}
                onPress={() => {
                  tick();
                  onChange(group.key, selected ? null : option.value);
                }}
                hitSlop={{ top: 4, bottom: 4 }}
                scale={0.95}
                style={[styles.chip, selected && styles.chipSelected]}
                testID={`chip-${group.key}-${option.value}`}
              >
                <AppText style={[styles.chipText, selected && styles.chipTextSelected]}>{option.label}</AppText>
              </Touchable>
            );
          })}
        </View>
      ))}
    </ScrollView>
  );
}

const styles = themed(() => StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center" },
  group: { flexDirection: "row", alignItems: "center", gap: spacing.sm },
  // A wider gap tells one group from the next; no rule, no label.
  groupGap: { marginLeft: spacing.lg + 2 },
  chip: { height: 36, paddingHorizontal: 15, borderRadius: radius.pill, justifyContent: "center", backgroundColor: colors.surface },
  chipSelected: { backgroundColor: colors.primary },
  chipText: { ...fonts.medium, fontSize: 13.5, color: colors.textSecondary },
  chipTextSelected: { color: colors.onPrimary },
}));
