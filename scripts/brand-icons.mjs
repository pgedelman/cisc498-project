// Draws the Keyhole P as SVG (the 420 x 557 grid of src/components/KeyholeMark.tsx) and exports the app's icon,
// adaptive icon, splash marks, favicon and in-app marks with sharp.
//   Needs sharp, which the app does not depend on: in a scratch folder, `npm i sharp@0.33.5`, copy this file there and run
//   node brand-icons.mjs <repo>/assets <preview dir>
import sharp from "sharp";
import fs from "node:fs";
import path from "node:path";
const [out, preview] = process.argv.slice(2);
fs.mkdirSync(preview, { recursive: true });

const PAGE_DARK = "#0E0D0B", PAPER = "#F3EFE7", INK = "#1B1815", PAGE_LIGHT = "#F5EEE2";
const GREEN = "#4FD08A", BRASS_DARK = "#D9B26A", BRASS_LIGHT = "#7E5C0C";

// The keyhole: a circle (227,142) r66 over a slot 76 wide at y178, 127 wide at y324, as one outline.
function keyholePath(grow = 0) {
  const cx = 227, cy = 142, r = 66 + grow;
  const topY = 178, botY = 324, topW = 76 + grow * 2, botW = 127 + grow * 2;
  const by = botY + grow;
  // Left side line from (cx - topW/2, topY) to (cx - botW/2, by); find where it leaves the circle.
  const slope = (botW - topW) / 2 / (by - topY); // dx per dy, outward
  let y = topY;
  for (let i = 0; i < 60; i++) { const x = topW / 2 + slope * (y - topY); const d = Math.hypot(x, y - cy); if (Math.abs(d - r) < 0.01) break; y += (d - r) > 0 ? -0.5 * (d - r) : 0.5 * (r - d); }
  const hx = topW / 2 + slope * (y - topY);
  const rc = 6 + grow; // the slot's foot corners
  return [
    `M ${cx - hx} ${y}`,
    `A ${r} ${r} 0 1 1 ${cx + hx} ${y}`,
    `L ${cx + botW / 2 - slope * rc} ${by - rc}`,
    `Q ${cx + botW / 2} ${by} ${cx + botW / 2 - rc} ${by}`,
    `L ${cx - botW / 2 + rc} ${by}`,
    `Q ${cx - botW / 2} ${by} ${cx - botW / 2 + slope * rc} ${by - rc}`,
    "Z",
  ].join(" ");
}
const P_PATH = "M 18 0 L 223.5 0 A 196.5 196.5 0 0 1 223.5 393 L 186 393 L 186 539 Q 186 557 168 557 L 18 557 Q 0 557 0 539 L 0 18 Q 0 0 18 0 Z";

/** The mark on the grid: the P, its keyhole hollow, optionally a brass rim round the hollow, and the green dot. */
function mark({ ink, hollow, rim }) {
  return [
    `<path d="${P_PATH}" fill="${ink}"/>`,
    rim ? `<path d="${keyholePath(7)}" fill="${rim}"/>` : "",
    `<path d="${keyholePath(0)}" fill="${hollow}"/>`,
    `<circle cx="227" cy="142" r="41" fill="${GREEN}"/>`,
  ].join("");
}

/** An SVG `size` square with the mark `h` tall centred (nudged right a little, as the bowl is heavier on the right). */
function svg(size, h, { bg, glow, corner = 0, ...m }) {
  const s = h / 557;
  const x = (size - 420 * s) / 2 + size * 0.007, y = (size - h) / 2;
  const defs = glow
    ? `<defs><radialGradient id="g" cx="0.32" cy="0.18" r="0.85"><stop offset="0" stop-color="${glow}" stop-opacity="0.22"/><stop offset="0.55" stop-color="${glow}" stop-opacity="0.05"/><stop offset="1" stop-color="${glow}" stop-opacity="0"/></radialGradient></defs>`
    : "";
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}">${defs}` +
    (bg ? `<rect width="${size}" height="${size}" rx="${corner}" fill="${bg}"/>` : "") +
    (glow ? `<rect width="${size}" height="${size}" rx="${corner}" fill="url(#g)"/>` : "") +
    `<g transform="translate(${x} ${y}) scale(${s})">${mark(m)}</g></svg>`;
}

const dark = { ink: PAPER, hollow: PAGE_DARK, rim: BRASS_DARK };
const jobs = [
  // The App Store icon: the field is the dark page with a warm brass light from the top left; iOS rounds the corners.
  ["icon.png", 1024, svg(1024, 557, { bg: PAGE_DARK, glow: BRASS_DARK, ...dark })],
  // Android: the foreground inside the safe circle; the field is the config's background colour.
  ["adaptive-icon.png", 1024, svg(1024, 392, dark)],
  // Launch screens: the mark alone; the screen's colour comes from app.config.ts.
  ["splash-icon.png", 1024, svg(1024, 378, dark)],
  ["splash-icon-light.png", 1024, svg(1024, 378, { ink: INK, hollow: PAGE_LIGHT, rim: BRASS_LIGHT })],
  ["favicon.png", 48, svg(48, 30, { bg: PAGE_DARK, corner: 10, ...dark })],
  // In the app the mark is ink, paper and green only (BrandMark, the launch hand-off): no brass.
  // A tile the shape of the icon: the dark card step on the dark page, ink on paper; the P in paper on both.
  ["mark.png", 192, svg(192, 120, { bg: "#191714", corner: 42, ink: PAPER, hollow: "#191714" })],
  ["mark-light.png", 192, svg(192, 120, { bg: INK, corner: 42, ink: PAPER, hollow: INK })],
];
for (const [name, size, s] of jobs) {
  fs.writeFileSync(path.join(preview, name.replace(".png", ".svg")), s);
  await sharp(Buffer.from(s), { density: 72 * 4 }).resize(size, size).png({ compressionLevel: 9 }).toFile(path.join(out, name));
  console.log("wrote", name, size);
}
