import { type ReactElement, type ReactNode, useCallback, useEffect, useRef, useState } from "react";
import { Platform, RefreshControl, type RefreshControlProps, type StyleProp, StyleSheet, View, type ViewStyle } from "react-native";
import Animated, {
  cancelAnimation,
  Easing,
  runOnJS,
  type ScrollHandlerProcessed,
  type SharedValue,
  useAnimatedReaction,
  useAnimatedScrollHandler,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withRepeat,
  withSpring,
  withTiming,
} from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { tap } from "../lib/haptics";
import { contentShift, dotScale, holdOffset, MARK_HEIGHT, markOpacity, markTop, PULL_TRIGGER, pullProgress, settleDelay } from "../lib/pullRefresh";
import { colors, motion, themed } from "../theme";
import { KeyholeMark } from "./KeyholeMark";

/**
 * Where the app draws its own pull-to-refresh. On the iPhone the list's own
 * rubber band does the pulling, so the feel is the system's and only the mark
 * is ours. Android has no rubber band to read (and the web no pull at all),
 * so both keep the platform's control, tinted to match.
 */
export const brandRefresh = () => Platform.OS === "ios";

interface Pull {
  /** How far the list is pulled past its top (points, never negative). */
  pull: SharedValue<number>;
  /** 1 while the room above the page is held open for loading. */
  hold: SharedValue<number>;
  /** 1 while letting go would refresh. */
  boost: SharedValue<number>;
  /** 0 to 1 and back, looping while loading. */
  beat: SharedValue<number>;
}

export interface BrandRefresh {
  /** Spread onto the Animated list or scroll view. */
  scroll:
    | { onScroll: ScrollHandlerProcessed<Record<string, unknown>>; scrollEventThrottle: number; alwaysBounceVertical: boolean }
    | { refreshControl: ReactElement<RefreshControlProps> };
  /** For BrandRefreshView. */
  state: Pull | null;
}

/**
 * Pull-to-refresh with the Keyhole P. Pulling the page down opens a gap and
 * the mark's green dot grows with the pull; past the trigger it swells and
 * the phone taps once; letting go there refreshes, and the dot beats until
 * the data is in, then the page closes over it. Only a pull shows the mark:
 * a refresh the app starts by itself stays quiet.
 *
 * Use with an Animated list: `<BrandRefreshView refresh={r}><Animated.FlatList {...r.scroll} /></BrandRefreshView>`.
 */
