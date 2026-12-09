/**
 * Small layout primitives shared by every screen: screen titles, section
 * headings, hairlines, company logos, icon buttons, coloured figures and
 * loading skeletons.
 */

import { Ionicons } from "@expo/vector-icons";
import { type ComponentProps, memo, type ReactNode, useContext, useEffect } from "react";
import { type StyleProp, StyleSheet, type TextStyle, useWindowDimensions, View, type ViewProps, type ViewStyle } from "react-native";
import Animated, {
  cancelAnimation,
  Easing,
  makeMutable,
  type SharedValue,
  useAnimatedStyle,
  useReducedMotion,
  withRepeat,
  withTiming,
} from "react-native-reanimated";
import { SafeAreaInsetsContext, useSafeAreaInsets } from "react-native-safe-area-context";
import { hairline, quietText, useIncreaseContrast } from "../lib/accessibilitySettings";
import { HEADER, headerHeight, NARROW, settleProgress, titleScale } from "../lib/chrome";
import { STALE_AFTER, staleness } from "../lib/freshness";
import { tickerLetters } from "../lib/logo";
import type { Tone } from "../lib/signal";
import { avatarGap, avatarSize, card, colors, fonts, gutter, rowPad, spacing, themed, lift, typeScale } from "../theme";
import { HERO_LOGO, HeroSourceContext, rememberedLogo, useHeroSource, useHeroTarget } from "./HeroFlight";
import { AppText } from "./AppText";
import { KeyholeMark } from "./KeyholeMark";
import { LogoDisc, LogoRing } from "./LogoDisc";
import { Monogram } from "./Monogram";
import { Pinned, usePinnedFrame } from "./TabChrome";
import { Touchable } from "./Touchable";

type IconName = ComponentProps<typeof Ionicons>["name"];

/** The account disc at the end of a tab's header line. */
const ACCOUNT_DISC = 34;
/** How far that disc sits inside its 44pt target: the line's right padding gives this back, so the disc ends on the gutter. */
const HEADER_ACTION_INSET = (HEADER.action - ACCOUNT_DISC) / 2;

/**
 * Today's masthead: the Keyhole P and the name on the left, the screen's
 * actions on the right. Only the front page carries the name; every other
 * tab is titled by what it is (`ScreenHeader`). In a tab it stays at the top
 * of the page while the page scrolls under it (`TabChrome`).
 */
export function BrandBar({ right, inset = true }: { right?: ReactNode; /** False when the screen already keeps clear of the status bar itself. */ inset?: boolean }) {
  const insets = useSafeAreaInsets();
  const top = inset ? insets.top : 0;
  // No space under the line: the page's dateline follows it directly.
  const height = headerHeight(top, 0);
  return (
    <Pinned height={height} solid={height}>
      <View style={[styles.headerRow, { paddingTop: top + HEADER.top }]} pointerEvents="box-none">
        <View style={styles.brand} accessible accessibilityLabel="InsiderPulse" pointerEvents="none">
          <KeyholeMark height={24} />
          <AppText style={styles.wordmark} numberOfLines={1}>InsiderPulse</AppText>
        </View>
        {right}
      </View>
    </Pinned>
  );
}

/**
 * The top of a tab: one line, the serif title on the left, then whatever is
 * the screen's own (`aside`: its info button, the calendar, Add) and the
 * three actions every tab has (`right`). No app name: the tab is titled by
 * what it is. In a tab the line stays at the top of the page, the title
 * settles from Display to Headline as the page scrolls under it, and what
 * passes dissolves into a soft edge (`TabChrome`).
 */
export function ScreenHeader({ title, right, aside, inset = true }: { title: string; right?: ReactNode; /** The screen's own control on the title's line, before the three actions: an info button, the calendar, Add. */ aside?: ReactNode; /** False when the screen already keeps clear of the status bar itself. */ inset?: boolean }) {
  const insets = useSafeAreaInsets();
  const top = inset ? insets.top : 0;
  return (
    <Pinned height={headerHeight(top)} solid={headerHeight(top, 0)}>
      <HeaderLine title={title} right={right} aside={aside} top={top} />
    </Pinned>
  );
}

