import { Feather } from "@expo/vector-icons";
import type { BottomTabBarProps } from "@react-navigation/bottom-tabs";
import { type ComponentProps, useEffect, useRef, useState } from "react";
import { Pressable, StyleSheet, useWindowDimensions, View } from "react-native";
import Animated, { type SharedValue, useAnimatedStyle, useReducedMotion, useSharedValue, withSpring } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { AppText } from "../components/AppText";
import { ScrollEdge } from "../components/FadeScroll";
import { BLURS, FrostedFill, liquidGlass } from "../components/Frosted";
import { useQueryClient } from "@tanstack/react-query";
import { hairline, quietText, secondaryText, useIncreaseContrast } from "../lib/accessibilitySettings";
import { TAB_BAR, TAB_LABEL, tabBarFadeHeight, tabBarFadeSolid, tabBarFrame, tabLabelScale, tabWidth } from "../lib/chrome";
import { tick } from "../lib/haptics";
import { prefetchTab } from "../lib/prefetch";
import { colors, fonts, getScheme, motion, themed } from "../theme";

/** The brass dot over the current tab's glyph. */
const DOT = 4;
const ICON = 22;
/** How far a glyph sinks under the finger, and where a tab's glyph starts from when it becomes current without a touch. */
const PRESSED = 0.88;
const ARRIVING = 0.84;

type IconName = ComponentProps<typeof Feather>["name"];
/**
 * Each tab's glyph, from one family drawn with one 2px stroke (Feather), so
 * the five read as a set. The current tab is told by ink, the brass dot over
 * it and its label in ink; the rest are grey.
 */
const ICONS: Record<string, IconName> = {
  Home: "sunrise",
  Insiders: "users",
  Filings: "file-text",
  Earnings: "calendar",
  Watchlist: "star",
};

/**
 * The tab bar: a capsule that floats over the foot of the page, inset from
 * the screen's edges and standing clear of the home indicator. Five glyphs
 * from one stroked family, each with its word under it; the current tab is in
 * ink with a brass dot over it, the rest are grey. There is one dot, and it
 * travels: changing tab springs it across to the new tab, with a selection
 * tick. A glyph sinks a little under the finger and settles back as its tab
 * opens. With Reduce Motion the dot is simply over the new tab and nothing
 * sinks.
 *
 * The page scrolls on under the capsule and dissolves into the page colour
 * as it nears the foot of the screen (`ScrollEdge`), so nothing collides with
 * the bar's edge or the home indicator, and the words in the capsule always
 * stand on a calm ground. The capsule itself is frosted where a blur is cheap
 * (an iPhone, the web), the system's Liquid Glass on iOS 26 and later
 * (`LIQUID_GLASS` in Frosted.tsx), and solid on Android and whenever the
 * phone's Reduce Transparency is on (`FrostedFill`).
 */
export function TabBar({ state, descriptors, navigation }: BottomTabBarProps) {
  const queryClient = useQueryClient();
  const insets = useSafeAreaInsets();
  const reduceMotion = useReducedMotion();
  const more = useIncreaseContrast();
  const window = useWindowDimensions();
  // The navigator's own width once it is known (a split view, a browser); the window's until then, so the bar never jumps.
  const [layerWidth, setLayerWidth] = useState(0);
  const frame = tabBarFrame(layerWidth || window.width, insets.bottom);
  const count = state.routes.length;
  const tab = tabWidth(frame.width, count);
  const x = useSharedValue(0);
  const placed = useRef(false);
  const target = tab > 0 ? TAB_BAR.pad + tab * (state.index + 0.5) - DOT / 2 : null;

  useEffect(() => {
    if (target === null) return;
    if (!placed.current || reduceMotion) {
      placed.current = true;
      x.value = target;
    } else {
      x.value = withSpring(target, motion.dot);
    }
  }, [target, reduceMotion, x]);

  const dot = useAnimatedStyle(() => ({ transform: [{ translateX: x.value }] }));
  const glassy = liquidGlass();
  // At rest a tab is the muted grey (4.5:1 on the capsule whatever passes under it); on glass, whose ground is
  // the system's and cannot be tested here, and with Increase Contrast, a step stronger.
  const resting = glassy ? secondaryText(more) : quietText(more);
  const labelScale = tabLabelScale(tab);

  return (
    <View
      style={[styles.layer, { height: tabBarFadeHeight(insets.bottom) }]}
      pointerEvents="box-none"
      onLayout={(e) => setLayerWidth(Math.round(e.nativeEvent.layout.width))}
    >
      {/* The page dissolves into its own colour under the bar: solid under the capsule's words, gone a little above it. */}
      <ScrollEdge side="bottom" height={tabBarFadeHeight(insets.bottom)} solid={tabBarFadeSolid(insets.bottom)} testID="tab-bar-edge" />
      <View
        style={[styles.capsule, { left: frame.left, width: frame.width, bottom: frame.bottom, height: frame.height }, more ? { borderWidth: hairline(true).width, borderColor: hairline(true).color } : null]}
        accessibilityRole="tablist"
        testID="tab-bar"
      >
        <FrostedFill edge="none" tint={colors.surface} radius={TAB_BAR.height / 2} blur={BLURS} glass />
        {/* In dark mode a raised thing catches a line of light along its top edge; drawn over the fill, which would hide it. */}
        {getScheme() === "dark" && !glassy ? <View style={styles.light} pointerEvents="none" /> : null}
        <Animated.View style={[styles.dot, dot]} pointerEvents="none" />
        <View style={styles.tabs}>
          {state.routes.map((route, index) => {
            const focused = state.index === index;
            const { options } = descriptors[route.key];
            const label = typeof options.title === "string" ? options.title : route.name;
            const color = focused ? colors.text : resting;

            const onPress = () => {
              const event = navigation.emit({ type: "tabPress", target: route.key, canPreventDefault: true });
              if (!focused && !event.defaultPrevented) {
                tick();
                navigation.navigate(route.name, route.params);
              }
            };

            return (
              <Tab
                key={route.key}
                label={label}
                icon={ICONS[route.name] ?? ICONS.Home}
                color={color}
                focused={focused}
                reduceMotion={reduceMotion}
                labelScale={labelScale}
                onPress={onPress}
                // The finger is down: start the tab's first read now, a beat before it is opened.
                onPressIn={focused ? undefined : () => prefetchTab(queryClient, route.name)}
                onLongPress={() => navigation.emit({ type: "tabLongPress", target: route.key })}
                accessibilityLabel={options.tabBarAccessibilityLabel ?? label}
                testID={options.tabBarButtonTestID}
              />
            );
          })}
        </View>
      </View>
    </View>
  );
}

