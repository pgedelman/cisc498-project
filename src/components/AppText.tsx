import { StyleSheet, Text, type TextProps } from "react-native";
import { colors, fonts } from "../theme";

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
  | "micro";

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
  hero: { ...fonts.bold, fontSize: 44, lineHeight: 50, color: colors.text, letterSpacing: -1.4 },
  display: { ...fonts.bold, fontSize: 34, lineHeight: 40, color: colors.text, letterSpacing: -1 },
  title: { ...fonts.bold, fontSize: 28, lineHeight: 34, color: colors.text, letterSpacing: -0.7 },
  heading: { ...fonts.bold, fontSize: 19, lineHeight: 24, color: colors.text, letterSpacing: -0.3 },
  subheading: { ...fonts.semibold, fontSize: 16, lineHeight: 21, color: colors.text, letterSpacing: -0.1 },
  body: { ...fonts.regular, fontSize: 15, lineHeight: 21, color: colors.text },
  bodyStrong: { ...fonts.semibold, fontSize: 15, lineHeight: 21, color: colors.text },
  caption: { ...fonts.regular, fontSize: 13, lineHeight: 18, color: colors.textMuted },
  label: { ...fonts.medium, fontSize: 13, lineHeight: 18, color: colors.textMuted },
  micro: { ...fonts.medium, fontSize: 11, lineHeight: 14, color: colors.textMuted },
  tabular: { fontVariant: ["tabular-nums"] },
});
