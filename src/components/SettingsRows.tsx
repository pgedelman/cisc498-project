/** Settings rows: a quiet label, then plain rows on the page with hairlines between them. */

import { Ionicons } from "@expo/vector-icons";
import { Children, type ComponentProps, type ReactNode } from "react";
import { ActivityIndicator, Platform, Pressable, StyleSheet, Switch, View } from "react-native";
import { sectionGap, colors, gutter, radius, spacing, themed } from "../theme";
import { AppText } from "./AppText";
import { Divider } from "./ui";
import { RowPressable } from "./Touchable";

type IconName = ComponentProps<typeof Ionicons>["name"];

const ICON = 22;

/**
 * Switches follow the app's rule that white means selected and green means
 * money. On iOS the thumb sits inside the track, so "on" is a black thumb on
 * a white track. On Android and the web the thumb is drawn larger than the
 * track, so it stays white and the track lightens instead.
 */
const INSET_THUMB = Platform.OS === "ios";
const THUMB_OFF = "#D1D1D6";
const thumbOn = () => (INSET_THUMB ? colors.onPrimary : "#FFFFFF");
const trackOn = () => (INSET_THUMB ? colors.primary : colors.textMuted);
/** react-native-web paints the "on" thumb teal unless told otherwise. */
const webSwitch = () => (Platform.OS === "web" ? ({ activeThumbColor: thumbOn() } as object) : {});

export function SettingsGroup({ title, footer, children }: { title?: string; footer?: string; children: ReactNode }) {
  const items = Children.toArray(children).filter(Boolean);
  return (
    <View style={styles.group}>
      {title ? (
        <AppText variant="eyebrow" accessibilityRole="header" style={styles.groupTitle}>
          {title}
        </AppText>
      ) : null}
      {items.map((child, i) => (
        <View key={i}>
          {i > 0 ? <Divider style={styles.rule} /> : null}
          {child}
        </View>
      ))}
      {footer ? (
        <AppText variant="micro" style={styles.footer}>
          {footer}
        </AppText>
      ) : null}
    </View>
  );
}

export function SettingsRow({
  title,
  subtitle,
  right,
  onPress,
  tone,
  loading,
  testID,
  icon,
}: {
  title: string;
  subtitle?: string;
  right?: ReactNode;
  onPress?: () => void;
  tone?: "danger" | "action";
  loading?: boolean;
  testID?: string;
  /** A line icon before the title. */
  icon?: IconName;
}) {
  const color = tone === "danger" ? colors.sell : colors.text;
  return (
    <RowPressable
      onPress={onPress}
      disabled={!onPress || loading}
      bleed={gutter}
      style={styles.row}
      accessibilityRole={onPress ? "button" : undefined}
      accessibilityLabel={onPress ? title : undefined}
      testID={testID}
    >
      {icon ? <Ionicons name={icon} size={ICON} color={color} style={styles.icon} /> : null}
      <View style={styles.rowText}>
        <AppText variant="body" color={color} style={styles.title}>
          {title}
        </AppText>
        {subtitle ? <AppText variant="caption" style={styles.subtitle}>{subtitle}</AppText> : null}
      </View>
      {loading ? <ActivityIndicator color={colors.textMuted} /> : right}
    </RowPressable>
  );
}

/** A row whose right side is a switch. */
export function SettingsSwitch({
  title,
  subtitle,
  value,
  onChange,
  disabled,
  testID,
  icon,
}: {
  title: string;
  subtitle?: string;
  value: boolean;
  onChange: (value: boolean) => void;
  disabled?: boolean;
  testID?: string;
  icon?: IconName;
}) {
  return (
    <SettingsRow
      title={title}
      subtitle={subtitle}
      icon={icon}
      right={
        <Switch
          value={value}
          onValueChange={onChange}
          disabled={disabled}
          trackColor={{ true: trackOn(), false: colors.neutralFill }}
          thumbColor={value ? thumbOn() : THUMB_OFF}
          ios_backgroundColor={colors.neutralFill}
          {...webSwitch()}
          // The system switch is 31pt tall: the slop takes its target past 44pt.
          hitSlop={{ top: 8, bottom: 8, left: 6, right: 6 }}
          accessibilityLabel={title}
          accessibilityHint={subtitle}
          accessibilityState={{ checked: value, disabled: !!disabled }}
          testID={testID}
        />
      }
    />
  );
}

/** A row of small choices ("5 · 10 · 20"); the selected one is a white pill. */
export function SettingsChoice<T extends string | number>({
  title,
  options,
  value,
  onChange,
}: {
  title: string;
  options: { value: T; label: string }[];
  value: T;
  onChange: (value: T) => void;
}) {
  return (
    <SettingsRow
      title={title}
      right={
        <View style={styles.choices}>
          {options.map((o) => {
            const selected = o.value === value;
            return (
              <Pressable
                key={String(o.value)}
                onPress={() => onChange(o.value)}
                hitSlop={{ top: 8, bottom: 8 }}
                style={[styles.choice, selected && styles.choiceOn]}
                accessibilityRole="button"
                accessibilityState={{ selected }}
                accessibilityLabel={`${title}: ${o.label}`}
              >
                <AppText variant="label" color={selected ? colors.onPrimary : colors.textMuted}>
                  {o.label}
                </AppText>
              </Pressable>
            );
          })}
        </View>
      }
    />
  );
}

const styles = themed(() => StyleSheet.create({
  group: { marginBottom: sectionGap, paddingHorizontal: gutter },
  groupTitle: { marginBottom: spacing.sm },
  rule: { marginLeft: 0 },
  footer: { marginTop: spacing.sm, lineHeight: 18 },
  row: { flexDirection: "row", alignItems: "center", gap: spacing.lg, paddingVertical: 16, minHeight: 56 },
  icon: { alignSelf: "flex-start", marginTop: 1 },
  rowText: { flex: 1, gap: 3 },
  title: { fontSize: 17 },
  subtitle: { lineHeight: 20 },
  choices: { flexDirection: "row", gap: 4 },
  choice: { minWidth: 44, minHeight: 32, paddingHorizontal: 10, borderRadius: radius.pill, alignItems: "center", justifyContent: "center" },
  choiceOn: { backgroundColor: colors.primary },
}));
