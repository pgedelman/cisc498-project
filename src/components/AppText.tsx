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
  | "micro"
  /** A dollar amount or price in a list row. */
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

/**
 * The scale: 52 (the one big number on a screen), 34 / 32 (titles), 22
 * (sections), 17 (row titles and values), 16 (body), 14 (second lines),
 * 13 (small print). Big type is Medium with tight tracking; nothing is bold.
 */
const styles = StyleSheet.create({
  hero: { ...fonts.medium, fontSize: 52, lineHeight: 58, color: colors.text, letterSpacing: -1.6 },
  display: { ...fonts.semibold, fontSize: 34, lineHeight: 40, color: colors.text, letterSpacing: -1.1 },
  title: { ...fonts.semibold, fontSize: 32, lineHeight: 38, color: colors.text, letterSpacing: -1 },
  heading: { ...fonts.semibold, fontSize: 22, lineHeight: 28, color: colors.text, letterSpacing: -0.5 },
  subheading: { ...fonts.semibold, fontSize: 17, lineHeight: 22, color: colors.text, letterSpacing: -0.2 },
  body: { ...fonts.regular, fontSize: 16, lineHeight: 23, color: colors.text },
  bodyStrong: { ...fonts.semibold, fontSize: 17, lineHeight: 22, color: colors.text, letterSpacing: -0.2 },
  caption: { ...fonts.regular, fontSize: 14, lineHeight: 19, color: colors.textMuted },
  label: { ...fonts.medium, fontSize: 14, lineHeight: 19, color: colors.textMuted },
  micro: { ...fonts.regular, fontSize: 13, lineHeight: 17, color: colors.textMuted },
  figure: { ...fonts.medium, fontSize: 17, lineHeight: 22, color: colors.text, letterSpacing: -0.2 },
  tabular: { fontVariant: ["tabular-nums"] },
});
