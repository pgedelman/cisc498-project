/**
 * Small layout primitives shared by every screen: large screen titles,
 * section headers, hairline dividers, company logos, value pills, round icon
 * buttons and loading skeletons.
 */

import { Ionicons } from "@expo/vector-icons";
import { type ComponentProps, type ReactNode, useEffect, useState } from "react";
import { Image, type StyleProp, StyleSheet, View, type ViewStyle } from "react-native";
import Animated, {
  cancelAnimation,
  Easing,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withRepeat,
  withTiming,
} from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import type { Tone } from "../lib/signal";
import { avatarSize, colors, display, fonts, gutter, radius, spacing } from "../theme";
import { AppText } from "./AppText";
import { Touchable } from "./Touchable";

type IconName = ComponentProps<typeof Ionicons>["name"];

/** Large left-aligned title at the top of a tab (scrolls with the content). */
export function ScreenHeader({ title, subtitle, right }: { title: string; subtitle?: string; right?: ReactNode }) {
  const insets = useSafeAreaInsets();
  return (
    <View style={[styles.screenHeader, { paddingTop: insets.top + spacing.sm }]}>
      <View style={styles.screenHeaderRow}>
        <View style={styles.flex}>
          <AppText variant="title" accessibilityRole="header" numberOfLines={1}>
            {title}
          </AppText>
          {subtitle ? <AppText variant="caption" color={colors.textSecondary}>{subtitle}</AppText> : null}
        </View>
        {right}
      </View>
    </View>
  );
}

export function SectionHeader({
  title,
  actionLabel,
  onAction,
  right,
  style,
}: {
  title: string;
  actionLabel?: string;
  onAction?: () => void;
  /** Anything else on the heading's right: a segmented control, a caption. */
  right?: ReactNode;
  style?: ViewStyle;
}) {
  return (
    <View style={[styles.sectionHeader, style]}>
      <AppText variant="heading" accessibilityRole="header" style={styles.flexShrink} numberOfLines={1}>
        {title}
      </AppText>
      {actionLabel && onAction ? (
        <Touchable onPress={onAction} hitSlop={12} accessibilityRole="button" style={styles.actionRow} haptic="tick">
          <AppText style={styles.action}>{actionLabel}</AppText>
          <Ionicons name="chevron-forward" size={14} color={colors.textMuted} />
        </Touchable>
      ) : (
        right
      )}
    </View>
  );
}

/** A raised panel: one step lighter than the page, 24pt corners, no outline. For featured things, not list rows. */
export function Card({ children, style, padded = true }: { children: ReactNode; style?: StyleProp<ViewStyle>; padded?: boolean }) {
  return <View style={[styles.card, padded && styles.cardPadded, style]}>{children}</View>;
}

export function Divider({ inset = 0, style }: { inset?: number; style?: ViewStyle }) {
  return <View style={[styles.divider, { marginLeft: inset }, style]} />;
}

/** The hairline between two list rows, inset to where the row's text starts. */
export function RowDivider() {
  return <Divider inset={gutter + avatarSize + spacing.md} />;
}

/** Deep brand-like colours for companies without a logo, picked by ticker so they stay stable. */
const MONOGRAM_COLORS = ["#2C3F78", "#4A3275", "#6B2F55", "#6A4A2A", "#245A4C", "#22536B", "#4E5326", "#6B3434"];

export function monogramColor(ticker: string | null | undefined): string {
  let h = 0;
  for (const ch of ticker ?? "") h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return MONOGRAM_COLORS[h % MONOGRAM_COLORS.length];
}

/**
 * A company's logo (when the backend has one) on a white disc; otherwise a
 * quiet monogram with the ticker's first letters. A logo that fails to load
 * falls back to the monogram.
 */
