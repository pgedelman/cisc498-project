/** Grouped settings rows, iOS style: a label, a raised card, hairlines between rows. */

import { Children, type ReactNode } from "react";
import { ActivityIndicator, Platform, Pressable, StyleSheet, Switch, View } from "react-native";
import { colors, gutter, radius, spacing } from "../theme";
import { AppText } from "./AppText";
import { Divider } from "./ui";

/** react-native-web paints the "on" thumb teal unless told otherwise. */
const WEB_SWITCH = Platform.OS === "web" ? ({ activeThumbColor: "#FFFFFF" } as object) : {};

export function SettingsGroup({ title, footer, children }: { title?: string; footer?: string; children: ReactNode }) {
  const items = Children.toArray(children).filter(Boolean);
  return (
    <View style={styles.group}>
      {title ? (
        <AppText variant="label" style={styles.groupTitle}>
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
}: {
  title: string;
  subtitle?: string;
  right?: ReactNode;
  onPress?: () => void;
  tone?: "danger" | "action";
  loading?: boolean;
  testID?: string;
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
      <View style={styles.rowText}>
        <AppText variant="bodyStrong" color={color}>
          {title}
        </AppText>
        {subtitle ? <AppText variant="caption">{subtitle}</AppText> : null}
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
}: {
  title: string;
  subtitle?: string;
  value: boolean;
  onChange: (value: boolean) => void;
  disabled?: boolean;
  testID?: string;
}) {
  return (
    <SettingsRow
      title={title}
      subtitle={subtitle}
      right={
        <Switch
          value={value}
          onValueChange={onChange}
          disabled={disabled}
          trackColor={{ true: colors.buy, false: colors.surfaceRaised }}
          thumbColor="#FFFFFF"
          ios_backgroundColor={colors.surfaceRaised}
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
    borderWidth: 1,
    borderColor: colors.border,
    overflow: "hidden",
  },
  footer: { paddingHorizontal: gutter + 4, marginTop: spacing.sm },
  row: { flexDirection: "row", alignItems: "center", gap: spacing.md, paddingHorizontal: spacing.lg, paddingVertical: 14, minHeight: 52 },
  rowPressed: { backgroundColor: colors.surfaceRaised },
  rowText: { flex: 1, gap: 2 },
  choices: { flexDirection: "row", gap: 4 },
  choice: { minWidth: 44, minHeight: 32, paddingHorizontal: 10, borderRadius: radius.pill, alignItems: "center", justifyContent: "center" },
  choiceOn: { backgroundColor: colors.primary },
});
