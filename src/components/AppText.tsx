import type { ReactNode } from "react";
import { StyleSheet, Text, type TextProps } from "react-native";
import { bindLast } from "../lib/format";
import { colors, fonts, themed, typeScale } from "../theme";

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
  /**
   * A quiet descriptive label in sentence case: a section's aside ("Past
   * year"), a lead's kicker (in brass), a chart's footer words, the updated
   * line, a list's day heading, a state's label. Words, so Geist; the mono
   * face is kept for figures, tickers and dates that are data.
   */
  | "tag"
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
  tag: 1.3,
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
 * The type scale (`type` in the theme): Display 34/38 and Headline 24/28 in
 * the serif, Body 15/21, Label 13/18 and Small 12/16 in Geist, figures in
 * Geist Mono at 15 or 13. The company price (`hero`) is the one larger size.
 */
const roles = themed(() => StyleSheet.create({
  hero: { ...fonts.serif, fontSize: HERO.size, lineHeight: HERO.line, color: colors.text, letterSpacing: HERO.tracking },
  display: { ...typeScale.display, color: colors.text },
  headline: { ...typeScale.headline, color: colors.text },
  body: { ...typeScale.body, color: colors.text },
  bodyStrong: { ...typeScale.bodyStrong, color: colors.text },
  label: { ...typeScale.label, color: colors.textMuted },
  labelStrong: { ...typeScale.labelStrong, color: colors.textMuted },
  small: { ...typeScale.small, color: colors.textMuted },
  number: { ...typeScale.number, color: colors.text },
  numberSmall: { ...typeScale.numberSmall, color: colors.textMuted, letterSpacing: 0.2 },
  /** Small caps in the mono face: a masthead date, a chart's axis words, a one-word tag. */
  eyebrow: { ...fonts.monoMedium, fontSize: typeScale.small.fontSize, lineHeight: typeScale.small.lineHeight, color: colors.textMuted, letterSpacing: 0.8, textTransform: "uppercase" },
  tabular: { fontVariant: ["tabular-nums"] },
  /** A ticker or figure inside a Geist line: the mono face at the line's own size. */
  metaMono: { ...fonts.mono, letterSpacing: 0.2 },
}));

/**
 * The old variant names, each read as one of the roles, so the ~500 uses keep
 * working while the app has only a handful of distinct styles.
 */
const ROLE_OF: Record<TextVariant | "tabular" | "metaMono", keyof typeof roles> = {
  hero: "hero",
  headline: "display",
  display: "display",
  title: "display",
  lead: "headline",
  heading: "headline",
  story: "headline",
  rowTitle: "bodyStrong",
  subheading: "bodyStrong",
  bodyStrong: "bodyStrong",
  body: "body",
  caption: "label",
  label: "labelStrong",
  tag: "labelStrong",
  micro: "small",
  figure: "number",
  mono: "numberSmall",
  eyebrow: "eyebrow",
  tabular: "tabular",
  metaMono: "metaMono",
};

const styles = new Proxy({} as Record<TextVariant | "tabular" | "metaMono", (typeof roles)[keyof typeof roles]>, {
  get: (_, key: string) => roles[ROLE_OF[key as TextVariant] ?? (key as keyof typeof roles)],
});

/** The role a variant is drawn in ("caption" → "label"), for tests and docs. */
export function roleOf(variant: TextVariant): string {
  return ROLE_OF[variant];
}

export type MetaPart = string | { text: string; /** A ticker, figure or data date: the mono face. */ mono?: boolean; color?: string; /** Words before the text, in the line's own colour ("Revenue " before a coloured "+18.8%"). */ prefix?: string } | null | false | undefined;

/**
 * A small line of facts joined by " · ": tickers, figures and data dates in
 * the mono face, everything else in Geist, sentence case ("PKG · 2h",
 * "AVGO · traded Nov 5 · filed 7 days later"). The quiet line under a row.
 */
export function MetaLine({ parts, color, numberOfLines = 1, style, testID }: { parts: MetaPart[]; color?: string; numberOfLines?: number; style?: TextProps["style"]; testID?: string }) {
  const shown = parts.filter((p): p is Exclude<MetaPart, null | false | undefined | ""> => !!p);
  return (
    <AppText variant="micro" color={color} numberOfLines={numberOfLines} style={style} testID={testID}>
      {shown.map((p, i) => {
        const part = typeof p === "string" ? { text: p } : p;
        return [
          i > 0 ? <Text key={`s${i}`}>{" · "}</Text> : null,
          part.prefix ? (
            <Text key={i}>
              {part.prefix}
              <Text style={[part.mono ? styles.metaMono : null, part.color ? { color: part.color } : null]}>{part.text}</Text>
            </Text>
          ) : (
            <Text key={i} style={[part.mono ? styles.metaMono : null, part.color ? { color: part.color } : null]}>
              {part.text}
            </Text>
          ),
        ];
      })}
    </AppText>
  );
}
