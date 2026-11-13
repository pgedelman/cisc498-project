/**
 * Draws a share card with Skia on an off-screen surface and returns it as a
 * PNG: the same type, colours and chart style as the app, at 1080 by 1350.
 * It follows the mode the app is in (dark page or paper).
 */

import {
  ClipOp,
  ImageFormat,
  loadData,
  PaintStyle,
  Skia,
  type SkCanvas,
  type SkImage,
  type SkParagraph,
  type SkTypefaceFontProvider,
  StrokeCap,
  StrokeJoin,
  TextAlign,
  TileMode,
} from "@shopify/react-native-skia";
import { colors, fontFiles, logoGreen } from "../theme";
import type { Phrase } from "./headline";
import { SHARE_CARD, SHARE_SMALL_PRINT, type ShareCardSpec, type ShareFigure } from "./shareCard";

const W = SHARE_CARD.width;
const H = SHARE_CARD.height;
/** The card's margin. */
const M = 84;

const FAMILY = { serif: "InstrumentSerif-Regular", sans: "Geist-Regular", sansStrong: "Geist-SemiBold", mono: "GeistMono-Regular", monoStrong: "GeistMono-Medium" } as const;
type Family = keyof typeof FAMILY;

let fonts: Promise<SkTypefaceFontProvider> | null = null;

/** The app's own typefaces, loaded once from the bundle. */
function loadFonts(): Promise<SkTypefaceFontProvider> {
  fonts ??= (async () => {
    const provider = Skia.TypefaceFontProvider.Make();
    const make = Skia.Typeface.MakeFreeTypeFaceFromData.bind(Skia.Typeface);
    await Promise.all(
      Object.values(FAMILY).map(async (name) => {
        const face = await loadData(fontFiles[name], make);
        if (!face) throw new Error(`font ${name} did not load`);
        provider.registerFont(face, name);
      }),
    );
    return provider;
  })();
  fonts.catch(() => {
    fonts = null;
  });
  return fonts;
}

/** The company's logo, or null when it cannot be fetched in time (the card then shows the ticker's initial). */
async function loadLogo(url: string | null): Promise<SkImage | null> {
  if (!url) return null;
  try {
    const data = await Promise.race([
      Skia.Data.fromURI(url),
      new Promise<null>((resolve) => setTimeout(() => resolve(null), 2500)),
    ]);
    return data ? Skia.Image.MakeImageFromEncoded(data) : null;
  } catch {
    return null;
  }
}

interface Span {
  text: string;
  color: string;
}

function paragraph(
  provider: SkTypefaceFontProvider,
  spans: Span[],
  style: { family: Family; size: number; line?: number; tracking?: number; maxLines?: number; align?: TextAlign },
  width: number,
): SkParagraph {
  const builder = Skia.ParagraphBuilder.Make({ maxLines: style.maxLines, ellipsis: style.maxLines ? "…" : undefined, textAlign: style.align ?? TextAlign.Left }, provider);
  for (const span of spans) {
    builder.pushStyle({
      color: Skia.Color(span.color),
      fontFamilies: [FAMILY[style.family]],
      fontSize: style.size,
      heightMultiplier: style.line,
      letterSpacing: style.tracking,
    });
    builder.addText(span.text);
    builder.pop();
  }
  const p = builder.build();
  p.layout(width);
  return p;
}

const fill = (color: string) => {
  const paint = Skia.Paint();
  paint.setAntiAlias(true);
  paint.setColor(Skia.Color(color));
  return paint;
};

