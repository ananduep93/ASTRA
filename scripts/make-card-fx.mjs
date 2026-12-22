/**
 * The effect behind each character on the program cards, baked as small pictures (public/home/fx).
 *   node scripts/make-card-fx.mjs
 * They used to be CSS gradients. The graphics card has to build a small program (a shader) for each new
 * kind of gradient the first time it shows, and on Windows that froze the scroll for 0.1 to 0.4 s, card
 * after card. A picture needs no new shader. Colours come from lib/theme.js: run this again if they change.
 */
import { mkdirSync } from "node:fs";
import sharp from "sharp";
import { colors } from "../lib/theme.js";

const OUT = "public/home/fx";
mkdirSync(OUT, { recursive: true });
const { steel, gold, accent, bone: paper } = colors;

const stops = (color, list) =>
  list.map(([at, a]) => `<stop offset="${at}" stop-color="${color}" stop-opacity="${a}"/>`).join("");
const svg = (w, h, body) => `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">${body}</svg>`;
const radial = (size, color, list) =>
  svg(size, size, `<radialGradient id="g">${stops(color, list)}</radialGradient><rect width="${size}" height="${size}" fill="url(#g)"/>`);
const glow = (color, a, end = 1) => radial(160, color, [[0, a], [end, 0]]);
/** A straight fade at a CSS angle (degrees), like linear-gradient(). */
const linear = (w, h, deg, color, list) => {
  const t = (deg * Math.PI) / 180;
  const half = (Math.abs(w * Math.sin(t)) + Math.abs(h * Math.cos(t))) / 2;
  const [dx, dy] = [Math.sin(t) * half, -Math.cos(t) * half];
  return svg(w, h, `<linearGradient id="g" gradientUnits="userSpaceOnUse" x1="${w / 2 - dx}" y1="${h / 2 - dy}" x2="${w / 2 + dx}" y2="${h / 2 + dy}">${stops(color, list)}</linearGradient><rect width="${w}" height="${h}" fill="url(#g)"/>`);
};
const arc = (from, to, r, c) => {
  const at = (d) => [c + r * Math.sin((d * Math.PI) / 180), c - r * Math.cos((d * Math.PI) / 180)].map((n) => n.toFixed(2)).join(" ");
  return `M${at(from)}A${r} ${r} 0 0 1 ${at(to)}`;
};

const files = {
  // three rings and a rim
  shield: radial(640, steel, [[0, 0], [0.58, 0], [0.59, 1], [0.61, 1], [0.62, 0], [0.78, 0], [0.79, 1], [0.81, 1], [0.82, 0], [0.96, 0], [0.97, 1], [1, 1]]),
  // ten plates in a ring
  reactor: svg(640, 640, `<path fill="none" stroke="${steel}" stroke-width="41.6" d="${Array.from({ length: 10 }, (_, i) => arc(i * 36, i * 36 + 24, 291.2, 320)).join("")}"/>`),
  // a crossed square
  sigil: svg(480, 480, `<path fill="none" stroke="${gold}" stroke-width="2" d="M0 0L480 480M480 0L0 480"/>`),
  // four sight marks
  aim: svg(720, 720, `<path fill="none" stroke="${steel}" stroke-width="2.2" d="M360 0V115M360 720V605M0 360H115M720 360H605"/>`),
  // one line in six, repeated
  lines: svg(8, 12, `<rect width="8" height="2" fill="${steel}" fill-opacity="0.3"/>`),
  "scan-line": linear(320, 4, 90, steel, [[0, 0], [0.5, 1], [1, 0]]),
  "scan-band": linear(8, 480, 180, steel, [[0, 0], [0.7, 0], [0.98, 0.4], [1, 1]]),
  sheen: linear(320, 380, 110, gold, [[0, 0], [0.4, 0], [0.5, 0.55], [0.6, 0], [1, 0]]),
  // the plate itself: the light behind the figure, and the shade at its feet
  plate: svg(324, 372, `<linearGradient id="l" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#121417"/><stop offset="1" stop-color="#08090b"/></linearGradient><radialGradient id="r" cx="0.5" cy="0.62" r="1" gradientTransform="translate(0.5 0.62) scale(0.6 0.55) translate(-0.5 -0.62)">${stops(accent, [[0, 0.38], [0.72, 0]])}</radialGradient><rect width="324" height="372" fill="url(#l)"/><rect width="324" height="372" fill="url(#r)"/>`),
  shade: linear(8, 372, 180, "#08090b", [[0, 0], [0.7, 0], [1, 0.6]]),
  "glow-steel": glow(steel, 0.55, 0.8),
  "glow-gold": glow(gold, 0.6),
  "glow-gold-soft": glow(gold, 0.42),
  "glow-accent": glow(accent, 0.6),
  "glow-accent-soft": glow(accent, 0.4),
  "glow-paper": glow(paper, 0.8),
};

for (const [name, body] of Object.entries(files)) {
  const { size, width, height } = await sharp(Buffer.from(body)).webp({ quality: 90, alphaQuality: 95, effort: 6 }).toFile(`${OUT}/${name}.webp`);
  console.log(name.padEnd(18), `${width}x${height}`, `${(size / 1024).toFixed(1)} KB`);
}
