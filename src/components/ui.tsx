/**
 * Small layout primitives shared by every screen: screen titles, section
 * headings, hairlines, company logos, icon buttons, coloured figures and
 * loading skeletons.
 */

import { Ionicons } from "@expo/vector-icons";
import { type ComponentProps, memo, type ReactNode, useContext, useEffect, useState } from "react";
import { Image, type StyleProp, StyleSheet, type TextStyle, View, type ViewProps, type ViewStyle } from "react-native";
import Animated, {
  cancelAnimation,
  Easing,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withRepeat,
  withTiming,
} from "react-native-reanimated";
import { SafeAreaInsetsContext, useSafeAreaInsets } from "react-native-safe-area-context";
import { STALE_AFTER, staleness } from "../lib/freshness";
import type { Tone } from "../lib/signal";
import { avatarGap, avatarSize, card, colors, fonts, gutter, radius, spacing, themed, lift } from "../theme";
import { HERO_LOGO, HeroSourceContext, rememberedLogo, useHeroSource, useHeroTarget } from "./HeroFlight";
import { AppText } from "./AppText";
import { KeyholeMark } from "./KeyholeMark";
import { Touchable } from "./Touchable";

type IconName = ComponentProps<typeof Ionicons>["name"];

/**
 * The top bar of every tab: the Keyhole P and the name on the left, the
 * screen's actions on the right. Scrolls with the content.
 */
export function BrandBar({ right, inset = true }: { right?: ReactNode; /** False when the screen already keeps clear of the status bar itself. */ inset?: boolean }) {
  const insets = useSafeAreaInsets();
  return (
    <View style={[styles.brandBar, { paddingTop: (inset ? insets.top : 0) + spacing.sm }]}>
      <View style={styles.brand} accessible accessibilityLabel="InsiderPulse">
        <KeyholeMark height={24} />
        <AppText style={styles.wordmark} numberOfLines={1}>InsiderPulse</AppText>
      </View>
      {right}
    </View>
  );
}

/** The top of a tab: the brand bar, then the large title (both scroll with the content). */
export function ScreenHeader({ title, right, aside, inset = true }: { title: string; right?: ReactNode; /** Something small at the right end of the title's line: a status pill, an info button. */ aside?: ReactNode; /** False when the screen already keeps clear of the status bar itself. */ inset?: boolean }) {
  return (
    <View>
      <BrandBar right={right} inset={inset} />
      <View style={styles.screenHeader}>
        <AppText variant="title" accessibilityRole="header" numberOfLines={1} style={styles.flex}>
          {title}
        </AppText>
        {aside ? <View style={styles.screenAside}>{aside}</View> : null}
      </View>
    </View>
  );
}

/**
 * Bottom padding for a pushed screen's scroll content: the usual space plus
 * the home indicator, so the last line never sits under it. (Tab screens end
 * at the tab bar, which keeps clear of the indicator itself.)
 */
