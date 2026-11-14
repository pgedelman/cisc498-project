import type { ReactNode } from "react";
import { StyleSheet, Text, type TextProps } from "react-native";
import { bindLast } from "../lib/format";
import { colors, fonts, themed } from "../theme";

export type TextVariant =
  | "hero"
  /** The story of the day on Home: a sentence, not a number. */
  | "headline"
  /** The lead sentence of a tab that already has a title above it. */
  | "lead"
  | "story"
  | "rowTitle"
  | "mono"
  | "eyebrow"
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
  /**
   * Keep the last word from sitting alone on its own line. On by default for
   * the serif sentences (headline, lead, display, story); pass it for a byline.
   */
  bind?: boolean;
}

/**
 * The price on a company page: display size, set tight. Instrument Serif has
 * no tabular figures (its 1 is 0.25em wide, its 0 0.46em), so the price is
 * drawn with every digit centred in a cell `digit` of the type size wide
 * (`TickingNumber`'s `digitWidth`): a hair under the widest digit, which
 * keeps two zeros from touching and the number from reading as spaced out.
 * `tracking` applies to "$", the point and commas only.
 */
export const HERO = { size: 96, line: 100, tracking: -2, digit: 0.43 } as const;

/** The serif sentences: set large, so a single word left on the last line shows. */
const SENTENCES: Partial<Record<TextVariant, true>> = { headline: true, lead: true, display: true, story: true };

/** The children with the last two words of the last piece of text bound together. */
function bound(children: ReactNode): ReactNode {
  if (typeof children === "string") return bindLast(children);
  if (Array.isArray(children) && typeof children[children.length - 1] === "string") {
    return [...children.slice(0, -1), bindLast(children[children.length - 1] as string)];
  }
  return children;
}

/**
 * How far each variant grows with the phone's text size setting (Dynamic
 * Type). Running text grows the most; the big serif sizes are already large
 * and sit in tight lines, and figures sit in fixed columns, so they grow less.
 * A caller can still pass its own `maxFontSizeMultiplier`.
 */
const MAX_SCALE: Record<TextVariant, number> = {
  hero: 1.1,
  headline: 1.15,
  lead: 1.15,
  display: 1.15,
  title: 1.15,
  heading: 1.25,
  story: 1.3,
  rowTitle: 1.3,
  subheading: 1.35,
  body: 1.4,
  bodyStrong: 1.35,
  caption: 1.4,
  label: 1.35,
  micro: 1.4,
  figure: 1.25,
  mono: 1.3,
  eyebrow: 1.3,
};

/** The type of a variant and how far it may grow, for text that is drawn outside `AppText` (animated digits). */
export function variantText(variant: TextVariant) {
  return { style: styles[variant], tabular: styles.tabular, maxFontSizeMultiplier: MAX_SCALE[variant] };
}

export function AppText({ variant = "body", color, tabular, bind, style, children, ...rest }: AppTextProps) {
  return (
    <Text
      maxFontSizeMultiplier={MAX_SCALE[variant]}
      {...rest}
      children={bind ?? SENTENCES[variant] ? bound(children) : children}
      style={[styles[variant], color ? { color } : null, tabular ? styles.tabular : null, style]}
    />
  );
}

/**
 * Serif for headlines and the big number (hero 96, headline 40, display 40,
 * title 34, heading 26, story 22, rowTitle 19); Geist for running text and
 * controls (17 / 16 / 14 / 13); Geist Mono for figures and small-caps labels.
 */
const styles = themed(() => StyleSheet.create({
  hero: { ...fonts.serif, fontSize: HERO.size, lineHeight: HERO.line, color: colors.text, letterSpacing: HERO.tracking },
  headline: { ...fonts.serif, fontSize: 40, lineHeight: 44, color: colors.text, letterSpacing: -0.4 },
  lead: { ...fonts.serif, fontSize: 34, lineHeight: 38, color: colors.text, letterSpacing: -0.3 },
  display: { ...fonts.serif, fontSize: 40, lineHeight: 46, color: colors.text, letterSpacing: -0.4 },
  title: { ...fonts.serif, fontSize: 40, lineHeight: 46, color: colors.text, letterSpacing: -0.4 },
  heading: { ...fonts.serif, fontSize: 26, lineHeight: 32, color: colors.text },
  story: { ...fonts.serif, fontSize: 22, lineHeight: 28, color: colors.text },
  rowTitle: { ...fonts.serif, fontSize: 19, lineHeight: 24, color: colors.text },
  subheading: { ...fonts.semibold, fontSize: 16, lineHeight: 21, color: colors.text, letterSpacing: -0.1 },
  body: { ...fonts.regular, fontSize: 16, lineHeight: 23, color: colors.text },
  bodyStrong: { ...fonts.semibold, fontSize: 16, lineHeight: 21, color: colors.text, letterSpacing: -0.1 },
  caption: { ...fonts.regular, fontSize: 14, lineHeight: 19, color: colors.textMuted },
  label: { ...fonts.medium, fontSize: 14, lineHeight: 19, color: colors.textMuted },
  micro: { ...fonts.regular, fontSize: 13, lineHeight: 17, color: colors.textMuted },
  figure: { ...fonts.monoMedium, fontSize: 15, lineHeight: 20, color: colors.text },
  /** A small figure or ticker under a row's amount. */
  mono: { ...fonts.mono, fontSize: 12, lineHeight: 16, color: colors.textMuted, letterSpacing: 0.3 },
  /** Small-caps label: dates, section eyebrows, chart footers. */
  eyebrow: { ...fonts.monoMedium, fontSize: 12, lineHeight: 16, color: colors.textMuted, letterSpacing: 0.8, textTransform: "uppercase" },
  tabular: { fontVariant: ["tabular-nums"] },
}));
