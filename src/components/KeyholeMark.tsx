import { type StyleProp, View, type ViewStyle } from "react-native";
import Animated, { type AnimatedStyle } from "react-native-reanimated";
import { colors, logoGreen } from "../theme";

/**
 * The Keyhole P drawn from plain views, so its green dot can move: a heavy P
 * in ink (paper on the dark page), its hollow a keyhole in the page colour,
 * and the green dot of the i inside it. Proportions are the logo's own
 * (DESIGN.md, Logo), measured on a 420 by 557 grid.
 */
export function KeyholeMark({ height, dotStyle, style }: { height: number; /** Animated style for the green dot (its scale, usually). */ dotStyle?: StyleProp<AnimatedStyle<ViewStyle>>; style?: StyleProp<ViewStyle> }) {
  const u = height / 557;
  const ink = colors.text;
  const page = colors.background;
  const corner = 18 * u;
  const hole = 66 * u;
  const dot = 41 * u;
  const cx = 227 * u;
  const cy = 142 * u;
  // The keyhole's slot: 83 wide under the circle, 127 at its foot.
  const slotTop = 178 * u;
  const slotHeight = (324 - 178) * u;
  const slotTopWidth = 76 * u;
  const slotBottomWidth = 127 * u;
  return (
    <View style={[{ width: 420 * u, height }, style]} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <View style={{ position: "absolute", left: 0, top: 0, width: 420 * u, height: 393 * u, backgroundColor: ink, borderTopLeftRadius: corner, borderTopRightRadius: 196.5 * u, borderBottomRightRadius: 196.5 * u }} />
      <View style={{ position: "absolute", left: 0, top: 180 * u, width: 186 * u, height: height - 180 * u, backgroundColor: ink, borderBottomLeftRadius: corner, borderBottomRightRadius: corner }} />
      <View
        style={{
          position: "absolute",
          left: cx - slotBottomWidth / 2,
          top: slotTop,
          width: slotBottomWidth,
          height: 0,
          borderBottomWidth: slotHeight,
          borderBottomColor: page,
          borderLeftWidth: (slotBottomWidth - slotTopWidth) / 2,
          borderRightWidth: (slotBottomWidth - slotTopWidth) / 2,
          borderLeftColor: "transparent",
          borderRightColor: "transparent",
        }}
      />
      <View style={{ position: "absolute", left: cx - hole, top: cy - hole, width: hole * 2, height: hole * 2, borderRadius: hole, backgroundColor: page }} />
      <Animated.View style={[{ position: "absolute", left: cx - dot, top: cy - dot, width: dot * 2, height: dot * 2, borderRadius: dot, backgroundColor: logoGreen }, dotStyle]} />
    </View>
  );
}