/** The line itself, wherever it is drawn: in the page, or pinned by the tab's frame. */
function HeaderLine({ title, right, aside, top }: { title: string; right?: ReactNode; aside?: ReactNode; top: number }) {
  const scrollY = usePinnedFrame()?.scrollY;
  const { width } = useWindowDimensions();
  // Pinned, the title follows the page: it is at Display size at the top and Headline once the page has scrolled under it.
  const settle = useAnimatedStyle(() => ({ transform: [{ scale: titleScale(scrollY ? settleProgress(scrollY.value) : 0) }] }));
  return (
    <View style={[styles.headerRow, styles.headerFoot, { paddingTop: top + HEADER.top }]} pointerEvents="box-none">
      <Animated.View style={[styles.headerTitle, settle]} pointerEvents="none">
        {/* Never cut: a long title at a large text size on a small phone shrinks a little instead. */}
        <AppText variant="title" accessibilityRole="header" numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.75} testID="screen-title">
          {title}
        </AppText>
      </Animated.View>
      {aside ? <View style={[styles.headerAside, width < NARROW && styles.headerAsideNarrow]}>{aside}</View> : null}
      {right}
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
  rule = false,
}: {
  title: string;
  actionLabel?: string;
  onAction?: () => void;
  /** Anything else on the heading's right: a compact control, a caption. */
  right?: ReactNode;
  style?: ViewStyle;
  /**
   * The full-width rule above the heading. Sections are told apart by space
   * (`sectionGap`), so a screen that follows that rule passes false; the rule
   * stays the default only so screens not yet moved keep their look.
   */
  rule?: boolean;
}) {
  const more = useIncreaseContrast();
  return (
    <View style={style}>
      {rule ? <View style={styles.sectionRule} /> : null}
      <View style={styles.sectionHeader}>
        <AppText variant="heading" accessibilityRole="header" style={styles.flexShrink} numberOfLines={1}>
          {title}
        </AppText>
        {actionLabel && onAction ? (
          <Touchable onPress={onAction} hitSlop={14} accessibilityRole="button" accessibilityLabel={`${actionLabel}: ${title}`} haptic="tick">
            <AppText style={[styles.action, more && { color: quietText(true) }]}>{actionLabel}</AppText>
          </Touchable>
        ) : (
          right
        )}
      </View>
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

/** With the phone's Increase Contrast on, a hairline is a full point of a stronger grey (`hairline`). */
function useHairline(): ViewStyle | null {
  const more = useIncreaseContrast();
  if (!more) return null;
  const line = hairline(true);
  return { height: line.width, backgroundColor: line.color };
}

export function Divider({ inset = 0, style }: { inset?: number; style?: ViewStyle }) {
  const strong = useHairline();
  return <View style={[styles.divider, strong, { marginLeft: inset }, style]} />;
}

/** The hairline between two list rows, gutter to gutter. */
export function RowDivider() {
  const strong = useHairline();
  return <View style={[styles.divider, strong, { marginHorizontal: gutter }]} />;
}

/**
 * "PKG · CEO sold": a row's first line, the ticker (or name) first, then what
 * happened in a few words.
 */
export function rowTitle(...parts: (string | null | undefined | false)[]): string {
  return parts.filter(Boolean).join(" · ");
}

/**
 * The two lines of a feed row (Live trades, a group, Congress, Stakes, Funds,
 * the Leaderboard, Filings). Three things, no more: who and what on the first
 * line ("PKG · CEO sold") with how much at the right in the mono face, then
 * one small muted line of facts ("Mark W Kowlzan · 0.3% of stake"), cut with
 * an ellipsis rather than wrapped. The first line holds to one line unless the
 * caller asks for two (a filing's headline).
 */
export function RowLines({
  title,
  titleNode,
  titleColor,
  titleLines = 1,
  amount,
  meta,
  aside,
  titleTestID,
}: {
  title?: ReactNode;
  /** The first line drawn by the caller (a name that is its own link inside it); replaces `title`. */
  titleNode?: ReactNode;
  titleColor?: string;
  /** How many lines the first line may take before it is cut. */
  titleLines?: number;
  /** The amount, right-aligned on the first line (an `AmountText`). */
  amount?: ReactNode;
  /** The second line: a `MetaLine`, or a name link followed by one. */
  meta?: ReactNode;
  /** Something small at the right of the second line: a word under the amount, a chevron. */
  aside?: ReactNode;
  titleTestID?: string;
}) {
  return (
    <View style={styles.lines}>
      <View style={styles.lineOne}>
        {titleNode ? (
          <View style={styles.titleNode} testID={titleTestID}>{titleNode}</View>
        ) : (
          <AppText variant="bodyStrong" numberOfLines={titleLines} color={titleColor} style={styles.flex} testID={titleTestID}>
            {title}
          </AppText>
        )}
        {amount}
      </View>
      {meta || aside ? (
        <View style={styles.lineTwo}>
          <View style={styles.flex}>{meta}</View>
          {aside}
        </View>
      ) : null}
    </View>
  );
}

/** The frame of a two-line feed row: logo, `RowLines`, `rowPad` above and below. */
export const feedRow = themed(() => StyleSheet.create({
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: avatarGap,
    paddingHorizontal: gutter,
    paddingVertical: rowPad,
    minHeight: 66,
    backgroundColor: colors.background,
  },
  /** A name and the facts after it on the second line: one line, the facts cut with an ellipsis when both do not fit. */
  meta: { flexDirection: "row", alignItems: "center", minWidth: 0 },
  /** The dot after a name link: it stays with the name, so a line that wraps never opens with it. */
  dot: { marginHorizontal: 4 },
  rest: { flexShrink: 1, minWidth: 0 },
}));

/**
 * A company's logo (when the backend has one), set in its disc by
 * `LogoDisc`: filled with the picture's own field, the mark centred at one
 * size. Otherwise, or when the picture fails or is too small to fill the
 * disc sharply, the app's monogram with the ticker's letters (`Monogram`).
 * Memoised: a row redrawing for a new price or time does not touch its logo.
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
  // A logo can lift off and travel to the company page when its company is opened (see HeroFlight).
  const hero = useHeroSource(ticker, logoUrl);
  return (
    <View ref={hero.ref} collapsable={false} style={{ width: size, height: size, borderRadius: size / 2, opacity: hero.hidden ? 0 : 1 }}>
      <LogoDisc uri={logoUrl} size={size} fallback={<Monogram letters={tickerLetters(ticker)} size={size} kind="company" />} />
    </View>
  );
});

export { LogoRing };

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
export function UserAvatar({ email, size = ACCOUNT_DISC }: { email?: string | null; size?: number }) {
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
 * icon on a white disc for the screen's one primary action. A sheet's close
 * cross is this with `icon="close"` at the default size (24), so every sheet
 * closes with the same button.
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
      // An icon has no words to grow: at the phone's largest text sizes, holding it shows its name large.
      accessibilityShowsLargeContentViewer
      accessibilityLargeContentTitle={label}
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
export function AmountText({ text, tone, size = typeScale.number.fontSize }: { text: string; tone: Tone; size?: number }) {
  const color = tone === "buy" ? colors.buy : tone === "sell" ? colors.sell : colors.textSecondary;
  return (
    <AppText variant="figure" tabular style={{ color, fontSize: size }} numberOfLines={1}>
      {text}
    </AppText>
  );
}

/**
 * The words of the updated line ("Updated Oct 28, 16 days ago", or "Insider
 * trades updated …" with `what`), or null while the data is fresh.
 */
export function updatedText(latest: string | null | undefined, kind: keyof typeof STALE_AFTER, what?: string, now: number = Date.now()): string | null {
  const stale = staleness(latest, now, STALE_AFTER[kind]);
  if (!stale) return null;
  return what ? `${what} ${stale.label.charAt(0).toLowerCase()}${stale.label.slice(1)}` : stale.label;
}

/**
 * A quiet line that appears only when what is on screen is old by the
 * stream's own rule (`STALE_AFTER`): "Insider trades updated Oct 28, 16 days
 * ago", in the Small role, muted, with no dot. Nothing is drawn while the
 * data is fresh. It states a fact; it is not a warning.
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
  const more = useIncreaseContrast();
  const text = updatedText(latest, kind, what, now);
  if (!text) return null;
  return (
    <View style={[styles.updated, style]} testID="updated-line">
      <AppText variant="micro" color={more ? quietText(true) : undefined} numberOfLines={2} accessibilityLabel={`${text}. Newer data has not arrived yet.`}>
        {text}
      </AppText>
    </View>
  );
}

/**
 * One figure in a stats grid (a company's, a fund's, an insider's, a member's): a small label over
 * the value in the mono face, half the grid's width. Neither is ever cut: a long label takes a
 * second line, and a long value shrinks a little, then wraps. Read as one element.
 */
export function StatCell({ label, value, note, color, loading }: { label: string; value: string; note?: string; color?: string; loading?: boolean }) {
  const more = useIncreaseContrast();
  return (
    <View accessible style={styles.stat} accessibilityLabel={`${label}: ${value}${note ? `, ${note}` : ""}`}>
      <AppText variant="micro" color={more ? quietText(true) : undefined} numberOfLines={2}>{label}</AppText>
      {loading ? (
        <Skeleton width={72} height={20} style={styles.statSkeleton} />
      ) : (
        <AppText style={[styles.statValue, color ? { color } : null]} tabular numberOfLines={2} adjustsFontSizeToFit minimumFontScale={0.8}>
          {value}
          {note ? <AppText variant="micro">{`  ${note.toLowerCase()}`}</AppText> : null}
        </AppText>
      )}
    </View>
  );
}

/**
 * One breath for every placeholder in the app: they all dim and return
 * together, on one clock on the UI thread, however many are on screen and
 * whenever each was mounted. (Each used to run its own loop, so a screen that
 * loaded in parts shimmered out of step.) The clock runs only while a
 * placeholder is shown.
 */
let breath: SharedValue<number> | null = null;
let breathing = 0;
const BREATH_MS = 900;
const BREATH_LOW = 0.45;

/** Placeholder block shown while data loads; it breathes slowly so the screen reads as working, not broken. Still with Reduce Motion. */
export function Skeleton({ width, height, radius: r = 8, style }: { width: number | `${number}%`; height: number; radius?: number; style?: ViewStyle }) {
  const reduceMotion = useReducedMotion();
  const pulse = (breath ??= makeMutable(1));
  useEffect(() => {
    if (reduceMotion) return;
    if (breathing++ === 0) pulse.value = withRepeat(withTiming(BREATH_LOW, { duration: BREATH_MS, easing: Easing.inOut(Easing.quad) }), -1, true);
    return () => {
      if (--breathing > 0) return;
      cancelAnimation(pulse);
      pulse.value = 1;
    };
  }, [reduceMotion, pulse]);
  const animated = useAnimatedStyle(() => ({ opacity: reduceMotion ? 1 : pulse.value }));
  return <Animated.View style={[{ width, height, borderRadius: r, backgroundColor: colors.surfaceRaised }, style, animated]} />;
}

/**
 * Placeholder rows for a list that is loading, in the frame of the two-line
 * row they stand in for (`feedRow`): the logo, the first line with the amount
 * at its right, the small line under it, and the hairline between rows. So
 * when the rows arrive the logos and lines are where the placeholders were.
 */
export function SkeletonRows({ rows = 6 }: { rows?: number }) {
  return (
    <View accessible accessibilityLabel="Loading" accessibilityRole="progressbar">
      {Array.from({ length: rows }, (_, i) => (
        <View key={i}>
          {i > 0 ? <RowDivider /> : null}
          <View style={styles.skeletonRow}>
            <Skeleton width={avatarSize} height={avatarSize} radius={avatarSize / 2} />
            <View style={styles.skeletonText}>
              <View style={styles.skeletonLineOne}>
                <Skeleton width={i % 2 ? "46%" : "38%"} height={14} />
                <Skeleton width={i % 3 ? 58 : 66} height={14} />
              </View>
              <View style={styles.skeletonLineTwo}>
                <Skeleton width={i % 2 ? "52%" : "64%"} height={11} />
              </View>
            </View>
          </View>
        </View>
      ))}
    </View>
  );
}

const styles = themed(() => StyleSheet.create({
  stat: { width: "50%", gap: 3, paddingRight: spacing.md },
  statValue: { ...typeScale.number, color: colors.text },
  statSkeleton: { marginVertical: 3 },
  flex: { flex: 1, minWidth: 0 },
  flexShrink: { flexShrink: 1 },
  // The one line at the top of every tab. Its last action (the account disc, 34pt in a 44pt target) ends on the gutter,
  // and the actions sit in the same place on every tab, so nothing moves when one tab dissolves into the next.
  headerRow: {
    flexDirection: "row",
    alignItems: "center",
    paddingLeft: gutter,
    paddingRight: gutter - HEADER_ACTION_INSET,
    minHeight: HEADER.row,
  },
  headerFoot: { paddingBottom: HEADER.bottom },
  // The title settles towards its own left edge, on the line's middle, level with the actions.
  headerTitle: { flex: 1, minWidth: 0, height: HEADER.row, justifyContent: "center", transformOrigin: "left center" },
  // The screen's own control takes one action's room, whatever it draws (a 22pt glyph, a 36pt disc).
  headerAside: { minWidth: HEADER.action, height: HEADER.row, alignItems: "center", justifyContent: "center" },
  headerAsideNarrow: { marginRight: HEADER.actionNarrow - HEADER.action },
  brand: { flex: 1, minWidth: 0, height: HEADER.row, flexDirection: "row", alignItems: "center", gap: 10 },
  wordmark: { ...typeScale.bodyStrong, letterSpacing: -0.2, color: colors.text },
  sectionRule: { height: 1, marginHorizontal: gutter, marginBottom: 12, backgroundColor: colors.text },
  sectionHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: spacing.md,
    paddingHorizontal: gutter,
    marginBottom: spacing.sm,
    minHeight: 36,
  },
  action: { ...typeScale.label, color: colors.textMuted },
  updated: { paddingHorizontal: gutter },
  card: { ...lift("card"), borderRadius: card.radius },
  cardPadded: { padding: card.padding },
  inset: { backgroundColor: colors.surface, borderRadius: card.inset.radius },
  insetPadded: { padding: card.inset.padding },
  divider: { height: StyleSheet.hairlineWidth, backgroundColor: colors.border },
  avatar: { alignItems: "center", justifyContent: "center", overflow: "hidden", backgroundColor: colors.surfaceRaised },
  avatarText: { ...fonts.semibold, color: colors.text, textAlign: "center" },
  iconButton: { width: 44, height: 44, alignItems: "center", justifyContent: "center" },
  iconDisc: { width: 36, height: 36, borderRadius: 18, backgroundColor: colors.primary, alignItems: "center", justifyContent: "center" },
  // The frame of `feedRow.row`: the same gutter, padding and logo, so a loaded row lands on its placeholder.
  skeletonRow: { flexDirection: "row", alignItems: "center", gap: avatarGap, paddingHorizontal: gutter, paddingVertical: rowPad, minHeight: 66 },
  skeletonText: { flex: 1, minWidth: 0, gap: 2 },
  // Each bar stands in its line's own height (Body 21, Small 16), so two lines take what the words will.
  skeletonLineOne: { height: typeScale.body.lineHeight, flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12 },
  skeletonLineTwo: { height: typeScale.small.lineHeight, justifyContent: "center" },
  lines: { flex: 1, minWidth: 0, gap: 2 },
  lineOne: { flexDirection: "row", alignItems: "baseline", gap: 12 },
  titleNode: { flex: 1, minWidth: 0, flexDirection: "row", alignItems: "center" },
  lineTwo: { flexDirection: "row", alignItems: "center", gap: 10 },
}));