/** The Keyhole P, `height` tall, with its top-left corner at (x, y). Same proportions as `KeyholeMark`. */
function drawMark(canvas: SkCanvas, x: number, y: number, height: number) {
  const u = height / 557;
  const ink = fill(colors.text);
  const page = fill(colors.background);
  const corner = 18 * u;
  const body = Skia.PathBuilder.Make();
  // The bowl, then the stem.
  body.moveTo(x + corner, y);
  body.lineTo(x + (420 - 196.5) * u, y);
  body.arcToTangent(x + 420 * u, y, x + 420 * u, y + 196.5 * u, 196.5 * u);
  body.arcToTangent(x + 420 * u, y + 393 * u, x + (420 - 196.5) * u, y + 393 * u, 196.5 * u);
  body.lineTo(x + 186 * u, y + 393 * u);
  body.lineTo(x + 186 * u, y + height - corner);
  body.arcToTangent(x + 186 * u, y + height, x + 186 * u - corner, y + height, corner);
  body.lineTo(x + corner, y + height);
  body.arcToTangent(x, y + height, x, y + height - corner, corner);
  body.lineTo(x, y + corner);
  body.arcToTangent(x, y, x + corner, y, corner);
  body.close();
  canvas.drawPath(body.detach(), ink);
  const cx = x + 227 * u;
  const slot = Skia.PathBuilder.Make();
  slot.moveTo(cx - 38 * u, y + 178 * u);
  slot.lineTo(cx + 38 * u, y + 178 * u);
  slot.lineTo(cx + 63.5 * u, y + 324 * u);
  slot.lineTo(cx - 63.5 * u, y + 324 * u);
  slot.close();
  canvas.drawPath(slot.detach(), page);
  canvas.drawCircle(cx, y + 142 * u, 66 * u, page);
  canvas.drawCircle(cx, y + 142 * u, 41 * u, fill(logoGreen));
}

const TONE = () => ({ buy: colors.buy, sell: colors.sell, risk: colors.warning });
/** In light mode the marked words stay ink over a highlighter stroke; in dark mode they take the colour. */
const MARK_INK = () => ({ buy: colors.buyInk, sell: colors.sellInk, risk: colors.riskInk });
const MARK_STROKE = () => ({ buy: colors.buyHighlight, sell: colors.sellHighlight, risk: colors.riskHighlight });

/** The headline at the largest size that fits its lines, with the key number marked. */
function headline(provider: SkTypefaceFontProvider, phrase: Phrase, width: number, maxLines: number, largest: number) {
  const spans = phrase.map((part) => ({ text: part.text, color: part.mark ? MARK_INK()[part.mark] : colors.text }));
  let size = largest;
  let p = paragraph(provider, spans, { family: "serif", size, line: 1.06, tracking: -1.2 }, width);
  while (size > 64 && p.getLineMetrics().length > maxLines) {
    size -= 6;
    p = paragraph(provider, spans, { family: "serif", size, line: 1.06, tracking: -1.2 }, width);
  }
  return { p, size };
}

function drawHeadline(canvas: SkCanvas, provider: SkTypefaceFontProvider, raw: Phrase, x: number, y: number, width: number, maxLines: number, largest: number): number {
  // The serif has no non-breaking hyphen (it would draw as an empty box): a plain one held to its neighbours by word joiners.
  const phrase = raw.map((part) => ({ ...part, text: part.text.replace(/‑/g, "⁠-⁠") }));
  const { p } = headline(provider, phrase, width, maxLines, largest);
  // The highlighter strokes go under the words (light mode only: the colour is transparent on the dark page).
  let at = 0;
  for (const part of phrase) {
    const stroke = part.mark ? MARK_STROKE()[part.mark] : "transparent";
    if (stroke !== "transparent") {
      for (const rect of p.getRectsForRange(at, at + part.text.length)) {
        const top = rect.y + rect.height * 0.5;
        canvas.drawRRect(Skia.RRectXY(Skia.XYWHRect(x + rect.x - 4, y + top, rect.width + 8, rect.height * 0.42), 6, 6), fill(stroke));
      }
    }
    at += part.text.length;
  }
  p.paint(canvas, x, y);
  return p.getHeight();
}

const FIGURE_SIZE = 44;
/** Height of the figures row: label, value, and a line of notes when any figure has one. */
const figuresHeight = (figures: ShareFigure[]) => (figures.length === 0 ? 0 : 40 + FIGURE_SIZE * 1.3 + (figures.some((f) => f.note) ? 40 : 0));

