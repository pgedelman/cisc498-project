import { useIsFocused } from "@react-navigation/native";
import { memo, useEffect, useRef, useState } from "react";
import { AppState, type LayoutChangeEvent, Platform, Pressable, ScrollView, StyleSheet, View, type ViewStyle } from "react-native";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import Animated, {
  runOnJS,
  useAnimatedStyle,
  useFrameCallback,
  useReducedMotion,
  useSharedValue,
  withTiming,
} from "react-native-reanimated";
import { formatPrice } from "../lib/format";
import { tick } from "../lib/haptics";
import type { TapeItem } from "../lib/tape";
import { colors, fonts, gutter, motion, themed } from "../theme";
import { AppText } from "./AppText";
import { DayChange } from "./LiveFigures";
import { TickingNumber } from "./TickingNumber";
import { Skeleton, TickerAvatar } from "./ui";

/** Points a second: slow enough to read a quote as it passes. */
const DRIFT = 26;
/** How quickly a flick settles back to the drift (seconds). */
const SETTLE = 0.45;
const HEIGHT = 40;
const FADE = 34;
/** The company's logo before its ticker: small enough to sit inside the line of type. */
const LOGO = 18;

/** True while the app is in the foreground. */
function useAppActive(): boolean {
  const [active, setActive] = useState(AppState.currentState !== "background");
  useEffect(() => {
    const subscription = AppState.addEventListener("change", (state) => setActive(state === "active"));
    return () => subscription.remove();
  }, []);
  return active;
}

/** True while the tape should move and stream: its tab is in front and the app is open. */
export function useTapeActive(): boolean {
  const focused = useIsFocused();
  const open = useAppActive();
  return focused && open;
}

/** One quote: "NVDA 192.57 +1.24%". Only the move is coloured. */
const Quote = memo(function Quote({ item, onPress }: { item: TapeItem; onPress?: (item: TapeItem) => void }) {
  // A stored close giving way to a quote is the number arriving, not a tick.
  const armed = item.live || !!item.quoted;
  const body = (
    <>
      {item.kind === "company" ? <TickerAvatar ticker={item.label} logoUrl={item.logoUrl} size={LOGO} /> : null}
      <AppText style={styles.label} allowFontScaling={false}>{item.label}</AppText>
      {item.price !== null ? (
        <TickingNumber
          value={item.price}
          text={formatPrice(item.price).replace("$", "")}
          symbol={item.key}
          armed={armed}
          style={styles.price}
          allowFontScaling={false}
        />
      ) : null}
      <DayChange change={item.change} symbol={item.key} armed={armed} style={styles.change} allowFontScaling={false} />
    </>
  );
  if (!onPress || item.kind !== "company") return <View style={styles.quote}>{body}</View>;
  return (
    <Pressable
      onPress={() => onPress(item)}
      hitSlop={{ top: 2, bottom: 2 }}
      style={({ pressed }) => [styles.quote, pressed && styles.pressed]}
      testID={`tape-${item.label}`}
    >
      {body}
    </Pressable>
  );
});

