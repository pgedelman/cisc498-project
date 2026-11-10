/** Grouped settings rows, iOS style: a label, a raised card, hairlines between rows. */

import { Children, type ComponentProps, type ReactNode } from "react";
import { Ionicons } from "@expo/vector-icons";
import { ActivityIndicator, Platform, Pressable, StyleSheet, Switch, View } from "react-native";
import { colors, gutter, radius, spacing } from "../theme";
import { AppText } from "./AppText";
import { Divider } from "./ui";

type IconName = ComponentProps<typeof Ionicons>["name"];

/**
 * Switches follow the app's rule that white means selected and mint means
 * money. On iOS the thumb sits inside the track, so "on" is an ink thumb on a
 * paper-white track. On Android and the web the thumb is drawn larger than
 * the track, so it stays white and the track lightens instead.
 */
const INSET_THUMB = Platform.OS === "ios";
const THUMB_OFF = "#C9D1E4";
const THUMB_ON = INSET_THUMB ? colors.onPrimary : "#FFFFFF";
const TRACK_ON = INSET_THUMB ? colors.primary : colors.textMuted;
/** react-native-web paints the "on" thumb teal unless told otherwise. */
const WEB_SWITCH = Platform.OS === "web" ? ({ activeThumbColor: THUMB_ON } as object) : {};

export function SettingsGroup({ title, footer, children }: { title?: string; footer?: string; children: ReactNode }) {
  const items = Children.toArray(children).filter(Boolean);
  return (
    <View style={styles.group}>
      {title ? (
        <AppText variant="label" color={colors.textSecondary} style={styles.groupTitle}>
          {title}
        </AppText>
      ) : null}
      <View style={styles.groupBody}>
        {items.map((child, i) => (
          <View key={i}>
            {i > 0 ? <Divider inset={spacing.lg} /> : null}
            {child}
          </View>
        ))}
      </View>
      {footer ? (
        <AppText variant="caption" style={styles.footer}>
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
  /** A small symbol in a rounded tile before the title. */
  icon?: IconName;
}) {
  const color = tone === "danger" ? colors.sell : colors.text;
  return (
    <Pressable
      onPress={onPress}
      disabled={!onPress || loading}
      style={({ pressed }) => [styles.row, pressed && onPress ? styles.rowPressed : null]}
      accessibilityRole={onPress ? "button" : undefined}
      accessibilityLabel={onPress ? title : undefined}
      testID={testID}
    >
      {icon ? (
        <View style={styles.iconTile}>
          <Ionicons name={icon} size={17} color={color} />
        </View>
      ) : null}
      <View style={styles.rowText}>
        <AppText variant="bodyStrong" color={color}>
          {title}
        </AppText>
        {subtitle ? <AppText variant="caption" style={styles.subtitle}>{subtitle}</AppText> : null}
      </View>
      {loading ? <ActivityIndicator color={colors.textMuted} /> : right}
    </Pressable>
  );
}

/** A row whose right side is an iOS switch. */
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
          trackColor={{ true: TRACK_ON, false: colors.neutralFill }}
          thumbColor={value ? THUMB_ON : THUMB_OFF}
          ios_backgroundColor={colors.neutralFill}
          {...WEB_SWITCH}
          accessibilityLabel={title}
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

const styles = StyleSheet.create({
  group: { marginBottom: spacing.xl },
  groupTitle: { paddingHorizontal: gutter + 4, marginBottom: spacing.sm },
  groupBody: {
    marginHorizontal: gutter,
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    overflow: "hidden",
  },
  footer: { paddingHorizontal: gutter + 4, marginTop: spacing.sm },
  row: { flexDirection: "row", alignItems: "center", gap: spacing.md, paddingHorizontal: spacing.lg, paddingVertical: 14, minHeight: 52 },
  rowPressed: { backgroundColor: colors.surfaceRaised },
  rowText: { flex: 1, gap: 2 },
  subtitle: { lineHeight: 18 },
  iconTile: {
    width: 32,
    height: 32,
    borderRadius: 9,
    backgroundColor: colors.surfaceRaised,
    alignItems: "center",
    justifyContent: "center",
    alignSelf: "flex-start",
    marginTop: 2,
  },
  choices: { flexDirection: "row", gap: 4 },
  choice: { minWidth: 44, minHeight: 32, paddingHorizontal: 10, borderRadius: radius.pill, alignItems: "center", justifyContent: "center" },
  choiceOn: { backgroundColor: colors.primary },
});
