// Prepares web assets from design sources:
//  - mascot poses as high-quality WebP (original resolution, alpha preserved)
//  - coin masks (actual coin shape incl. finger occlusion) for the glint effect
//  - decorative cursor from the Figma frame
import sharp from 'sharp';
import { mkdirSync } from 'node:fs';

const SRC = 'design/source';
const OUT = 'public/assets';
mkdirSync(OUT, { recursive: true });

async function coinMask(name) {
  const img = sharp(`${SRC}/${name}.png`);
  const { width: W, height: H } = await img.metadata();
  const scale = 0.5;
  const w = Math.round(W * scale), h = Math.round(H * scale);
  const { data } = await img.resize(w, h).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const isGold = (i) => {
    const r = data[i], g = data[i + 1], b = data[i + 2], a = data[i + 3];
    return a > 200 && r > 110 && g > 65 && r >= g && b < g * 0.62 && r - b > 70;
  };
  // collect gold pixels in the central body area
  const xs = [], ys = [];
  for (let y = Math.round(h * 0.3); y < Math.round(h * 0.9); y++)
    for (let x = Math.round(w * 0.15); x < Math.round(w * 0.85); x++)
      if (isGold((y * w + x) * 4)) { xs.push(x); ys.push(y); }
  const pct = (arr, p) => { const s = [...arr].sort((a, b) => a - b); return s[Math.floor(p * (s.length - 1))]; };
  const y0 = pct(ys, 0.002), y1 = pct(ys, 0.998);
  const cy = (y0 + y1) / 2, ry = (y1 - y0) / 2;
  // Horizontal radius: hands occlude the coin edges at mid-height, so estimate rx from rows
  // at 30–80% of ry where the rim is visible, normalising each half-width to the equator.
  const rows = new Map();
  xs.forEach((x, k) => { const r = rows.get(ys[k]) || [1e9, -1]; rows.set(ys[k], [Math.min(r[0], x), Math.max(r[1], x)]); });
  const est = [], centres = [];
  for (const [y, [a, b]] of rows) {
    const t = Math.abs(y - cy) / ry;
    if (t < 0.3 || t > 0.8) continue;
    est.push((b - a) / 2 / Math.sqrt(1 - t * t));
    centres.push((a + b) / 2);
  }
  const rx = pct(est, 0.5);
  const cx = pct(centres, 0.5);
  const out = Buffer.alloc(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = (y * w + x) * 4;
    const d = ((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2;
    if (d > 1.0) continue;
    const r = data[i], g = data[i + 1], b = data[i + 2];
    // fingers are purple/brown: blue channel close to green. Coin (incl. dark engravings) keeps g >> b.
    const coinish = g - b > 14 || (r > 200 && g > 160);
    if (!coinish) continue;
    const edge = Math.min(1, (1 - d) * 40); // soft rim
    out[i] = out[i + 1] = out[i + 2] = 255;
    out[i + 3] = Math.round(255 * edge);
  }
  await sharp(out, { raw: { width: w, height: h, channels: 4 } })
    .blur(1.2)
    .png({ compressionLevel: 9 })
    .toFile(`${OUT}/${name}-coin-mask.png`);
  const rel = { cx: cx / w, cy: cy / h, rx: rx / w, ry: ry / h };
  console.log(name, 'coin ellipse (relative):', JSON.stringify(rel));
}

for (const name of ['mascot-hold', 'mascot-like']) {
  await sharp(`${SRC}/${name}.png`).webp({ quality: 90, alphaQuality: 100, effort: 6 }).toFile(`${OUT}/${name}.webp`);
  await coinMask(name);
}
await sharp('design/figma/cursor.png').resize(480).webp({ quality: 90, alphaQuality: 100 }).toFile(`${OUT}/cursor.webp`);
console.log('done');