export function useBrandRefresh(refreshing: boolean, onRefresh: () => void): BrandRefresh {
  const reduceMotion = useReducedMotion();
  const pull = useSharedValue(0);
  const hold = useSharedValue(0);
  const boost = useSharedValue(0);
  const beat = useSharedValue(0);
  const dragging = useSharedValue(false);
  const armed = useSharedValue(false);

  const [pulled, setPulled] = useState(false);
  const sawRefreshing = useRef(false);
  const startedAt = useRef(0);
  const refresh = useRef(onRefresh);
  refresh.current = onRefresh;

  const begin = useCallback(() => {
    sawRefreshing.current = false;
    startedAt.current = Date.now();
    setPulled(true);
    refresh.current();
  }, []);

  // The mark leaves when loading has been seen to start and stop (or never started), and it has shown long enough.
  useEffect(() => {
    if (!pulled) return;
    if (refreshing) {
      sawRefreshing.current = true;
      return;
    }
    const timer = setTimeout(() => setPulled(false), settleDelay(sawRefreshing.current, Date.now() - startedAt.current));
    return () => clearTimeout(timer);
  }, [pulled, refreshing]);

  useEffect(() => {
    if (!brandRefresh()) return;
    if (pulled) {
      hold.value = 1;
      if (!reduceMotion) beat.value = withRepeat(withTiming(1, { duration: 620, easing: Easing.inOut(Easing.quad) }), -1, true);
      return;
    }
    cancelAnimation(beat);
    beat.value = withTiming(0, { duration: reduceMotion ? 0 : motion.fast });
    hold.value = withTiming(0, { duration: reduceMotion ? 0 : 340, easing: Easing.out(Easing.cubic) });
  }, [pulled, reduceMotion, hold, beat]);

  useAnimatedReaction(
    () => armed.value,
    (now, before) => {
      if (now === before) return;
      boost.value = reduceMotion ? (now ? 1 : 0) : withSpring(now ? 1 : 0, motion.spring);
    },
  );

  const onScroll = useAnimatedScrollHandler({
    onBeginDrag: () => {
      dragging.value = true;
    },
    onScroll: (e) => {
      const p = Math.max(0, -(e.contentOffset.y + (e.contentInset?.top ?? 0)));
      pull.value = p;
      if (!dragging.value || hold.value > 0) return;
      const past = p >= PULL_TRIGGER;
      if (past !== armed.value) {
        armed.value = past;
        if (past) runOnJS(tap)();
      }
    },
    onEndDrag: () => {
      dragging.value = false;
      if (armed.value && hold.value === 0) {
        hold.value = 1;
        runOnJS(begin)();
      }
      armed.value = false;
    },
  });

  if (!brandRefresh()) {
    return {
      state: null,
      scroll: {
        refreshControl: (
          <RefreshControl
            refreshing={refreshing}
            onRefresh={onRefresh}
            tintColor={colors.textMuted}
            colors={[colors.buy]}
            progressBackgroundColor={colors.surface}
          />
        ),
      },
    };
  }
  return { state: { pull, hold, boost, beat }, scroll: { onScroll, scrollEventThrottle: 16, alwaysBounceVertical: true } };
}

/** The mark in the gap a pull opens. */
function PullMark({ state, topInset }: { state: Pull; topInset: number }) {
  const { pull, hold, boost, beat } = state;
  const box = useAnimatedStyle(() => {
    const shift = contentShift(pull.value, hold.value);
    const grown = Math.max(pullProgress(pull.value), Math.min(1, hold.value));
    return {
      opacity: markOpacity(shift),
      transform: [{ translateY: markTop(shift, topInset) }, { scale: 0.82 + 0.18 * grown }],
    };
  });
  const dot = useAnimatedStyle(() => ({ transform: [{ scale: dotScale(pullProgress(pull.value), hold.value, boost.value, beat.value) }] }));
  return (
    <Animated.View style={[styles.mark, box]} pointerEvents="none">
      <KeyholeMark height={MARK_HEIGHT} dotStyle={dot} />
    </Animated.View>
  );
}

/**
 * Wraps a list that uses `useBrandRefresh`: it keeps room open above the
 * list while loading and draws the mark there. `topInset` is where the
 * list's blank top begins: the status bar for a list that runs under it
 * (the default), 0 for one that already starts below it.
 */
export function BrandRefreshView({ refresh, children, style, topInset }: { refresh: BrandRefresh; children: ReactNode; style?: StyleProp<ViewStyle>; topInset?: number }) {
  const insets = useSafeAreaInsets();
  if (!refresh.state) return <View style={[styles.fill, style]}>{children}</View>;
  return (
    <View style={[styles.fill, style]}>
      <Held state={refresh.state}>{children}</Held>
      <PullMark state={refresh.state} topInset={topInset ?? insets.top} />
    </View>
  );
}

function Held({ state, children }: { state: Pull; children: ReactNode }) {
  const moved = useAnimatedStyle(() => ({ transform: [{ translateY: holdOffset(state.pull.value, state.hold.value) }] }));
  return <Animated.View style={[styles.fill, moved]}>{children}</Animated.View>;
}

const styles = themed(() => StyleSheet.create({
  fill: { flex: 1, backgroundColor: colors.background },
  mark: { position: "absolute", top: 0, left: 0, right: 0, alignItems: "center" },
}));
