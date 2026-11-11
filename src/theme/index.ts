import { DarkTheme, type Theme } from "@react-navigation/native";

/**
 * True-black, Robinhood-inspired palette. Mint is the interactive colour
 * (active tab, links, selected pills) and also means buying; orange-red means
 * selling. That pair stays distinguishable for red-green colour-blind readers
 * (ΔE 12.7 deutan), and direction is always also carried by a sign, arrow or
 * word, never by colour alone.
 */
export const colors = {
  background: "#000000",
  surface: "#0E0E10",
  surfaceRaised: "#1A1A1D",
  border: "#1F1F23",
  /** A hair stronger than `border`: logo tiles, focused fields. */
  borderStrong: "#2A2A2F",
  text: "#FFFFFF",
  /** Second lines under a title (names, descriptions). */
  textSecondary: "#AEAEB2",
  /** Captions and labels. */
  textMuted: "#8E8E93",
  /** Under 4.5:1: icons at rest, dividers and disabled states only, never running text. */
  textFaint: "#5C5C62",
  /** Interactive: mint. */
  primary: "#21CE99",
  primaryMuted: "rgba(33,206,153,0.14)",
  /** Text / icons drawn on top of a primary, buy or sell fill. */
  onPrimary: "#000000",
  brand: "#21CE99",
  buy: "#21CE99",
  buyMuted: "rgba(33,206,153,0.14)",
  sell: "#F45531",
  sellMuted: "rgba(244,85,49,0.14)",
  neutral: "#8E8E93",
  neutralMuted: "rgba(142,142,147,0.16)",
  /** Solid fill for neutral value pills. */
  neutralFill: "#2C2C2E",
  warning: "#FFB020",
  warningMuted: "rgba(255,176,32,0.14)",
  overlay: "rgba(0,0,0,0.72)",
} as const;

/** Inter on every platform. Spread one of these into a text style. */
const inter = (name: string, weight: "400" | "500" | "600" | "700") => ({ fontFamily: name, fontWeight: weight }) as const;
export const fonts = {
  regular: inter("Inter_400Regular", "400"),
  medium: inter("Inter_500Medium", "500"),
  semibold: inter("Inter_600SemiBold", "600"),
  bold: inter("Inter_700Bold", "700"),
} as const;

export const spacing = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24, xxl: 32 } as const;
export const radius = { sm: 8, md: 12, lg: 16, pill: 999 } as const;

/** Horizontal padding of every screen. */
export const gutter = 20;

/** Corner radius of a logo tile: a rounded square, like an app icon. */
export const tileRadius = (size: number) => Math.round(size * 0.28);

export const navigationTheme: Theme = {
  ...DarkTheme,
  colors: {
    ...DarkTheme.colors,
    primary: colors.primary,
    background: colors.background,
    card: colors.background,
    text: colors.text,
    border: colors.border,
    notification: colors.sell,
  },
  fonts: {
    regular: fonts.regular,
    medium: fonts.medium,
    bold: fonts.semibold,
    heavy: fonts.bold,
  },
};