export function useBottomSpace(extra: number = spacing.xxl): number {
  // Read from the context directly: a screen rendered without the provider gets the plain space.
  return (useContext(SafeAreaInsetsContext)?.bottom ?? 0) + extra;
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
  /** Anything else on the heading's right: a compact control, a caption. */
  right?: ReactNode;
  style?: ViewStyle;
}) {
  return (
    <View style={[styles.sectionHeader, style]}>
      <AppText variant="heading" accessibilityRole="header" style={styles.flexShrink} numberOfLines={1}>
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

/**
 * The app's filled box, in its two sizes (see `card` in the theme): a card
 * that stands by itself, or an `inset` inside a page or another card. Rare:
 * content normally sits on the page with hairlines between rows.
 */
export function Card({ children, style, padded = true, inset = false, ...rest }: ViewProps & { padded?: boolean; inset?: boolean }) {
  return <View {...rest} style={[cardStyle(inset ? "inset" : "card", padded), style]}>{children}</View>;
}

/** The card's look as a style, for a card that is pressable (a `Touchable`) or animated. */
export function cardStyle(kind: "card" | "inset" = "card", padded = true): StyleProp<ViewStyle> {
  return kind === "inset" ? [styles.inset, padded && styles.insetPadded] : [styles.card, padded && styles.cardPadded];
}

export function Divider({ inset = 0, style }: { inset?: number; style?: ViewStyle }) {
  return <View style={[styles.divider, { marginLeft: inset }, style]} />;
}

/** The hairline between two list rows, gutter to gutter. */
export function RowDivider() {
  return <View style={[styles.divider, { marginHorizontal: gutter }]} />;
}

/** Logo addresses that failed to load in this run of the app: a recycled row goes straight to the letters instead of asking again. */
const failedLogos = new Set<string>();

/**
 * A company's logo (when the backend has one) on a white disc; otherwise the
 * ticker's first letters on a quiet dark disc. A logo that fails to load falls
 * back to the letters. Memoised: a row redrawing for a new price or time
 * does not touch its logo.
 */
export const TickerAvatar = memo(function TickerAvatar({
  ticker,
  size = avatarSize,
  logoUrl,
}: {
  ticker: string | null | undefined;
  size?: number;
  logoUrl?: string | null;
}) {
  const [failedNow, setFailed] = useState(false);
  const failed = failedNow || (!!logoUrl && failedLogos.has(logoUrl));
  // A logo can lift off and travel to the company page when its company is opened (see HeroFlight).
  const hero = useHeroSource(ticker, logoUrl);
  const clean = (ticker ?? "?").replace(/[^A-Za-z0-9]/g, "");
  const letters = clean.slice(0, clean.length <= 2 ? 2 : 1).toUpperCase();
  const shape = { width: size, height: size, borderRadius: size / 2, opacity: hero.hidden ? 0 : 1 };
  if (logoUrl && !failed) {
    return (
      <View ref={hero.ref} collapsable={false} style={[styles.avatar, styles.logoBox, shape]} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
        <Image
          source={{ uri: logoUrl, cache: "force-cache" }}
          style={{ width: size, height: size }}
          resizeMode="cover"
          resizeMethod="resize"
          fadeDuration={0}
          onError={() => {
            failedLogos.add(logoUrl);
            setFailed(true);
          }}
        />
      </View>
    );
  }
  return (
    <View ref={hero.ref} collapsable={false} style={[styles.avatar, shape]} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <AppText allowFontScaling={false} style={[styles.avatarText, { fontSize: size * (letters.length > 1 ? 0.33 : 0.38), lineHeight: size * 0.5 }]}>
        {letters || "?"}
      </AppText>
    </View>
  );
});

/**
 * The logo at the top of a company page: where a logo that lifted off a row
 * lands. It stays unseen while its copy is in the air, so there are never
 * two. Before the page's own data has loaded it shows the logo the row had.
 */
export function HeroLogo({ ticker, logoUrl, size = HERO_LOGO }: { ticker: string | null | undefined; logoUrl?: string | null; size?: number }) {
  const target = useHeroTarget(ticker);
  return (
    <View ref={target.ref} collapsable={false} style={{ width: size, height: size, opacity: target.hidden ? 0 : 1 }} testID="hero-logo">
      <HeroSourceContext.Provider value={false}>
        <TickerAvatar ticker={ticker} logoUrl={logoUrl ?? rememberedLogo(ticker)} size={size} />
      </HeroSourceContext.Provider>
    </View>
  );
}

/** The signed-in person as a disc with their initial; opens the account screen. */
export function UserAvatar({ email, size = 34 }: { email?: string | null; size?: number }) {
  const initial = (email ?? "").trim().charAt(0).toUpperCase();
  return (
    <View style={[styles.avatar, { width: size, height: size, borderRadius: size / 2 }]}>
      {initial ? (
        <AppText allowFontScaling={false} style={[styles.avatarText, { fontSize: size * 0.4, lineHeight: size * 0.54 }]}>{initial}</AppText>
      ) : (
        <Ionicons name="person" size={size * 0.45} color={colors.text} />
      )}
    </View>
  );
}

/**
 * One icon in a 44pt touch target. Plain by default; `filled` puts a dark
 * icon on a white disc for the screen's one primary action.
 */
export function IconButton({
  icon,
  onPress,
  label,
  filled = false,
  size = 24,
  color,
  testID,
}: {
  icon: IconName;
  onPress: () => void;
  label: string;
  filled?: boolean;
  /** The icon's size (the touch target is always 44). */
  size?: number;
  color?: string;
  testID?: string;
}) {
  return (
    <Touchable
      onPress={onPress}
      scale={0.9}
      haptic="tick"
      style={styles.iconButton}
      accessibilityRole="button"
      accessibilityLabel={label}
      testID={testID}
    >
      {filled ? (
        <View style={styles.iconDisc}>
          <Ionicons name={icon} size={size - 2} color={color ?? colors.onPrimary} />
        </View>
      ) : (
        <Ionicons name={icon} size={size} color={color ?? colors.text} />
      )}
    </Touchable>
  );
}

/**
 * How every price move is written: signed, with a true minus ("+1.24%",
 * "−0.76%"), in the monospaced face.
 */
export function changeLabel(change: number, digits = 2): string {
  return `${change >= 0 ? "+" : "\u2212"}${Math.abs(change * 100).toFixed(digits)}%`;
}

/** A price move in green or red text; nothing when the move is unknown. */
export function ChangeText({ change, digits = 2, style }: { change: number | null | undefined; digits?: number; style?: StyleProp<TextStyle> }) {
  if (change === null || change === undefined || !Number.isFinite(change)) return null;
  return (
    <AppText variant="mono" color={change >= 0 ? colors.buy : colors.sell} style={style} tabular numberOfLines={1}>
      {changeLabel(change, digits)}
    </AppText>
  );
}

/**
 * A signed amount as coloured text ("+$3.0M" green, "−$450K" red), for trade
 * lists. A neutral amount (a routine sale, an award, an exercise) is the
 * secondary grey: quieter than a real trade, never red.
 */
export function AmountText({ text, tone, size = 15 }: { text: string; tone: Tone; size?: number }) {
  const color = tone === "buy" ? colors.buy : tone === "sell" ? colors.sell : colors.textSecondary;
  return (
    <AppText variant="figure" tabular style={{ color, fontSize: size }} numberOfLines={1}>
      {text}
    </AppText>
  );
}

/**
 * A quiet line that appears only when what is on screen is old: "INSIDER
 * TRADES UPDATED OCT 28, 16 DAYS AGO". Nothing is drawn while the data is
 * fresh. It states a fact in the small-caps mono face; it is not a warning.
 */
export function UpdatedLine({
  latest,
  kind,
  what,
  now = Date.now(),
  style,
}: {
  /** Timestamp or day of the newest row on screen. */
  latest: string | null | undefined;
  /** Which stream this is: sets how long it may go quiet before it counts as old. */
  kind: keyof typeof STALE_AFTER;
  /** What was updated, when the screen shows more than one thing: "Insider trades", "Prices". */
  what?: string;
  now?: number;
  style?: StyleProp<ViewStyle>;
}) {
  const stale = staleness(latest, now, STALE_AFTER[kind]);
  if (!stale) return null;
  const text = what ? `${what} ${stale.label.charAt(0).toLowerCase()}${stale.label.slice(1)}` : stale.label;
  return (
    <View style={[styles.updated, style]} testID="updated-line">
      <AppText variant="eyebrow" numberOfLines={1} accessibilityLabel={`${text}. Newer data has not arrived yet.`}>
        {text}
      </AppText>
    </View>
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
    <View accessible accessibilityLabel="Loading" accessibilityRole="progressbar">
      {Array.from({ length: rows }, (_, i) => (
        <View key={i} style={styles.skeletonRow}>
          <Skeleton width={avatarSize} height={avatarSize} radius={avatarSize / 2} />
          <View style={styles.skeletonText}>
            <Skeleton width="34%" height={14} />
            <Skeleton width="58%" height={12} />
          </View>
          <Skeleton width={64} height={16} />
        </View>
      ))}
    </View>
  );
}

const styles = themed(() => StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  flexShrink: { flexShrink: 1 },
  brandBar: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.xs,
    paddingLeft: gutter,
    paddingRight: gutter - 10,
    minHeight: 44,
  },
  brand: { flex: 1, minWidth: 0, flexDirection: "row", alignItems: "center", gap: 10 },
  wordmark: { ...fonts.semibold, fontSize: 18, lineHeight: 24, letterSpacing: -0.3, color: colors.text },
  screenHeader: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: gutter,
    paddingTop: spacing.lg,
    paddingBottom: spacing.sm,
  },
  // Sits on the title's line, level with the lower half of the letters; its right edge lines up with the info button's glyph.
  screenAside: { flexDirection: "row", alignItems: "center", gap: 6, alignSelf: "flex-end", height: 34, marginRight: -6, marginBottom: 2 },
  sectionHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: spacing.md,
    paddingHorizontal: gutter,
    marginBottom: spacing.sm,
    minHeight: 36,
  },
  action: { ...fonts.regular, fontSize: 14, color: colors.textMuted },
  updated: { paddingHorizontal: gutter },
  card: { ...lift("card"), borderRadius: card.radius },
  cardPadded: { padding: card.padding },
  inset: { backgroundColor: colors.surface, borderRadius: card.inset.radius },
  insetPadded: { padding: card.inset.padding },
  divider: { height: StyleSheet.hairlineWidth, backgroundColor: colors.border },
  avatar: { alignItems: "center", justifyContent: "center", overflow: "hidden", backgroundColor: colors.surfaceRaised },
  logoBox: { backgroundColor: "#FFFFFF" },
  avatarText: { ...fonts.semibold, color: colors.text, textAlign: "center" },
  iconButton: { width: 44, height: 44, alignItems: "center", justifyContent: "center" },
  iconDisc: { width: 36, height: 36, borderRadius: 18, backgroundColor: colors.primary, alignItems: "center", justifyContent: "center" },
  skeletonRow: { flexDirection: "row", alignItems: "center", gap: avatarGap, paddingHorizontal: gutter, height: 72 },
  skeletonText: { flex: 1, gap: 8 },
}));
