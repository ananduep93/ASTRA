// Run from the repo root with node scripts/region.mjs.
// Generate the equiregional albedo / shaded relief tile around the ASTRA basin.
// Coordinates are local world units, north is -Z. The basin replaces its centre.
import sharp from "sharp";
let seed = 417;
const q = Float32Array.from(
  { length: 65536 },
  () => (seed = (seed * 16807) % 2147483647) / 2147483647,
);
const mix = (a, b, f) => a + (b - a) * f;
function smooth(a, b, x) {
  const f = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return f * f * (3 - 2 * f);
}
function noise(x, y, s) {
  x = x / s + 101;
  y = y / s + 37;
  const a = Math.floor(x),
    b = Math.floor(y);
  const i = (a & 255) + ((b & 255) << 8);
  const u = smooth(0, 1, x - a),
    v = smooth(0, 1, y - b);
  return (
    mix(
      mix(q[i], q[(i + 1) & 65535], u),
      mix(q[(i + 256) & 65535], q[(i + 257) & 65535], u),
      v,
    ) *
      2 -
    1
  );
}
const N = 1536;
const heights = new Float32Array(N * N),
  colors = Buffer.alloc(N * N * 3);
const palette = [
  [-1400, 3, 13, 23],
  [-520, 9, 39, 58],
  [-65, 23, 83, 99],
  [-3, 79, 148, 145],
  [2, 177, 169, 123],
  [19, 81, 113, 77],
  [76, 42, 78, 58],
  [167, 62, 86, 64],
  [260, 109, 113, 95],
  [430, 134, 130, 116],
  [640, 215, 222, 214],
  [1100, 240, 245, 250],
];
for (let i = 0; i < N * N; i++) {
  const x = ((i % N) - N / 2) * 8,
    z = (((i / N) | 0) - N / 2) * 8;
  const d = Math.hypot(x, z);
  const u = x + noise(x, z, 980) * 550 + noise(x, z, 150) * 70;
  const v = z + noise(z, x, 1270) * 570;
  let land = 0,
    rock = 0;
  for (let s = 1850; s > 5; s *= 0.5) {
    const n = noise(u, v, s);
    land += n * s * 0.39;
    rock += (1 - Math.abs(noise(u + 1300, v + 1200, s))) ** 4 * s * 0.21;
  }
  const channel =
    x +
    500 +
    390 * Math.sin(z / 480) +
    noise(z, 12, 165) * 137 +
    noise(z, 12, 41) * 34;
  const valley = 1 - smooth(0, 510, Math.abs(channel));
  const delta = smooth(1050, 3200, z);
  const coast = 479 - d * 0.155 + land + Math.sin(Math.atan2(z, x) * 5) * 158;
  let h = mix(295, coast, smooth(1370, 2950, d)) + rock * 0.72;
  if (z > 900) {
    h = mix(h, Math.min(h, 15 + noise(x, z, 200) * 16), valley * delta);
    h = mix(
      Math.min(h, -23 - delta * 75),
      h,
      smooth(18, 59 + delta * 55, Math.abs(channel)) +
        (1 - smooth(900, 1350, z)) *
          (1 - smooth(18, 59 + delta * 55, Math.abs(channel))),
    );
  }
  heights[i] = h;
}
for (let i = 0; i < N * N; i++) {
  const h = heights[i],
    x = i % N,
    z = (i / N) | 0;
  let p = 1;
  while (p < palette.length - 1 && h > palette[p][0]) p++;
  const a = palette[p - 1],
    b = palette[p];
  const slope =
    ((heights[i - 1] ?? h) - (heights[i + 1] ?? h)) * 0.024 +
    ((heights[i - N] ?? h) - (heights[i + N] ?? h)) * 0.017;
  const lighting =
    1 +
    (h > 0 ? 0.49 : 0.065) * Math.tanh(slope) +
    noise(x, z, 1.45) * (h > 0 ? 0.15 : 0.035);
  for (let k = 0; k < 3; k++)
    colors[3 * i + k] = Math.min(
      255,
      mix(a[k + 1], b[k + 1], smooth(a[0], b[0], h)) * lighting,
    );
}
await sharp(colors, { raw: { width: N, height: N, channels: 3 } })
  .webp({ quality: 91 })
  .toFile("public/gate/region.webp");
