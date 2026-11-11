/**
 * Small layout primitives shared by every screen: large screen titles,
 * section headers, hairline dividers, monogram avatars and value pills.
 */

import { type ReactNode, useState } from "react";
import { Image, Pressable, StyleSheet, View, type ViewStyle } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import type { Tone } from "../lib/signal";
import { colors, fonts, gutter, radius, spacing, tileRadius } from "../theme";
import { Ionicons } from "@expo/vector-icons";
import { AppText } from "./AppText";

/** Large left-aligned title at the top of a tab (scrolls with the content). */
export function ScreenHeader({ title, subtitle, right }: { title: string; subtitle?: string; right?: ReactNode }) {
  const insets = useSafeAreaInsets();
  return (
    <View style={[styles.screenHeader, { paddingTop: insets.top + spacing.md }]}>
      <View style={styles.screenHeaderRow}>
        <AppText variant="title" accessibilityRole="header" style={styles.flex}>
          {title}
        </AppText>
        {right}
      </View>
      {subtitle ? <AppText variant="body" color={colors.textSecondary}>{subtitle}</AppText> : null}
    </View>
  );
}

export function SectionHeader({
  title,
  actionLabel,
  onAction,
  style,
}: {
  title: string;
  actionLabel?: string;
  onAction?: () => void;
  style?: ViewStyle;
}) {
  return (
    <View style={[styles.sectionHeader, style]}>
      <AppText variant="heading" accessibilityRole="header">
        {title}
      </AppText>
      {actionLabel && onAction ? (
        <Pressable onPress={onAction} hitSlop={10} accessibilityRole="button" style={styles.actionRow}>
          <AppText style={styles.action}>{actionLabel}</AppText>
          <Ionicons name="chevron-forward" size={14} color={colors.textMuted} />
        </Pressable>
      ) : null}
    </View>
  );
}

/** A raised panel: one step lighter than the page, 20pt corners, no outline. For featured things, not list rows. */
export function Card({ children, style, padded = true }: { children: ReactNode; style?: ViewStyle | ViewStyle[]; padded?: boolean }) {
  return <View style={[styles.card, padded && styles.cardPadded, style]}>{children}</View>;
}

export function Divider({ inset = 0, style }: { inset?: number; style?: ViewStyle }) {
  return <View style={[styles.divider, { marginLeft: inset }, style]} />;
}

/** Muted brand-like colours for companies without a logo, picked by ticker so they stay stable. */
const MONOGRAM_COLORS = ["#2E3A5C", "#43305C", "#5C3044", "#5C4530", "#2F4F45", "#2A4858", "#4D4D2A", "#5C3333"];

export function monogramColor(ticker: string | null | undefined): string {
  let h = 0;
  for (const ch of ticker ?? "") h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return MONOGRAM_COLORS[h % MONOGRAM_COLORS.length];
}

/**
 * A company's logo (when the backend has one) filling a rounded tile, like an app icon; otherwise a quiet
 * monogram with the ticker's first letters. A logo that fails to load falls
 * back to the monogram.
 */
export function TickerAvatar({
  ticker,
  size = 40,
  logoUrl,
}: {
  ticker: string | null | undefined;
  size?: number;
  logoUrl?: string | null;
}) {
  const [failed, setFailed] = useState(false);
  const letters = (ticker ?? "?").replace(/[^A-Za-z0-9]/g, "").slice(0, (ticker ?? "").length <= 2 ? 2 : 1).toUpperCase();
  if (logoUrl && !failed) {
    return (
      <View
        style={[styles.avatar, styles.logoBox, { width: size, height: size, borderRadius: tileRadius(size) }]}
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
      >
        <Image
          source={{ uri: logoUrl }}
          style={{ width: size, height: size }}
          resizeMode="cover"
          onError={() => setFailed(true)}
        />
        <View pointerEvents="none" style={[styles.logoEdge, { borderRadius: tileRadius(size) }]} />
      </View>
    );
  }
  const tint = monogramColor(ticker);
  return (
    <View
      style={[styles.avatar, { width: size, height: size, borderRadius: tileRadius(size), backgroundColor: tint }]}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      <AppText style={[styles.avatarText, { fontSize: size * 0.4 }]}>{letters || "?"}</AppText>
    </View>
  );
}

const pillFill: Record<Tone, { bg: string; fg: string }> = {
  buy: { bg: colors.buy, fg: colors.onPrimary },
  sell: { bg: colors.sell, fg: colors.onPrimary },
  neutral: { bg: colors.neutralFill, fg: colors.text },
};

