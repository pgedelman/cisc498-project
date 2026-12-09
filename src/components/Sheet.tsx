import { type ReactNode, useCallback, useEffect, useRef, useState } from "react";
import { Modal, Platform, Pressable, StyleSheet, useWindowDimensions, View } from "react-native";
import { Gesture, GestureDetector, GestureHandlerRootView } from "react-native-gesture-handler";
import Animated, {
  Easing,
  Extrapolation,
  interpolate,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withSpring,
  withTiming,
} from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { scheduleOnRN } from "react-native-worklets";
import { quietText, useIncreaseContrast } from "../lib/accessibilitySettings";
import { colors, motion, radius, spacing, themed } from "../theme";
import { HeroSourceContext } from "./HeroFlight";

export interface SheetProps {
  visible: boolean;
  onClose: () => void;
  /**
   * "page": a tall sheet for a screen's worth of content (search, the
   * earnings calendar). "content": a short sheet as tall as what is in it
   * (an explanation).
   */
  detent?: "page" | "content";
  /**
   * The top of the sheet (title, close button). On a page sheet this strip
   * and the handle above it are where a finger drags the sheet; the rest
   * scrolls. A content sheet drags from anywhere.
   */
  header?: ReactNode;
  children: ReactNode;
  testID?: string;
}

/** The grabber every sheet carries: 36 by 5, centred at the top. */
const HANDLE = { width: 36, height: 5 } as const;
/** The strip the grabber sits in on a drawn sheet. */
const HANDLE_ZONE = 26;

/**
 * The app's one sheet. Every sheet is built the same way, whichever kind it
 * is: the same grabber at the top, the same corners (`radius.sheet`), and the
 * same ways out: drag it down, tap the dimmed page, tap the grabber, press
 * Escape or the Android back button; a screen reader finds the grabber as
 * "Close" and can use its escape gesture.
 *
 * On an iPhone a page sheet is the system's own (`pageSheet`): it already
 * follows the finger, rubber-bands and flicks away, and nothing here gets in
 * its way; the grabber is drawn on it so it looks like the others. Everywhere
 * else, and for short content sheets on every platform, the sheet is drawn
 * here: it springs up over a dimmed page, follows a finger dragging it down,
 * and lets go when dragged far enough or flicked. With Reduce Motion it fades
 * in place and nothing springs.
 */
export function Sheet({ visible, onClose, detent = "page", header, children, testID }: SheetProps) {
  if (Platform.OS === "ios" && detent === "page") {
    return (
      <Modal visible={visible} animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose} testID={testID}>
        <HeroSourceContext.Provider value={false}>
          <View style={styles.native} onAccessibilityEscape={onClose}>
            {header}
            {children}
            {/* Over the header's own top padding, so the system's sheet carries the same grabber and nothing moves down for it. */}
            <View style={styles.nativeGrabber} pointerEvents="box-none">
              <Grabber onClose={onClose} tight />
            </View>
          </View>
        </HeroSourceContext.Provider>
      </Modal>
    );
  }
  return <DrawnSheet visible={visible} onClose={onClose} detent={detent} header={header} testID={testID}>{children}</DrawnSheet>;
}

/**
 * The grabber: where a sheet is dragged from, and a button too. A tap closes
 * the sheet, and a screen reader, which cannot drag, finds it as "Close".
 */
function Grabber({ onClose, tight = false }: { onClose: () => void; /** Drawn in the top 16pt, over a header that brings its own space (the system's sheet). */ tight?: boolean }) {
  const more = useIncreaseContrast();
  return (
    <Pressable
      onPress={onClose}
      hitSlop={{ left: 24, right: 24, bottom: 10 }}
      style={[styles.handleZone, tight && styles.handleZoneTight]}
      accessibilityRole="button"
      accessibilityLabel="Close"
      accessibilityHint="Closes this sheet. You can also drag it down."
      testID="sheet-grabber"
    >
      <View style={[styles.handle, more && { backgroundColor: quietText(true) }]} />
    </Pressable>
  );
}

