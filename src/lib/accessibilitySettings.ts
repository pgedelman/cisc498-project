/**
 * Two of the phone's accessibility settings that change how the app's frame
 * is drawn (Reduce Motion has its own hook in Reanimated):
 *
 * - **Reduce Transparency**: frosted surfaces (the tab bar, a pushed page's
 *   header) become solid.
 * - **Increase Contrast**: hairlines and muted text step up a tone, and the
 *   floating tab bar gets a definite edge.
 *
 * One store for the whole app. It asks the system the first time something
 * subscribes and then follows the system's own change events, so a setting
 * flipped while the app is open is honoured at once.
 */

import { useSyncExternalStore } from "react";
import { AccessibilityInfo, Platform, StyleSheet } from "react-native";
import { colors } from "../theme";
import { contrast } from "./contrast";

export interface AccessibilitySettings {
  reduceTransparency: boolean;
  increaseContrast: boolean;
}

let settings: AccessibilitySettings = { reduceTransparency: false, increaseContrast: false };
const listeners = new Set<() => void>();
let started = false;
/** What stops following the system (for tests). */
let stop: (() => void)[] = [];

function update(patch: Partial<AccessibilitySettings>) {
  const next = { ...settings, ...patch };
  if (next.reduceTransparency === settings.reduceTransparency && next.increaseContrast === settings.increaseContrast) return;
  settings = next;
  listeners.forEach((l) => l());
}

/** The browser's media queries for the same two settings. */
const WEB_QUERIES = {
  reduceTransparency: "(prefers-reduced-transparency: reduce)",
  increaseContrast: "(prefers-contrast: more)",
} as const;

function startWeb() {
  const match = (globalThis as { matchMedia?: (q: string) => { matches: boolean; addEventListener?: (t: string, l: () => void) => void; removeEventListener?: (t: string, l: () => void) => void } }).matchMedia;
  if (typeof match !== "function") return;
  for (const key of Object.keys(WEB_QUERIES) as (keyof typeof WEB_QUERIES)[]) {
    const query = match(WEB_QUERIES[key]);
    const read = () => update({ [key]: !!query.matches });
    read();
    query.addEventListener?.("change", read);
    stop.push(() => query.removeEventListener?.("change", read));
  }
}

function startNative() {
  // Each question is asked defensively: a platform (or a test's mock) may not answer it at all.
  const ask = (question: (() => Promise<boolean>) | undefined, key: keyof AccessibilitySettings) => {
    try {
      Promise.resolve(question?.call(AccessibilityInfo))
        .then((on) => update({ [key]: !!on }))
        .catch(() => {});
    } catch {
      // Not answered: the setting stays off.
    }
  };
  const follow = (event: "reduceTransparencyChanged" | "darkerSystemColorsChanged" | "highTextContrastChanged", key: keyof AccessibilitySettings) => {
    try {
      const subscription = AccessibilityInfo.addEventListener(event, (on: boolean) => update({ [key]: !!on }));
      stop.push(() => subscription?.remove?.());
    } catch {
      // No such event here.
    }
  };
  ask(AccessibilityInfo.isReduceTransparencyEnabled, "reduceTransparency");
  follow("reduceTransparencyChanged", "reduceTransparency");
  // "Increase Contrast" on an iPhone; "High contrast text" on Android.
  if (Platform.OS === "android") {
    ask(AccessibilityInfo.isHighTextContrastEnabled, "increaseContrast");
    follow("highTextContrastChanged", "increaseContrast");
  } else {
    ask(AccessibilityInfo.isDarkerSystemColorsEnabled, "increaseContrast");
    follow("darkerSystemColorsChanged", "increaseContrast");
  }
}

function start() {
  if (started) return;
  started = true;
  if (Platform.OS === "web") startWeb();
  else startNative();
}

function subscribe(listener: () => void) {
  start();
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** The settings as they stand (false until the system has answered). */
export function accessibilitySettings(): AccessibilitySettings {
  return settings;
}

const reduceTransparency = () => settings.reduceTransparency;
const increaseContrast = () => settings.increaseContrast;

/** True while the phone's Reduce Transparency is on: draw frosted surfaces solid. */
export function useReduceTransparency(): boolean {
  return useSyncExternalStore(subscribe, reduceTransparency, reduceTransparency);
}

/** True while the phone's Increase Contrast is on: step hairlines and muted text up. */
export function useIncreaseContrast(): boolean {
  return useSyncExternalStore(subscribe, increaseContrast, increaseContrast);
}

/** The contrast Apple asks of text when Increase Contrast is on. */
export const HIGH_CONTRAST = 7;

/**
 * The colour of a quiet line of text (a label at rest, a caption): the muted
 * grey, or with Increase Contrast the first step up that holds 7:1 on the
 * page (the secondary grey in dark; ink on paper, where the secondary grey
 * falls short). Read inside a component, like every colour.
 */
export function quietText(more: boolean): string {
  if (!more) return colors.textMuted;
  return contrast(colors.textSecondary, colors.background) >= HIGH_CONTRAST ? colors.textSecondary : colors.text;
}

/** The colour of a line that is already the secondary grey: ink with Increase Contrast. */
export function secondaryText(more: boolean): string {
  return more ? colors.text : colors.textSecondary;
}

/**
 * A hairline (between rows, under a bar): the line colour at a hair's
 * width, or with Increase Contrast a full point of the faint grey, two tones
 * up, so the division is plain to see.
 */
export function hairline(more: boolean): { color: string; width: number } {
  return more ? { color: colors.textFaint, width: 1 } : { color: colors.border, width: StyleSheet.hairlineWidth };
}

/**
 * For tests: set the settings as if the system had answered (it is then not
 * asked again, so the answer stands), or pass null to forget everything.
 */
export function setAccessibilitySettingsForTest(next: Partial<AccessibilitySettings> | null) {
  if (next === null) {
    stop.forEach((s) => s());
    stop = [];
    started = false;
    settings = { reduceTransparency: false, increaseContrast: false };
    listeners.forEach((l) => l());
    return;
  }
  started = true;
  update(next);
}
