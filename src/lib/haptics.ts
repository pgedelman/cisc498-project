/**
 * Touch feedback. A light tick when a selection changes (tabs, segments,
 * chips, chart scrub) and a soft tap when something is committed (buttons,
 * watchlist). Silent on web and never allowed to throw.
 */

import * as Haptics from "expo-haptics";
import { Platform } from "react-native";

const enabled = Platform.OS !== "web";

export function tick(): void {
  if (enabled) Haptics.selectionAsync().catch(() => {});
}

export function tap(): void {
  if (enabled) Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
}

export function success(): void {
  if (enabled) Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
}
