/**
 * Page chrome for the signed-in app:
 *
 *   ┌ InsiderPulse ─────── [ main options ] ──────── (search) ( ) ┐   TopBar
 *   [ secondary options ]                                             SecondaryBar
 *   ┌─────────────────────────────────────────────────────────────┐
 *   │ panel                                                       │   Panel
 *   └─────────────────────────────────────────────────────────────┘
 *
 * Long virtualized lists can't sit inside a single <Panel>, so they are drawn
 * as PanelTop + one PanelSlice per row + PanelBottom, which line up into the
 * same bordered box. `panelList()` wires that up for a FlatList / SectionList.
 */

import { Ionicons } from "@expo/vector-icons";
import type { BottomTabBarProps } from "@react-navigation/bottom-tabs";
import { type ComponentProps, type ComponentType, type ReactNode, useState } from "react";
import { Pressable, StyleSheet, useWindowDimensions, View, type ViewStyle } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { colors, fonts, gutter, radius, spacing } from "../theme";
import { AppText } from "./AppText";
import { TickerSearchModal } from "./TickerSearchModal";
import { Divider } from "./ui";

/** Content never grows wider than this on large screens. */
export const CONTENT_MAX_WIDTH = 1200;
/** Below this width the brand name and the main-option labels collapse. */
const COMPACT_WIDTH = 720;

type IconName = ComponentProps<typeof Ionicons>["name"];
const TAB_ICONS: Record<string, IconName> = {
  Home: "home-outline",
  Insiders: "pulse-outline",
  Filings: "document-text-outline",
  Earnings: "calendar-outline",
  Watchlist: "star-outline",
};

/** Full-width top navigation: brand, main options, search and the profile placeholder. */
export function TopBar({ state, descriptors, navigation }: BottomTabBarProps) {
  const insets = useSafeAreaInsets();
  const compact = useWindowDimensions().width < COMPACT_WIDTH;
  const [searchOpen, setSearchOpen] = useState(false);
  const activeName = state.routes[state.index]?.name;

  const go = (name: string, key: string) => {
    const event = navigation.emit({ type: "tabPress", target: key, canPreventDefault: true });
    if (activeName !== name && !event.defaultPrevented) navigation.navigate(name);
  };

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
          {state.routes.map((route) => {
            const selected = route.name === activeName;
            const title = descriptors[route.key]?.options.title ?? route.name;
            return (
              <Pressable
                key={route.key}
                onPress={() => go(route.name, route.key)}
                accessibilityRole="tab"
                accessibilityLabel={title}
                accessibilityState={{ selected }}
                style={({ pressed, hovered }: { pressed: boolean; hovered?: boolean }) => [
                  styles.mainOption,
                  compact && styles.mainOptionCompact,
                  selected && styles.mainOptionSelected,
                  !selected && (pressed || hovered) && styles.mainOptionHover,
                ]}
                testID={`nav-${route.name}`}
              >
                {compact ? (
                  <Ionicons
                    name={TAB_ICONS[route.name] ?? "ellipse-outline"}
                    size={19}
                    color={selected ? colors.primary : colors.textMuted}
                  />
                ) : (
                  <AppText style={[styles.mainOptionText, selected && styles.mainOptionTextSelected]}>{title}</AppText>
                )}
              </Pressable>
            );
          })}
        </View>

        <View style={[styles.side, styles.sideRight]}>
          <Pressable
            onPress={() => setSearchOpen(true)}
            style={({ pressed }) => [styles.iconButton, pressed && styles.pressed]}
            accessibilityRole="button"
            accessibilityLabel="Search stocks"
            testID="header-search"
          >
            <Ionicons name="search" size={20} color={colors.text} />
          </Pressable>
          <Pressable
            onPress={() => navigation.navigate("Settings")}
            accessibilityRole="button"
            accessibilityLabel="Account and settings"
            style={({ pressed }) => [styles.profile, pressed && styles.pressed]}
            testID="header-account"
          />
        </View>
      </View>
      <TickerSearchModal
        visible={searchOpen}
        onClose={() => setSearchOpen(false)}
        onOpen={(company) => {
          setSearchOpen(false);
          navigation.navigate("CompanyDetail", { companyId: company.id, ticker: company.ticker });
        }}
      />
    </View>
  );
}

/** Row of page-specific options under the top bar, left-aligned. */
export function SecondaryBar({ children, right }: { children?: ReactNode; right?: ReactNode }) {
  return (
    <View style={styles.secondary}>
      <View style={styles.secondaryMain}>{children}</View>
      {right ? <View style={styles.secondaryRight}>{right}</View> : null}
    </View>
  );
}

