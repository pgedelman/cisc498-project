import { memo, type ReactNode, useState } from "react";
import { Image, PixelRatio, StyleSheet, View } from "react-native";
import { loadedWidth, LOGO_MIN_SHARPNESS, logoFits } from "../lib/logo";
import { type LogoFit, placeLogo } from "../lib/logoFit";
import { useLogoFit } from "../lib/logoReader";
import { colors, themed } from "../theme";

/** Logo addresses that failed to load in this run of the app: a recycled row goes straight to its monogram instead of asking again. */
const failedLogos = new Set<string>();
/** How wide each logo turned out to be, so a picture too small for its disc is not drawn blurred twice. */
const logoWidths = new Map<string, number>();
/** For tests: forget which logos failed and how wide they were. */
export function resetLogoDiscs() {
  failedLogos.clear();
  logoWidths.clear();
}

/** The plate behind a transparent picture: paper white, or ink for a light mark that would vanish on white. */
const PLATE_LIGHT = "#FFFFFF";
const PLATE_DARK = "#1B1815";

function plateOf(fit: LogoFit | null | undefined): string {
  if (fit === undefined) return colors.surfaceRaised;
  if (!fit) return PLATE_LIGHT;
  return fit.plate ?? (fit.lightInk ? PLATE_DARK : PLATE_LIGHT);
}

/**
 * One way to set every logo (a company's, a firm's, a tile on the earnings
 * wall): a disc filled with the picture's own field, the mark centred in it
 * at one size with the same room all round (`placeLogo`), a 1px ring in the
 * line colour just inside its edge, and in dark mode a breath of the page
 * over it so a white field is never brighter than the ink.
 *
 * While the picture is being read its disc is the quiet raised tint, as a
 * picture still loading. When there is no picture, it fails to load, or it
 * is too small to fill the disc sharply (`logoFits`), `fallback` (the app's
 * monogram) is drawn instead. Memoised.
 */
export const LogoDisc = memo(function LogoDisc({
  uri,
  size,
  radius,
  fallback,
  testID,
}: {
  uri: string | null | undefined;
  size: number;
  /** Corners, for a square tile; a circle by default. */
  radius?: number;
  fallback: ReactNode;
  testID?: string;
}) {
  const [failedNow, setFailed] = useState(false);
  const fit = useLogoFit(uri);
  const scale = PixelRatio.get();
  const natural = uri ? logoWidths.get(uri) : undefined;
  const failed = failedNow || (!!uri && failedLogos.has(uri)) || !logoFits(natural, size, scale);
  if (!uri || failed) return <>{fallback}</>;
  const r = radius ?? size / 2;
  // A small picture is never blown up past what stays sharp.
  const place = placeLogo(fit, size, natural ? natural / (scale * LOGO_MIN_SHARPNESS) : Infinity);
  return (
    <View
      style={[styles.disc, { width: size, height: size, borderRadius: r, backgroundColor: plateOf(fit) }]}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      testID={testID}
    >
      <Image
        source={{ uri, cache: "force-cache" }}
        style={[styles.image, { width: place.image, height: place.image, left: place.left, top: place.top, opacity: fit === undefined ? 0 : 1 }]}
        resizeMode="cover"
        resizeMethod="resize"
        fadeDuration={0}
        testID="logo-image"
        onLoad={(e) => {
          const w = loadedWidth(e);
          if (!w) return;
          logoWidths.set(uri, w);
          if (!logoFits(w, size, scale)) setFailed(true);
        }}
        onError={() => {
          failedLogos.add(uri);
          setFailed(true);
        }}
      />
      <LogoRing size={size} radius={r} />
    </View>
  );
});

/**
 * One frame for every logo and monogram: a 1px ring in the line colour just
 * inside the disc's edge, so white fields, colour fields and bare marks read
 * as one set on either page. In dark mode the picture is also dimmed a
 * breath (5%), so a white field is not the brightest thing on the page.
 */
export function LogoRing({ size, radius }: { size: number; radius?: number }) {
  const r = radius ?? size / 2;
  return (
    <>
      <View pointerEvents="none" style={[styles.dim, { borderRadius: r }]} />
      <View pointerEvents="none" style={[styles.ring, { borderRadius: r }]} />
    </>
  );
}

const styles = themed(() => StyleSheet.create({
  disc: { overflow: "hidden" },
  image: { position: "absolute" },
  ring: { position: "absolute", top: 0, left: 0, right: 0, bottom: 0, borderWidth: 1, borderColor: colors.logoRing },
  dim: { position: "absolute", top: 0, left: 0, right: 0, bottom: 0, backgroundColor: colors.logoDim },
}));
