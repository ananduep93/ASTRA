import * as T from "three";
import { stops } from "./route";

// CC0 scans from https://polyhaven.com/a/<asset name>.
export async function surfaces(compact) {
  const loader = new T.TextureLoader();
  async function load(name, color) {
    const texture = await loader.loadAsync("/gate/" + name + ".webp");
    if (color) texture.colorSpace = T.SRGBColorSpace;
    texture.wrapS = texture.wrapT = T.RepeatWrapping;
    texture.anisotropy = compact ? 1 : 4;
    return texture;
  }
  const result = {};
  const textures = [
    "castle_brick_01",
    "roof_slates_02",
    "forest_ground_04",
    "mossy_cobblestone",
    "rock_pitted_mossy",
  ].map(async (name, i) => {
    const [map, normalMap] = await Promise.all([
      load(name + "_diff", true),
      compact ? null : load(name + "_nor_gl", false),
    ]);
    result[["stone", "slate", "floor", "cobbles", "cliff"][i]] = {
      map,
      normalMap,
    };
  });
  [result.needles] = await Promise.all([load("conifers", true), ...textures]);
  return result;
}

// The imported meshes are batched per material. Project each face on
// its dominant plane to keep courses level around corners and on stairs.
export function project(mesh, scale) {
  const g = mesh.geometry,
    p = g.attributes.position,
    uv = new Float32Array(p.count * 2);
  const n = new T.Vector3(),
    a = new T.Vector3();
  const normal = new T.Matrix3().getNormalMatrix(mesh.matrixWorld);
  if (!g.attributes.normal) g.computeVertexNormals();
  for (let i = 0; i < p.count; i++) {
    a.fromBufferAttribute(p, i).applyMatrix4(mesh.matrixWorld);
    n.fromBufferAttribute(g.attributes.normal, i)
      .applyMatrix3(normal)
      .normalize();
    const top = Math.abs(n.y) > 0.7,
      side = Math.abs(n.x) > Math.abs(n.z);
    uv[i * 2] = (top || !side ? a.x : a.z) / scale;
    uv[i * 2 + 1] = (top ? a.z : a.y) / scale;
  }
  g.setAttribute("uv", new T.BufferAttribute(uv, 2));
}

// Reuse the albedo sample for weathering. Mortar and shaded cracks scatter
// more light than dressed stone, with no extra sampler or texture allocation.
export function weatherStone(material) {
  material.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace(
      "#include <roughnessmap_fragment>",
      `#include <roughnessmap_fragment>
      float polish = smoothstep(.045,.36,diffuseColor.g);
      roughnessFactor = mix(.98,.64,polish);
      diffuseColor.rgb *= mix(vec3(.77,.82,.74),vec3(1.),polish);`,
    );
  };
}

export function galleries(scene, materials) {
  const groups = new Map();
  const stone = new T.MeshStandardMaterial({
    ...materials.stone,
    color: 0xbac5be,
  });
  const ledge = new T.MeshStandardMaterial({
    ...materials.slate,
    color: 0xb3bbbf,
  });
  weatherStone(stone);
  weatherStone(ledge);
  const glass = new T.MeshStandardMaterial({
    color: 0x392913,
    emissive: 0xffb65e,
    emissiveIntensity: 0.83,
  });
  const frame = new T.MeshStandardMaterial({
    color: 0x332826,
    metalness: 0.45,
    roughness: 0.5,
  });
  const arch = new T.Shape();
  arch.moveTo(-1, 0);
  arch.lineTo(1, 0);
  arch.lineTo(1, 3);
  arch.quadraticCurveTo(1, 4, 0, 4.7);
  arch.quadraticCurveTo(-1, 4, -1, 3);
  arch.closePath();
  // The back and edges sit inside the wall. Only draw the lit pane.
  const pane = new T.ShapeGeometry(arch, 4);
  glass.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace(
      "#include <emissivemap_fragment>",
      "#include <emissivemap_fragment>\n totalEmissiveRadiance *= 1. - .86*smoothstep(115.,420.,length(vViewPosition));",
    );
  };
  const box = new T.BoxGeometry();
  function put(material, geom, matrix) {
    if (!groups.has(material)) groups.set(material, { geom, matrices: [] });
    groups.get(material).matrices.push(matrix);
  }
  for (const [i, stop] of stops.entries()) {
    if (!stop.id) continue;
    const [x, y, z] = stop.base;
    const radius = stop.id === "best-manager" ? 44 : 26;
    const count = radius > 30 ? 26 : 16;
    const span = 2 * radius * Math.tan(Math.PI / count);
    const roofline = 11 + ((i * 7) % 11);
    for (let j = 0; j < count; j++) {
      const angle = (2 * Math.PI * j) / count;
      const height =
        roofline + (i % 2 ? 3 * Math.cos(3 * angle) : j % 2 ? 1.8 : 0);
      if (
        Math.cos(angle) < (i % 3 === 0 ? 0.32 : -0.25) ||
        (i % 4 === 0 && Math.abs(Math.sin(angle)) < 0.42)
      )
        continue;
      const base = new T.Matrix4()
        .makeTranslation(x, y, z)
        .multiply(new T.Matrix4().makeRotationY(angle));
      function part(mat, u, v, w, sx, sy, sz, geom = box) {
        put(
          mat,
          geom,
          base
            .clone()
            .multiply(
              new T.Matrix4()
                .makeScale(sx, sy, sz)
                .setPosition(u, v, -radius + w),
            ),
        );
      }
      part(stone, 0, (height - 10) / 2, 0, span + 0.5, height + 10, 3);
      part(ledge, 0, height, 0, span + 0.9, 1.15, 4.1);
      part(stone, -span * 0.47, (height - 7) / 2, 1.6, 1.6, height + 10, 2.4);
      part(ledge, -span * 0.47, height + 1, 1.6, 2.1, 0.9, 3);
      for (const u of [-2.65, 0, 2.65]) {
        const h = (height - 5) / 4.7;
        part(glass, u, 3, 1.64, 0.81, h, 1, pane);
        part(frame, u, 3 + 2 * h, 1.77, 0.13, 4 * h, 0.14);
        part(frame, u, 3 + 2.75 * h, 1.77, 1.65, 0.14, 0.15);
        part(ledge, u, 2.8, 1.7, 2.3, 0.42, 0.95);
      }
    }
  }
  for (const [material, { geom, matrices }] of groups) {
    const mesh = new T.InstancedMesh(geom, material, matrices.length);
    matrices.forEach((m, i) => mesh.setMatrixAt(i, m));
    mesh.castShadow = mesh.receiveShadow = true;
    scene.add(mesh);
  }
}
