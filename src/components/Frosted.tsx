import { BlurView } from "expo-blur";
import { type ComponentType, useContext } from "react";
import { HeaderHeightContext } from "@react-navigation/elements";
import { Platform, StyleSheet, View, type ViewProps, type ViewStyle } from "react-native";
import { SafeAreaInsetsContext } from "react-native-safe-area-context";
import { hairline, useIncreaseContrast, useReduceTransparency } from "../lib/accessibilitySettings";
import { tabBarRoom } from "../lib/chrome";
import { FROST_ALPHA, FROST_BLUR } from "../lib/frost";
import { colors, getScheme, themed } from "../theme";

/**
 * Whether a pushed page's header is frosted: on an iPhone, where the blur is
 * the system's own and each page starts under the header with the system's
 * inset. Android and the web keep a solid header, and nothing scrolls under it.
 */
export const FROSTED = Platform.OS === "ios";

/**
 * Where a surface can blur what is behind it: an iPhone (the system's blur)
 * and the web (the browser's `backdrop-filter`). Android keeps solid fills:
 * a blur there is costly or unreliable. The floating tab bar is frosted
 * wherever this is true.
 */
export const BLURS = Platform.OS === "ios" || Platform.OS === "web";

/**
 * THE ONE SWITCH for Liquid Glass. On an iPhone running iOS 26 or later the
 * floating tab bar is the system's own glass (`GlassView` from
 * expo-glass-effect) instead of the frosted fill. Nobody can see it until the
 * app runs on such a phone, so if it looks wrong there, set this to `false`
 * and every phone gets the frosted bar, which is what the web demo shows.
 */
export const LIQUID_GLASS = true;

type GlassViewProps = ViewProps & { glassEffectStyle?: "regular" | "clear"; tintColor?: string; colorScheme?: "auto" | "light" | "dark"; isInteractive?: boolean };
interface GlassModule {
  GlassView: ComponentType<GlassViewProps>;
  isLiquidGlassAvailable?: () => boolean;
  isGlassEffectAPIAvailable?: () => boolean;
}

let glass: GlassModule | null | undefined;

/**
 * expo-glass-effect, when the switch is on, the phone is an iPhone and the
 * system has Liquid Glass (iOS 26 and later, checked with the package's own
 * two questions). Null everywhere else, and when the package is not
 * installed or its native half is missing: the bar is then frosted. Asked
 * once.
 */
function loadGlass(): GlassModule | null {
  if (glass !== undefined) return glass;
  glass = null;
  if (!LIQUID_GLASS || Platform.OS !== "ios") return glass;
  try {
    // Inside a try on purpose: the bundler treats it as optional, so a checkout without the package still builds.
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const found = require("expo-glass-effect") as GlassModule | undefined;
    if (found?.GlassView && found.isLiquidGlassAvailable?.() === true && found.isGlassEffectAPIAvailable?.() !== false) glass = found;
  } catch {
    glass = null;
  }
  return glass;
}

/** True where the floating tab bar is drawn as the system's Liquid Glass. */
export function liquidGlass(): boolean {
  return loadGlass() !== null;
}

/** For tests: ask again whether Liquid Glass is there. */
export function resetLiquidGlassForTest() {
  glass = undefined;
}

/** "#0E0D0B" at `alpha`, as "rgba(14,13,11,alpha)". */
function rgba(hex: string, alpha: number): string {
  const n = parseInt(hex.slice(1, 7), 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${alpha})`;
}

/**
 * A bar's background: a blur of what scrolls beneath it behind the bar's
 * tint at 90% (`colors.frost` unless `tint` says otherwise), so a hint of the
 * page moves under it and its labels hold 4.5:1 whatever passes
 * (`src/lib/frost.ts`). Solid where the bar is not frosted, and whenever the
 * phone's Reduce Transparency is on. Fills its parent; takes no touches.
 *
 * `glass` asks for the system's Liquid Glass where the phone has it
 * (`LIQUID_GLASS`); Reduce Transparency still wins.
 */
export function FrostedFill({
  edge,
  style,
  tint,
  radius = 0,
  blur = FROSTED,
  glass: wantGlass = false,
}: {
  /** Where the bar meets the page: a hairline of light (dark) or shadow (paper) runs there. None for a bar that floats. */
  edge: "top" | "bottom" | "none";
  style?: ViewStyle;
  /** The bar's own colour, when it is not the frost colour. */
  tint?: string;
  /** Corners, for a bar that is not edge to edge. */
  radius?: number;
  /** Whether this bar blurs what is under it here (a header: an iPhone only; the tab bar: wherever a blur is cheap). */
  blur?: boolean;
  glass?: boolean;
}) {
  const reduceTransparency = useReduceTransparency();
  const more = useIncreaseContrast();
  const fill = tint ?? colors.frost;
  const shape = radius ? { borderRadius: radius, overflow: "hidden" as const } : null;
  const line =
    edge === "none" ? null : (
      <View style={[styles.edge, edge === "top" ? styles.edgeTop : styles.edgeBottom, more ? { height: hairline(true).width, backgroundColor: hairline(true).color } : null]} />
    );

  if (reduceTransparency || !blur) {
    return (
      <View pointerEvents="none" style={[StyleSheet.absoluteFill, shape, { backgroundColor: fill }, style]} testID="frosted-solid">
        {line}
      </View>
    );
  }
  const liquid = wantGlass ? loadGlass() : null;
  if (liquid) {
    const Glass = liquid.GlassView;
    return (
      <View pointerEvents="none" style={[StyleSheet.absoluteFill, style]} testID="frosted-glass">
        {/* The glass takes its own corners (it is not clipped by a parent), and the app's mode, which may differ from the phone's. */}
        <Glass style={[StyleSheet.absoluteFill, radius ? { borderRadius: radius } : null]} glassEffectStyle="regular" colorScheme={getScheme()} tintColor={rgba(fill, GLASS_TINT)} />
        {line}
      </View>
    );
  }
  return (
    <View pointerEvents="none" style={[StyleSheet.absoluteFill, shape, style]} testID="frosted-blur">
      <BlurView intensity={FROST_BLUR} tint={getScheme() === "dark" ? "dark" : "light"} style={[StyleSheet.absoluteFill, radius ? { borderRadius: radius } : null]} />
      <View style={[StyleSheet.absoluteFill, { backgroundColor: rgba(fill, FROST_ALPHA) }]} />
      {line}
    </View>
  );
}

/** How much of the bar's own colour tints the system's glass: enough to keep it the app's surface, not so much that it stops being glass. */
const GLASS_TINT = 0.55;

/** How far a pushed screen's content starts under its frosted header (0 where the header is solid). */
export function useHeaderSpace(): number {
  const height = useContext(HeaderHeightContext);
  return FROSTED ? height ?? 0 : 0;
}

/**
 * How far a tab's content must reach past the floating tab bar so its last
 * row can scroll clear of it: from the bottom of the screen to the bar's top
 * (`tabBarRoom`). The bar floats over the page on every platform.
 */
export function useTabBarSpace(): number {
  const bottom = useContext(SafeAreaInsetsContext)?.bottom ?? 0;
  return tabBarRoom(bottom);
}

const styles = themed(() => StyleSheet.create({
  edge: { position: "absolute", left: 0, right: 0, height: StyleSheet.hairlineWidth, backgroundColor: getScheme() === "dark" ? "rgba(255,248,235,0.08)" : "rgba(74,58,28,0.12)" },
  edgeTop: { top: 0 },
  edgeBottom: { bottom: 0 },
}));
