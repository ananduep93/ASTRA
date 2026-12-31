import { riverSurface } from "./River";
import { galleries, surfaces, project } from "./Architecture";
import { fly } from "./Flight";
import { kingdom } from "./Kingdom";
import { createOrbit, field, planetNoise } from "./Orbit";
import * as T from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { DRACOLoader } from "three/addons/loaders/DRACOLoader.js";
import { stops } from "./route";
import grid from "./terrain-elevation-data.json";

const mix = T.MathUtils.lerp;
function ground(x, z) {
  const u = T.MathUtils.clamp(
    (x - grid.minX) / grid.cellSize,
    0,
    grid.cols - 1.001,
  );
  const v = T.MathUtils.clamp(
    (z - grid.minZ) / grid.cellSize,
    0,
    grid.rows - 1.001,
  );
  const row = (j) =>
    mix(
      grid.elevations[j][Math.floor(u)],
      grid.elevations[j][Math.floor(u) + 1],
      u % 1,
    );
  return mix(row(Math.floor(v)), row(Math.floor(v) + 1), v % 1);
}
// Solid tapered trunks with folded sprays of needles distributed radially.
function forest(scene, roots, rand, materials, profile) {
  const tree = new T.InstancedMesh(
    new T.CylinderGeometry(0.002, 0.019, 1, 6),
    new T.MeshLambertMaterial({ color: 0x504233 }),
    roots.size,
  );
  // Irregular boughs give the evergreens depth between the needle silhouettes.
  const vertices = [],
    uv = [],
    colors = [];
  const count = profile.compact ? 16 : profile.mobile ? 30 : 48;
  for (let i = 0; i < count; i++) {
    const u = i / count,
      y = 0.15 + 0.8 * u,
      angle = i * 2.4,
      length = (0.13 + 0.11 * rand()) * (1 - u) ** 0.72;
    const x = Math.sin(angle) * length,
      z = Math.cos(angle) * length;
    const top = [0, y + 0.11, 0],
      tip = [x, y - 0.045, z],
      left = [x * 0.42 + z * 0.36, y, z * 0.42 - x * 0.36],
      right = [x * 0.42 - z * 0.36, y, z * 0.42 + x * 0.36];
    vertices.push(...top, ...left, ...tip, ...tip, ...right, ...top);
    const center = ((i % 3) + 0.5) / 3;
    uv.push(
      center,
      0.9,
      center - 0.138,
      0.55,
      center,
      0.25,
      center,
      0.25,
      center + 0.138,
      0.55,
      center,
      0.9,
    );
    for (const shade of [0.42, 0.82, 1, 1, 0.66, 0.42])
      colors.push(shade * 0.86, shade * (0.94 + u * 0.4), shade * 0.91);
  }
  const branches = new T.BufferGeometry();
  branches.setAttribute("position", new T.Float32BufferAttribute(vertices, 3));
  branches.setAttribute("color", new T.Float32BufferAttribute(colors, 3));
  branches.setAttribute("uv", new T.Float32BufferAttribute(uv, 2));
  branches.computeVertexNormals();
  const boughs = new T.InstancedMesh(
    branches,
    new T.MeshLambertMaterial({
      side: T.DoubleSide,
      vertexColors: true,
      map: materials.needles,
      alphaTest: 0.3,
    }),
    roots.size,
  );
  const stones = new T.InstancedMesh(
    new T.DodecahedronGeometry(1),
    new T.MeshLambertMaterial({ color: 0x465249, flatShading: true }),
    roots.size,
  );
  const dummy = new T.Object3D();
  const shade = new Float32Array(256 * 256);
  // Bake a low-frequency contact shadow field once. No extra render pass.
  function shadow(x, z, size, strength) {
    const u = 128 + x / 5,
      v = 128 + z / 5,
      r = size / 5;
    for (
      let j = Math.max(0, Math.ceil(v - r));
      j <= Math.min(255, v + r);
      j++
    ) {
      for (
        let i = Math.max(0, Math.ceil(u - r));
        i <= Math.min(255, u + r);
        i++
      ) {
        const falloff = Math.max(
          0,
          1 - ((i - u) ** 2 + (j - v) ** 2) / (r * r),
        );
        shade[j * 256 + i] += strength * falloff * falloff;
      }
    }
  }
  let n = 0;
  for (const [x, y, z] of roots.values()) {
    // Leave a clearing and keep the full approach to every landmark visible.
    if (
      stops.slice(1).some(({ base: [bx, , bz], eye: [ex, , ez] }) => {
        const dx = ex - bx,
          dz = ez - bz;
        const t = T.MathUtils.clamp(
          ((x - bx) * dx + (z - bz) * dz) / (dx * dx + dz * dz),
          0,
          1,
        );
        return (
          Math.hypot(x - bx - t * dx, z - bz - t * dz) <
          (bz === -360 ? 49 : 30) - t * 13
        );
      })
    )
      continue;
    if (profile.compact && rand() < 0.26) continue;
    const height = 8 + rand() ** 1.22 * 22,
      angle = rand() * Math.PI;
    dummy.position.set(x, y, z);
    dummy.rotation.set(0, angle, 0);
    const width = height * (0.74 + rand() * 0.72);
    dummy.scale.set(width, height, width);
    dummy.updateMatrix();
    shadow(x + height * 0.21, z + height * 0.1, width * 0.62, 0.36);
    boughs.setMatrixAt(n, dummy.matrix);
    boughs.setColorAt(
      n,
      new T.Color().setHSL(0.23 + rand() * 0.12, 0.22, 0.54 + rand() * 0.34),
    );
    const w = height * 0.098;
    dummy.scale.set(w * 1.7, w * 0.78, w);
    dummy.position.x += w;
    dummy.updateMatrix();
    stones.setMatrixAt(n, dummy.matrix);
    dummy.position.set(x, y + 0.45 * height, z);
    dummy.scale.setScalar(height);
    dummy.updateMatrix();
    tree.setMatrixAt(n++, dummy.matrix);
  }
  tree.count = n;
  tree.castShadow = tree.receiveShadow = true;
  stones.count = boughs.count = n;
  boughs.castShadow = stones.receiveShadow = boughs.receiveShadow = true;
  stones.visible = !profile.compact;

  for (const {
    base: [x, , z],
  } of stops.slice(1))
    shadow(x, z, 43, 0.67);
  const pt = new T.Vector3();
  scene.traverse((mesh) => {
    if (!mesh.userData.groundCover) return;
    const { color, position } = mesh.geometry.attributes;
    for (let i = 0; i < position.count; i++) {
      pt.fromBufferAttribute(position, i).applyMatrix4(mesh.matrixWorld);
      const u = 128 + Math.round(pt.x / 5),
        v = 128 + Math.round(pt.z / 5);
      if (u < 0 || v < 0 || u >= 256 || v >= 256) continue;
      const value = 1 - 0.64 * Math.min(1, shade[v * 256 + u]);
      color.setXYZ(
        i,
        color.getX(i) * value,
        color.getY(i) * value,
        color.getZ(i) * value,
      );
    }
  });
  if (!profile.mobile) scene.add(stones);
  // One atlas draw for the whole forest. Rotate each sprite towards the
  // camera in view space, including when looking straight down from orbit.
  const quad = new T.PlaneGeometry(1, 1);
  const foliage = new T.MeshBasicMaterial({
    map: materials.needles,
    alphaTest: 0.42,
  });
  const breeze = { value: 0 };
  foliage.onBeforeCompile = (shader) => {
    shader.uniforms.breeze = breeze;
    shader.vertexShader = "uniform float breeze;\n" + shader.vertexShader;
    shader.vertexShader = shader.vertexShader
      .replace(
        "#include <uv_vertex>",
        `#include <uv_vertex>
      vMapUv.x=(vMapUv.x+mod(float(gl_InstanceID),3.))/3.;`,
      )
      .replace(
        "#include <project_vertex>",
        `
        vec4 mvPosition=modelViewMatrix*instanceMatrix[3];
        float h=instanceMatrix[1].y;
        mvPosition.y+=h*.49*viewMatrix[1].y;
        mvPosition.xy+=position.xy*vec2(length(instanceMatrix[0].xyz)*.52,h);
        mvPosition.x+=h*.023*uv.y*uv.y*sin(breeze+instanceMatrix[3].x*.13+instanceMatrix[3].z*.17);
        gl_Position=projectionMatrix*mvPosition;
      `,
      );
  };
  const saplingStride = profile.compact ? 5 : 3;
  const canopy = new T.InstancedMesh(
    quad,
    foliage,
    n + Math.ceil(n / saplingStride),
  );
  let total = n;
  const tint = new T.Color();
  for (let i = 0; i < n; i++) {
    boughs.getMatrixAt(i, dummy.matrix);
    canopy.setMatrixAt(i, dummy.matrix);
    boughs.getColorAt(i, tint);
    canopy.setColorAt(i, tint.multiplyScalar(0.64 + 0.16 * Math.sin(i * 3.71)));
    if (i % saplingStride === 0) {
      const size = 0.17 + 0.17 * ((i * 0.618) % 1);
      dummy.matrix.scale(pt.set(size * 1.3, size, size * 1.3));
      dummy.matrix.elements[12] += 3 * Math.sin(i * 2.3);
      dummy.matrix.elements[14] += 3 * Math.cos(i * 1.66);
      canopy.setMatrixAt(total, dummy.matrix);
      canopy.setColorAt(total++, tint.multiplyScalar(0.73));
    }
  }
  canopy.count = total;
  scene.add(canopy);
  // Reuse the original instance buffers for nearby trunks and branches.
  const details = [tree, boughs];
  const source = details.map((mesh) =>
    mesh.instanceMatrix.array.slice(0, n * 16),
  );
  const shades = boughs.instanceColor.array.slice(0, n * 3);
  for (const mesh of details) {
    mesh.frustumCulled = false;
    mesh.castShadow = false;
    mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
    scene.add(mesh);
  }
  if (profile.mobile) {
    stones.geometry.dispose();
    stones.material.dispose();
    stones.dispose();
  }
  const last = new T.Vector3(0, -1e5, 0);
  return (eye, travel) => {
    breeze.value = travel * 2.4;
    if (eye.distanceToSquared(last) < 18 ** 2) return;
    last.copy(eye);
    const range = (profile.compact ? 120 : profile.mobile ? 215 : 310) ** 2;
    let k = 0;
    for (let i = 0; i < n; i++) {
      const a = i * 16,
        data = source[0];
      if (
        (data[a + 12] - eye.x) ** 2 +
          (data[a + 13] - eye.y) ** 2 +
          (data[a + 14] - eye.z) ** 2 >
        range
      )
        continue;
      for (let j = 0; j < 2; j++)
        details[j].instanceMatrix.array.set(
          source[j].subarray(a, a + 16),
          16 * k,
        );
      boughs.instanceColor.array.set(shades.subarray(i * 3, i * 3 + 3), k * 3);
      k++;
    }
    for (const mesh of details) {
      mesh.count = k;
      mesh.visible = k > 0;
      if (k) {
        mesh.instanceMatrix.addUpdateRange(0, k * 16);
        mesh.instanceMatrix.needsUpdate = true;
      }
    }
    if (k) {
      boughs.instanceColor.addUpdateRange(0, k * 3);
      boughs.instanceColor.needsUpdate = true;
    }
  };
}
const palette = [
  [/Snow/, 0xa0b5b8],
  [/Waterfall/, 0xbceadd],
  [/Water_/, 0x244343],
  [/Grass/, 0x506538],
  [/Moss/, 0x405b43],
  [/Granite|Rock/, 0x465453],
  [/Roof|Obsidian/, 0x132629],
  [/Paving/, 0x93815e],
  [/Stone/, 0x687875],
  [/Gold|Fire|Warm_Glass/, 0xd8a651],
  [/Beacon|Crystal|Neon|Sky_Glass/, 0x26a682],
  [/Banner/, 0x005438],
];
async function atmosphere(scene, noise, stride) {
  const canvas = document.createElement("canvas");
  canvas.width = 1536 / stride;
  canvas.height = 768 / stride;
  const ctx = canvas.getContext("2d"),
    pixels = ctx.createImageData(canvas.width, canvas.height);
  // Spread sky generation across loading frames, in parallel with model I/O.
  const amplitudes = [1, 2, 4, 8, 16, 32].map((scale) => scale ** 0.65);
  const sunX = Float64Array.from(
    { length: canvas.width },
    (_, i) => ((i * stride - 480) / 115) ** 2,
  );
  let slice = performance.now();
  for (let y = 0; y < 768; y += stride) {
    if (performance.now() - slice > 8) {
      if (window.scheduler?.yield) await window.scheduler.yield();
      else await new Promise((resolve) => setTimeout(resolve, 0));
      slice = performance.now();
    }
    const haze = Math.exp(-Math.abs((384 - y) / 384) * 5);
    const sunY = ((y - 357) / 58) ** 2;
    for (let x = 0; x < 1536; x += stride) {
      let cloud = 0;
      for (let i = 0; i < amplitudes.length; i++) {
        const scale = 1 << i;
        cloud +=
          (noise((x * scale) / 96, (y * scale) / 22) - 0.5) / amplitudes[i];
      }
      const glow = Math.exp(-(sunX[x / stride] + sunY));
      const light =
        cloud * (0.4 + haze * 0.5) +
        haze * 0.52 +
        glow * 0.65 +
        (y > 400 ? 0.16 : 0);
      const k = ((y / stride) * canvas.width + x / stride) * 4;
      pixels.data[k] = 25 + light * 170 + glow * 55;
      pixels.data[k + 1] = 60 + light * 180;
      pixels.data[k + 2] = 62 + light * 146;
      pixels.data[k + 3] = 255;
    }
  }
  ctx.putImageData(pixels, 0, 0);
  const sky = new T.CanvasTexture(canvas);
  sky.colorSpace = T.SRGBColorSpace;
  sky.mapping = T.EquirectangularReflectionMapping;
  scene.background = sky;
  if (stride < 3) scene.environment = sky;
  scene.environmentIntensity = 0.42;
}

