import { DarkTheme, DefaultTheme, type Theme } from "@react-navigation/native";

/**
 * The Filing: a warm near-black page (or warm paper in light mode), serif
 * headlines, a quiet sans for labels and a monospaced face for every figure.
 *
 * Content sits directly on the page; hairlines between rows, space between
 * sections. Ink (the text colour) is the interactive colour: buttons, selected
 * chips, the range pill. Brass is the one accent and marks things that are
 * not money: labels, the current tab, the watchlist star. Green and red are
 * reserved for money moving, and direction is always also carried by a sign,
 * arrow or word.
 */
const dark = {
  background: "#0C0B0A",
  /** Raised groups: shelf cards, sheets. */
  surface: "#161513",
  /** Chips at rest, inputs, logo discs, skeletons, caption pills. */
  surfaceRaised: "#211F1C",
  /** The hairline between rows and sections. */
  border: "#2A2723",
  borderStrong: "#3A362F",
  text: "#F3EFE7",
  /** Second lines that should still read easily. */
  textSecondary: "#B5AFA3",
  /** Captions, labels, secondary lines in rows. */
  textMuted: "#8C877D",
  /** Under 4.5:1: icons at rest, leaders, disabled states. Never running text. */
  textFaint: "#5A554C",
  /** Tab labels at rest. */
  tabInactive: "#77716A",
  placeholder: "#8C877D",
  /** Interactive: ink. */
  primary: "#F3EFE7",
  primaryMuted: "rgba(243,239,231,0.10)",
  /** Text / icons drawn on top of a primary fill. */
  onPrimary: "#0C0B0A",
  brand: "#F3EFE7",
  /** The one accent: labels, the current tab, the watchlist star. */
  accent: "#D9B26A",
  buy: "#4FD08A",
  buyMuted: "rgba(79,208,138,0.14)",
  /** Behind the key number in a headline (light mode's highlighter stroke). */
  buyHighlight: "transparent",
  /** The key number in a headline. */
  buyInk: "#4FD08A",
  onBuy: "#04170C",
  sell: "#F0605A",
  /** The key number of a sale in a headline, and the stroke behind it in light mode. */
  sellInk: "#F0605A",
  sellHighlight: "transparent",
  /** A count of new risks in a headline. */
  riskInk: "#E9B44C",
  riskHighlight: "transparent",
  sellMuted: "rgba(240,96,90,0.15)",
  onSell: "#1F0504",
  neutral: "#8C877D",
  neutralMuted: "rgba(140,135,125,0.16)",
  /** The selected thumb of a compact segmented control. */
  neutralFill: "#2E2B27",
  /** Neutral bars in charts (revenue, expected EPS). */
  barNeutral: "#655F56",
  warning: "#E9B44C",
  warningMuted: "rgba(233,180,76,0.14)",
  overlay: "rgba(0,0,0,0.72)",
};

const light: typeof dark = {
  background: "#F4EFE5",
  surface: "#FFFDF8",
  surfaceRaised: "#E7E0D2",
  border: "#DDD5C6",
  borderStrong: "#CFC6B6",
  text: "#1B1815",
  textSecondary: "#5E574D",
  textMuted: "#7A7266",
  textFaint: "#B9B0A0",
  tabInactive: "#8F8779",
  placeholder: "#7A7266",
  primary: "#1B1815",
  primaryMuted: "rgba(27,24,21,0.08)",
  onPrimary: "#F4EFE5",
  brand: "#1B1815",
  accent: "#8F6A16",
  buy: "#0E7A4E",
  buyMuted: "rgba(14,122,78,0.12)",
  buyHighlight: "#CDEBD8",
  buyInk: "#1B1815",
  onBuy: "#FFFFFF",
  sell: "#C2402A",
  sellInk: "#1B1815",
  sellHighlight: "#F5D3C8",
  riskInk: "#1B1815",
  riskHighlight: "#F3DFA6",
  sellMuted: "rgba(194,64,42,0.12)",
  onSell: "#FFFFFF",
  neutral: "#7A7266",
  neutralMuted: "rgba(122,114,102,0.14)",
  neutralFill: "#FFFDF8",
  barNeutral: "#A89F8F",
  warning: "#9A6B00",
  warningMuted: "rgba(154,107,0,0.12)",
  overlay: "rgba(27,24,21,0.45)",
};

/** The green of the logo's dot. The logo keeps it in both modes. */
export const logoGreen = "#4FD08A";

export type Scheme = "dark" | "light";
export type Palette = typeof dark;
const palettes: Record<Scheme, Palette> = { dark, light };
let scheme: Scheme = "dark";

/** The palette in use. Call before the tree renders; App remounts the tree when it changes. */
export function setScheme(next: Scheme) {
  scheme = next;
}
export function getScheme(): Scheme {
  return scheme;
}

/**
 * The current palette. Each colour is read when it is used, so the same
 * `colors.text` is paper in dark mode and ink in light mode.
 */
export const colors = {} as Palette;
for (const key of Object.keys(dark) as (keyof Palette)[]) {
  Object.defineProperty(colors, key, { enumerable: true, get: () => palettes[scheme][key] });
}