function drawFigures(canvas: SkCanvas, provider: SkTypefaceFontProvider, figures: ShareFigure[], y: number) {
  if (figures.length === 0) return;
  const gap = 36;
  const col = (W - 2 * M - gap * (figures.length - 1)) / figures.length;
  // One size for every value, small enough for the longest.
  let size = FIGURE_SIZE;
  const widest = () => Math.max(...figures.map((f) => paragraph(provider, [{ text: f.value, color: colors.text }], { family: "monoStrong", size }, 2000).getLongestLine()));
  while (size > 26 && widest() > col) size -= 2;
  figures.forEach((figure, i) => {
    const x = M + i * (col + gap);
    paragraph(provider, [{ text: figure.label.toUpperCase(), color: colors.textMuted }], { family: "monoStrong", size: 22, tracking: 1.6, maxLines: 1 }, col).paint(canvas, x, y);
    paragraph(provider, [{ text: figure.value, color: figure.tone ? TONE()[figure.tone] : colors.text }], { family: "monoStrong", size, maxLines: 1 }, col + gap).paint(canvas, x, y + 40);
    if (figure.note) {
      paragraph(provider, [{ text: figure.note, color: figure.noteTone ? TONE()[figure.noteTone] : colors.textMuted }], { family: "monoStrong", size: 26, maxLines: 1 }, col).paint(canvas, x, y + 40 + FIGURE_SIZE * 1.36);
    }
  });
}

/** The stock's line, edge to edge, with a wash under it and the trade marked and captioned. */
function drawChart(canvas: SkCanvas, provider: SkTypefaceFontProvider, chart: NonNullable<ShareCardSpec["chart"]>, top: number, height: number) {
  const values = chart.closes;
  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = max - min || 1;
  const pad = 30;
  const px = (i: number) => (i / (values.length - 1)) * W;
  const py = (v: number) => top + pad + (1 - (v - min) / span) * (height - pad * 2);
  const tone = values[values.length - 1] >= values[0] ? colors.buy : colors.sell;

  const area = Skia.PathBuilder.Make();
  area.moveTo(0, top + height);
  values.forEach((v, i) => area.lineTo(px(i), py(v)));
  area.lineTo(W, top + height);
  area.close();
  const wash = Skia.Paint();
  wash.setAntiAlias(true);
  const c = Skia.Color(tone);
  const clear = Float32Array.of(c[0], c[1], c[2], 0);
  const tint = Float32Array.of(c[0], c[1], c[2], 0.2);
  wash.setShader(Skia.Shader.MakeLinearGradient({ x: 0, y: top }, { x: 0, y: top + height }, [tint, clear], null, TileMode.Clamp));
  canvas.drawPath(area.detach(), wash);

  const line = Skia.PathBuilder.Make();
  values.forEach((v, i) => (i === 0 ? line.moveTo(px(i), py(v)) : line.lineTo(px(i), py(v))));
  const stroke = fill(tone);
  stroke.setStyle(PaintStyle.Stroke);
  stroke.setStrokeWidth(5);
  stroke.setStrokeJoin(StrokeJoin.Round);
  stroke.setStrokeCap(StrokeCap.Round);
  canvas.drawPath(line.detach(), stroke);

  if (chart.markAt < 0 || chart.markAt >= values.length) return;
  const r = 14;
  const cx = Math.max(M, Math.min(W - M, px(chart.markAt)));
  const cy = py(values[chart.markAt]);
  // The caption sits above the dot when the dot is low on the chart, below when it is high.
  const label = paragraph(provider, [{ text: chart.caption, color: colors.text }], { family: "mono", size: 26, maxLines: 1 }, 600);
  const pillW = label.getLongestLine() + 44;
  const pillH = 54;
  const above = cy - top > height * 0.45;
  const pillY = above ? cy - 62 - pillH : cy + 62;
  const pillX = Math.max(M, Math.min(W - M - pillW, cx - pillW / 2));
  const leader = fill(colors.textFaint);
  leader.setStyle(PaintStyle.Stroke);
  leader.setStrokeWidth(2);
  canvas.drawLine(cx, above ? pillY + pillH : pillY, cx, above ? cy - r - 6 : cy + r + 6, leader);
  canvas.drawRRect(Skia.RRectXY(Skia.XYWHRect(pillX, pillY, pillW, pillH), pillH / 2, pillH / 2), fill(colors.surfaceRaised));
  label.paint(canvas, pillX + 22, pillY + (pillH - label.getHeight()) / 2);
  canvas.drawCircle(cx, cy, r + 6, fill(colors.background));
  canvas.drawCircle(cx, cy, r, fill(chart.kind === "buy" ? colors.buy : colors.sell));
}

