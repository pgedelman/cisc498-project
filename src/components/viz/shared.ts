/**
 * What the shared visuals have in common: the tones a mark may be drawn in,
 * the one way a visual arrives (once, on the UI thread, and not at all with
 * Reduce Motion) and how it speaks to a screen reader. Internal to
 * `components/viz`: screens import the visuals themselves from `./index`.
 */

import { useEffect, useState } from "react";
import type { StyleProp, ViewStyle } from "react-native";
import { cancelAnimation, Easing, type SharedValue, useReducedMotion, useSharedValue, withDelay, withTiming } from "react-native-reanimated";
import { colors, motion } from "../../theme";

/**
 * The colour of a mark, by what it means (see DESIGN.md, Colors). Read when
 * the visual is drawn, so each follows the palette in use.
 *
 * - `buy` / `sell`: money in and money out, a price up or down, a beat or a miss. Nothing else.
 * - `warning`: late, or a risk.
 * - `accent`: brass, for a share of a whole or the thing picked out. Never money.
 * - `ink`, `muted`, `faint`: three greys, strongest first, for parts that are not money
 *   (analysts' buy, hold and sell). `faint` is under 3:1 on purpose: the last and least part only.
 * - `quiet`: the calmest mark that still holds 3:1 on the page and on a card. A ranked list's bars.
 */
export type VizTone = "buy" | "sell" | "warning" | "accent" | "ink" | "muted" | "quiet" | "faint";

/** The tones that also hold 4.5:1 as text, for a figure set in words. */
export type VizTextTone = Exclude<VizTone, "quiet" | "faint">;

export function toneColor(tone: VizTone): string {
  switch (tone) {
    case "buy":
      return colors.buy;
    case "sell":
      return colors.sell;
    case "warning":
      return colors.warning;
    case "accent":
      return colors.accent;
    case "ink":
      return colors.text;
    case "muted":
      return colors.textMuted;
    case "quiet":
      return colors.holdingTo;
    case "faint":
      return colors.textFaint;
  }
}

/** What is left of a whole once its parts are drawn: a ring's remainder, the days a filer did not use. */
export function restColor(): string {
  return colors.holdingRest;
}

/** How long a visual takes to arrive: the app's entrance. */
export const VIZ_MS = motion.enter;
/** The same curve as a CSS transition, for the two drawings a browser makes itself. */
export const VIZ_CSS_EASING = "cubic-bezier(0.16, 1, 0.3, 1)";

export interface Arrival {
  /** 0 before the visual has arrived, 1 once it is drawn. Read it in an animated style or hand it to Skia. */
  progress: SharedValue<number>;
  /** False when nothing will move (Reduce Motion, or `animate={false}`): the visual can be drawn with plain views. */
  moving: boolean;
}

/**
 * A visual's arrival: `progress` runs from 0 to 1 once, eased out, on the UI
 * thread. Whether it moves is decided when the visual mounts (as `Rise` does):
 * a later render never restarts it, and with Reduce Motion or
 * `animate={false}` it is simply drawn. `ready` holds the start until the
 * visual knows its size.
 */
export function useArrival(animate: boolean, delay: number, ready = true): Arrival {
  const reduceMotion = useReducedMotion();
  const [moving] = useState(() => animate && !reduceMotion);
  const progress = useSharedValue(moving ? 0 : 1);
  useEffect(() => {
    if (!moving || !ready) return;
    progress.value = withDelay(Math.max(0, delay), withTiming(1, { duration: VIZ_MS, easing: Easing.out(Easing.exp) }));
    return () => cancelAnimation(progress);
    // The delay is read when the visual starts: changing it later does not play the arrival again.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [moving, ready, progress]);
  return { progress, moving };
}

/**
 * How a visual meets a screen reader: one image that says its fact in words,
 * or nothing at all when the sentence beside it already says it
 * (`decorative`) or there is nothing to say.
 */
export function spoken(label: string | null | undefined, decorative: boolean | undefined) {
  if (decorative || !label) {
    return { accessible: false, accessibilityElementsHidden: true, importantForAccessibility: "no-hide-descendants", "aria-hidden": true } as const;
  }
  return { accessible: true, accessibilityRole: "image", accessibilityLabel: label } as const;
}

/** The props every visual shares. */
export interface VizCommonProps {
  /**
   * What a screen reader says, when the sentence built from the data is not
   * the right one. Every visual writes its own from its data by default.
   */
  accessibilityLabel?: string;
  /**
   * The words beside the visual already say everything it shows (a hero's
   * sentence, a row's own label): hide it from screen readers.
   */
  decorative?: boolean;
  /**
   * Grow or draw in once when it first appears. On by default. Pass false in
   * a list row that mounts while scrolling, so only the first screenful
   * moves (the rule `Rise` follows). Read once, when the visual mounts.
   * Reduce Motion always wins: nothing moves.
   */
  animate?: boolean;
  /** Milliseconds to wait before it starts, to follow something else onto the screen. */
  delay?: number;
  /** Where it sits: margins and the like. Every visual but the ring and the dots fills the width it is given. */
  style?: StyleProp<ViewStyle>;
  testID?: string;
}

/** A percentage as it is written everywhere in the app: one decimal, none when it is ".0". */
export function percentText(percent: number): string {
  return `${percent.toFixed(1).replace(/\.0$/, "")}%`;
}

type SkiaModule = typeof import("@shopify/react-native-skia");
let skiaModule: SkiaModule | null | undefined;

/**
 * Skia, or null where its engine is not installed. On a phone it always is.
 * In a unit test there is no native module and importing Skia throws, which
 * would take down every screen that imports a visual; so the two drawings
 * that need it (the ring and the strip) ask for it here, when they are first
 * drawn, and draw their plain fallback without it. A test that wants to see
 * what they draw mocks "@shopify/react-native-skia" as usual.
 */
export function loadSkia(): SkiaModule | null {
  if (skiaModule === undefined) {
    try {
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      skiaModule = require("@shopify/react-native-skia") as SkiaModule;
    } catch {
      skiaModule = null;
    }
  }
  return skiaModule;
}
