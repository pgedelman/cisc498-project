import { memo } from "react";
import { StyleSheet, View, type ViewStyle } from "react-native";
import { colors, fonts, getScheme, themed } from "../theme";
import { AppText } from "./AppText";

/** "#D9B26A" with an alpha, as "#D9B26A8C". */
const alpha = (hex: string, a: number) => `${hex.slice(0, 7)}${Math.round(a * 255).toString(16).padStart(2, "0").toUpperCase()}`;

/**
 * The app's own mark for something without a picture of its own (or whose
 * picture is too small to draw sharply): a raised disc, the logos' 1px ring
 * just inside its edge, and the letters.
 *
 * - **firm** (a fund, a stake's filer, a person): the initials in the serif,
 *   in brass, inside a brass ring. Brass because it is a label, not money.
 * - **company** (a stock): the ticker's letters in Geist Medium, in the
 *   secondary ink, on the flat raised tint with only the logos' outer ring:
 *   a quiet stand-in, so a firm is told from a stock at a glance.
 *
 * Letters do not grow with the phone's text size: they are part of the mark.
 */
export const Monogram = memo(function Monogram({ letters, size, kind = "company", style }: { letters: string; size: number; kind?: "company" | "firm"; style?: ViewStyle }) {
  const firm = kind === "firm";
  const one = letters.length <= 1;
  const fontSize = size * (firm ? (one ? 0.5 : 0.42) : one ? 0.38 : 0.31);
  const ringInset = Math.max(2, Math.round(size * 0.07));
  return (
    <View
      style={[styles.disc, { width: size, height: size, borderRadius: size / 2 }, firm ? lit() : null, style]}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      testID={firm ? "monogram-firm" : "monogram-company"}
    >
      {firm ? (
        <View
          pointerEvents="none"
          style={[
            styles.ring,
            { top: ringInset, left: ringInset, right: ringInset, bottom: ringInset, borderRadius: size / 2 - ringInset },
            { borderColor: alpha(colors.accent, getScheme() === "dark" ? 0.5 : 0.45) },
          ]}
        />
      ) : null}
      <AppText
        allowFontScaling={false}
        style={[
          firm ? styles.serif : styles.sans,
          { fontSize, lineHeight: fontSize * (firm ? 1.18 : 1.25), letterSpacing: firm ? size * 0.012 : size * 0.008 },
        ]}
      >
        {letters}
      </AppText>
      {/* The same hairline as a logo's, so a monogram sits in a list of logos as one of the set. */}
      <View pointerEvents="none" style={[styles.edge, { borderRadius: size / 2 }]} />
    </View>
  );
});

/** Lit from above: the raised tint, a shade lighter at the top. */
function lit(): ViewStyle {
  const top = getScheme() === "dark" ? "#2E2A25" : "#F0E9DC";
  return { backgroundImage: `linear-gradient(to bottom, ${top}, ${colors.surfaceRaised})` } as ViewStyle;
}

const styles = themed(() => StyleSheet.create({
  disc: { alignItems: "center", justifyContent: "center", overflow: "hidden", backgroundColor: colors.surfaceRaised },
  ring: { position: "absolute", borderWidth: 1 },
  serif: { ...fonts.serif, color: colors.accent, textAlign: "center" },
  sans: { ...fonts.medium, color: colors.textSecondary, textAlign: "center" },
  edge: { position: "absolute", top: 0, left: 0, right: 0, bottom: 0, borderWidth: 1, borderColor: colors.logoRing },
}));