function drawLogo(canvas: SkCanvas, provider: SkTypefaceFontProvider, logo: SkImage | null, ticker: string, x: number, y: number, size: number) {
  const r = size / 2;
  if (logo) {
    canvas.save();
    const clip = Skia.PathBuilder.Make();
    clip.addCircle(x + r, y + r, r);
    canvas.clipPath(clip.detach(), ClipOp.Intersect, true);
    canvas.drawRect(Skia.XYWHRect(x, y, size, size), fill("#FFFFFF"));
    canvas.drawImageRect(logo, Skia.XYWHRect(0, 0, logo.width(), logo.height()), Skia.XYWHRect(x, y, size, size), fill("#FFFFFF"));
    canvas.restore();
    return;
  }
  canvas.drawCircle(x + r, y + r, r, fill(colors.surfaceRaised));
  const clean = ticker.replace(/[^A-Za-z0-9]/g, "");
  const letter = paragraph(provider, [{ text: clean.slice(0, clean.length <= 2 ? 2 : 1).toUpperCase() || "?", color: colors.text }], { family: "sansStrong", size: size * 0.4, align: TextAlign.Center, maxLines: 1 }, size);
  letter.paint(canvas, x, y + (size - letter.getHeight()) / 2);
}

/** Draws the card and returns it as PNG bytes and as base64 (for showing it on screen). */
export async function renderShareCard(spec: ShareCardSpec): Promise<{ base64: string; bytes: Uint8Array }> {
  const [provider, logo] = await Promise.all([loadFonts(), loadLogo(spec.logoUrl)]);
  const surface = Skia.Surface.Make(W, H);
  if (!surface) throw new Error("no drawing surface");
  const canvas = surface.getCanvas();
  canvas.drawRect(Skia.XYWHRect(0, 0, W, H), fill(colors.background));
  const inner = W - 2 * M;

  // Head: the company's logo beside the brass line.
  let y = M;
  drawLogo(canvas, provider, logo, spec.ticker, M, y, 72);
  const eyebrow = paragraph(provider, [{ text: spec.eyebrow.toUpperCase(), color: colors.accent }], { family: "monoStrong", size: 25, tracking: 2, maxLines: 1 }, inner - 96);
  eyebrow.paint(canvas, M + 96, y + (72 - eyebrow.getHeight()) / 2);
  y += 72 + 40;

  // The sentence, then who and when.
  // A card that also carries a passage sets its sentence a little smaller, so the company's words are not cut.
  y += drawHeadline(canvas, provider, spec.headline, M, y, inner, spec.chart || spec.quote ? 4 : 6, spec.quote ? 100 : 116);
  y += 26;
  const byline = paragraph(provider, [{ text: spec.byline, color: colors.textSecondary }], { family: "sans", size: 34, line: 1.3, maxLines: 2 }, inner);
  byline.paint(canvas, M, y);
  y += byline.getHeight();

  // Foot, from the bottom up: the mark and name, the small print, a hairline, the figures.
  const footY = H - M - 56;
  drawMark(canvas, M, footY, 56);
  const name = paragraph(provider, [{ text: "InsiderPulse", color: colors.text }], { family: "sansStrong", size: 36, maxLines: 1 }, 400);
  name.paint(canvas, M + 62, footY + (56 - name.getHeight()) / 2);
  const print = paragraph(
    provider,
    [{ text: `${spec.source}.\n${SHARE_SMALL_PRINT}`, color: colors.textMuted }],
    { family: "mono", size: 21, line: 1.4, align: TextAlign.Right, maxLines: 2 },
    520,
  );
  print.paint(canvas, W - M - 520, footY + (56 - print.getHeight()) / 2);
  const ruleY = footY - 40;
  canvas.drawRect(Skia.XYWHRect(M, ruleY, inner, 2), fill(colors.border));
  const figuresH = figuresHeight(spec.figures);
  const figuresY = ruleY - 36 - figuresH;
  drawFigures(canvas, provider, spec.figures, figuresY);

  // The middle: the stock's line, or the company's own words.
  const middleTop = y + 36;
  const middleBottom = figuresY - 40;
  if (spec.chart) {
    const footer = paragraph(provider, [{ text: spec.chart.footer.toUpperCase(), color: colors.textMuted }], { family: "monoStrong", size: 22, tracking: 1.6, maxLines: 1 }, 500);
    const footerY = middleBottom - footer.getHeight();
    footer.paint(canvas, M, footerY);
    if (spec.chart.since !== null) {
      const up = spec.chart.since >= 0;
      const since = paragraph(
        provider,
        [
          { text: `${up ? "+" : "−"}${Math.abs(spec.chart.since * 100).toFixed(1)}%`, color: up ? colors.buy : colors.sell },
          { text: " SINCE", color: colors.textMuted },
        ],
        { family: "monoStrong", size: 22, tracking: 1.6, align: TextAlign.Right, maxLines: 1 },
        400,
      );
      since.paint(canvas, W - M - 400, footerY);
    }
    const chartH = footerY - 24 - middleTop;
    if (chartH > 120) drawChart(canvas, provider, spec.chart, middleTop, chartH);
  } else if (spec.quote && middleBottom - middleTop > 180) {
    const room = middleBottom - middleTop;
    const label = paragraph(provider, [{ text: spec.quote.label.toUpperCase(), color: colors.accent }], { family: "monoStrong", size: 22, tracking: 1.6, maxLines: 1 }, inner - 40);
    const source = paragraph(provider, [{ text: spec.quote.source.toUpperCase(), color: colors.textMuted }], { family: "monoStrong", size: 21, tracking: 1.4, maxLines: 1 }, inner - 40);
    // The passage is set as large as fits whole; only at the smallest size is it cut, with an ellipsis.
    const fixed = label.getHeight() + 18 + 18 + source.getHeight();
    let size = 50;
    const words = (maxLines?: number) => paragraph(provider, [{ text: `“${spec.quote!.text}”`, color: colors.text }], { family: "serif", size, line: 1.22, maxLines }, inner - 40);
    let quote = words();
    while (size > 32 && quote.getHeight() + fixed > room) {
      size -= 2;
      quote = words();
    }
    if (quote.getHeight() + fixed > room) quote = words(Math.max(2, Math.floor((room - fixed) / (size * 1.22))));
    const blockH = label.getHeight() + 18 + quote.getHeight() + 18 + source.getHeight();
    const top = middleTop + Math.max(0, (room - blockH) / 2);
    canvas.drawRect(Skia.XYWHRect(M, top, 4, blockH), fill(colors.accent));
    label.paint(canvas, M + 40, top);
    quote.paint(canvas, M + 40, top + label.getHeight() + 18);
    source.paint(canvas, M + 40, top + label.getHeight() + 18 + quote.getHeight() + 18);
  }

  surface.flush();
  const image = surface.makeImageSnapshot();
  const bytes = image.encodeToBytes(ImageFormat.PNG, 100);
  const base64 = image.encodeToBase64(ImageFormat.PNG, 100);
  return { base64, bytes };
}
