import { memo, useState } from "react";
import { Image, StyleSheet, View } from "react-native";
import { fundInitials } from "../lib/funds";
import { colors, fonts, themed } from "../theme";
import { AppText } from "./AppText";

/** Logo addresses that failed in this run of the app: a recycled row goes straight to the initials instead of asking again. */
const failed = new Set<string>();
/** For tests: forget which logos failed. */
export function resetFundLogos() {
  failed.clear();
}

/**
 * An investment firm's logo (its own site's icon) on a white disc. A firm
 * without one, or whose picture does not load, gets its initials in the
 * serif face on a raised disc: set like a monogram, so it reads as the
 * firm's mark and not as a missing picture. Company logos use sans letters;
 * the serif tells a firm from a stock at a glance. Memoised: a row redrawing
 * does not touch it.
 */
export const FundLogo = memo(function FundLogo({ name, logoUrl, size }: { name: string; logoUrl?: string | null; size: number }) {
  const [failedNow, setFailed] = useState(false);
  const broken = failedNow || (!!logoUrl && failed.has(logoUrl));
  const shape = { width: size, height: size, borderRadius: size / 2 };
  if (logoUrl && !broken) {
    return (
      <View style={[styles.box, styles.logo, shape]} accessibilityElementsHidden importantForAccessibility="no-hide-descendants" testID="fund-logo">
        <Image
          source={{ uri: logoUrl, cache: "force-cache" }}
          style={{ width: size, height: size }}
          resizeMode="cover"
          resizeMethod="resize"
          fadeDuration={0}
          onError={() => {
            failed.add(logoUrl);
            setFailed(true);
          }}
        />
      </View>
    );
  }
  const letters = fundInitials(name);
  return (
    <View style={[styles.box, styles.monogram, shape]} accessibilityElementsHidden importantForAccessibility="no-hide-descendants" testID="fund-monogram">
      <AppText allowFontScaling={false} style={[styles.letters, { fontSize: size * 0.46, lineHeight: size * 0.58, letterSpacing: size * 0.01 }]}>{letters}</AppText>
    </View>
  );
}, (a, b) => a.size === b.size && a.logoUrl === b.logoUrl && a.name === b.name);

const styles = themed(() => StyleSheet.create({
  box: { alignItems: "center", justifyContent: "center", overflow: "hidden" },
  logo: { backgroundColor: "#FFFFFF" },
  monogram: { backgroundColor: colors.surfaceRaised },
  letters: { ...fonts.serif, color: colors.text, textAlign: "center" },
}));
