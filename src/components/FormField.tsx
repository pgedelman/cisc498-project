import { forwardRef, type ReactNode, useState } from "react";
import { Platform, StyleSheet, TextInput, type TextInputProps, View } from "react-native";
import { colors, fonts, radius, spacing } from "../theme";
import { AppText } from "./AppText";

/**
 * Chrome paints autofilled inputs with its own light background, which shows
 * up as a rectangle inside our rounded, dark field. It can't be overridden
 * with background-color, so cover it with an inset shadow in the field colour
 * and keep the text white. Injected once, web only.
 */
const AUTOFILL_STYLE_ID = "insiderpulse-autofill";
if (Platform.OS === "web" && typeof document !== "undefined" && !document.getElementById(AUTOFILL_STYLE_ID)) {
  const style = document.createElement("style");
  style.id = AUTOFILL_STYLE_ID;
  style.textContent = `
    input:-webkit-autofill,
    input:-webkit-autofill:hover,
    input:-webkit-autofill:focus,
    input:-webkit-autofill:active {
      -webkit-box-shadow: 0 0 0 1000px ${colors.surfaceRaised} inset !important;
      box-shadow: 0 0 0 1000px ${colors.surfaceRaised} inset !important;
      -webkit-text-fill-color: ${colors.text} !important;
      caret-color: ${colors.text};
      transition: background-color 9999s ease-out 0s;
    }`;
  document.head.appendChild(style);
}

export interface FormFieldProps extends TextInputProps {
  label: string;
  error?: string | null;
  hint?: string;
  accessory?: ReactNode;
}

/** Filled input: quiet until focused (mint ring) or invalid (orange-red ring). */
export const FormField = forwardRef<TextInput, FormFieldProps>(function FormField(
  { label, error, hint, accessory, style, onFocus, onBlur, ...inputProps },
  ref,
) {
  const [focused, setFocused] = useState(false);
  return (
    <View style={styles.container}>
      <AppText variant="label">{label}</AppText>
      <View style={[styles.inputRow, focused && styles.focused, error ? styles.invalid : null]}>
        <TextInput
          ref={ref}
          placeholderTextColor={colors.textFaint}
          selectionColor={colors.primary}
          accessibilityLabel={label}
          style={[styles.input, style]}
          onFocus={(e) => {
            setFocused(true);
            onFocus?.(e);
          }}
          onBlur={(e) => {
            setFocused(false);
            onBlur?.(e);
          }}
          {...inputProps}
        />
        {accessory}
      </View>
      {error ? (
        <AppText variant="caption" color={colors.sell} accessibilityLiveRegion="polite">
          {error}
        </AppText>
      ) : hint ? (
        <AppText variant="caption">{hint}</AppText>
      ) : null}
    </View>
  );
});

const styles = StyleSheet.create({
  container: { gap: spacing.sm },
  inputRow: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: colors.surfaceRaised,
    borderRadius: radius.md,
    borderWidth: 1.5,
    borderColor: "transparent",
    paddingRight: spacing.sm,
    // Keeps the input (and anything the browser paints on it) inside the rounded corners.
    overflow: "hidden",
  },
  focused: { borderColor: colors.primary },
  invalid: { borderColor: colors.sell },
  input: {
    flex: 1,
    minHeight: 52,
    paddingHorizontal: spacing.lg,
    color: colors.text,
    fontFamily: fonts.regular,
    fontSize: 16,
    // Web: the row draws its own rounded focus ring, so drop the browser's
    // square default outline (outlineWidth alone leaves `outline-style: auto`).
    outlineWidth: 0,
    ...(Platform.OS === "web" ? ({ outlineStyle: "none" } as object) : {}),
  },
});
