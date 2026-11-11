/**
 * Page chrome for the signed-in app:
 *
 *   ┌ InsiderPulse ─────── [ main options ] ─────────── ( ) ┐   TopBar
 *   [ secondary options ]                                       SecondaryBar
 *   ┌───────────────────────────────────────────────────────┐
 *   │ panel                                                 │   Panel
 *   └───────────────────────────────────────────────────────┘
 *
 * Long virtualized lists can't sit inside a single <Panel>, so they are drawn
 * as PanelTop + one PanelSlice per row + PanelBottom, which line up into the
 * same bordered box.
 */

import { Ionicons } from "@expo/vector-icons";
import type { BottomTabBarProps } from "@react-navigation/bottom-tabs";
import type { ReactNode } from "react";
import { Pressable, StyleSheet, useWindowDimensions, View, type ViewStyle } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { colors, fonts, gutter, radius, spacing } from "../theme";
import { AppText } from "./AppText";

/** Content never grows wider than this on large screens. */
export const CONTENT_MAX_WIDTH = 1200;
const COMPACT_WIDTH = 640;

/** Route shown behind the profile circle instead of in the main options. */
const PROFILE_ROUTE = "Settings";

/** Full-width top navigation: brand, main options, profile placeholder. */
export function TopBar({ state, descriptors, navigation }: BottomTabBarProps) {
  const insets = useSafeAreaInsets();
  const compact = useWindowDimensions().width < COMPACT_WIDTH;
  const activeName = state.routes[state.index]?.name;

  const go = (name: string, key: string) => {
    const event = navigation.emit({ type: "tabPress", target: key, canPreventDefault: true });
    if (activeName !== name && !event.defaultPrevented) navigation.navigate(name);
  };

  const profile = state.routes.find((r) => r.name === PROFILE_ROUTE);
  const profileActive = activeName === PROFILE_ROUTE;

  return (
    <View style={[styles.topBar, { paddingTop: insets.top }]}>
      <View style={[styles.topInner, compact && styles.topInnerCompact]}>
        <View style={styles.side} accessibilityRole="header" accessibilityLabel="InsiderPulse">
          <View style={styles.logo}>
            <Ionicons name="pulse" size={16} color={colors.onPrimary} />
          </View>
          {compact ? null : <AppText style={styles.brand}>InsiderPulse</AppText>}
        </View>

        <View style={styles.mainOptions} accessibilityRole="tablist">
          {state.routes
            .filter((r) => r.name !== PROFILE_ROUTE)
            .map((route) => {
              const selected = route.name === activeName;
              const title = descriptors[route.key]?.options.title ?? route.name;
              return (
                <Pressable
                  key={route.key}
                  onPress={() => go(route.name, route.key)}
                  accessibilityRole="tab"
                  accessibilityState={{ selected }}
                  style={({ pressed, hovered }: { pressed: boolean; hovered?: boolean }) => [
                    styles.mainOption,
                    selected && styles.mainOptionSelected,
                    !selected && (pressed || hovered) && styles.mainOptionHover,
                  ]}
                  testID={`nav-${route.name}`}
                >
                  <AppText style={[styles.mainOptionText, selected && styles.mainOptionTextSelected]}>{title}</AppText>
                </Pressable>
              );
            })}
        </View>

        <View style={[styles.side, styles.sideRight]}>
          {profile ? (
            <Pressable
              onPress={() => go(profile.name, profile.key)}
              accessibilityRole="button"
              accessibilityLabel="Account and settings"
              accessibilityState={{ selected: profileActive }}
              style={[styles.profile, profileActive && styles.profileActive]}
              testID="nav-profile"
            />
          ) : null}
        </View>
      </View>
    </View>
  );
}

/** Row of page-specific options under the top bar, left-aligned. */
export function SecondaryBar({ children, right }: { children?: ReactNode; right?: ReactNode }) {
  return (
    <View style={styles.secondary}>
      <View style={styles.secondaryMain}>{children}</View>
      {right}
    </View>
  );
}

