import { Ionicons } from "@expo/vector-icons";
import { type ReactNode, useState } from "react";
import { type StyleProp, StyleSheet, View, type ViewStyle } from "react-native";
import { quietText, useIncreaseContrast } from "../lib/accessibilitySettings";
import { tick } from "../lib/haptics";
import type { STALE_AFTER } from "../lib/freshness";
import { colors, gutter, radius, spacing, themed, typeScale } from "../theme";
import { AppText } from "./AppText";
import { Sheet } from "./Sheet";
import { type PillTone, StatusDot } from "./StatusPill";
import { RowPressable, Touchable } from "./Touchable";
import { updatedText } from "./ui";

export interface FilterOption {
  value: string;
  label: string;
  /** What a screen reader says, when the label is short for something longer ("$1M+"). */
  accessibilityLabel?: string;
}

export interface FilterGroup<K extends string> {
  /** Which filter this group sets. */
  key: K;
  /** The group's heading in the menu when there is more than one ("Direction", "Party"), and its name for a screen reader. */
  label: string;
  options: FilterOption[];
  /**
   * A group that may be left unset: nothing chosen means everything. Its
   * first row is this ("All", "Any amount") and stands for no choice (null),
   * which is the group's default. Without it the group always has a choice
   * and its first option is the default.
   */
  allLabel?: string;
}

/** A group's choice when nothing is filtered: null for a group that may be left unset, else its first option. */
export function defaultOf<K extends string>(group: FilterGroup<K>): string | null {
  return group.allLabel !== undefined ? null : group.options[0]?.value ?? null;
}

/**
 * What the button says: the choices that are not the default, joined
 * ("Buys · Democrats"); with every group at its default, the first group's
 * default ("Key trades"), or `allLabel` ("All") for groups that may be unset.
 */
export function filterMenuLabel<K extends string>(groups: FilterGroup<K>[], value: Record<K, string | null>, allLabel = "All"): string {
  const chosen = groups
    .filter((g) => value[g.key] !== defaultOf(g))
    .map((g) => g.options.find((o) => o.value === value[g.key])?.label)
    .filter((l): l is string => !!l);
  if (chosen.length) return chosen.join(" · ");
  const first = groups[0];
  if (!first) return allLabel;
  return first.allLabel !== undefined ? allLabel : first.options[0]?.label ?? allLabel;
}

/**
 * One quiet button that names the current filter ("Key trades ▾") and opens
 * a short sheet of the choices: a row each, a check mark on the current one,
 * and tapping a row chooses it and closes the sheet. The one filter control of
 * a list screen (see DESIGN.md, Controls): it replaces a row of chips.
 *
 * Several groups combine (the Congress view: direction, party, size); each
 * keeps one choice at most, and a group with an "All" row may be left unset.
 */
export function FilterMenu<K extends string>({
  groups,
  value,
  onChange,
  title,
  kind = "Filter",
  allLabel = "All",
  testID,
}: {
  groups: FilterGroup<K>[];
  value: Record<K, string | null>;
  onChange: (key: K, next: string | null) => void;
  /** The sheet's heading: "Show trades", "Order funds". */
  title: string;
  /** What the button does, for a screen reader: "Filter: Key trades", "Sort: Largest". */
  kind?: "Filter" | "Sort";
  /** The button's words when every group may be unset and none is set. */
  allLabel?: string;
  testID?: string;
}) {
  const [open, setOpen] = useState(false);
  const more = useIncreaseContrast();
  const label = filterMenuLabel(groups, value, allLabel);
  // Off its default the words are ink; so are they at rest when the phone asks for more contrast.
  const ink = more || groups.some((g) => value[g.key] !== defaultOf(g));
  const choose = (key: K, next: string | null) => {
    if (value[key] !== next) {
      tick();
      onChange(key, next);
    }
    setOpen(false);
  };
  return (
    <>
      <Touchable
        onPress={() => setOpen(true)}
        haptic="tick"
        hitSlop={{ top: 6, bottom: 6, left: 4, right: 4 }}
        scale={0.95}
        style={styles.button}
        accessibilityRole="button"
        accessibilityLabel={`${kind}: ${label}`}
        accessibilityHint="Double tap to change."
        testID={testID}
      >
        <AppText variant="label" numberOfLines={1} style={[styles.buttonText, ink && styles.buttonTextOn]} testID={testID ? `${testID}-label` : undefined}>
          {label}
        </AppText>
        <Ionicons name="chevron-down" size={14} color={ink ? colors.text : colors.textSecondary} />
      </Touchable>
      <Sheet visible={open} onClose={() => setOpen(false)} detent="content" testID={testID ? `${testID}-sheet` : undefined}>
        <View style={styles.sheet}>
          <AppText variant="heading" accessibilityRole="header" style={styles.title}>{title}</AppText>
          {groups.map((group) => {
            const rows: { value: string | null; label: string; accessibilityLabel?: string }[] = [
              ...(group.allLabel !== undefined ? [{ value: null, label: group.allLabel }] : []),
              ...group.options,
            ];
            return (
              <View key={group.key} style={groups.length > 1 ? styles.group : undefined} accessibilityLabel={groups.length > 1 ? group.label : undefined}>
                {groups.length > 1 ? (
                  <AppText variant="tag" style={styles.groupLabel} accessibilityRole="header">{group.label}</AppText>
                ) : null}
                {rows.map((row) => {
                  const selected = value[group.key] === row.value;
                  return (
                    <RowPressable
                      key={row.value ?? "all"}
                      onPress={() => choose(group.key, row.value)}
                      bleed={gutter}
                      style={styles.row}
                      accessibilityRole="button"
                      accessibilityState={{ selected }}
                      accessibilityLabel={row.accessibilityLabel ?? row.label}
                      testID={`filter-${group.key}-${row.value ?? "all"}`}
                    >
                      <AppText variant="body" style={styles.rowText} numberOfLines={1}>{row.label}</AppText>
                      {selected ? <Ionicons name="checkmark" size={20} color={colors.text} testID={`filter-${group.key}-check`} /> : null}
                    </RowPressable>
                  );
                })}
              </View>
            );
          })}
        </View>
      </Sheet>
    </>
  );
}

