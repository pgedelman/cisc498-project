import { Image, StyleSheet, View } from "react-native";
import { spacing, themed } from "../theme";
import { AppText } from "./AppText";

// eslint-disable-next-line @typescript-eslint/no-require-imports
const mark = require("../../assets/mark.png");

/** The logo: a price line with one captioned dot, next to the name. */
export function BrandMark({ size = "large" }: { size?: "large" | "small" }) {
  const large = size === "large";
  const dim = large ? 56 : 36;
  return (
    <View style={styles.row} accessibilityRole="header" accessibilityLabel="InsiderPulse">
      <Image source={mark} style={{ width: dim, height: dim }} accessibilityElementsHidden importantForAccessibility="no" />
      <AppText variant={large ? "title" : "subheading"}>InsiderPulse</AppText>
    </View>
  );
}

const styles = themed(() => StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", gap: spacing.md },
}));
