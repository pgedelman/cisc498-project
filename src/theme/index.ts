import { DarkTheme, type Theme } from "@react-navigation/native";
import { Platform } from "react-native";

/**
 * Graphite, not black. Cards are a quiet step lighter than the page, with no
 * outline; hairlines only separate rows. White is the only interactive colour:
 * buttons, the active tab, links and selected pills. Green and red are
 * reserved for money moving (amounts, changes, chart lines) and are the iOS
 * system pair, which stays distinguishable for red–green colour-blind readers;
 * direction is always also carried by a sign, arrow or word.
 */
export const colors = {
  background: "#0B0C0F",
  surface: "#16181D",
  surfaceRaised: "#22252C",
  border: "rgba(255,255,255,0.07)",
  /** A hair stronger than `border`: logo tiles, focused fields. */
  borderStrong: "rgba(255,255,255,0.12)",
  text: "#F5F5F7",
  /** Second lines under a title (names, descriptions). 9.6:1 on the page. */
  textSecondary: "#A4A7AE",
  /** Captions and labels. 6.4:1 on the page. */
  textMuted: "#8A8D94",
  /** Under 4.5:1: icons at rest, dividers and disabled states only, never running text. */
  textFaint: "#5E616A",
  /** Interactive: white. */
  primary: "#F5F5F7",
  primaryMuted: "rgba(245,245,247,0.10)",
  /** Text / icons drawn on top of a primary, buy or sell fill. */
  onPrimary: "#0B0C0F",
  brand: "#F5F5F7",
  buy: "#30D158",
  buyMuted: "rgba(48,209,88,0.12)",
  sell: "#FF453A",
  sellMuted: "rgba(255,69,58,0.12)",
  neutral: "#8A8D94",
  neutralMuted: "rgba(138,141,148,0.14)",
  /** Solid fill for neutral value pills. */
  neutralFill: "#262A31",
  warning: "#FFD60A",
  warningMuted: "rgba(255,214,10,0.12)",
  overlay: "rgba(0,0,0,0.72)",
} as const;

/**
 * Type: the platform face on iOS (SF Pro, with real weights and tabular
 * figures), Inter everywhere else. Spread one of these into a text style.
 */
const sf = (weight: "400" | "500" | "600" | "700") => ({ fontFamily: "System", fontWeight: weight }) as const;
const inter = (name: string, weight: "400" | "500" | "600" | "700") => ({ fontFamily: name, fontWeight: weight }) as const;
export const fonts =
  Platform.OS === "ios"
    ? ({ regular: sf("400"), medium: sf("500"), semibold: sf("600"), bold: sf("700") } as const)
    : ({
        regular: inter("Inter_400Regular", "400"),
        medium: inter("Inter_500Medium", "500"),
        semibold: inter("Inter_600SemiBold", "600"),
        bold: inter("Inter_700Bold", "700"),
      } as const);

export const spacing = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24, xxl: 32 } as const;
export const radius = { sm: 10, md: 14, lg: 20, pill: 999 } as const;

/** Horizontal padding of every screen. */
export const gutter = 20;

/** Corner radius of a logo tile: a rounded square, like an app icon. */
export const tileRadius = (size: number) => Math.round(size * 0.3);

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
