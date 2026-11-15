import { DarkTheme, DefaultTheme, type Theme } from "@react-navigation/native";
import type { ViewStyle } from "react-native";

/**
 * The Filing: a warm near-black page (or warm paper in light mode), serif
 * headlines, a quiet sans for labels and a monospaced face for every figure.
 *
 * Content sits directly on the page; hairlines between rows, space between
 * sections. Anything boxed is told from the page by its tint alone (see
 * `elevation`), never by an outline. Ink (the text colour) is the interactive colour: buttons, selected
 * chips, the range pill. Brass is the one accent and marks things that are
 * not money: labels, the current tab, the watchlist star. Green and red are
 * reserved for money moving, and direction is always also carried by a sign,
 * arrow or word.
 */
const dark = {
  /** The canvas: a warm near-black, not pure black. */
  background: "#0C0B0A",
  /** One step up. Cards, panels, sheets, the tab bar. */
  surface: "#171613",
  /** Two steps up. Chips at rest, inputs, logo discs, skeletons, caption pills, anything on a card. */
  surfaceRaised: "#24211D",
  /** One step down. Wells: an empty chart, the backdrop of a preview. */
  surfaceRecessed: "#060505",
  /** The shadow under a card and above the tab bar. Light mode only: on the dark canvas the tint does the lifting. */
  shadowCard: "none",
  shadowBar: "none",
  shadowFloat: "none",
  /** The hairline between rows and sections. */
  border: "#2A2723",
  borderStrong: "#3A362F",
  text: "#F3EFE7",
  /** Second lines that should still read easily. */
  textSecondary: "#B5AFA3",
  /** Captions, labels, secondary lines in rows. 4.5:1 or better on every step, a fresh row's tint included. */
  textMuted: "#928D83",
  /** Under 4.5:1: icons at rest, leaders, disabled states. Never running text. */
  textFaint: "#5A554C",
  /** Tab labels at rest: 4.6:1 on the bar. */
  tabInactive: "#858076",
  placeholder: "#928D83",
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
  /**
   * Loss, and an open-market sale: a soft red-orange, not an alarm red. Never
   * used for a routine sale (see `tradeTone`). 7.1:1 on the canvas.
   */
  sell: "#F2785C",
  /** The key number of a sale in a headline, and the stroke behind it in light mode. */
  sellInk: "#F2785C",
  sellHighlight: "transparent",
  /** A count of new risks in a headline. */
  riskInk: "#E9B44C",
  riskHighlight: "transparent",
  sellMuted: "rgba(242,120,92,0.15)",
  onSell: "#1F0904",
  neutral: "#928D83",
  neutralMuted: "rgba(146,141,131,0.16)",
  /** The selected thumb of a compact segmented control. */
  neutralFill: "#2E2B27",
  /** Neutral bars in charts (revenue, expected EPS). */
  barNeutral: "#655F56",
  warning: "#E9B44C",
  warningMuted: "rgba(233,180,76,0.14)",
  overlay: "rgba(0,0,0,0.72)",
  /**
   * Sectors in a fund's portfolio: identity colours for the sector bar, its
   * legend swatches and the position map, and nothing else. Never text, and
   * never the only cue: every sector is also named beside its share. Related
   * sectors share a hue in two depths (consumer, resources). 3:1 or better
   * on the page and on a card.
   */
  sectorTechnology: "#7BB9F9",
  sectorCommunication: "#BFA4F1",
  sectorDiscretionary: "#EA96BE",
  sectorStaples: "#9B5979",
  sectorHealth: "#4ACBC4",
  sectorFinancials: "#BFB85F",
  sectorIndustrials: "#4375A7",
  sectorEnergy: "#E9A368",
  sectorMaterials: "#A05E44",
  sectorRealEstate: "#617C3C",
  sectorUtilities: "#00837E",
  /** Funds, trusts and the like: a neutral. "Unclassified" has no colour: it is drawn hollow. */
  sectorFunds: "#8A857C",
};

