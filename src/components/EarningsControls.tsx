import { useState } from "react";
import { StyleSheet, View } from "react-native";
import { tick } from "../lib/haptics";
import { colors, gutter, radius, spacing, themed, typeScale } from "../theme";
import { AppText } from "./AppText";
import { FadeScroll, SnapItem } from "./FadeScroll";
import { Touchable } from "./Touchable";

export interface CountOption<T> {
  value: T;
  label: string;
  /** Shown after the label in a quieter weight ("Today 10"); left out when null. */
  count?: number | null;
  /** What a screen reader hears ("Today, 10 reports"). */
  accessibilityLabel: string;
  testID?: string;
}

/**
 * Which day the list shows: one joined track of days, "Week" first, each with
 * how many companies report (or reported) then. Picking one is the only way
 * to change the day; one is always picked.
 */
export function EarningsDayPicker<T>({
  options,
  value,
  onChange,
}: {
  options: CountOption<T>[];
  value: T;
  onChange: (value: T) => void;
}) {
  // Where each day starts inside the joined track: the row comes to rest with a day at the gutter.
  const [starts, setStarts] = useState<Record<string, number>>({});
  return (
    <FadeScroll inset={gutter} snapOffsets={Object.values(starts)} testID="earnings-days">
      <Track options={options} value={value} onChange={onChange} onStart={(key, at) => setStarts((prev) => (prev[key] === at ? prev : { ...prev, [key]: at }))} />
    </FadeScroll>
  );
}

/** One joined track of choices, one always picked (a view, a day). */
function Track<T>({ options, value, onChange, onStart, testID }: { options: CountOption<T>[]; value: T; onChange: (value: T) => void; onStart?: (key: string, x: number) => void; testID?: string }) {
  return (
    <View style={styles.track} accessibilityRole="tablist" testID={testID}>
      {options.map((o) => {
        const selected = o.value === value;
        const key = String(o.value);
        return (
          <Touchable
            key={key}
            onLayout={onStart ? (e) => onStart(key, e.nativeEvent.layout.x) : undefined}
            onPress={() => {
              if (selected) return;
              tick();
              onChange(o.value);
            }}
            scale={0.96}
            hitSlop={{ top: 4, bottom: 4 }}
            style={[styles.day, selected && styles.selected]}
            accessibilityRole="tab"
            accessibilityState={{ selected }}
            accessibilityLabel={o.accessibilityLabel}
            testID={o.testID}
          >
            <AppText style={[styles.label, o.count === 0 && styles.labelEmpty, selected && styles.labelSelected]} numberOfLines={1}>{o.label}</AppText>
            {o.count !== undefined && o.count !== null ? (
              <AppText style={[styles.count, selected && styles.countSelected]} tabular numberOfLines={1}>{o.count}</AppText>
            ) : null}
          </Touchable>
        );
      })}
    </View>
  );
}

/** One filter chip with its live count; tapping the chip that is on turns it off. */
function FilterChip<T>({ option, selected, onPress }: { option: CountOption<T>; selected: boolean; onPress: () => void }) {
  return (
    <Touchable
      onPress={() => {
        tick();
        onPress();
      }}
      scale={0.95}
      hitSlop={{ top: 4, bottom: 4 }}
      style={[styles.chip, selected && styles.chipSelected]}
      accessibilityRole="button"
      accessibilityState={{ selected }}
      accessibilityLabel={option.accessibilityLabel}
      accessibilityHint={selected ? "Shows every company again" : undefined}
      testID={option.testID}
    >
      <AppText style={[styles.label, selected && styles.labelSelected]} numberOfLines={1}>{option.label}</AppText>
      {option.count !== undefined && option.count !== null ? (
        <AppText style={[styles.count, selected && styles.countSelected]} tabular numberOfLines={1}>{option.count}</AppText>
      ) : null}
    </Touchable>
  );
}

/**
 * Every Earnings control in one row that scrolls sideways: which week (This
 * week or Just reported), which day of it, then what to keep ("Insiders
 * bought 5", "Big movers 3", "My watchlist 2"). Nothing is dropped from the
 * three rows it replaces: "All" is the chip that is on, tapped again.
 */
