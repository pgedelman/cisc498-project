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
  /** The canvas: a warm near-black in the brass family, not pure black. */
  background: "#0E0D0B",
  /** One step up. Cards, panels, sheets, the tab bar. */
  surface: "#191714",
  /** Two steps up. Chips at rest, inputs, logo discs, skeletons, caption pills, anything on a card. */
  surfaceRaised: "#26231E",
  /** One step down. Wells: an empty chart, the backdrop of a preview. */
  surfaceRecessed: "#080706",
  /**
   * Depth. On the dark canvas nothing casts a shadow: a raised surface is told
   * by its tint and by a line of light along its top edge, as if lit from
   * above (an inset highlight, never an outline). The bar's light falls on
   * its top edge; something floating also sits on a soft dark shadow.
   */
  shadowCard: "inset 0px 1px 0px rgba(255,248,235,0.055)",
  shadowBar: "inset 0px 1px 0px rgba(255,248,235,0.06)",
  shadowFloat: "inset 0px 1px 0px rgba(255,248,235,0.07), 0px 8px 24px rgba(0,0,0,0.45)",
  /**
   * The 1px ring inside every logo disc and monogram, so mixed logos read as
   * one set: the line colour, so a white disc meets the black in a soft step
   * instead of a hard cut, and a black disc still shows its edge.
   */
  logoRing: "#2C2924",
  /** Over a logo in dark mode: a breath of the page (5%), so a white logo is never brighter than the ink. */
  logoDim: "rgba(14,13,11,0.05)",
  /** The hairline between rows and sections. */
  border: "#2C2924",
  borderStrong: "#3C3831",
  text: "#F3EFE7",
  /** Second lines that should still read easily. */
  textSecondary: "#B5AFA3",
  /** Captions, labels, secondary lines in rows. 4.5:1 or better on every step, a fresh row's tint included. */
  textMuted: "#958F85",
  /** Under 4.5:1: icons at rest, leaders, disabled states. Never running text. */
  textFaint: "#5A554C",
  /** Tab labels at rest: 4.6:1 on the bar. */
  tabInactive: "#888379",
  /**
   * The frosted bars on an iPhone (the tab bar, a pushed screen's header):
   * this colour at 90% over a blur of what scrolls beneath, so a hint of it
   * shows through and every label still holds 4.5:1 (see `src/lib/frost.ts`).
   * The page colour in dark; the card colour on paper, as the solid bar was.
   */
  frost: "#0E0D0B",
  placeholder: "#958F85",
  /** Interactive: ink. */
  primary: "#F3EFE7",
  primaryMuted: "rgba(243,239,231,0.10)",
  /** Text / icons drawn on top of a primary fill. */
  onPrimary: "#0E0D0B",
  brand: "#F3EFE7",
  /** The one accent: labels, the current tab, the watchlist star. */
  accent: "#D9B26A",
  /** A softened green: money in reads as calm, not as an alarm. 7.6:1 even on a raised fill. */
  buy: "#5BC98F",
  buyMuted: "rgba(91,201,143,0.14)",
  /** The key number in a headline. */
  buyInk: "#5BC98F",
  onBuy: "#04170C",
  /**
   * Loss, and an open-market sale: a soft red-orange, not an alarm red. Never
   * used for a routine sale (see `tradeTone`). A soft coral: 7.5:1 on the canvas.
   */
  sell: "#EE8466",
  /** The key number of a sale in a headline. */
  sellInk: "#EE8466",
  /** A count of new risks in a headline. */
  riskInk: "#E9B44C",
  sellMuted: "rgba(238,132,102,0.15)",
  onSell: "#1F0904",
  neutral: "#958F85",
  neutralMuted: "rgba(149,143,133,0.16)",
  /** The selected thumb of a compact segmented control. */
  neutralFill: "#302D28",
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
  /**
   * A fund's positions in its donut: one hue by rank, from brass for the
   * largest to a warm grey for the eighth (`holdingColor`), every step 3:1 or
   * better on the page and on a card. "Everything else" is the faint grey.
   */
  holdingFrom: "#D9B26A",
  holdingTo: "#6E675C",
  holdingRest: "#3A362F",
};

