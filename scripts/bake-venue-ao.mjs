import { readFileSync, writeFileSync } from "node:fs";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { Box3, Vector3 } from "three";

// Run from the project root after replacing venues.glb. Each venue is
// isolated so repositioning a venue does not invalidate the bake.
const src = readFileSync("public/gate/venues.glb");
const { scene } = await new GLTFLoader().parseAsync(
  src.buffer.slice(src.byteOffset, src.byteOffset + src.byteLength),
  "",
);
const result = [];
const size = 512,
  samples = 64;
const depth = new Float32Array(size * size);
for (const root of scene.children) {
  const bounds = new Box3().setFromObject(root);
  const center = bounds.getCenter(new Vector3());
  const scale = (size - 4) / bounds.getSize(new Vector3()).length();
  const objects = [];
  root.traverse((m) => {
    if (!m.isMesh) return;
    const { position, normal } = m.geometry.attributes;
    const count = position.count;
    objects.push({
      position,
      normal,
      index: m.geometry.index.array,
      points: new Float32Array(count * 3),
      lit: new Float32Array(count),
      total: new Float32Array(count),
    });
  });
  for (let k = 0; k < samples; k++) {
    const y = (k + 0.5) / samples,
      angle = k * 2.39996323,
      r = Math.sqrt(1 - y * y);
    const sun = new Vector3(r * Math.cos(angle), y, r * Math.sin(angle));
    const right = new Vector3(-Math.sin(angle), 0, Math.cos(angle)),
      up = new Vector3().crossVectors(sun, right);
    depth.fill(-Infinity);
    const v = new Vector3();
    for (const { position, points: p, index } of objects) {
      for (let i = 0; i < position.count; i++) {
        v.fromBufferAttribute(position, i).sub(center);
        p[3 * i] = size / 2 + v.dot(right) * scale;
        p[3 * i + 1] = size / 2 + v.dot(up) * scale;
        p[3 * i + 2] = v.dot(sun);
      }
      // Orthographic visibility buffer from this sky direction.
      for (let j = 0; j < index.length; j += 3) {
        const a = 3 * index[j],
          b = 3 * index[j + 1],
          c = 3 * index[j + 2],
          x = p[a],
          y = p[a + 1];
        const dx = p[b] - x,
          dy = p[b + 1] - y,
          ex = p[c] - x,
          ey = p[c + 1] - y;
        const det = dx * ey - dy * ex;
        if (Math.abs(det) < 0.00001) continue;
        const maxX = Math.max(x, p[b], p[c]),
          maxY = Math.max(y, p[b + 1], p[c + 1]);
        for (
          let t = Math.ceil(Math.min(y, p[b + 1], p[c + 1]));
          t <= maxY;
          t++
        ) {
          for (let s = Math.ceil(Math.min(x, p[b], p[c])); s <= maxX; s++) {
            const u = ((s - x) * ey - (t - y) * ex) / det,
              w = (dx * (t - y) - dy * (s - x)) / det;
            if (u < 0 || w < 0 || u + w > 1) continue;
            const slot = t * size + s;
            depth[slot] = Math.max(
              depth[slot],
              p[a + 2] * (1 - u - w) + p[b + 2] * u + p[c + 2] * w,
            );
          }
        }
      }
    }
    for (const { normal, points: p, lit, total } of objects) {
      for (let i = 0; i < normal.count; i++) {
        const weight = Math.max(0, v.fromBufferAttribute(normal, i).dot(sun));
        total[i] += weight;
        const z = depth[Math.round(p[3 * i + 1]) * size + Math.round(p[3 * i])];
        if (z - p[3 * i + 2] < 0.16 + 1 / (scale * Math.max(0.16, weight)))
          lit[i] += weight;
      }
    }
  }
  for (const { lit, total } of objects)
    for (let i = 0; i < lit.length; i++)
      result.push(
        Math.round(255 * (0.4 + (0.6 * lit[i]) / Math.max(0.001, total[i]))),
      );
}
writeFileSync("public/gate/venue-ao.bin", Uint8Array.from(result));
console.log(
  scene.children.length,
  result.length,
  result.filter((x) => x < 205).length,
);