/**
 * A style sheet that follows the palette: `themed(() => StyleSheet.create({...}))`.
 * The sheet is built once per scheme, the first time one of its styles is read.
 */
export function themed<T extends object>(build: () => T): T {
  const cache: Partial<Record<Scheme, T>> = {};
  const sheet = () => (cache[scheme] ??= build());
  const out = {} as T;
  for (const key of Object.keys(sheet()) as (keyof T)[]) {
    Object.defineProperty(out, key, { enumerable: true, get: () => sheet()[key] });
  }
  return out;
}

/**
 * Three typefaces, each with one job (all bundled in assets/fonts, OFL):
 * Instrument Serif for headlines and the big number, Geist for labels,
 * controls and running text, Geist Mono for every figure, ticker and
 * small-caps label. Each weight is its own file, so `fontWeight` stays normal.
 */
export const fontFiles = {
  "Geist-Regular": require("../../assets/fonts/Geist-Regular.ttf"),
  "Geist-Medium": require("../../assets/fonts/Geist-Medium.ttf"),
  "Geist-SemiBold": require("../../assets/fonts/Geist-SemiBold.ttf"),
  "Geist-Bold": require("../../assets/fonts/Geist-Bold.ttf"),
  "InstrumentSerif-Regular": require("../../assets/fonts/InstrumentSerif-Regular.ttf"),
  "GeistMono-Regular": require("../../assets/fonts/GeistMono-Regular.ttf"),
  "GeistMono-Medium": require("../../assets/fonts/GeistMono-Medium.ttf"),
};
const face = (fontFamily: string) => ({ fontFamily, fontWeight: "normal" }) as const;
export const fonts = {
  regular: face("Geist-Regular"),
  medium: face("Geist-Medium"),
  semibold: face("Geist-SemiBold"),
  bold: face("Geist-Bold"),
  serif: face("InstrumentSerif-Regular"),
  mono: face("GeistMono-Regular"),
  monoMedium: face("GeistMono-Medium"),
} as const;

export const spacing = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24, xxl: 32 } as const;
/**
 * Corners. `xs` for small tags, `sm` for controls inside a control, `md` for
 * insets and inputs, `lg` for cards, `sheet` for the top of every sheet.
 */
export const radius = { xs: 6, sm: 8, md: 14, lg: 20, sheet: 24, pill: 999 } as const;

/**
 * The card system: the only two filled boxes. A **card** stands on the page
 * by itself (a shelf tile, an earnings headliner, a settings group); an
 * **inset** sits inside the flow of a page or inside a card (a quote, a day
 * in the earnings strip, a note). Both are the `surface` colour with no
 * border and no shadow. Cards in a shelf are `gap` apart.
 */
export const card = {
  radius: radius.lg,
  padding: spacing.lg,
  inset: { radius: radius.md, padding: 14 },
  gap: 10,
} as const;

/** Horizontal padding of every screen. */
export const gutter = 24;

/** Space above a section's heading. */
export const sectionGap = 34;

/** Height of the tab bar above the home-indicator inset. */
export const tabBarHeight = 56;

/** Size of a company logo in a list row, and the gap after it. */
export const avatarSize = 42;
export const avatarGap = 14;

/**
 * Motion. Every duration and spring in the app is one of these, so the whole
 * thing moves at one tempo. With Reduce Motion everything lands instantly.
 */
export const motion = {
  /** Fades and small state changes. */
  fast: 180,
  /** A row opening in place to show what is inside it. */
  expand: 260,
  /** A chart drawing itself in from the left. */
  chart: 700,
  /** The company chart's line bending from one range into the next. */
  morph: 520,
  /** A lead, section or row rising into place the first time a screen shows. */
  enter: 460,
  /** The gap between one row's rise and the next, and how many rows take part. */
  stagger: 40,
  staggerMax: 9,
  /** A live price ticking: its changed digits roll, and the number holds its green or red, then lets it go. */
  tick: 320,
  tickHold: 220,
  tickFade: 520,
  /** Press feedback and sliding indicators: quick, no bounce. */
  spring: { damping: 28, stiffness: 420, mass: 0.6 },
  /** The tab bar's dot travelling between tabs: a touch softer, still no overshoot to speak of. */
  dot: { damping: 24, stiffness: 300, mass: 0.7 },
  /** A sheet opening, closing or settling back after a drag. */
  sheet: { damping: 34, stiffness: 330, mass: 0.9 },
  /** A sheet leaving: it accelerates away, a little quicker than it came. */
  sheetClose: 240,
  /** One tab's page dissolving into the next, while the dot travels. */
  tab: 180,
  /** A sheet lets go when it is dragged this far of its height, or flicked this fast (points a second). */
  sheetDismiss: 0.28,
  sheetFlick: 900,
} as const;

export function navigationTheme(): Theme {
  const base = scheme === "dark" ? DarkTheme : DefaultTheme;
  return {
    ...base,
    colors: {
      ...base.colors,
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
}
