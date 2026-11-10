import { DarkTheme, type Theme } from "@react-navigation/native";
import { Platform } from "react-native";

/**
 * Annotated Tape: the market-close chart from the financial pages, at night.
 *
 * The page is ink navy, not grey, and every surface is tinted from it. Cards
 * are a step lighter than the page and carry no outline; hairlines only
 * separate rows. Paper white is the only interactive colour: buttons, the
 * active tab, links and selected chips. Mint and coral are reserved for money
 * moving (amounts, changes, chart lines and the captioned trade dots);
 * direction is always also carried by a sign, arrow or word, so colour is
 * never the only cue.
 */
export const colors = {
  background: "#060A13",
  surface: "#0E1627",
  surfaceRaised: "#18233A",
  border: "rgba(160,180,255,0.09)",
  /** A hair stronger than `border`: logo tiles, focused fields, the market band. */
  borderStrong: "rgba(160,180,255,0.16)",
  text: "#F1F4FC",
  /** Second lines under a title (names, descriptions). 9.6:1 on the page. */
  textSecondary: "#A9B4CE",
  /** Captions and labels. 6.6:1 on the page. */
  textMuted: "#8C97B2",
  /** Under 4.5:1: icons at rest, dividers and disabled states only, never running text. */
  textFaint: "#56607A",
  /** Placeholder text in inputs: quieter than a caption, still 5:1 on a surface. */
  placeholder: "#7D88A3",
  /** Tab labels at rest: quiet but still readable (4.7:1). */
  tabInactive: "#75809B",
  /** Interactive: paper white. */
  primary: "#F4F6FB",
  primaryMuted: "rgba(244,246,251,0.10)",
  /** Text / icons drawn on top of a primary fill. */
  onPrimary: "#060A13",
  brand: "#F4F6FB",
  buy: "#3BE3A5",
  buyMuted: "rgba(59,227,165,0.14)",
  /** Text on a solid buy (mint) fill: caption pills and value pills. */
  onBuy: "#04140D",
  sell: "#FF6A5C",
  sellMuted: "rgba(255,106,92,0.15)",
  /** Text on a solid sell (coral) fill. */
  onSell: "#1A0503",
  neutral: "#8C97B2",
  neutralMuted: "rgba(140,151,178,0.14)",
  /** Solid fill for the selected thumb of a segmented control and other raised neutral shapes. */
  neutralFill: "#26314B",
  /** Neutral bars in charts (revenue, expected EPS): 3.4:1 on the page so they read as data. */
  barNeutral: "#5A6480",
  warning: "#FFC94D",
  warningMuted: "rgba(255,201,77,0.12)",
  overlay: "rgba(3,6,12,0.76)",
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

/**
 * The display voice: Archivo Expanded, a wide grotesk for prices, dollar
 * amounts and screen titles, the way the financial pages set their market
 * figures. Everything else stays in the platform face. The weight is baked
 * into each file, so `fontWeight` stays normal (Android would otherwise fake
 * a bolder weight on top).
 */
export const displayFonts = {
  "ArchivoExpanded-SemiBold": require("../../assets/fonts/ArchivoExpanded-SemiBold.ttf"),
  "ArchivoExpanded-Bold": require("../../assets/fonts/ArchivoExpanded-Bold.ttf"),
  "ArchivoExpanded-ExtraBold": require("../../assets/fonts/ArchivoExpanded-ExtraBold.ttf"),
};
export const display = {
  /** List figures: amounts and prices in rows. */
  semibold: { fontFamily: "ArchivoExpanded-SemiBold", fontWeight: "normal" },
  bold: { fontFamily: "ArchivoExpanded-Bold", fontWeight: "normal" },
  heavy: { fontFamily: "ArchivoExpanded-ExtraBold", fontWeight: "normal" },
} as const;

export const spacing = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24, xxl: 32 } as const;
export const radius = { sm: 8, md: 16, lg: 24, pill: 999 } as const;

/** Horizontal padding of every screen. */
export const gutter = 20;

/** Corner radius of a logo tile: a rounded square, like an app icon. */
export const tileRadius = (size: number) => Math.round(size * 0.28);

/** Height of the tab bar above the home-indicator inset. */
export const tabBarHeight = 58;

/** Size of a company logo in a list row. */
export const avatarSize = 44;

/** Motion: two durations and one spring for every state change. */
export const motion = {
  fast: 180,
  chart: 700,
  /** Press feedback and sliding thumbs: quick, no bounce. */
  spring: { damping: 28, stiffness: 420, mass: 0.6 },
} as const;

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
