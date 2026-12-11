/**
 * Builds the intro's emblem files from ONE source image:
 *
 *   public/brand/astra-emblem-source.svg   (preferred, when it exists)
 *   public/brand/astra-logo-white.png      (fallback: white logo on transparency)
 *
 * Outputs (all committed; regenerate after the logo changes):
 *   public/intro/emblem-points.bin   the dots the emblem dissolves into (format below)
 *   public/intro/emblem.webp         the crisp emblem image plane (same crop as the points)
 *   lib/emblem-meta.json             aspect ratio, solid share (fill), texture size, point count (read by the site)
 *   test-results/intro/points-*.png  previews of each tier (local only, gitignored)
 *
 * Run:  node scripts/build-emblem-points.mjs
 * Needs only `sharp`, which Next.js already installs. Docs: docs/INTRO.md.
 *
 * Points file format (little-endian):
 *   bytes 0-3   "AEP1"
 *   bytes 4-7   uint32 point count
 *   bytes 8-11  float32 aspect ratio (width / height of the emblem crop)
 *   bytes 12-15 uint32 reserved (0)
 *   then one uint32 per point:
 *     bits  0-11  x, 0..4095 across the crop (left to right)
 *     bits 12-23  y, 0..4095 down the crop (top to bottom)
 *     bits 24-27  brightness 0..15 (source luminance x alpha)
 *     bits 28-31  edge depth 0..15 (0 = on the outline, 15 = deep inside)
 * The points are drawn independently at random, so ANY prefix of the list is an even
 * sample of the whole emblem: a tier with fewer dots simply reads the first N points.
 */
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import sharp from "sharp";
import { TIERS } from "../lib/quality.js";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const SOURCES = ["public/brand/astra-emblem-source.svg", "public/brand/astra-logo-white.png"];

const RASTER = 2048; // long side of the sampling raster (px)
const TEXTURE = 1536; // long side of the image plane texture (px)
const EDGE_BAND = 12; // raster px from the outline that get extra dots (thin strokes stay readable)
const EDGE_BOOST = 1.6; // how many extra dots near the outline (1.6 = 2.6x the density there)
const EDGE_DEPTH = 48; // raster px at which "edge depth" reaches its maximum (dissolve order)
// One dot per hero particle: the emblem dots ARE the dots that form "ASTRA 2027".
const COUNT = Math.max(...Object.values(TIERS).map((t) => t.particles ?? 0));
const PREVIEWS = [...new Set([...Object.values(TIERS).map((t) => t.particles).filter(Boolean), Math.round(COUNT / 4)])].sort(
  (a, b) => b - a
);

const source = SOURCES.find((p) => existsSync(join(ROOT, p)));
if (!source) throw new Error(`No emblem source found. Expected one of: ${SOURCES.join(", ")}`);
const isSvg = source.endsWith(".svg");

/* ---------------------------------------------------------------- raster */
// SVG: rasterise big enough that the crop's long side is >= RASTER. PNG: read as is.
// The density follows the SVG's own size (a big viewBox at a fixed 1200 dpi blows sharp's pixel limit):
// aim for ~1.25 x RASTER on the long side, so the cropped emblem is still >= RASTER.
let density;
if (isSvg) {
  const probe = await sharp(join(ROOT, source)).metadata();
  density = Math.max(72, Math.round((72 * RASTER * 1.25) / Math.max(probe.width, probe.height)));
}
const input = sharp(join(ROOT, source), isSvg ? { density } : {}).ensureAlpha();
const full = await input.raw().toBuffer({ resolveWithObject: true });
const { width: FW, height: FH } = full.info;

// Crop to the visible pixels (alpha > 8).
let x0 = FW, y0 = FH, x1 = -1, y1 = -1;
for (let y = 0; y < FH; y++) {
  for (let x = 0; x < FW; x++) {
    if (full.data[(y * FW + x) * 4 + 3] > 8) {
      if (x < x0) x0 = x;
      if (x > x1) x1 = x;
      if (y < y0) y0 = y;
      if (y > y1) y1 = y;
    }
  }
}
if (x1 < 0) throw new Error("The emblem source is fully transparent.");
const crop = { left: x0, top: y0, width: x1 - x0 + 1, height: y1 - y0 + 1 };
const aspect = crop.width / crop.height;
const longSide = Math.max(crop.width, crop.height);

