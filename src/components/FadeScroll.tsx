import { createContext, type ReactNode, type Ref, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { type LayoutChangeEvent, type ScrollViewInstance, type StyleProp, StyleSheet, View, type ViewStyle } from "react-native";
import Animated, { type AnimatedStyle, Extrapolation, interpolate, useAnimatedScrollHandler, useAnimatedStyle, useSharedValue } from "react-native-reanimated";
import { SafeAreaInsetsContext } from "react-native-safe-area-context";
import { edgeStops, HEADER } from "../lib/chrome";
import { colors } from "../theme";

/** How wide the fade at each edge is. */
export const FADE_WIDTH = 32;

/** "#0E0D0B" as "rgba(14,13,11,a)". */
function withAlpha(hex: string, alpha: number): string {
  const n = parseInt(hex.slice(1, 7), 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${alpha})`;
}

/**
 * The page colour standing `solid` points deep at the top or bottom of a
 * view `height` tall, then easing away to nothing: what a page dissolves
 * into where it runs under the status bar, a pinned header or the floating
 * tab bar. A real gradient, like `edgeGradient`.
 */
export function softEdge(side: "top" | "bottom", height: number, solid = 0, color: string = colors.background): ViewStyle {
  const stops = edgeStops(height, solid).map(([alpha, at]) => `${withAlpha(color, alpha)} ${at}%`);
  return { backgroundImage: `linear-gradient(to ${side === "top" ? "bottom" : "top"}, ${stops.join(", ")})` } as ViewStyle;
}

/**
 * The soft edge of a page: laid over the top (or bottom) of a scrolling view,
 * it hides what passes under the first `solid` points and lets the rest
 * dissolve, so content never collides with the clock, a header or the tab
 * bar, and is never cut by a line either. It takes no touches and is hidden
 * from screen readers.
 *
 * `animatedStyle` lets a scroll position bring it in (see `StatusBarEdge`);
 * without one it is simply there.
 */
export function ScrollEdge({
  side,
  height,
  solid = 0,
  color,
  style,
  animatedStyle,
  testID,
}: {
  side: "top" | "bottom";
  /** The whole edge, solid part and fade together. */
  height: number;
  /** How much of it is the page colour outright. */
  solid?: number;
  /** What the page is, when it is not the app's page colour. */
  color?: string;
  style?: StyleProp<ViewStyle>;
  animatedStyle?: StyleProp<AnimatedStyle<ViewStyle>>;
  testID?: string;
}) {
  return (
    <Animated.View
      pointerEvents="none"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={[edgeStyles.edge, side === "top" ? edgeStyles.top : edgeStyles.bottom, { height }, softEdge(side, height, solid, color), style, animatedStyle]}
      testID={testID}
    />
  );
}

/**
 * The soft edge under the status bar, for any page whose content scrolls up
 * under the clock: lay it over the top of the scroll view (after it, inside
 * the same parent). The clock's band is the page colour and a short fade
 * hangs below it. Pass an animated opacity (from the list's scroll position,
 * `edgeOpacity`) to have it appear only once something has scrolled under;
 * the five tabs get theirs from their header (`TabChrome`).
 */
export function StatusBarEdge({ extra = 0, tail = HEADER.tail, color, animatedStyle }: { /** More solid room under the status bar: a bar pinned there. */ extra?: number; tail?: number; color?: string; animatedStyle?: StyleProp<AnimatedStyle<ViewStyle>> }) {
  const top = useContext(SafeAreaInsetsContext)?.top ?? 0;
  return <ScrollEdge side="top" height={top + extra + tail} solid={top + extra} color={color} animatedStyle={animatedStyle} testID="status-bar-edge" />;
}

const edgeStyles = StyleSheet.create({
  // Never in the way of a touch (in the style too: an animated view on the web drops the prop).
  edge: { position: "absolute", left: 0, right: 0, pointerEvents: "none" },
  top: { top: 0 },
  bottom: { bottom: 0 },
});

/**
 * The page colour fading out over a row's edge, eased so what sits under it
 * dissolves rather than being cut: a real gradient (React Native draws
 * `backgroundImage` on the phone, CSS on the web).
 */
export function edgeGradient(side: "left" | "right" | "bottom", color: string = colors.background): ViewStyle {
  const to = side === "left" ? "right" : side === "right" ? "left" : "top";
  // Solid over the outer third, so a sliver of a word at the very edge is gone, then easing out.
  const stops = [
    [1, 0],
    [1, 30],
    [0.72, 52],
    [0.3, 76],
    [0, 100],
  ].map(([a, at]) => `${withAlpha(color, a)} ${at}%`);
  return { backgroundImage: `linear-gradient(to ${to}, ${stops.join(", ")})` } as ViewStyle;
}

/** Items of a `FadeScroll` say where they start, so a row at rest begins on an item and not halfway through a word. */
const SnapContext = createContext<((key: string, x: number) => void) | null>(null);

/**
 * For an item that is a direct child of a `FadeScroll`'s content: an
 * `onLayout` that records where it starts, as a resting place for the row.
 */
export function useSnapPoint(key: string): ((e: LayoutChangeEvent) => void) | undefined {
  const register = useContext(SnapContext);
  return useMemo(() => (register ? (e: LayoutChangeEvent) => register(key, e.nativeEvent.layout.x) : undefined), [register, key]);
}

/**
 * A row that scrolls sideways (chips, text tabs, a shelf of tiles) and never
 * shows a word cut at its edge: where there is more to see, the edge fades
 * into the page (only on the side that has more, read on the UI thread as it
 * scrolls), and a flick comes to rest with an item at the gutter
 * (`snapToOffsets` from where each item starts, `useSnapPoint` or
 * `snapOffsets`). A row that fits shows no fade and does not move.
 */
export function FadeScroll({
  children,
  inset = 0,
  contentContainerStyle,
  style,
  fadeColor,
  snapOffsets,
  scrollRef,
  onLayout,
  onSettle,
  onContentWidth,
  testID,
  accessibilityRole,
}: {
  children: ReactNode;
  /** The gutter inside the row: an item comes to rest this far from the edge. */
  inset?: number;
  contentContainerStyle?: StyleProp<ViewStyle>;
  style?: StyleProp<ViewStyle>;
  /** What the row sits on, when it is not the page. */
  fadeColor?: string;
  /** Resting places in content coordinates (where each item starts, less nothing: the inset is applied here). */
  snapOffsets?: number[];
  scrollRef?: Ref<ScrollViewInstance>;
  onLayout?: (e: LayoutChangeEvent) => void;
  /** Where the row came to rest after a drag or a flick. */
  onSettle?: (x: number) => void;
  /** The content's width each time it changes. */
  onContentWidth?: (width: number) => void;
  testID?: string;
  accessibilityRole?: "tablist" | "radiogroup" | "list";
}) {
  const x = useSharedValue(0);
  const max = useSharedValue(0);
  const [width, setWidth] = useState(0);
  const [content, setContent] = useState(0);
  const [registered, setRegistered] = useState<Record<string, number>>({});
  const pending = useRef<Record<string, number>>({});
  const register = useCallback((key: string, at: number) => {
    if (pending.current[key] === at) return;
    pending.current = { ...pending.current, [key]: at };
    setRegistered(pending.current);
  }, []);

  const handler = useAnimatedScrollHandler((e) => {
    x.value = e.contentOffset.x;
    max.value = Math.max(0, e.contentSize.width - e.layoutMeasurement.width);
  });
  const room = Math.max(0, content - width);
  useEffect(() => {
    if (width > 0 && content > 0) max.value = room;
  }, [width, content, room, max]);

  // Each fade shows only while there is more to see on its side.
  const left = useAnimatedStyle(() => ({ opacity: interpolate(x.value, [0, 14], [0, 1], Extrapolation.CLAMP) }));
  const right = useAnimatedStyle(() => ({ opacity: interpolate(max.value - x.value, [0, 14], [0, 1], Extrapolation.CLAMP) }));

  const offsets = useMemo(() => {
    if (room <= 0) return undefined;
    const starts = snapOffsets ?? Object.values(registered).map((at) => at - inset);
    const inside = starts.filter((o) => o > 0.5 && o < room - 0.5);
    return [0, ...new Set(inside.map((o) => Math.round(o))), room].sort((a, b) => a - b);
  }, [room, snapOffsets, registered, inset]);

  const fill = fadeColor ?? colors.background;
  return (
    <View style={style} onLayout={onLayout}>
      <Animated.ScrollView
        ref={scrollRef as Ref<never>}
        horizontal
        showsHorizontalScrollIndicator={false}
        // Longhands, so a caller's paddingRight (the room after the last tab) wins on the web too.
        contentContainerStyle={[{ paddingLeft: inset, paddingRight: inset }, contentContainerStyle]}
        onScroll={handler}
        scrollEventThrottle={16}
        onLayout={(e) => setWidth(Math.round(e.nativeEvent.layout.width))}
        onContentSizeChange={(w) => {
          setContent(Math.round(w));
          onContentWidth?.(w);
        }}
        snapToOffsets={offsets}
        snapToStart={false}
        snapToEnd={false}
        decelerationRate={offsets ? "fast" : "normal"}
        onMomentumScrollEnd={onSettle ? (e) => onSettle(e.nativeEvent.contentOffset.x) : undefined}
        onScrollEndDrag={onSettle ? (e) => onSettle(e.nativeEvent.contentOffset.x) : undefined}
        testID={testID}
        accessibilityRole={accessibilityRole}
      >
        <SnapContext.Provider value={register}>{children}</SnapContext.Provider>
      </Animated.ScrollView>
      {room > 0 ? (
        <>
          <Animated.View pointerEvents="none" style={[styles.fade, styles.left, edgeGradient("left", fill), left]} testID="fade-left" />
          <Animated.View pointerEvents="none" style={[styles.fade, styles.right, edgeGradient("right", fill), right]} testID="fade-right" />
        </>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  // Never in the way of a tap on what fades under it (in the style too: an animated view on the web drops the prop).
  fade: { position: "absolute", top: 0, bottom: 0, width: FADE_WIDTH, pointerEvents: "none" },
  left: { left: 0 },
  right: { right: 0 },
});

/** Wraps one item of a `FadeScroll` so the row can come to rest where it starts. */
export function SnapItem({ id, children, style }: { id: string; children: ReactNode; style?: StyleProp<ViewStyle> }) {
  const onLayout = useSnapPoint(id);
  return (
    <View style={style} onLayout={onLayout}>
      {children}
    </View>
  );
}
