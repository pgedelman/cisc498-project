/**
 * The company page and the detail pages (fund, report, insider, member, stake,
 * watchlist) are read as sections set apart by space, not by rules: one
 * rhythm for all of them, and a section heading with no rule above it. Thin
 * dividers stay only between the rows of a list.
 *
 * The three steps come from the theme, so the lists and the detail pages share one rhythm.
 */

import type { ReactNode } from "react";
import { StyleSheet, View, type ViewStyle } from "react-native";
import { colors, gutter, spacing, themed, typeScale } from "../theme";
import { AppText } from "./AppText";
import { Touchable } from "./Touchable";

import { blockGap, rowPad, sectionGap } from "../theme";

export { blockGap, rowPad, sectionGap };

/**
 * A section's heading on a detail page: the serif title and, at its right, an
 * action ("See all") or anything small (a caption, a compact control). No rule
 * above it: the space before it (`sectionGap`) is what starts the section.
 */
export function DetailHeader({
  title,
  actionLabel,
  onAction,
  right,
  style,
}: {
  title: string;
  actionLabel?: string;
  onAction?: () => void;
  right?: ReactNode;
  style?: ViewStyle;
}) {
  return (
    <View style={[styles.header, style]}>
      <AppText variant="heading" accessibilityRole="header" style={styles.title} numberOfLines={1}>
        {title}
      </AppText>
      {actionLabel && onAction ? (
        <Touchable onPress={onAction} hitSlop={14} accessibilityRole="button" accessibilityLabel={`${actionLabel}: ${title}`} haptic="tick">
          <AppText style={styles.action}>{actionLabel}</AppText>
        </Touchable>
      ) : (
        right
      )}
    </View>
  );
}

const styles = themed(() => StyleSheet.create({
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: spacing.md,
    paddingHorizontal: gutter,
    // The heading and what it introduces: one block apart (the heading's own 36pt line holds the rest).
    marginBottom: blockGap - spacing.sm,
    minHeight: 36,
  },
  title: { flexShrink: 1 },
  action: { ...typeScale.label, color: colors.textMuted },
}));