// SVG with lots of empty canvas: the crop found above can be much smaller than RASTER. Render the SAME
// region again at a higher density (scale2) so the emblem is sharp, not upscaled.
const scale2 = isSvg ? Math.max(1, (RASTER * 1.02) / longSide) : 1;
const densityHi = isSvg ? Math.round(density * scale2) : undefined;
const cropHi = isSvg
  ? (() => {
      const left = Math.floor(crop.left * scale2);
      const top = Math.floor(crop.top * scale2);
      return {
        left,
        top,
        width: Math.min(Math.ceil(crop.width * scale2) + 2, Math.floor(FW * scale2) - left),
        height: Math.min(Math.ceil(crop.height * scale2) + 2, Math.floor(FH * scale2) - top),
      };
    })()
  : crop;
const cropped = () => sharp(join(ROOT, source), isSvg ? { density: densityHi } : {}).ensureAlpha().extract(cropHi);
const fitTo = (n) => (aspect >= 1 ? { width: n } : { height: n });

const ras = await cropped().resize({ ...fitTo(RASTER), kernel: "lanczos3" }).raw().toBuffer({ resolveWithObject: true });
const W = ras.info.width;
const H = ras.info.height;
const px = ras.data;

/* ----------------------------------------------------- alpha, brightness */
const alpha = new Float32Array(W * H);
const bright = new Float32Array(W * H);
for (let i = 0; i < W * H; i++) {
  const a = px[i * 4 + 3] / 255;
  const lum = (0.2126 * px[i * 4] + 0.7152 * px[i * 4 + 1] + 0.0722 * px[i * 4 + 2]) / 255;
  alpha[i] = a;
  bright[i] = lum * a;
}

/* ------------------------------------- distance to the outline (chamfer) */
// Two-pass 3-4 chamfer distance from every inside pixel to the nearest outside pixel.
const INF = 1e9;
const dist = new Float32Array(W * H);
for (let i = 0; i < W * H; i++) dist[i] = alpha[i] > 0.5 ? INF : 0;
for (let y = 0; y < H; y++) {
  for (let x = 0; x < W; x++) {
    const i = y * W + x;
    if (dist[i] === 0) continue;
    let d = dist[i];
    if (x > 0) d = Math.min(d, dist[i - 1] + 3);
    if (y > 0) {
      d = Math.min(d, dist[i - W] + 3);
      if (x > 0) d = Math.min(d, dist[i - W - 1] + 4);
      if (x < W - 1) d = Math.min(d, dist[i - W + 1] + 4);
    } else d = Math.min(d, 3); // the raster border counts as outside
    dist[i] = d;
  }
}
for (let y = H - 1; y >= 0; y--) {
  for (let x = W - 1; x >= 0; x--) {
    const i = y * W + x;
    if (dist[i] === 0) continue;
    let d = dist[i];
    if (x < W - 1) d = Math.min(d, dist[i + 1] + 3);
    if (y < H - 1) {
      d = Math.min(d, dist[i + W] + 3);
      if (x < W - 1) d = Math.min(d, dist[i + W + 1] + 4);
      if (x > 0) d = Math.min(d, dist[i + W - 1] + 4);
    } else d = Math.min(d, 3);
    dist[i] = d;
  }
}
for (let i = 0; i < W * H; i++) dist[i] /= 3; // chamfer units -> px

/* ------------------------------------------------------------ sampling */
// Weight: alpha, boosted near the outline so thin strokes keep enough dots to read.
const cdf = new Float64Array(W * H);
let total = 0;
for (let i = 0; i < W * H; i++) {
  const nearEdge = alpha[i] > 0 ? 1 - Math.min(1, dist[i] / EDGE_BAND) : 0;
  total += alpha[i] * (1 + EDGE_BOOST * nearEdge);
  cdf[i] = total;
}

// Small seeded generator (same file on every run).
let seed = 2027;
const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;

const pick = (r) => {
  let lo = 0;
  let hi = cdf.length - 1;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (cdf[mid] < r) lo = mid + 1;
    else hi = mid;
  }
  return lo;
};