export function EarningsControlRow<V, D, F>({
  views,
  view,
  onView,
  days,
  day,
  onDay,
  filters,
  filter,
  onFilter,
  none,
}: {
  views: CountOption<V>[];
  view: V;
  onView: (value: V) => void;
  days: CountOption<D>[];
  day: D;
  onDay: (value: D) => void;
  /** The filter chips; the one whose value is `none` ("All") is not drawn. */
  filters: CountOption<F>[];
  filter: F;
  onFilter: (value: F) => void;
  none: F;
}) {
  const chips = filters.filter((o) => o.value !== none);
  return (
    <FadeScroll inset={gutter} contentContainerStyle={styles.row} testID="earnings-controls">
      <SnapItem id="views">
        <Track options={views} value={view} onChange={onView} testID="earnings-views" />
      </SnapItem>
      {days.length ? (
        <SnapItem id="days" style={styles.group}>
          <Track options={days} value={day} onChange={onDay} testID="earnings-days" />
        </SnapItem>
      ) : null}
      {chips.map((o, i) => (
        <SnapItem key={String(o.value)} id={String(o.value)} style={i === 0 ? styles.group : null}>
          <FilterChip option={o} selected={o.value === filter} onPress={() => onFilter(o.value === filter ? none : o.value)} />
        </SnapItem>
      ))}
    </FadeScroll>
  );
}

/**
 * What the list keeps: separate outlined chips in plain words, each with its
 * live count ("Insiders bought 5"). Tapping the chip that is on turns it off
 * (back to All).
 */
export function EarningsFilterChips<T>({
  options,
  value,
  onChange,
  none,
}: {
  options: CountOption<T>[];
  value: T;
  onChange: (value: T) => void;
  /** The value "All" stands for, chosen when the chip that is on is tapped again. */
  none: T;
}) {
  return (
    <FadeScroll inset={gutter} contentContainerStyle={styles.chipScroll} testID="earnings-filters">
      {options.map((o) => {
        const selected = o.value === value;
        return (
          <SnapItem key={String(o.value)} id={String(o.value)}>
          <Touchable
            onPress={() => {
              tick();
              onChange(selected ? none : o.value);
            }}
            scale={0.95}
            hitSlop={{ top: 4, bottom: 4 }}
            style={[styles.chip, selected && styles.chipSelected]}
            accessibilityRole="button"
            accessibilityState={{ selected }}
            accessibilityLabel={o.accessibilityLabel}
            testID={o.testID}
          >
            <AppText style={[styles.label, selected && styles.labelSelected]} numberOfLines={1}>{o.label}</AppText>
            {o.count !== undefined && o.count !== null ? (
              <AppText style={[styles.count, selected && styles.countSelected]} tabular numberOfLines={1}>{o.count}</AppText>
            ) : null}
          </Touchable>
          </SnapItem>
        );
      })}
    </FadeScroll>
  );
}

const styles = themed(() => StyleSheet.create({
  track: { flexDirection: "row", padding: 3, borderRadius: radius.pill, backgroundColor: colors.surface },
  day: { flexDirection: "row", alignItems: "center", gap: 6, height: 36, paddingHorizontal: 13, borderRadius: radius.pill },
  selected: { backgroundColor: colors.primary },
  chipScroll: { gap: spacing.sm },
  // The one row: a little more room between the week, the days and the filters than between two chips.
  row: { gap: spacing.sm, alignItems: "center" },
  group: { marginLeft: spacing.sm },
  chip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    height: 36,
    paddingHorizontal: 14,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.borderStrong,
  },
  chipSelected: { backgroundColor: colors.primary, borderColor: colors.primary },
  label: { ...typeScale.labelStrong, color: colors.textSecondary },
  labelEmpty: { color: colors.textMuted },
  labelSelected: { color: colors.onPrimary },
  count: { ...typeScale.label, color: colors.textMuted },
  countSelected: { color: colors.onPrimary, opacity: 0.7 },
}));