/** Title row of a panel, with an optional action ("See all ›") or element on the right. */
export function PanelHeader({
  title,
  right,
  actionLabel,
  onAction,
}: {
  title?: string;
  right?: ReactNode;
  actionLabel?: string;
  onAction?: () => void;
}) {
  if (!title && !right && !actionLabel) return null;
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
      {actionLabel && onAction ? (
        <Pressable onPress={onAction} hitSlop={10} accessibilityRole="button" style={styles.action}>
          <AppText style={styles.actionText}>{actionLabel}</AppText>
          <Ionicons name="chevron-forward" size={14} color={colors.primary} />
        </Pressable>
      ) : null}
    </View>
  );
}

type HeaderProps = { title?: string; right?: ReactNode; actionLabel?: string; onAction?: () => void };

/** Full-width bordered content box. */
export function Panel({ children, style, ...header }: HeaderProps & { children?: ReactNode; style?: ViewStyle }) {
  return (
    <View style={[styles.panel, style]}>
      <PanelHeader {...header} />
      {children}
    </View>
  );
}

/** Opening edge of a panel whose rows are rendered by a list. */
export function PanelTop({ children, ...header }: HeaderProps & { children?: ReactNode }) {
  return (
    <View style={[styles.slice, styles.sliceTop]}>
      <PanelHeader {...header} />
      {children}
    </View>
  );
}

/** Wraps one list row so it sits inside the panel's side borders. */
export function PanelSlice({ children }: { children?: ReactNode }) {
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

// One stable wrapper per separator component, so rows don't remount each render.
const wrappedSeparators = new WeakMap<ComponentType, ComponentType>();
function inPanelSeparator(Separator: ComponentType): ComponentType {
  let wrapped = wrappedSeparators.get(Separator);
  if (!wrapped) {
    wrapped = function PanelSeparator() {
      return (
        <PanelSlice>
          <Separator />
        </PanelSlice>
      );
    };
    wrappedSeparators.set(Separator, wrapped);
  }
  return wrapped;
}

/**
 * Props that turn a FlatList / SectionList into: secondary options, any
 * panels in `before`, then one panel holding the list. Wrap each rendered row
 * (and section header) in <PanelSlice> yourself.
 */
export function panelList({
  secondary,
  secondaryRight,
  before,
  intro,
  separator,
  empty,
  footer,
  ...header
}: HeaderProps & {
  secondary?: ReactNode;
  secondaryRight?: ReactNode;
  before?: ReactNode;
  /** Shown under the panel title, above the first row. */
  intro?: ReactNode;
  separator?: ComponentType;
  empty?: ReactNode;
  footer?: ReactNode;
}) {
  return {
    contentContainerStyle: pageContent,
    ListHeaderComponent: (
      <View>
        {secondary || secondaryRight ? <SecondaryBar right={secondaryRight}>{secondary}</SecondaryBar> : <View style={styles.topGap} />}
        {before}
        <PanelTop {...header}>
          {intro}
          <Divider />
        </PanelTop>
      </View>
    ),
    ItemSeparatorComponent: separator ? inPanelSeparator(separator) : undefined,
    ListEmptyComponent: <PanelSlice>{empty}</PanelSlice>,
    ListFooterComponent: <PanelBottom>{footer}</PanelBottom>,
  };
}

const PANEL_GAP = spacing.lg;

const styles = StyleSheet.create({
  flex: { flex: 1 },
  pressed: { opacity: 0.6 },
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
  topInnerCompact: { paddingHorizontal: spacing.md, gap: spacing.sm },
  side: { flex: 1, flexDirection: "row", alignItems: "center", gap: spacing.sm },
  sideRight: { justifyContent: "flex-end", gap: spacing.xs },
  logo: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: colors.primary,
    alignItems: "center",
    justifyContent: "center",
  },
  brand: { ...fonts.bold, fontSize: 17, color: colors.text, letterSpacing: -0.3 },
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
  mainOptionCompact: { paddingHorizontal: 10, paddingVertical: 7 },
  mainOptionHover: { backgroundColor: colors.surfaceRaised },
  mainOptionSelected: { backgroundColor: colors.primaryMuted },
  mainOptionText: { ...fonts.semibold, fontSize: 14, color: colors.textMuted },
  mainOptionTextSelected: { color: colors.primary },
  iconButton: { width: 36, height: 36, alignItems: "center", justifyContent: "center" },
  profile: {
    width: 34,
    height: 34,
    borderRadius: 17,
    borderWidth: 1.5,
    borderColor: colors.textFaint,
    backgroundColor: colors.surfaceRaised,
  },
  secondary: {
    flexDirection: "row",
    alignItems: "center",
    flexWrap: "wrap",
    gap: spacing.md,
    paddingVertical: spacing.lg,
  },
  secondaryMain: { flexShrink: 1, minWidth: 0, gap: spacing.sm },
  secondaryRight: { marginLeft: "auto", flexDirection: "row", alignItems: "center", gap: spacing.sm },
  topGap: { height: spacing.lg },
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
  action: { flexDirection: "row", alignItems: "center", gap: 2 },
  actionText: { ...fonts.semibold, fontSize: 14, color: colors.primary },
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