function dress(scene, model, venues, materials, profile, sample, rand) {
  const roots = new Map();
  const pads = stops.slice(2);
  model.updateMatrixWorld();
  model.traverse((m) => {
    if (/^(Arch_|Sat_|Celestial_Summit_Beacon)/.test(m.name)) m.visible = false;
    if (!m.isMesh) return;
    const name = m.material.name;
    // Grade the uphill edge under each stone plinth, including the crossing
    // path. Leave downhill ground and the existing stair landings intact.
    if (/Grass_|PBR_Grass|PBR_Carved_Stone/.test(name)) {
      const pos = m.geometry.attributes.position;
      const inverse = m.matrixWorld.clone().invert();
      const point = new T.Vector3();
      let changed = false;
      for (let i = 0; i < pos.count; i++) {
        point.fromBufferAttribute(pos,i).applyMatrix4(m.matrixWorld);
        for (const stop of pads) {
          const [x,y,z] = stop.base;
          if (point.y < y - 1 || Math.abs(point.x-x) > 39) continue;
          const d = Math.hypot(point.x-x,point.z-z);
          if (d >= 39) continue;
          point.y = mix(y-1,point.y,T.MathUtils.smoothstep(d,28,39));
          point.applyMatrix4(inverse);
          pos.setXYZ(i,point.x,point.y,point.z);
          changed = true;
          break;
        }
      }
      if (changed) {
        m.geometry.computeVertexNormals();
        m.geometry.computeBoundingSphere();
      }
    }
    if (name === "M_Grass_Plateau") {
      const pos = m.geometry.attributes.position;
      const v = new T.Vector3();
      for (let i = 0; i < pos.count; i++) {
        v.fromBufferAttribute(pos, i).applyMatrix4(m.matrixWorld);
        if (
          rand() > 0.29 ||
          Math.abs(v.x) < 32 ||
          stops.some(({ focus: [x, , z] }) => Math.hypot(v.x - x, v.z - z) < 51)
        )
          continue;
        roots.set("grove" + i, [v.x, v.y, v.z]);
      }
    }
    if (/Tree_Bark/.test(name)) {
      const p = m.geometry.attributes.position;
      for (let i = 0; i < p.count; i++) {
        const x = p.getX(i),
          z = p.getZ(i),
          y = p.getY(i),
          key = Math.round(x / 6) + ":" + Math.round(z / 6);
        if (!roots.has(key) || roots.get(key)[1] > y) roots.set(key, [x, y, z]);
      }
    }
    if (
      /Tree_Bark|Oak_|Sakura_Pink|Golden_Autumn|Pine_|Cloud_Puff|Shrub|Anime_Grass|Wildflower/.test(
        name,
      )
    ) {
      m.visible = false;
      return;
    }
    const color =
      palette.find(([pattern]) => pattern.test(name))?.[1] ?? m.material.color;
    const rough = /Grass|Stone|Rock|Granite|Snow/.test(name);
    const Material = rough ? T.MeshPhongMaterial : T.MeshLambertMaterial;
    m.material = new Material({
      color,
      side: T.DoubleSide,
      emissive: /Beacon|Neon|Glass|Fire/.test(name) ? color : 0,
    });
    if (/Water_|River/.test(name)) {
      m.material = profile.river.material;
      m.receiveShadow = true;
      return;
    }
    if (rough) {
      const grass = /Grass/.test(name);
      Object.assign(m.material, grass ? materials.floor : materials.cliff);
      m.material.color.set(
        grass ? 0x7eaa8d : /Snow/.test(name) ? 0xffffff : 0xb2bcb4,
      );
      m.material.specular.setHex(0x090908);
      project(m, grass ? 19 : 48);
      // Bake low-frequency ground variation into vertices, with no extra texture pass.
      if (grass || /Snow|Granite|Cliff/.test(name)) {
        const p = m.geometry.attributes.position;
        const rgb = new Float32Array(p.count * 3),
          point = new T.Vector3();
        for (let i = 0; i < p.count; i++) {
          point.fromBufferAttribute(p, i).applyMatrix4(m.matrixWorld);
          const patch = sample(point.x / 85, point.z / 68);
          const shade = (grass ? 0.6 : 0.24) + 0.55 * patch;
          rgb[3 * i] = shade * (grass ? 1 : 0.72);
          rgb[3 * i + 1] = shade * (1.12 - 0.18 * patch);
          rgb[3 * i + 2] = shade * 0.9;
        }
        m.geometry.setAttribute("color", new T.BufferAttribute(rgb, 3));
        m.material.vertexColors = true;
        m.userData.groundCover = grass;
      }
    }
    m.receiveShadow = m.castShadow = true;
  });
  scene.add(model);
  kingdom(
    scene,
    sample,
    rand,
    roots,
    materials,
    profile.compact ? 144 : profile.mobile ? 208 : 288,
  );
  const updateForest = forest(scene, roots, rand, materials, profile);
  galleries(scene, materials);

  for (const stop of stops.slice(1)) {
    const landmark = venues.getObjectByName(stop.id || "entrance");
    landmark.position.fromArray(stop.base);
    landmark.userData.stop = stops.indexOf(stop) + 1;
  }
  venues.updateMatrixWorld();
  venues.traverse((m) => {
    if (!m.isMesh) return;
    m.castShadow = m.receiveShadow = true;
    const mat = m.material;
    if (/Iron|Slate/.test(mat.name)) {
      const roof = mat.name === "Iron";
      Object.assign(mat, roof ? materials.slate : materials.stone);
      mat.color.set(roof ? 0x829a9c : 0xc1cbc7);
      mat.metalness = 0.07;
      mat.roughness = 0.81;
      project(m, roof ? 8 : 10);
    }
    if (mat.name === "Brass") {
      mat.color.setHex(0xb18c55);
      mat.roughness = 0.36;
    }
    // Window strips narrower than a pixel shimmer during the fly-in.
    if (mat.name === "Lantern") {
      mat.onBeforeCompile = shader => {
        shader.fragmentShader = shader.fragmentShader.replace(
          "#include <emissivemap_fragment>",
          "#include <emissivemap_fragment>\n totalEmissiveRadiance *= 1.0 - .91*smoothstep(145.,550.,length(vViewPosition));",
        );
      };
    }
    if (mat.name === "Flux") {
      // Beacon colour identifies the pavilion from above. GLTF shares Flux
      // between landmarks, so keep the emissive change local to this stop.
      let root = m;
      while (root.parent && !root.userData.stop) root = root.parent;
      const id = stops[root.userData.stop - 1]?.id ?? "";
      const tint = /coding|e-sports|mini-militia/.test(id)
        ? 0x66dfff
        : /fashion|dance|face-painting/.test(id)
          ? 0xe0aaff
          : /business|manager|shark|marketing|corporate/.test(id)
            ? 0xffb65c
            : /photography|reel|rj-/.test(id)
              ? 0xffe8b3
              : 0x69ffbb;
      m.material = mat.clone();
      m.material.emissive.setHex(tint);
      m.material.emissiveIntensity = 0.75;
      m.material.color.setHex(0x23443b);
      m.material.metalness = 0.25;
    }
    if (mat.metalness > 0.45) mat.metalness = 0.32;
  });
  scene.add(venues);
  // Paired lanterns mark the approach to each venue.
  const lamps = [],
    path = new T.Object3D();
  for (const {
    base: [x, y, z],
  } of stops.slice(1)) {
    for (let i = 0; i < 6; i++) {
      const depth = 20 + i * 3;
      const level = mix(
        y + 1.5,
        Math.max(y - 2, Math.min(y + 5, ground(x, z + depth))),
        i / 5,
      );
      path.position.set(x, level - 5, z + depth);
      path.scale.set(8, 10, 3.1);
      path.updateMatrix();
      lamps.push(path.matrix.clone());
    }
  }
  const steps = new T.InstancedMesh(
    new T.BoxGeometry(),
    new T.MeshStandardMaterial(materials.cobbles),
    lamps.length,
  );
  steps.receiveShadow = true;
  const studs = new T.InstancedMesh(
    new T.BoxGeometry(),
    new T.MeshBasicMaterial({ color: 0xffc268 }),
    lamps.length * 2,
  );
  lamps.forEach((m, i) => {
    steps.setMatrixAt(i, m);
    for (const side of [-1, 1]) {
      const pos = new T.Vector3().setFromMatrixPosition(m);
      studs.setMatrixAt(
        i * 2 + (side + 1) / 2,
        new T.Matrix4()
          .makeScale(0.35, 0.35, 2.3)
          .setPosition(pos.x + 3.6 * side, pos.y + 5, pos.z),
      );
    }
  });
  scene.add(steps, studs);
  return updateForest;
}
export async function createWorld(canvas) {
  const mobile = matchMedia("(pointer: coarse)").matches || innerWidth < 800;
  const compact =
    mobile &&
    ((navigator.deviceMemory ?? 8) <= 4 ||
      (navigator.hardwareConcurrency ?? 4) <= 4 ||
      navigator.connection?.saveData === true);
  const river = riverSurface(compact);
  const profile = { mobile, compact, river };
  canvas.dataset.quality = compact ? "light" : mobile ? "mobile" : "full";
  const draco = new DRACOLoader()
    .setDecoderPath("/gate/draco/")
    .setDecoderConfig({ type: "js" })
    .setWorkerLimit(compact ? 1 : 3);
  const scene = new T.Scene();
  let seed = 2027;
  const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const sample = field(rand);
  const loader = new GLTFLoader().setDRACOLoader(draco);
  const [{ scene: model }, { scene: venues }, map, materials, relief, region] =
    await Promise.all([
      loader.loadAsync("/gate/island.glb"),
      loader.loadAsync("/gate/venues.glb"),
      new T.TextureLoader().loadAsync("/gate/planet.webp"),
      surfaces(compact),
      fetch("/gate/relief.bin")
        .then((r) => r.arrayBuffer())
        .then((data) => new Uint8Array(data))
        .catch(() => null),
      new T.TextureLoader().loadAsync("/gate/region.webp"),
      atmosphere(scene, sample, compact ? 3 : mobile ? 2 : 1),
    ]).finally(() => draco.dispose());

  const renderer = new T.WebGLRenderer({
    canvas,
    antialias: !mobile,
    powerPreference: "high-performance",
  });
  renderer.toneMapping = T.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.14;
  renderer.shadowMap.enabled = !compact;
  renderer.shadowMap.autoUpdate = false;
  renderer.shadowMap.needsUpdate = true;
  const camera = new T.PerspectiveCamera(52, 1, 0.8, 6000);
  scene.fog = new T.FogExp2(0x607a80, 0.00175);
  const sun = new T.DirectionalLight(0xffe0b2, 4.12);
  sun.position.set(-420, 540, -235);
  Object.assign(sun.shadow.camera, {
    left: -650,
    right: 650,
    top: 650,
    bottom: -650,
    far: 1650,
  });
  sun.shadow.mapSize.setScalar(mobile ? 1024 : 2048);
  sun.shadow.normalBias = 0.55;
  sun.castShadow = true;
  scene.add(sun, new T.HemisphereLight(0xd5fff8, 0x5e7764, 1.78));
  const fill = new T.DirectionalLight(0x83dbed, 0.72);
  fill.position.set(350, 140, 490);
  scene.add(fill);
  const updateForest = dress(
    scene,
    model,
    venues,
    materials,
    profile,
    sample,
    rand,
  );
  const basin = new T.Group();
  basin.add(...scene.children.filter((obj) => !obj.isLight));
  scene.add(basin);
  // Local transforms stay constant throughout the flight.
  basin.traverse((obj) => {
    if (obj !== basin) {
      obj.updateMatrix();
      obj.matrixAutoUpdate = false;
    }
  });
  // Capture this exact valley once for the closest satellite zoom level.
  // The orthographic view and the globe shader share a 3600-unit footprint.
  const size = compact ? 384 : mobile ? 640 : 1024;
  const aerial = new T.WebGLRenderTarget(size, size, {
    generateMipmaps: true,
    minFilter: T.LinearMipmapLinearFilter,
  });
  const survey = new T.OrthographicCamera(-1800, 1800, 1800, -1800, 1, 6400);
  survey.position.set(0, 3500, 0);
  survey.up.set(0, 0, -1);
  survey.lookAt(0, 0, 0);
  updateForest(survey.position, 0);
  scene.fog.density = 0;
  renderer.setRenderTarget(aerial);
  renderer.render(scene, survey);
  renderer.setRenderTarget(null);
  const descend = createOrbit(
    scene,
    map,
    canvas.parentElement,
    planetNoise(),
    relief,
    profile,
    region,
    aerial.texture,
  );
  const ray = new T.Raycaster();
  let budget = compact ? 245000 : mobile ? 640000 : 2350000;
  const floor = compact ? 170000 : 290000;
  let cadence = 16.67;
  let late = 0;
  let lastRender = 0;
  let firstLandFrame = true;
  let w = 0,
    h = 0;
  return {
    idleDelay() {
      return river.visible(camera) ? (compact ? 110 : mobile ? 64 : 33) : 0;
    },
    pick(x, y) {
      ray.setFromCamera({ x: (x * 2) / w - 1, y: 1 - (y * 2) / h }, camera);
      let node = ray.intersectObject(venues, true)[0]?.object;
      while (node && !node.userData.stop) node = node.parent;
      return node?.userData.stop;
    },
    draw(progress, yaw = 0, zoom = 0, idle = false) {
      const now = performance.now();
      river.time.value = now / 1000;
      const interval = now - lastRender;
      // Learn the display cadence from consecutive frames. Ignore long
      // reading pauses and the initial shader warmup.
      if (mobile && !idle && interval > 6 && interval < 130) {
        cadence = Math.min(cadence, interval);
        late =
          interval > Math.max(14, cadence * 1.46)
            ? late + 1
            : Math.max(0, late - 1);
        if (late >= 12 && budget > floor) {
          budget = Math.max(floor, budget * 0.77);
          w = 0;
          late = 0;
        }
      } else late = 0;
      lastRender = now;
      if (w !== innerWidth || h !== innerHeight) {
        w = innerWidth;
        h = innerHeight;
        renderer.setPixelRatio(
          Math.min(devicePixelRatio, 1.5, Math.sqrt(budget / (w * h))),
        );
        renderer.setSize(w, h, false);
        camera.aspect = w / h;
        camera.fov = w < h ? 68 : 52;
        camera.updateProjectionMatrix();
      }

      const flight = progress + 1;
      // The mountain skirt intersects the planet at a fixed elevation.
      basin.visible = flight > 0.54;

      // Keep the landing spline inside its domain. Extrapolating it in orbit
      // made valley fog fully opaque at the opening frame.
      const landing = T.MathUtils.clamp((flight - 0.66) / 0.34, 0, 1);
      const local =
        flight < 1
          ? landing + 0.32 * landing * landing * (1 - landing)
          : flight;
      if (flight >= 0.66) fly(camera, local, ground, yaw, zoom);
      descend(camera, flight, yaw);
      scene.fog.density =
        0.000105 * T.MathUtils.smoothstep(flight, 0.43, 0.72) +
        0.00023 * T.MathUtils.smoothstep(local, 0, 1) +
        0.00049 * T.MathUtils.smoothstep(local, 1, 2.2);
      if (firstLandFrame && basin.visible) {
        renderer.shadowMap.needsUpdate = true;
        firstLandFrame = false;
      }
      if (mobile && local >= 1) {
        const range = mix(1950, compact ? 510 : 850, T.MathUtils.smoothstep(local, 1, 2.3));
        for (const venue of venues.children)
          venue.visible =
            venue.position.distanceToSquared(camera.position) <
            range * range;
      } else for (const venue of venues.children) venue.visible = true;
      if (basin.visible) updateForest(camera.position, flight);
      renderer.render(scene, camera);
    },
    dispose() {
      scene.traverse((m) => {
        if (m.isMesh || m.isPoints) {
          m.geometry.dispose();
          m.material.map?.dispose();
          m.material.normalMap?.dispose();
          m.material.dispose();
          m.dispose?.();
        }
      });

      region.dispose();
      aerial.dispose();
      scene.background.dispose();
      sun.shadow.dispose();
      renderer.dispose();
    },
  };
}
