import { DarkTheme, type Theme } from "@react-navigation/native";

/**
 * Black, white and one green.
 *
 * The page is true black and content sits directly on it: no cards unless a
 * group genuinely needs one, hairlines between rows, space between sections.
 * White is the only interactive colour (buttons, the active tab, selected
 * chips). Green and red are reserved for money moving (amounts, changes,
 * chart lines, trade dots); direction is always also carried by a sign,
 * arrow or word, so colour is never the only cue.
 */
export const colors = {
  background: "#000000",
  /** The rare raised group: sheets, the sign-in illustration. */
  surface: "#111113",
  /** Chips at rest, inputs, logo discs, skeletons, a pressed row. */
  surfaceRaised: "#1C1C1F",
  /** The hairline between rows and sections. */
  border: "#26262A",
  borderStrong: "#3A3A3F",
  text: "#FFFFFF",
  /** Second lines that should still read easily. 8.6:1 on black. */
  textSecondary: "#A1A1A6",
  /** Captions, labels, secondary lines in rows. 6.3:1 on black. */
  textMuted: "#8E8E93",
  /** Under 4.5:1: icons at rest, leaders, disabled states. Never running text. */
  textFaint: "#55555A",
  /** Tab labels at rest. */
  tabInactive: "#77777D",
  /** Placeholder text in inputs: 4.7:1 on the input fill. */
  placeholder: "#86868B",
  /** Interactive: white. */
  primary: "#FFFFFF",
  primaryMuted: "rgba(255,255,255,0.10)",
  /** Text / icons drawn on top of a primary fill. */
  onPrimary: "#000000",
  brand: "#FFFFFF",
  buy: "#00C873",
  buyMuted: "rgba(0,200,115,0.14)",
  onBuy: "#00160C",
  sell: "#FF5A3C",
  sellMuted: "rgba(255,90,60,0.15)",
  onSell: "#1F0700",
  neutral: "#8E8E93",
  neutralMuted: "rgba(142,142,147,0.16)",
  /** The selected thumb of a compact segmented control. */
  neutralFill: "#2C2C30",
  /** Neutral bars in charts (revenue, expected EPS): 3.3:1 on black so they read as data. */
  barNeutral: "#5F5F66",
  warning: "#FFC043",
  warningMuted: "rgba(255,192,67,0.14)",
  overlay: "rgba(0,0,0,0.72)",
} as const;

/**
 * One typeface everywhere: Geist (bundled in assets/fonts, OFL), the same on
 * iOS, Android and the web. Each weight is its own file, so `fontWeight`
 * stays normal (a platform would otherwise fake a bolder weight on top).
 * Big type is Medium, small emphasis is SemiBold; Bold is barely used.
 */
export const fontFiles = {
  "Geist-Regular": require("../../assets/fonts/Geist-Regular.ttf"),
  "Geist-Medium": require("../../assets/fonts/Geist-Medium.ttf"),
  "Geist-SemiBold": require("../../assets/fonts/Geist-SemiBold.ttf"),
  "Geist-Bold": require("../../assets/fonts/Geist-Bold.ttf"),
};
const face = (fontFamily: string) => ({ fontFamily, fontWeight: "normal" }) as const;
export const fonts = {
  regular: face("Geist-Regular"),
  medium: face("Geist-Medium"),
  semibold: face("Geist-SemiBold"),
  bold: face("Geist-Bold"),
} as const;

export const spacing = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24, xxl: 32 } as const;
export const radius = { sm: 8, md: 14, lg: 20, pill: 999 } as const;

/** Horizontal padding of every screen. */
export const gutter = 24;

/** Space above a section's heading. */
export const sectionGap = 40;

/** Height of the tab bar above the home-indicator inset. */
export const tabBarHeight = 56;

/** Size of a company logo in a list row, and the gap after it. */
export const avatarSize = 42;
export const avatarGap = 14;

/** Motion: two durations and one spring for every state change. */
export const motion = {
  fast: 180,
  chart: 700,
  /** Press feedback and sliding indicators: quick, no bounce. */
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
