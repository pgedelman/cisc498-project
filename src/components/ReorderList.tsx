import { Ionicons } from "@expo/vector-icons";
import { useEffect } from "react";
import { StyleSheet, View } from "react-native";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import Animated, {
  runOnJS,
  type SharedValue,
  useAnimatedReaction,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withSpring,
} from "react-native-reanimated";
import { tap, tick } from "../lib/haptics";
import { clampToGroup, moveId } from "../lib/watchOrder";
import { avatarGap, colors, gutter, motion, themed } from "../theme";
import { AppText } from "./AppText";
import { Touchable } from "./Touchable";
import { TickerAvatar } from "./ui";

export const REORDER_ROW_H = 64;

export interface ReorderItem {
  id: string;
  ticker: string;
  name: string;
  logoUrl?: string | null;
  pinned: boolean;
}

/**
 * The watchlist while it is being arranged: compact rows, each with a pin
 * and a handle. Dragging a handle lifts the row and the others step aside;
 * letting go drops it and saves the order. A pinned company stays among the
 * pinned ones. The pin (and the move up and move down actions for screen
 * readers) do the same without dragging.
 */
export function ReorderList({
  items,
  onArrange,
  onTogglePin,
  onDragging,
}: {
  /** A handle was touched or let go: the page stops scrolling meanwhile. */
  onDragging: (dragging: boolean) => void;
  /** In the order shown: pinned first. */
  items: ReorderItem[];
  onArrange: (ids: string[]) => void;
  onTogglePin: (id: string) => void;
}) {
  const ids = items.map((i) => i.id);
  const idKey = ids.join(",");
  /** Each row's place in the list, by id. Rows are positioned from it, so they can slide. */
  const places = useSharedValue<Record<string, number>>(Object.fromEntries(ids.map((id, i) => [id, i])));
  useEffect(() => {
    places.value = Object.fromEntries(ids.map((id, i) => [id, i]));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [idKey]);
  const pinnedCount = items.filter((i) => i.pinned).length;
  const commit = (order: Record<string, number>) => {
    const next = [...ids].sort((a, b) => (order[a] ?? 0) - (order[b] ?? 0));
    if (next.join(",") !== idKey) onArrange(next);
  };
  const step = (id: string, by: number) => {
    const from = ids.indexOf(id);
    const item = items[from];
    if (!item) return;
    const to = clampToGroup(from + by, item.pinned, pinnedCount, ids.length);
    if (to !== from) onArrange(moveId(ids, from, to));
  };

  return (
    <View style={{ height: items.length * REORDER_ROW_H }} testID="reorder-list">
      {items.map((item) => (
        <ReorderRow
          key={item.id}
          item={item}
          places={places}
          total={items.length}
          pinnedCount={pinnedCount}
          onDrop={commit}
          onDragging={onDragging}
          onTogglePin={() => onTogglePin(item.id)}
          onStep={(by) => step(item.id, by)}
        />
      ))}
    </View>
  );
}

function ReorderRow({
  item,
  places,
  total,
  pinnedCount,
  onDrop,
  onDragging,
  onTogglePin,
  onStep,
}: {
  item: ReorderItem;
  onDragging: (dragging: boolean) => void;
  places: SharedValue<Record<string, number>>;
  total: number;
  pinnedCount: number;
  onDrop: (order: Record<string, number>) => void;
  onTogglePin: () => void;
  onStep: (by: number) => void;
}) {
  const reduceMotion = useReducedMotion();
  const id = item.id;
  const pinned = item.pinned;
  const top = useSharedValue((places.value[id] ?? 0) * REORDER_ROW_H);
  const start = useSharedValue(0);
  const lifted = useSharedValue(0);
  const dragging = useSharedValue(false);

  // Follow the list: when another row is dragged past this one, slide to the new place.
  useAnimatedReaction(
    () => places.value[id],
    (place, previous) => {
      if (place === undefined || place === previous || dragging.value) return;
      top.value = reduceMotion ? place * REORDER_ROW_H : withSpring(place * REORDER_ROW_H, motion.spring);
    },
    [id, reduceMotion],
  );

  const pan = Gesture.Pan()
    .minDistance(1)
    .onBegin(() => {
      // The page must not scroll under a row that is being carried.
      runOnJS(onDragging)(true);
    })
    .onStart(() => {
      dragging.value = true;
      start.value = (places.value[id] ?? 0) * REORDER_ROW_H;
      lifted.value = withSpring(1, motion.spring);
      runOnJS(tap)();
    })
    .onUpdate((e) => {
      const min = (pinned ? 0 : pinnedCount) * REORDER_ROW_H;
      const max = ((pinned ? pinnedCount : total) - 1) * REORDER_ROW_H;
      const y = Math.max(min - 12, Math.min(max + 12, start.value + e.translationY));
      top.value = y;
      const from = places.value[id] ?? 0;
      const to = clampToGroup(Math.round(y / REORDER_ROW_H), pinned, pinnedCount, total);
      if (to === from) return;
      // Every row between the old and new place steps one place the other way.
      const next: Record<string, number> = {};
      for (const key in places.value) {
        const p = places.value[key];
        if (key === id) next[key] = to;
        else if (from < to && p > from && p <= to) next[key] = p - 1;
        else if (from > to && p >= to && p < from) next[key] = p + 1;
        else next[key] = p;
      }
      places.value = next;
      runOnJS(tick)();
    })
    .onFinalize(() => {
      runOnJS(onDragging)(false);
      if (!dragging.value) return;
      dragging.value = false;
      const rest = (places.value[id] ?? 0) * REORDER_ROW_H;
      top.value = reduceMotion ? rest : withSpring(rest, motion.spring);
      lifted.value = withSpring(0, motion.spring);
      runOnJS(onDrop)(places.value);
    });

  const style = useAnimatedStyle(() => ({
    transform: [{ translateY: top.value }, { scale: 1 + lifted.value * 0.02 }],
    zIndex: lifted.value > 0 ? 10 : 0,
  }));
  const lift = useAnimatedStyle(() => ({ opacity: lifted.value }));

  return (
    <Animated.View
      style={[styles.row, style]}
      accessible
      accessibilityLabel={`${item.ticker}, ${item.name}${pinned ? ", pinned" : ""}`}
      accessibilityActions={[
        { name: "increment", label: "Move down" },
        { name: "decrement", label: "Move up" },
        { name: "activate", label: pinned ? "Unpin" : "Pin to the top" },
      ]}
      onAccessibilityAction={(e) => {
        if (e.nativeEvent.actionName === "increment") onStep(1);
        else if (e.nativeEvent.actionName === "decrement") onStep(-1);
        else onTogglePin();
      }}
      testID={`reorder-row-${item.ticker}`}
    >
      <Animated.View style={[styles.lifted, lift]} pointerEvents="none" />
      <TickerAvatar ticker={item.ticker} logoUrl={item.logoUrl} size={36} />
      <View style={styles.body}>
        <AppText variant="bodyStrong" numberOfLines={1}>{item.ticker}</AppText>
        <AppText variant="caption" numberOfLines={1}>{item.name}</AppText>
      </View>
      <Touchable
        onPress={onTogglePin}
        haptic="tick"
        scale={0.9}
        style={styles.control}
        accessibilityRole="button"
        accessibilityLabel={pinned ? `Unpin ${item.ticker}` : `Pin ${item.ticker} to the top`}
        accessibilityState={{ selected: pinned }}
        testID={`reorder-pin-${item.ticker}`}
      >
        <Ionicons name={pinned ? "star" : "star-outline"} size={20} color={pinned ? colors.accent : colors.textMuted} />
      </Touchable>
      <GestureDetector gesture={pan}>
        <View style={styles.control} accessibilityLabel={`Drag to move ${item.ticker}`} testID={`reorder-handle-${item.ticker}`}>
          <Ionicons name="reorder-three" size={24} color={colors.textMuted} />
        </View>
      </GestureDetector>
    </Animated.View>
  );
}

const styles = themed(() => StyleSheet.create({
  row: {
    position: "absolute",
    left: 0,
    right: 0,
    top: 0,
    height: REORDER_ROW_H,
    flexDirection: "row",
    alignItems: "center",
    gap: avatarGap,
    paddingLeft: gutter,
    paddingRight: gutter - 12,
    backgroundColor: colors.background,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
  },
  lifted: { position: "absolute", left: 0, right: 0, top: 0, bottom: 0, backgroundColor: colors.surface },
  body: { flex: 1, minWidth: 0, gap: 1 },
  control: { width: 44, height: 44, alignItems: "center", justifyContent: "center" },
}));