export function TickerAvatar({
  ticker,
  size = avatarSize,
  logoUrl,
}: {
  ticker: string | null | undefined;
  size?: number;
  logoUrl?: string | null;
}) {
  const [failed, setFailed] = useState(false);
  const clean = (ticker ?? "?").replace(/[^A-Za-z0-9]/g, "");
  const letters = clean.slice(0, clean.length <= 2 ? 2 : 1).toUpperCase();
  const shape = { width: size, height: size, borderRadius: size / 2 };
  if (logoUrl && !failed) {
    return (
      <View style={[styles.avatar, styles.logoBox, shape]} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
        <Image
          source={{ uri: logoUrl }}
          style={{ width: size * 0.62, height: size * 0.62 }}
          resizeMode="contain"
          onError={() => setFailed(true)}
        />
      </View>
    );
  }
  return (
    <View
      style={[styles.avatar, shape, { backgroundColor: monogramColor(ticker) }]}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      <AppText style={[styles.avatarText, { fontSize: size * (letters.length > 1 ? 0.34 : 0.4), lineHeight: size * 0.5 }]}>
        {letters || "?"}
      </AppText>
    </View>
  );
}

/** The signed-in person as a disc with their initial; opens the account screen. */
export function UserAvatar({ email, size = 40 }: { email?: string | null; size?: number }) {
  const initial = (email ?? "").trim().charAt(0).toUpperCase();
  return (
    <View style={[styles.userAvatar, { width: size, height: size, borderRadius: size / 2 }]}>
      {initial ? (
        <AppText style={[styles.userInitial, { fontSize: size * 0.4, lineHeight: size * 0.52 }]}>{initial}</AppText>
      ) : (
        <Ionicons name="person" size={size * 0.45} color={colors.text} />
      )}
    </View>
  );
}

/** A round 40pt button holding one icon, on a soft fill (search, add, close). */
export function IconButton({
  icon,
  onPress,
  label,
  filled = false,
  size = 40,
  color,
  testID,
}: {
  icon: IconName;
  onPress: () => void;
  label: string;
  /** White fill with a dark icon: the screen's one primary action. */
  filled?: boolean;
  size?: number;
  color?: string;
  testID?: string;
}) {
  return (
    <Touchable
      onPress={onPress}
      scale={0.92}
      haptic="tick"
      hitSlop={4}
      style={[styles.iconButton, { width: size, height: size, borderRadius: size / 2 }, filled && styles.iconButtonFilled]}
      accessibilityRole="button"
      accessibilityLabel={label}
      testID={testID}
    >
      <Ionicons name={icon} size={size * 0.5} color={color ?? (filled ? colors.onPrimary : colors.text)} />
    </Touchable>
  );
}

const pillTone: Record<Tone, { bg: string; fg: string }> = {
  buy: { bg: colors.buyMuted, fg: colors.buy },
  sell: { bg: colors.sellMuted, fg: colors.sell },
  neutral: { bg: colors.neutralMuted, fg: colors.textSecondary },
};

/** A value on a soft tint of its own colour: mint for up, coral for down. */
export function ValuePill({ text, tone, minWidth = 72 }: { text: string; tone: Tone; minWidth?: number }) {
  const t = pillTone[tone];
  return (
    <View style={[styles.pill, { backgroundColor: t.bg, minWidth }]}>
      <AppText style={[styles.pillText, { color: t.fg }]} tabular numberOfLines={1}>
        {text}
      </AppText>
    </View>
  );
}

/**
 * How every price move is written: a triangle for the direction, then the
 * size ("▲ 1.24%", "▼ 0.76%"). Dollar amounts use a sign instead ("+$3.0M").
 */
export function changeLabel(change: number, digits = 2): string {
  return `${change >= 0 ? "▲" : "▼"} ${Math.abs(change * 100).toFixed(digits)}%`;
}

/** "▲ 1.24%" on a soft mint or coral tint; a dash when unknown. */
export function ChangePill({ change, minWidth = 72 }: { change: number | null | undefined; minWidth?: number }) {
  const known = change !== null && change !== undefined && Number.isFinite(change);
  const tone: Tone = !known || change === 0 ? "neutral" : change! > 0 ? "buy" : "sell";
  return <ValuePill text={known ? changeLabel(change!) : "—"} tone={tone} minWidth={minWidth} />;
}