/** One tab: its glyph and its word. The glyph sinks under the finger on the press spring and settles as the tab opens. */
function Tab({
  label,
  icon,
  color,
  focused,
  reduceMotion,
  labelScale,
  onPress,
  onPressIn,
  onLongPress,
  accessibilityLabel,
  testID,
}: {
  label: string;
  icon: IconName;
  color: string;
  focused: boolean;
  reduceMotion: boolean;
  labelScale: number;
  onPress: () => void;
  onPressIn?: () => void;
  onLongPress: () => void;
  accessibilityLabel: string;
  testID?: string;
}) {
  const scale = useSharedValue(1);
  return (
    <Pressable
      onPress={onPress}
      onPressIn={() => {
        if (!reduceMotion) scale.value = withSpring(PRESSED, motion.spring);
        onPressIn?.();
      }}
      onPressOut={() => {
        if (!reduceMotion) scale.value = withSpring(1, motion.spring);
      }}
      onLongPress={onLongPress}
      style={styles.tab}
      accessibilityRole="tab"
      accessibilityState={{ selected: focused }}
      accessibilityLabel={accessibilityLabel}
      // The words in the bar can only grow a little. At the phone's largest text sizes, holding a tab shows its
      // name large in the middle of the screen, as the system's own tab bars do.
      accessibilityShowsLargeContentViewer
      accessibilityLargeContentTitle={label}
      testID={testID}
    >
      <TabGlyph name={icon} color={color} focused={focused} reduceMotion={reduceMotion} scale={scale} />
      <AppText style={[styles.label, { color }]} numberOfLines={1} maxFontSizeMultiplier={labelScale}>
        {label}
      </AppText>
    </Pressable>
  );
}

/**
 * A tab's glyph. When its tab becomes current without a finger on it (a link,
 * a "See all") it settles in from a touch smaller, on the press spring; under
 * a finger it is already on its way back from the press.
 */
function TabGlyph({ name, color, focused, reduceMotion, scale }: { name: IconName; color: string; focused: boolean; reduceMotion: boolean; scale: SharedValue<number> }) {
  const was = useRef(focused);
  useEffect(() => {
    if (focused && !was.current && !reduceMotion && scale.value > 0.97) {
      scale.value = ARRIVING;
      scale.value = withSpring(1, motion.spring);
    }
    was.current = focused;
  }, [focused, reduceMotion, scale]);
  const style = useAnimatedStyle(() => ({ transform: [{ scale: scale.value }] }));
  return (
    <Animated.View style={style} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <Feather name={name} size={ICON} color={color} />
    </Animated.View>
  );
}

const styles = themed(() => StyleSheet.create({
  // Laid over the foot of the page, which scrolls on beneath it (each tab pads its end by `useTabBarSpace`).
  layer: { position: "absolute", left: 0, right: 0, bottom: 0 },
  // The capsule floats: a soft shadow under it in both modes (dark: the float shadow's own; paper: the warm one).
  capsule: { position: "absolute", borderRadius: TAB_BAR.height / 2, boxShadow: colors.shadowFloat },
  light: { position: "absolute", left: 0, right: 0, top: 0, bottom: 0, borderRadius: TAB_BAR.height / 2, boxShadow: "inset 0px 1px 0px rgba(255,248,235,0.07)" },
  tabs: { flex: 1, flexDirection: "row", paddingHorizontal: TAB_BAR.pad },
  tab: { flex: 1, alignItems: "center", justifyContent: "center", gap: 3, paddingTop: 8 },
  dot: { position: "absolute", left: 0, top: 7, width: DOT, height: DOT, borderRadius: DOT / 2, backgroundColor: colors.accent },
  label: { ...fonts.medium, ...TAB_LABEL },
}));
