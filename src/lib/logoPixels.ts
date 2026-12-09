import { AlphaType, ColorType, FilterMode, MipmapMode, Skia } from "@shopify/react-native-skia";

/** The side of the thumbnail a logo is read from: enough to find its field and its mark, small enough to read at once. */
export const READ_SIDE = 40;

/**
 * A logo's pixels, shrunk to `READ_SIDE` square (RGBA, not premultiplied),
 * and its own width. Null for anything that is not a square picture or does
 * not decode. Loaded lazily (see `logoReader.ts`), so tests and screens that
 * never draw a logo do not load Skia for it.
 */
export async function readLogoPixels(uri: string): Promise<{ px: Uint8Array; natural: number } | null> {
  const data = await Skia.Data.fromURI(uri);
  const image = Skia.Image.MakeImageFromEncoded(data);
  if (!image) return null;
  const w = image.width();
  const h = image.height();
  if (!w || Math.abs(w - h) > 1) return null;
  const surface = Skia.Surface.Make(READ_SIDE, READ_SIDE);
  if (!surface) return null;
  // Averaged down through mipmaps, so a thin mark is not skipped over.
  surface.getCanvas().drawImageRectOptions(image, Skia.XYWHRect(0, 0, w, h), Skia.XYWHRect(0, 0, READ_SIDE, READ_SIDE), FilterMode.Linear, MipmapMode.Linear);
  surface.flush();
  const px = surface.makeImageSnapshot().readPixels(0, 0, {
    width: READ_SIDE,
    height: READ_SIDE,
    colorType: ColorType.RGBA_8888,
    alphaType: AlphaType.Unpremul,
  });
  return px instanceof Uint8Array ? { px, natural: w } : null;
}