/** "▲ 12.4%" in mint / coral text. */
export function ChangeText({ change, style }: { change: number | null | undefined; style?: object }) {
  if (change === null || change === undefined || !Number.isFinite(change)) return null;
  return (
    <AppText variant="caption" color={change >= 0 ? colors.buy : colors.sell} style={[styles.changeText, style]} tabular>
      {changeLabel(change, 1)}
    </AppText>
  );
}

/** A signed amount as coloured text ("+$3.0M" mint, "−$450K" coral), for trade lists. */
export function AmountText({ text, tone, size = 15 }: { text: string; tone: Tone; size?: number }) {
  const color = tone === "buy" ? colors.buy : tone === "sell" ? colors.sell : colors.text;
  return (
    <AppText tabular style={[styles.amount, { color, fontSize: size }]} numberOfLines={1}>
      {text}
    </AppText>
  );
}

/** Placeholder block shown while data loads; it breathes slowly so the screen reads as working, not broken. */
export function Skeleton({ width, height, radius: r = 8, style }: { width: number | `${number}%`; height: number; radius?: number; style?: ViewStyle }) {
  const reduceMotion = useReducedMotion();
  const pulse = useSharedValue(1);
  useEffect(() => {
    if (reduceMotion) return;
    pulse.value = withRepeat(withTiming(0.45, { duration: 900, easing: Easing.inOut(Easing.quad) }), -1, true);
    return () => cancelAnimation(pulse);
  }, [reduceMotion, pulse]);
  const animated = useAnimatedStyle(() => ({ opacity: pulse.value }));
  return <Animated.View style={[{ width, height, borderRadius: r, backgroundColor: colors.surfaceRaised }, style, animated]} />;
}

/** Placeholder rows for a list that is loading. */
export function SkeletonRows({ rows = 6 }: { rows?: number }) {
  return (
    <View accessibilityLabel="Loading" accessibilityRole="progressbar">
      {Array.from({ length: rows }, (_, i) => (
        <View key={i} style={styles.skeletonRow}>
          <Skeleton width={avatarSize} height={avatarSize} radius={avatarSize / 2} />
          <View style={styles.skeletonText}>
            <Skeleton width="38%" height={13} />
            <Skeleton width="64%" height={11} />
          </View>
          <Skeleton width={68} height={26} />
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  flexShrink: { flexShrink: 1 },
  screenHeader: { paddingHorizontal: gutter, paddingBottom: spacing.md },
  screenHeaderRow: { flexDirection: "row", alignItems: "center", gap: spacing.sm, minHeight: 44 },
  sectionHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: spacing.md,
    paddingHorizontal: gutter,
    marginBottom: spacing.md,
    minHeight: 28,
  },
  actionRow: { flexDirection: "row", alignItems: "center", gap: 2 },
  action: { ...fonts.semibold, fontSize: 14, color: colors.textSecondary },
  card: { backgroundColor: colors.surface, borderRadius: radius.lg },
  cardPadded: { padding: spacing.lg },
  divider: { height: StyleSheet.hairlineWidth, backgroundColor: colors.border },
  avatar: { alignItems: "center", justifyContent: "center", overflow: "hidden" },
  logoBox: { backgroundColor: "#FFFFFF" },
  avatarText: { ...fonts.semibold, color: colors.text, letterSpacing: -0.2, textAlign: "center" },
  userAvatar: { backgroundColor: colors.surfaceRaised, alignItems: "center", justifyContent: "center" },
  userInitial: { ...fonts.semibold, color: colors.text, textAlign: "center" },
  iconButton: { backgroundColor: colors.surface, alignItems: "center", justifyContent: "center" },
  iconButtonFilled: { backgroundColor: colors.primary },
  pill: { height: 28, paddingHorizontal: 9, borderRadius: radius.sm, alignItems: "center", justifyContent: "center" },
  pillText: { ...display.semibold, fontSize: 12, letterSpacing: -0.2 },
  changeText: { ...fonts.semibold },
  amount: { ...display.semibold, letterSpacing: -0.3, lineHeight: 20 },
  skeletonRow: { flexDirection: "row", alignItems: "center", gap: spacing.md, paddingHorizontal: gutter, height: 68 },
  skeletonText: { flex: 1, gap: 8 },
});
