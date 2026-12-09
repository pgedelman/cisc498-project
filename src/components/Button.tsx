import { Ionicons } from "@expo/vector-icons";
import type { ComponentProps } from "react";
import { ActivityIndicator, StyleSheet, View, type ViewStyle } from "react-native";
import { colors, fonts, radius, spacing, themed } from "../theme";
import { AppText } from "./AppText";
import { Touchable } from "./Touchable";

type Variant = "primary" | "secondary" | "ghost" | "danger";

export interface ButtonProps {
  title: string;
  onPress: () => void;
  variant?: Variant;
  loading?: boolean;
  disabled?: boolean;
  icon?: ComponentProps<typeof Ionicons>["name"];
  style?: ViewStyle;
  testID?: string;
  accessibilityHint?: string;
}

const palette = (): Record<Variant, { bg: string; fg: string }> => ({
  primary: { bg: colors.primary, fg: colors.onPrimary },
  secondary: { bg: colors.surfaceRaised, fg: colors.text },
  ghost: { bg: "transparent", fg: colors.text },
  danger: { bg: colors.surfaceRaised, fg: colors.sell },
});

/** Full-width pill button. It sinks slightly under the finger and gives a soft tap. */
export function Button({ title, onPress, variant = "primary", loading, disabled, icon, style, testID, accessibilityHint }: ButtonProps) {
  const p = palette()[variant];
  const inactive = disabled || loading;
  return (
    <Touchable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={title}
      accessibilityHint={accessibilityHint}
      accessibilityState={{ disabled: !!inactive, busy: !!loading }}
      disabled={inactive}
      onPress={onPress}
      haptic="tap"
      scale={0.98}
      style={[styles.base, variant === "ghost" && styles.ghost, { backgroundColor: p.bg }, inactive && styles.inactive, style]}
    >
      {loading ? (
        <ActivityIndicator color={p.fg} />
      ) : (
        <View style={styles.row}>
          {icon ? <Ionicons name={icon} size={18} color={p.fg} /> : null}
          <AppText style={[styles.title, { color: p.fg }]}>{title}</AppText>
        </View>
      )}
    </Touchable>
  );
}

const styles = themed(() => StyleSheet.create({
  base: {
    minHeight: 56,
    borderRadius: radius.pill,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: spacing.xl,
  },
  ghost: { minHeight: 44 },
  inactive: { opacity: 0.45 },
  row: { flexDirection: "row", alignItems: "center", gap: spacing.sm },
  title: { ...fonts.semibold, fontSize: 17, letterSpacing: -0.2 },
}));
