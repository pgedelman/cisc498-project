import { StyleSheet, Text, type TextProps } from "react-native";
import { colors, display, fonts } from "../theme";

export type TextVariant =
  | "hero"
  | "display"
  | "title"
  | "heading"
  | "subheading"
  | "body"
  | "bodyStrong"
  | "caption"
  | "label"
  | "micro"
  /** A dollar amount or price in a list row, in the wide display face. */
  | "figure";

export interface AppTextProps extends TextProps {
  variant?: TextVariant;
  color?: string;
  /** Fixed-width digits for numbers in columns and live-updating values. */
  tabular?: boolean;
}

export function AppText({ variant = "body", color, tabular, style, ...rest }: AppTextProps) {
  return (
    <Text
      {...rest}
      style={[styles[variant], color ? { color } : null, tabular ? styles.tabular : null, style]}
    />
  );
}

const styles = StyleSheet.create({
  hero: { ...display.heavy, fontSize: 46, lineHeight: 52, color: colors.text, letterSpacing: -1.6 },
  display: { ...display.heavy, fontSize: 34, lineHeight: 40, color: colors.text, letterSpacing: -0.9 },
  title: { ...display.heavy, fontSize: 30, lineHeight: 36, color: colors.text, letterSpacing: -0.8 },
  heading: { ...fonts.semibold, fontSize: 20, lineHeight: 25, color: colors.text, letterSpacing: -0.4 },
  subheading: { ...fonts.semibold, fontSize: 16, lineHeight: 21, color: colors.text, letterSpacing: -0.1 },
  body: { ...fonts.regular, fontSize: 15, lineHeight: 21, color: colors.text },
  bodyStrong: { ...fonts.semibold, fontSize: 16, lineHeight: 21, color: colors.text, letterSpacing: -0.1 },
  caption: { ...fonts.regular, fontSize: 13, lineHeight: 18, color: colors.textMuted },
  label: { ...fonts.medium, fontSize: 13, lineHeight: 18, color: colors.textMuted },
  micro: { ...fonts.medium, fontSize: 12, lineHeight: 16, color: colors.textMuted },
  figure: { ...display.semibold, fontSize: 15, lineHeight: 20, color: colors.text, letterSpacing: -0.3 },
  tabular: { fontVariant: ["tabular-nums"] },
});