const light: typeof dark = {
  background: "#F4EFE5",
  surface: "#FFFDF8",
  surfaceRaised: "#E7E0D2",
  surfaceRecessed: "#EBE5D8",
  shadowCard: "0px 1px 2px rgba(74,58,28,0.05), 0px 8px 22px rgba(74,58,28,0.07)",
  shadowBar: "0px -6px 18px rgba(74,58,28,0.06)",
  shadowFloat: "0px 2px 4px rgba(74,58,28,0.08), 0px 10px 24px rgba(74,58,28,0.12)",
  border: "#DDD5C6",
  borderStrong: "#CFC6B6",
  text: "#1B1815",
  textSecondary: "#5E574D",
  textMuted: "#675F54",
  textFaint: "#B9B0A0",
  tabInactive: "#736C60",
  placeholder: "#675F54",
  primary: "#1B1815",
  primaryMuted: "rgba(27,24,21,0.08)",
  onPrimary: "#F4EFE5",
  brand: "#1B1815",
  accent: "#7E5C0C",
  buy: "#0B6F46",
  buyMuted: "rgba(11,111,70,0.12)",
  buyHighlight: "#CDEBD8",
  buyInk: "#1B1815",
  onBuy: "#FFFFFF",
  /** A burnt red-orange: 5.3:1 on the page, 6.0:1 on a card. */
  sell: "#A84118",
  sellInk: "#1B1815",
  sellHighlight: "#FAE5DB",
  riskInk: "#1B1815",
  riskHighlight: "#F3DFA6",
  sellMuted: "rgba(168,65,24,0.10)",
  onSell: "#FFFFFF",
  neutral: "#675F54",
  neutralMuted: "rgba(122,114,102,0.14)",
  neutralFill: "#FFFDF8",
  barNeutral: "#A89F8F",
  warning: "#7F5800",
  warningMuted: "rgba(127,88,0,0.12)",
  overlay: "rgba(27,24,21,0.45)",
  sectorTechnology: "#4380BB",
  sectorCommunication: "#866BB4",
  sectorDiscretionary: "#AD5E85",
  sectorStaples: "#672E4C",
  sectorHealth: "#00908A",
  sectorFinancials: "#867F20",
  sectorIndustrials: "#184773",
  sectorEnergy: "#AC6A2E",
  sectorMaterials: "#6C321A",
  sectorRealEstate: "#374E11",
  sectorUtilities: "#005350",
  sectorFunds: "#857D6E",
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

const SECTOR_TOKENS: Record<string, keyof Palette> = {
  Technology: "sectorTechnology",
  "Communication Services": "sectorCommunication",
  "Consumer Discretionary": "sectorDiscretionary",
  "Consumer Staples": "sectorStaples",
  "Health Care": "sectorHealth",
  Financials: "sectorFinancials",
  Industrials: "sectorIndustrials",
  Energy: "sectorEnergy",
  Materials: "sectorMaterials",
  "Real Estate": "sectorRealEstate",
  Utilities: "sectorUtilities",
  "Funds & other": "sectorFunds",
};

/**
 * A sector's colour in the palette in use, or null for "Unclassified" (and
 * anything unknown), which is drawn hollow. Read inside a component, like
 * every colour.
 */
export function sectorColor(sector: string | null | undefined): string | null {
  const token = SECTOR_TOKENS[sector ?? ""];
  return token ? colors[token] : null;
}

/**
 * How strongly a block of the position map is washed with its sector's
 * colour (0 to 1, over a card). Lighter on paper, where the deep sector
 * tones would otherwise darken the block until grey text stopped reading:
 * the tests hold the page's text to 4.5:1 on every washed block.
 */
export function sectorTint(): number {
  return scheme === "dark" ? 0.26 : 0.15;
}

/**
 * The elevation steps. Four tints, defined once per mode, do the work that
 * outlines and hairlines used to: **recessed** (a well cut into the page),
 * **canvas** (the page), **card** (a panel standing on it) and **raised**
 * (something on a card, or floating: a chip, a pill, a logo disc). In dark
 * mode each step up is a little lighter and nothing casts a shadow; on paper
 * a card is the lightest thing on the page and also casts a soft, warm one.
 * Read inside a component or a `themed()` sheet, like every colour.
 */
export const elevation = {
  get recessed() {
    return colors.surfaceRecessed;
  },
  get canvas() {
    return colors.background;
  },
  get card() {
    return colors.surface;
  },
  get raised() {
    return colors.surfaceRaised;
  },
};

/**
 * The fill of an elevation step and, on paper, its shadow: `...lift("card")`
 * in a `themed()` sheet. "bar" is the tab bar (its shadow falls upwards) and
 * "float" something hovering over the page (the offline pill).
 */
export function lift(step: "card" | "raised" | "bar" | "float" = "card"): ViewStyle {
  const fill = step === "raised" || step === "float" ? colors.surfaceRaised : colors.surface;
  const shadow = step === "bar" ? colors.shadowBar : step === "float" ? colors.shadowFloat : colors.shadowCard;
  return shadow === "none" ? { backgroundColor: fill } : { backgroundColor: fill, boxShadow: shadow };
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
 * in the earnings strip, a note). Both are the card step of `elevation`
 * with no border; on paper a card also casts the card shadow (`lift`). Cards in a shelf are `gap` apart.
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