const out = Buffer.alloc(16 + COUNT * 4);
out.write("AEP1", 0, "ascii");
out.writeUInt32LE(COUNT, 4);
out.writeFloatLE(aspect, 8);
out.writeUInt32LE(0, 12);
const preview = []; // [u, v, brightness]
for (let k = 0; k < COUNT; k++) {
  const i = pick(rand() * total);
  const x = (i % W) + rand();
  const y = Math.floor(i / W) + rand();
  const qx = Math.min(4095, Math.floor((x / W) * 4096));
  const qy = Math.min(4095, Math.floor((y / H) * 4096));
  const qb = Math.min(15, Math.round(bright[i] * 15));
  const qe = Math.min(15, Math.round(Math.min(1, dist[i] / EDGE_DEPTH) * 15));
  out.writeUInt32LE((qx | (qy << 12) | (qb << 24) | (qe << 28)) >>> 0, 16 + k * 4);
  preview.push([qx / 4096, qy / 4096, qb / 15]);
}

/* -------------------------------------------------------------- outputs */
const write = (rel, data) => {
  const abs = join(ROOT, rel);
  mkdirSync(dirname(abs), { recursive: true });
  writeFileSync(abs, data);
  return abs;
};

write("public/intro/emblem-points.bin", out);

const tex = await cropped()
  .resize({ ...fitTo(TEXTURE), kernel: "lanczos3" })
  .webp({ quality: 92, alphaQuality: 100, effort: 6 })
  .toBuffer({ resolveWithObject: true });
write("public/intro/emblem.webp", tex.data);

// Share of the emblem box that is solid emblem: the site sizes the dots from it so that, at the
// image -> dots swap, N dots cover the shape like the solid image does (HeroParticles).
let solid = 0;
for (let i = 0; i < W * H; i++) solid += alpha[i];
const fill = solid / (W * H);

const meta = {
  source,
  aspect: +aspect.toFixed(5),
  fill: +fill.toFixed(4),
  // The sampling raster's height (px) and the depth (raster px) at which a point's edge depth is 1:
  // the site turns edge depth into screen px with these (HeroParticles: outline dots stay inside).
  rasterHeight: H,
  edgeDepth: EDGE_DEPTH,
  sourceCrop: [crop.width, crop.height],
  texture: { src: "/intro/emblem.webp", width: tex.info.width, height: tex.info.height },
  points: { src: "/intro/emblem-points.bin", count: COUNT },
};
write("lib/emblem-meta.json", JSON.stringify(meta, null, 2) + "\n");

// Previews: each tier's dots on the theme black, so a tier can be judged by eye.
const PW = 900;
const PH = Math.round(PW / aspect);
const PAD = 40;
for (const n of PREVIEWS) {
  const w = PW + PAD * 2;
  const h = PH + PAD * 2;
  const img = Buffer.alloc(w * h * 3);
  for (let i = 0; i < w * h; i++) img.set([6, 16, 11], i * 3); // #06100B
  const r = 1.1;
  for (let k = 0; k < n; k++) {
    const [u, v, b] = preview[k];
    const cx = PAD + u * PW;
    const cy = PAD + v * PH;
    for (let yy = Math.floor(cy - 2); yy <= cy + 2; yy++) {
      for (let xx = Math.floor(cx - 2); xx <= cx + 2; xx++) {
        const d = Math.hypot(xx + 0.5 - cx, yy + 0.5 - cy);
        const a = Math.max(0, Math.min(1, r + 0.5 - d)) * (0.55 + 0.45 * b);
        if (a <= 0) continue;
        const o = (yy * w + xx) * 3;
        img[o] += (250 - img[o]) * a;
        img[o + 1] += (250 - img[o + 1]) * a;
        img[o + 2] += (250 - img[o + 2]) * a;
      }
    }
  }
  write(`test-results/intro/points-${n}.png`, await sharp(img, { raw: { width: w, height: h, channels: 3 } }).png().toBuffer());
}

const kb = (b) => `${(b / 1024).toFixed(1)} KB`;
console.log(`source       ${source} (${full.info.width} x ${full.info.height}, crop ${crop.width} x ${crop.height})`);
console.log(`raster       ${W} x ${H} (long side ${RASTER}; source long side ${longSide})`);
console.log(`points       ${COUNT} -> public/intro/emblem-points.bin (${kb(out.length)})`);
console.log(`texture      ${tex.info.width} x ${tex.info.height} -> public/intro/emblem.webp (${kb(tex.data.length)})`);
console.log(`previews     ${PREVIEWS.join(", ")} dots -> ${relative(ROOT, join(ROOT, "test-results/intro"))}/`);
if (!isSvg && longSide < RASTER) console.warn(`WARNING: the source crop (${longSide}px) is smaller than the ${RASTER}px raster: it is upscaled.`);
