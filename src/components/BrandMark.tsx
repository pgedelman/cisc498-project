import { Image, StyleSheet, View } from "react-native";
import { getScheme, spacing, themed } from "../theme";
import { AppText } from "./AppText";

// The mark is a paper-white line for the dark page and an ink line for the paper page.
// eslint-disable-next-line @typescript-eslint/no-require-imports
const markDark = require("../../assets/mark.png");
// eslint-disable-next-line @typescript-eslint/no-require-imports
const markLight = require("../../assets/mark-light.png");
export const brandMark = () => (getScheme() === "dark" ? markDark : markLight);

/** The logo: a price line with one captioned dot, next to the name. */
export function BrandMark({ size = "large" }: { size?: "large" | "small" }) {
  const large = size === "large";
  const dim = large ? 56 : 36;
  return (
    <View accessible style={styles.row} accessibilityRole="header" accessibilityLabel="InsiderPulse">
      <Image source={brandMark()} style={{ width: dim, height: dim }} accessibilityElementsHidden importantForAccessibility="no" />
      <AppText variant={large ? "title" : "subheading"}>InsiderPulse</AppText>
    </View>
  );
}

const styles = themed(() => StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", gap: spacing.md },
}));