function DrawnSheet({ visible, onClose, detent, header, children, testID }: SheetProps) {
  const { height: windowHeight } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const reduceMotion = useReducedMotion();
  // Stays mounted while the sheet slides away, after `visible` has gone false.
  const [mounted, setMounted] = useState(visible);
  /** How far the sheet sits below its resting place, in points. */
  const offset = useSharedValue(windowHeight);
  /** The sheet's own height, to know how far "away" is. */
  const height = useSharedValue(windowHeight);
  const fade = useSharedValue(0);
  const closing = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  useEffect(() => {
    clearTimeout(closing.current);
    if (visible) {
      setMounted(true);
      if (reduceMotion) {
        offset.value = 0;
        fade.value = withTiming(1, { duration: motion.fast });
      } else {
        offset.value = windowHeight;
        fade.value = 1;
        offset.value = withSpring(0, motion.sheet);
      }
    } else if (mounted) {
      if (reduceMotion) fade.value = withTiming(0, { duration: motion.fast });
      // Leaves the way it came, down the same path: starts gently and accelerates away. The dimmed page clears with it.
      else offset.value = withTiming(Math.max(height.value, 240), { duration: motion.sheetClose, easing: Easing.bezier(0.4, 0, 0.9, 0.6) });
      closing.current = setTimeout(() => setMounted(false), (reduceMotion ? motion.fast : motion.sheetClose) + 20);
    }
    return () => clearTimeout(closing.current);
    // `mounted` is read, not watched: this runs when the caller opens or closes the sheet.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible, reduceMotion]);

  const close = useCallback(() => onClose(), [onClose]);

  const drag = Gesture.Pan()
    .activeOffsetY(8)
    .failOffsetX([-24, 24])
    .onUpdate((e) => {
      // Follows the finger down; resists being pulled up past its resting place.
      offset.value = e.translationY >= 0 ? e.translationY : e.translationY / 6;
    })
    .onEnd((e) => {
      const far = offset.value > height.value * motion.sheetDismiss;
      const flicked = e.velocityY > motion.sheetFlick && offset.value > 12;
      if (far || flicked) {
        if (reduceMotion) {
          // Let go: it fades where the finger left it, as it faded in. Nothing travels.
          fade.value = withTiming(0, { duration: motion.fast });
        } else {
          // Let go: it carries on down at about the speed of the finger.
          const left = Math.max(height.value - offset.value, 0);
          const ms = Math.max(120, Math.min(motion.sheetClose, (left / Math.max(e.velocityY, 600)) * 1000));
          offset.value = withTiming(height.value, { duration: ms, easing: Easing.out(Easing.quad) });
        }
        scheduleOnRN(close);
      } else {
        // Not far enough: back to rest, on the sheet's spring (a short ease with Reduce Motion).
        offset.value = reduceMotion ? withTiming(0, { duration: motion.fast }) : withSpring(0, motion.sheet);
      }
    });

  const sheetStyle = useAnimatedStyle(() => ({ opacity: fade.value, transform: [{ translateY: offset.value }] }));
  const backdropStyle = useAnimatedStyle(() => ({
    opacity: fade.value * interpolate(offset.value, [0, Math.max(height.value, 1)], [1, 0], Extrapolation.CLAMP),
  }));

  if (!mounted) return null;

  const page = detent === "page";
  const grab = (
    <View>
      <Grabber onClose={onClose} />
      {header}
    </View>
  );

  return (
    <Modal visible transparent animationType="none" statusBarTranslucent onRequestClose={onClose} testID={testID}>
      {/* Gestures inside a Modal need their own root on Android. */}
      <HeroSourceContext.Provider value={false}>
      <GestureHandlerRootView style={styles.root}>
        <Animated.View style={[styles.backdrop, backdropStyle]}>
          <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessibilityRole="button" accessibilityLabel="Close" />
        </Animated.View>
        <Animated.View
          style={[
            styles.sheet,
            page
              ? { height: windowHeight - Math.max(insets.top, 12) - 10 }
              : [styles.short, { maxHeight: windowHeight - insets.top - 40, paddingBottom: insets.bottom }],
            sheetStyle,
          ]}
          onLayout={(e) => {
            height.value = e.nativeEvent.layout.height;
          }}
          accessibilityViewIsModal
          onAccessibilityEscape={onClose}
          testID="sheet-surface"
        >
          {page ? (
            <>
              <GestureDetector gesture={drag}>{grab}</GestureDetector>
              <View style={styles.body}>{children}</View>
            </>
          ) : (
            <GestureDetector gesture={drag}>
              <View>
                {grab}
                {children}
              </View>
            </GestureDetector>
          )}
        </Animated.View>
      </GestureHandlerRootView>
      </HeroSourceContext.Provider>
    </Modal>
  );
}

const styles = themed(() => StyleSheet.create({
  native: { flex: 1, backgroundColor: colors.background },
  nativeGrabber: { position: "absolute", top: 0, left: 0, right: 0, alignItems: "center" },
  root: { flex: 1, justifyContent: "flex-end" },
  backdrop: { position: "absolute", left: 0, right: 0, top: 0, bottom: 0, backgroundColor: colors.overlay },
  sheet: {
    backgroundColor: colors.background,
    borderTopLeftRadius: radius.sheet,
    borderTopRightRadius: radius.sheet,
    overflow: "hidden",
  },
  short: { backgroundColor: colors.surface },
  body: { flex: 1 },
  handleZone: { height: HANDLE_ZONE, minWidth: 64, alignSelf: "center", alignItems: "center", justifyContent: "center", paddingTop: spacing.xs },
  // The system's own place for a grabber: 5pt from the sheet's top edge.
  handleZoneTight: { height: 16, paddingTop: 0 },
  handle: { width: HANDLE.width, height: HANDLE.height, borderRadius: HANDLE.height / 2, backgroundColor: colors.borderStrong },
}));