/** Solid value pill: green for buying, red for selling. Used sparingly (Watchlist, market tiles). */
export function ValuePill({ text, tone, minWidth = 72 }: { text: string; tone: Tone; minWidth?: number }) {
  const fill = pillFill[tone];
  return (
    <View style={[styles.pill, { backgroundColor: fill.bg, minWidth }]}>
      <AppText style={[styles.pillText, { color: fill.fg }]} tabular numberOfLines={1}>
        {text}
      </AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  screenHeader: { paddingHorizontal: gutter, paddingBottom: spacing.md, gap: 2 },
  screenHeaderRow: { flexDirection: "row", alignItems: "center", gap: spacing.md },
  sectionHeader: {
    flexDirection: "row",
    alignItems: "baseline",
    justifyContent: "space-between",
    paddingHorizontal: gutter,
    marginBottom: spacing.md,
  },
  actionRow: { flexDirection: "row", alignItems: "center", gap: 2 },
  action: { ...fonts.medium, fontSize: 15, color: colors.textSecondary, letterSpacing: -0.1 },
  card: { backgroundColor: colors.surface, borderRadius: radius.lg },
  cardPadded: { padding: spacing.lg },
  divider: { height: StyleSheet.hairlineWidth, backgroundColor: colors.border },
  avatar: { backgroundColor: colors.surfaceRaised, alignItems: "center", justifyContent: "center" },
  logoBox: { backgroundColor: "#FFFFFF", overflow: "hidden" },
  /** A hairline inside the tile so white logos don't bleed into nothing and dark ones keep an edge. */
  logoEdge: { position: "absolute", top: 0, left: 0, right: 0, bottom: 0, borderWidth: StyleSheet.hairlineWidth, borderColor: "rgba(255,255,255,0.16)" },
  chip: { flexDirection: "row", alignItems: "center", alignSelf: "flex-start", height: 26, paddingHorizontal: 8, borderRadius: 8 },
  chipText: { ...fonts.semibold, fontSize: 14, letterSpacing: -0.1 },
  avatarText: { ...fonts.semibold, color: colors.text, letterSpacing: -0.2 },
  pill: {
    height: 30,
    paddingHorizontal: 10,
    borderRadius: radius.sm,
    alignItems: "center",
    justifyContent: "center",
  },
  pillText: { ...fonts.semibold, fontSize: 13.5, letterSpacing: -0.1 },
  changeText: { ...fonts.semibold },
  amount: { ...fonts.semibold, letterSpacing: -0.4, lineHeight: 22 },
  skeletonRow: { flexDirection: "row", alignItems: "center", gap: spacing.md, paddingHorizontal: gutter, height: 68 },
  skeletonText: { flex: 1, gap: 8 },
});

/** "+1.24%" on a green or red fill; a dash when unknown. */
export function ChangePill({ change, minWidth = 72 }: { change: number | null | undefined; minWidth?: number }) {
  const known = change !== null && change !== undefined && Number.isFinite(change);
  const tone: Tone = !known || change === 0 ? "neutral" : change! > 0 ? "buy" : "sell";
  const text = known ? `${change! > 0 ? "+" : change! < 0 ? "\u2212" : ""}${Math.abs(change! * 100).toFixed(2)}%` : "\u2014";
  return <ValuePill text={text} tone={tone} minWidth={minWidth} />;
}

/** "▲ 1.24%" on a soft green or red tint: the change beside a big price. */
export function ChangeChip({ change, digits = 2, suffix }: { change: number | null | undefined; digits?: number; suffix?: string }) {
  if (change === null || change === undefined || !Number.isFinite(change)) return null;
  const up = change >= 0;
  return (
    <View style={[styles.chip, { backgroundColor: up ? colors.buyMuted : colors.sellMuted }]}>
      <AppText style={[styles.chipText, { color: up ? colors.buy : colors.sell }]} tabular numberOfLines={1}>
        {up ? "\u25b2" : "\u25bc"} {Math.abs(change * 100).toFixed(digits)}%{suffix ? ` ${suffix}` : ""}
      </AppText>
    </View>
  );
}

/** "+12.4%" in green / red text. */
export function ChangeText({ change, style }: { change: number | null | undefined; style?: object }) {
  if (change === null || change === undefined || !Number.isFinite(change)) return null;
  const up = change >= 0;
  return (
    <AppText variant="caption" color={up ? colors.buy : colors.sell} style={[styles.changeText, style]} tabular>
      {up ? "\u25b2" : "\u25bc"} {Math.abs(change * 100).toFixed(1)}%
    </AppText>
  );
}

/** Grey placeholder block shown while data loads. */
export function Skeleton({ width, height, radius: r = 8, style }: { width: number | `${number}%`; height: number; radius?: number; style?: ViewStyle }) {
  return <View style={[{ width, height, borderRadius: r, backgroundColor: colors.surfaceRaised }, style]} />;
}

/** Placeholder rows for a list that is loading. */
export function SkeletonRows({ rows = 6 }: { rows?: number }) {
  return (
    <View accessibilityLabel="Loading" accessibilityRole="progressbar">
      {Array.from({ length: rows }, (_, i) => (
        <View key={i} style={styles.skeletonRow}>
          <Skeleton width={40} height={40} radius={tileRadius(40)} />
          <View style={styles.skeletonText}>
            <Skeleton width="45%" height={12} />
            <Skeleton width="70%" height={10} />
          </View>
          <Skeleton width={64} height={28} />
        </View>
      ))}
    </View>
  );
}

/** A signed amount as coloured text ("+$3.0M" green, "\u2212$450K" red), for trade lists. */
export function AmountText({ text, tone, size = 17 }: { text: string; tone: Tone; size?: number }) {
  const color = tone === "buy" ? colors.buy : tone === "sell" ? colors.sell : colors.text;
  return (
    <AppText tabular style={[styles.amount, { color, fontSize: size }]} numberOfLines={1}>
      {text}
    </AppText>
  );
}