function PanelHeader({ title, right }: { title?: string; right?: ReactNode }) {
  if (!title && !right) return null;
  return (
    <View style={styles.panelHeader}>
      {title ? (
        <AppText variant="heading" accessibilityRole="header" style={styles.flex}>
          {title}
        </AppText>
      ) : (
        <View style={styles.flex} />
      )}
      {right}
    </View>
  );
}

/** Full-width bordered content box. */
export function Panel({
  title,
  right,
  children,
  style,
}: {
  title?: string;
  right?: ReactNode;
  children?: ReactNode;
  style?: ViewStyle;
}) {
  return (
    <View style={[styles.panel, style]}>
      <PanelHeader title={title} right={right} />
      {children}
    </View>
  );
}

/** Opening edge of a panel whose rows are rendered by a list. */
export function PanelTop({ title, right, children }: { title?: string; right?: ReactNode; children?: ReactNode }) {
  return (
    <View style={[styles.slice, styles.sliceTop]}>
      <PanelHeader title={title} right={right} />
      {children}
    </View>
  );
}

/** Wraps one list row so it sits inside the panel's side borders. */
export function PanelSlice({ children }: { children: ReactNode }) {
  return <View style={styles.slice}>{children}</View>;
}

/** Closing edge of a list panel. */
export function PanelBottom({ children }: { children?: ReactNode }) {
  return <View style={[styles.slice, styles.sliceBottom]}>{children}</View>;
}

/** contentContainerStyle for every page's scroller. */
export const pageContent: ViewStyle = {
  flexGrow: 1,
  width: "100%",
  maxWidth: CONTENT_MAX_WIDTH,
  alignSelf: "center",
  paddingHorizontal: gutter,
  paddingBottom: spacing.xxl,
};

const PANEL_GAP = spacing.lg;

const styles = StyleSheet.create({
  flex: { flex: 1 },
  topBar: {
    backgroundColor: colors.background,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
  },
  topInner: {
    width: "100%",
    maxWidth: CONTENT_MAX_WIDTH,
    alignSelf: "center",
    height: 60,
    paddingHorizontal: gutter,
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
  },
  topInnerCompact: { paddingHorizontal: spacing.md },
  side: { flex: 1, flexDirection: "row", alignItems: "center", gap: spacing.sm },
  sideRight: { justifyContent: "flex-end" },
  logo: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: colors.primary,
    alignItems: "center",
    justifyContent: "center",
  },
  brand: { fontFamily: fonts.bold, fontSize: 17, color: colors.text, letterSpacing: -0.3 },
  mainOptions: {
    flexDirection: "row",
    alignItems: "center",
    gap: 2,
    padding: 3,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  mainOption: { paddingHorizontal: 14, paddingVertical: 7, borderRadius: radius.sm },
  mainOptionHover: { backgroundColor: colors.surfaceRaised },
  mainOptionSelected: { backgroundColor: colors.primaryMuted },
  mainOptionText: { fontFamily: fonts.semibold, fontSize: 14, color: colors.textMuted },
  mainOptionTextSelected: { color: colors.primary },
  profile: {
    width: 34,
    height: 34,
    borderRadius: 17,
    borderWidth: 1.5,
    borderColor: colors.textFaint,
    backgroundColor: colors.surfaceRaised,
  },
  profileActive: { borderColor: colors.primary },
  secondary: {
    flexDirection: "row",
    alignItems: "center",
    flexWrap: "wrap",
    gap: spacing.md,
    paddingVertical: spacing.lg,
  },
  secondaryMain: { flexShrink: 1, minWidth: 0 },
  panel: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.lg,
    overflow: "hidden",
    marginBottom: PANEL_GAP,
  },
  panelHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
    paddingHorizontal: gutter,
    paddingTop: spacing.lg,
    paddingBottom: spacing.md,
  },
  slice: {
    backgroundColor: colors.surface,
    borderLeftWidth: 1,
    borderRightWidth: 1,
    borderColor: colors.border,
  },
  sliceTop: {
    borderTopWidth: 1,
    borderTopLeftRadius: radius.lg,
    borderTopRightRadius: radius.lg,
  },
  sliceBottom: {
    borderBottomWidth: 1,
    borderBottomLeftRadius: radius.lg,
    borderBottomRightRadius: radius.lg,
    minHeight: spacing.md,
    marginBottom: PANEL_GAP,
  },
});
