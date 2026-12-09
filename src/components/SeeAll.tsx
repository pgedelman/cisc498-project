/**
 * Long lists on a detail page show their first few rows and a "See all (N)"
 * under them that opens the rest in place: a page is read in a few screens,
 * never scrolled through 187 rows to reach what is under the list.
 */

import { Ionicons } from "@expo/vector-icons";
import { useState } from "react";
import { StyleSheet } from "react-native";
import { colors, fonts, gutter, spacing, themed } from "../theme";
import { AppText } from "./AppText";
import { Touchable } from "./Touchable";

/** Rows a list shows before "See all". */
export const LIST_SHOWN = 8;

/**
 * The rows to show: the first `shown` until the list is opened. A list only
 * one row longer than that shows whole (a "See all" that reveals one row is
 * a tap wasted).
 */
export function firstRows<T>(rows: readonly T[], open: boolean, shown = LIST_SHOWN): { rows: readonly T[]; more: boolean } {
  if (open || rows.length <= shown + 1) return { rows, more: false };
  return { rows: rows.slice(0, shown), more: true };
}

/** A list that opens in place: the rows to show, whether there are more, and the tap that shows them. */
export function useSeeAll<T>(rows: readonly T[], shown = LIST_SHOWN) {
  const [open, setOpen] = useState(false);
  return { ...firstRows(rows, open, shown), open: () => setOpen(true) };
}

/** "See all (N)": opens the rest of a list in place. */
export function SeeAll({ count, onPress, label, testID }: { count: number; onPress: () => void; /** What the list is, for screen readers ("trades"). */ label?: string; testID?: string }) {
  return (
    <Touchable
      onPress={onPress}
      haptic="tick"
      scale={0.98}
      style={styles.button}
      accessibilityRole="button"
      accessibilityLabel={`See all ${count}${label ? ` ${label}` : ""}`}
      testID={testID ?? "see-all"}
    >
      <AppText style={styles.text}>{`See all (${count})`}</AppText>
      <Ionicons name="chevron-down" size={14} color={colors.textMuted} />
    </Touchable>
  );
}

const styles = themed(() => StyleSheet.create({
  button: { flexDirection: "row", alignItems: "center", gap: 6, alignSelf: "flex-start", marginLeft: gutter, minHeight: 44, paddingRight: spacing.md },
  text: { ...fonts.medium, fontSize: 15, lineHeight: 21, color: colors.textSecondary },
}));