/** A FilterMenu with one group: a single choice that is always set (the Trades filter, the Funds order). */
export function ChoiceMenu<T extends string>({
  options,
  value,
  onChange,
  title,
  kind,
  testID,
}: {
  options: { value: T; label: string; accessibilityLabel?: string }[];
  value: T;
  onChange: (next: T) => void;
  title: string;
  kind?: "Filter" | "Sort";
  testID?: string;
}) {
  return (
    <FilterMenu
      groups={[{ key: "choice", label: title, options }]}
      value={{ choice: value }}
      onChange={(_, next) => next !== null && onChange(next as T)}
      title={title}
      kind={kind}
      testID={testID}
    />
  );
}

/**
 * The one line of controls above a list, under the Insiders tabs (or a
 * screen's title): how fresh the list is on the left, its FilterMenu on the
 * right. "Updated Nov 16, 4 days ago" appears only when the data is old; with
 * `live` (the Trades view) a status dot leads it, and while the data is fresh
 * the dot is followed by "Live". The line keeps its height whether or not
 * there are words in it, so nothing shifts when they come and go.
 */
export function ControlLine({
  latest,
  kind,
  what,
  now,
  live,
  children,
  style,
}: {
  /** Timestamp or day of the newest row on screen; with `kind`, says when the list is old. */
  latest?: string | null;
  kind?: keyof typeof STALE_AFTER;
  what?: string;
  now?: number;
  /** The realtime connection's state, for the list that is kept live. */
  live?: { label: string; tone: PillTone };
  /** The FilterMenu. */
  children?: ReactNode;
  style?: StyleProp<ViewStyle>;
}) {
  const more = useIncreaseContrast();
  const text = kind ? updatedText(latest, kind, what, now) : null;
  const words = text ?? live?.label ?? null;
  const said = [live?.label, text ? `${text}. Newer data has not arrived yet` : null].filter(Boolean).join(". ");
  return (
    <View style={[styles.line, style]} testID="control-line">
      <View style={styles.status} accessible={!!words} accessibilityLabel={words ? `${said}.` : undefined}>
        {live ? (
          // On the first line's middle, when the words take two lines (a small phone, large text).
          <View style={styles.dotLine}>
            <StatusDot tone={live.tone} />
          </View>
        ) : null}
        {words ? (
          <AppText variant={text ? "micro" : "tag"} color={more ? quietText(true) : undefined} numberOfLines={2} style={styles.statusText} testID={text ? "updated-line" : "live-status"}>
            {words}
          </AppText>
        ) : null}
      </View>
      {children}
    </View>
  );
}

const BUTTON_H = 32;

const styles = themed(() => StyleSheet.create({
  line: { flexDirection: "row", alignItems: "center", gap: spacing.md, minHeight: 44, paddingHorizontal: gutter },
  status: { flex: 1, flexDirection: "row", alignItems: "flex-start", gap: 7 },
  dotLine: { height: typeScale.labelStrong.lineHeight, justifyContent: "center" },
  statusText: { flexShrink: 1 },
  // A quiet pill, one of the chip family: at rest it is the raised tint; set off its default, its words are ink.
  button: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    height: BUTTON_H,
    maxWidth: "62%",
    paddingLeft: 13,
    paddingRight: 11,
    borderRadius: radius.pill,
    backgroundColor: colors.surface,
  },
  buttonText: { flexShrink: 1, color: colors.textSecondary },
  buttonTextOn: { color: colors.text },
  sheet: { paddingHorizontal: gutter, paddingTop: spacing.xs, paddingBottom: spacing.lg },
  title: { marginBottom: spacing.sm },
  group: { marginTop: spacing.sm },
  groupLabel: { paddingTop: spacing.sm, paddingBottom: spacing.xs },
  row: { flexDirection: "row", alignItems: "center", minHeight: 44, gap: spacing.md },
  rowText: { flex: 1 },
}));
