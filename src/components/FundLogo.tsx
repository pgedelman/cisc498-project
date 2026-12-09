import { memo } from "react";
import { View } from "react-native";
import { fundInitials } from "../lib/funds";
import { LogoDisc, resetLogoDiscs } from "./LogoDisc";
import { Monogram } from "./Monogram";

/** For tests: forget which logos failed. */
export function resetFundLogos() {
  resetLogoDiscs();
}

/**
 * An investment firm's logo (its own site's icon), set like every logo
 * (`LogoDisc`). A firm without one, whose picture does not load, or whose
 * picture is too small to fill the disc sharply (a 32px favicon; `logoFits`)
 * gets the app's monogram: its initials in the serif, in brass, inside a fine
 * brass ring on a raised disc (`Monogram`), so it reads as the firm's mark
 * and not as a missing or blurred picture. Company logos fall back to sans
 * letters; the serif and the brass tell a firm from a stock at a glance.
 * Memoised: a row redrawing does not touch it.
 */
export const FundLogo = memo(function FundLogo({ name, logoUrl, size }: { name: string; logoUrl?: string | null; size: number }) {
  return (
    <LogoDisc
      uri={logoUrl}
      size={size}
      testID="fund-logo"
      fallback={
        <View testID="fund-monogram">
          <Monogram letters={fundInitials(name)} size={size} kind="firm" />
        </View>
      }
    />
  );
}, (a, b) => a.size === b.size && a.logoUrl === b.logoUrl && a.name === b.name);