/** "#0C0B0A" as "rgba(12,11,10,a)". */
function withAlpha(hex: string, alpha: number): string {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${alpha})`;
}

/**
 * The page colour fading out over the tape's edge, so quotes arrive and
 * leave softly. A real gradient (CSS on the web, React Native's own
 * background gradient on the phone): if a platform cannot draw it the edge
 * is simply hard, never wrong.
 */
function EdgeFade({ side }: { side: "left" | "right" }) {
  const gradient = `linear-gradient(to ${side === "left" ? "right" : "left"}, ${colors.background} 0%, ${withAlpha(colors.background, 0.72)} 35%, ${withAlpha(colors.background, 0)} 100%)`;
  const fill = (Platform.OS === "web" ? { backgroundImage: gradient } : { experimental_backgroundImage: gradient }) as ViewStyle;
  return <View style={[styles.fade, side === "left" ? styles.fadeLeft : styles.fadeRight, fill]} pointerEvents="none" />;
}

/**
 * The ticker tape under Today's date line: indexes, the watchlist, then the
 * largest companies, drifting right to left in a loop. Touching it holds it
 * still, dragging moves it, a tap opens the company. It moves on the UI
 * thread (one frame callback, no renders), stops when Today is not in front
 * or the app is in the background, and with Reduce Motion it is a still row
 * that can be swiped. Screen readers get one sentence, not every quote.
 */
export function TickerTape({
  items,
  tag,
  loading,
  summary,
  active,
  onOpen,
}: {
  items: TapeItem[];
  /** What the prices are when they are not live ("At close"); leads each lap of the tape. */
  tag?: string | null;
  loading: boolean;
  /** Read by screen readers in place of the quotes. */
  summary: string;
  /** False while Today is not in front or the app is in the background. */
  active: boolean;
  onOpen: (item: TapeItem) => void;
}) {
  const reduceMotion = useReducedMotion();
  /** How far the tape has travelled left, within one copy's width. */
  const travelled = useSharedValue(0);
  /** Its speed leftwards, in points a second. */
  const speed = useSharedValue(DRIFT);
  const held = useSharedValue(false);
  const copyWidth = useSharedValue(0);
  const shown = useSharedValue(0);
  const [width, setWidth] = useState(0);
  const [measured, setMeasured] = useState(0);
  const draggedAt = useRef(0);

  const frame = useFrameCallback((info) => {
    "worklet";
    const w = copyWidth.value;
    if (w <= 0 || held.value) return;
    const dt = Math.min(info.timeSincePreviousFrame ?? 16, 64) / 1000;
    speed.value = DRIFT + (speed.value - DRIFT) * Math.exp(-dt / SETTLE);
    travelled.value = (((travelled.value + speed.value * dt) % w) + w) % w;
  }, false);

  const moving = !reduceMotion && active && items.length > 0 && measured > 0;
  useEffect(() => {
    frame.setActive(moving);
    return () => frame.setActive(false);
  }, [moving, frame]);

  useEffect(() => {
    shown.value = items.length > 0 ? withTiming(1, { duration: reduceMotion ? 0 : motion.enter }) : 0;
  }, [items.length > 0, reduceMotion, shown]); // eslint-disable-line react-hooks/exhaustive-deps

  const slide = useAnimatedStyle(() => ({ transform: [{ translateX: -travelled.value }] }));
  const appear = useAnimatedStyle(() => ({ opacity: shown.value }));

  const markDragged = () => {
    draggedAt.current = Date.now();
  };
  const pan = Gesture.Pan()
    .activeOffsetX([-8, 8])
    .failOffsetY([-12, 12])
    .onBegin(() => {
      "worklet";
      held.value = true;
    })
    .onStart(() => {
      "worklet";
      runOnJS(markDragged)();
    })
    .onChange((e) => {
      "worklet";
      const w = copyWidth.value;
      if (w > 0) travelled.value = (((travelled.value - e.changeX) % w) + w) % w;
    })
    .onEnd((e) => {
      "worklet";
      speed.value = Math.max(-1400, Math.min(1400, -e.velocityX));
      runOnJS(markDragged)();
    })
    .onFinalize(() => {
      "worklet";
      held.value = false;
    });

  if (loading) {
    return (
      <View accessible style={[styles.tape, styles.loading]} accessibilityRole="progressbar" accessibilityLabel="Loading prices">
        {[58, 92, 104, 96].map((w, i) => <Skeleton key={i} width={w} height={10} radius={5} />)}
      </View>
    );
  }
  if (items.length === 0) return null;

  const open = (item: TapeItem) => {
    // A drag that ends on a quote is not a tap.
    if (Date.now() - draggedAt.current < 350) return;
    tick();
    onOpen(item);
  };
  const onCopyLayout = (e: LayoutChangeEvent) => {
    const w = Math.round(e.nativeEvent.layout.width);
    if (w > 0 && w !== measured) {
      copyWidth.value = w;
      setMeasured(w);
    }
  };
  const quotes = [
    tag ? <AppText key="tag" style={styles.tag} allowFontScaling={false}>{tag}</AppText> : null,
    ...items.map((item) => <Quote key={item.key} item={item} onPress={open} />),
  ];
  const a11y = { accessible: true, accessibilityRole: "text" as const, accessibilityLabel: tag ? `${summary} Prices ${tag.charAt(0).toLowerCase()}${tag.slice(1)}.` : summary };

  if (reduceMotion) {
    return (
      <Animated.View style={[styles.tape, appear]} {...a11y} testID="ticker-tape">
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.still}
          importantForAccessibility="no-hide-descendants"
          accessibilityElementsHidden
        >
          {quotes}
        </ScrollView>
        <EdgeFade side="left" />
        <EdgeFade side="right" />
      </Animated.View>
    );
  }

  // Enough copies to cover the row twice over, so the loop never shows its end.
  const copies = measured > 0 && width > 0 ? Math.max(2, Math.ceil(width / measured) + 1) : 2;
  return (
    <GestureDetector gesture={pan}>
      <Animated.View
        style={[styles.tape, appear]}
        onLayout={(e) => setWidth(e.nativeEvent.layout.width)}
        {...a11y}
        testID="ticker-tape"
      >
        <Animated.View style={[styles.track, slide]} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
          {Array.from({ length: copies }, (_, i) => (
            <View key={i} style={styles.copy} onLayout={i === 0 ? onCopyLayout : undefined}>
              {quotes}
            </View>
          ))}
        </Animated.View>
        <EdgeFade side="left" />
        <EdgeFade side="right" />
      </Animated.View>
    </GestureDetector>
  );
}

const quoteText = { ...fonts.mono, fontSize: 12, lineHeight: 16, letterSpacing: 0.2 } as const;

const styles = themed(() => StyleSheet.create({
  tape: { height: HEIGHT, overflow: "hidden", justifyContent: "center" },
  loading: { flexDirection: "row", alignItems: "center", gap: 22, paddingHorizontal: gutter },
  track: { position: "absolute", left: 0, top: 0, bottom: 0, flexDirection: "row" },
  copy: { flexDirection: "row", flexShrink: 0, alignItems: "center", paddingLeft: gutter },
  still: { alignItems: "center", paddingHorizontal: gutter },
  quote: { flexDirection: "row", flexShrink: 0, alignItems: "center", gap: 7, height: HEIGHT, marginRight: gutter },
  pressed: { opacity: 0.55 },
  label: { ...quoteText, ...fonts.monoMedium, color: colors.text, letterSpacing: 0.6, textTransform: "uppercase" },
  tag: { ...quoteText, color: colors.textMuted, letterSpacing: 0.8, textTransform: "uppercase", marginRight: gutter },
  price: { ...quoteText, color: colors.textSecondary, fontVariant: ["tabular-nums"] },
  change: { ...quoteText, fontVariant: ["tabular-nums"] },
  fade: { position: "absolute", top: 0, bottom: 0, width: FADE },
  fadeLeft: { left: 0 },
  fadeRight: { right: 0 },
}));
