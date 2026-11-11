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
  hero: { ...fonts.bold, fontSize: 44, lineHeight: 48, color: colors.text, letterSpacing: -1.4 },
  display: { ...fonts.bold, fontSize: 34, lineHeight: 40, color: colors.text, letterSpacing: -0.9 },
  title: { ...fonts.bold, fontSize: 34, lineHeight: 40, color: colors.text, letterSpacing: -0.9 },
  heading: { ...fonts.bold, fontSize: 22, lineHeight: 27, color: colors.text, letterSpacing: -0.45 },
  subheading: { ...fonts.semibold, fontSize: 17, lineHeight: 22, color: colors.text, letterSpacing: -0.25 },
  body: { ...fonts.regular, fontSize: 16, lineHeight: 22, color: colors.text, letterSpacing: -0.1 },
  bodyStrong: { ...fonts.semibold, fontSize: 17, lineHeight: 22, color: colors.text, letterSpacing: -0.25 },
  caption: { ...fonts.regular, fontSize: 14, lineHeight: 19, color: colors.textMuted, letterSpacing: -0.05 },
  label: { ...fonts.medium, fontSize: 13, lineHeight: 18, color: colors.textMuted },
  micro: { ...fonts.medium, fontSize: 12, lineHeight: 16, color: colors.textMuted },
  tabular: { fontVariant: ["tabular-nums"] },
});