const light: typeof dark = {
  /** Warm paper, a touch creamier than plain off-white. */
  background: "#F5EEE2",
  surface: "#FFFCF5",
  surfaceRaised: "#E8E0D0",
  surfaceRecessed: "#ECE4D6",
  /**
   * Printed, not floated: a faint edge where the sheet meets the page, a
   * crisp contact shadow and a wide, warm ambient one that never reaches far.
   */
  shadowCard: "0px 0px 0px 0.5px rgba(74,58,28,0.07), 0px 1px 1.5px rgba(74,58,28,0.07), 0px 10px 24px -8px rgba(74,58,28,0.16)",
  shadowBar: "0px -0.5px 0px rgba(74,58,28,0.08), 0px -8px 20px -6px rgba(74,58,28,0.10)",
  shadowFloat: "0px 0px 0px 0.5px rgba(74,58,28,0.08), 0px 2px 4px rgba(74,58,28,0.08), 0px 12px 28px -6px rgba(74,58,28,0.20)",
  logoRing: "#DED5C3",
  logoDim: "rgba(0,0,0,0)",
  border: "#DED5C3",
  borderStrong: "#D0C6B3",
  text: "#1B1815",
  textSecondary: "#5E574D",
  textMuted: "#645C51",
  textFaint: "#B9B0A0",
  tabInactive: "#716A5E",
  frost: "#FFFCF5",
  placeholder: "#645C51",
  primary: "#1B1815",
  primaryMuted: "rgba(27,24,21,0.08)",
  onPrimary: "#F5EEE2",
  brand: "#1B1815",
  accent: "#7E5C0C",
  /** A softened deep green: 5.7:1 on the page, 5.0:1 on a raised fill. */
  buy: "#1C6A4A",
  buyMuted: "rgba(28,106,74,0.12)",
  buyInk: "#1C6A4A",
  onBuy: "#FFFFFF",
  /** A softened burnt red-orange: 5.3:1 on the page, 6.0:1 on a card. */
  sell: "#A2462A",
  sellInk: "#A2462A",
  riskInk: "#7F5800",
  sellMuted: "rgba(162,70,42,0.10)",
  onSell: "#FFFFFF",
  neutral: "#645C51",
  neutralMuted: "rgba(122,114,102,0.14)",
  neutralFill: "#FFFCF5",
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
  holdingFrom: "#6E4F0A",
  holdingTo: "#8F877A",
  holdingRest: "#D6CEBF",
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

/** The two colours mixed `t` of the way from `a` to `b` (both "#RRGGBB"). */
export function mixColor(a: string, b: string, t: number): string {
  const ch = (h: string, i: number) => parseInt(h.slice(1 + i * 2, 3 + i * 2), 16);
  return `#${[0, 1, 2].map((i) => Math.round(ch(a, i) * (1 - t) + ch(b, i) * t).toString(16).padStart(2, "0")).join("").toUpperCase()}`;
}

/**
 * The colour of a fund's position in its donut, by rank (0 the largest) out
 * of `count` named positions: one hue, brass fading to a warm grey, so the
 * order reads at a glance and colour never pretends to be a category. Null
 * rank is "Everything else". Read inside a component, like every colour.
 */
export function holdingColor(rank: number | null, count = 8): string {
  if (rank === null) return colors.holdingRest;
  return mixColor(colors.holdingFrom, colors.holdingTo, count <= 1 ? 0 : Math.min(1, rank / (count - 1)));
}

/**
 * The elevation steps. Four tints, defined once per mode, do the work that
 * outlines and hairlines used to: **recessed** (a well cut into the page),
 * **canvas** (the page), **card** (a panel standing on it) and **raised**
 * (something on a card, or floating: a chip, a pill, a logo disc). In dark
 * mode each step up is a little lighter and catches a line of light along its
 * top edge, and nothing casts a shadow but what floats; on paper a card is the
 * lightest thing on the page and is printed on it: a faint edge, a crisp
 * contact shadow and a soft, warm one.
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
  return { backgroundColor: fill, boxShadow: shadow };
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

/**
 * The type scale: five roles and the figures. Every size in the app is one of
 * these (a chart's axis may stay at 11). Colours are added where used.
 *
 * Instrument Serif is set a little tight at its sizes (-0.7 at 34, -0.2 at 24);
 * every Geist role uses its tabular figures.
 *
 * - **display**: Instrument Serif 34/38. A screen's title, the hero lead. (The
 *   company price, `HERO` in AppText, may stay larger.)
 * - **headline**: Instrument Serif 24/28. Section titles, lead sentences.
 * - **body**: Geist 15/21. Running text, a row's first line.
 * - **label**: Geist 13/18, muted. Captions, labels, chips.
 * - **small**: Geist 12/16, muted. A row's second line, footnotes.
 * - **number** / **numberSmall**: Geist Mono 15/21 and 13/18.
 */
/**
 * Geist's tabular figures: every digit one width, so a count or a date in a
 * Geist line lines up with the one above it like the mono figures do.
 */
const TNUM: ("tabular-nums")[] = ["tabular-nums"];

export const typeScale = {
  display: { ...fonts.serif, fontSize: 34, lineHeight: 38, letterSpacing: -0.7 },
  headline: { ...fonts.serif, fontSize: 24, lineHeight: 28, letterSpacing: -0.2 },
  body: { ...fonts.regular, fontSize: 15, lineHeight: 21, fontVariant: TNUM },
  bodyStrong: { ...fonts.semibold, fontSize: 15, lineHeight: 21, letterSpacing: -0.1, fontVariant: TNUM },
  label: { ...fonts.regular, fontSize: 13, lineHeight: 18, fontVariant: TNUM },
  labelStrong: { ...fonts.medium, fontSize: 13, lineHeight: 18, fontVariant: TNUM },
  small: { ...fonts.regular, fontSize: 12, lineHeight: 16, fontVariant: TNUM },
  smallStrong: { ...fonts.medium, fontSize: 12, lineHeight: 16, fontVariant: TNUM },
  number: { ...fonts.monoMedium, fontSize: 15, lineHeight: 21 },
  numberSmall: { ...fonts.mono, fontSize: 13, lineHeight: 18 },
  /** A chart's axis only. */
  axis: { ...fonts.mono, fontSize: 11, lineHeight: 14 },
} as const;

/** Every font size the scale allows (the company price aside). */
export const TYPE_SIZES: readonly number[] = [11, 12, 13, 15, 24, 34];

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

/**
 * The three spaces of a page, so every screen breathes the same way. Whitespace
 * does the work rules used to: sections are told apart by `sectionGap`, never
 * by a line across the page; hairlines are kept for between list rows.
 *
 * - **sectionGap** (40): between one section and the next, above its heading.
 * - **blockGap** (16): between blocks inside a section (a heading and its
 *   first row, a lead and its list, a chart and its caption).
 * - **rowPad** (14): above and below the text of a list row.
 */
export const sectionGap = 40;
export const blockGap = 16;
export const rowPad = 14;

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
