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
// Draw evergreen branch fans once, then cross two cutouts at each trunk.
function forest(scene, roots, rand) {
  const image = document.createElement("canvas");
  image.width = 256;
  image.height = 512;
  const c = image.getContext("2d");
  c.fillStyle = "#544531";
  c.fillRect(125, 12, 6, 500);
  for (let i = 0; i < 330; i++) {
    const y = 450 - i * 1.33;
    const length = (0.35 + 0.65 * rand()) * y * 0.27 * (i % 2 ? 1 : -1);
    c.strokeStyle =
      "hsl(" + (125 + rand() * 36) + " 32% " + (16 + rand() * 34) + "%)";
    c.lineWidth = 2;
    c.beginPath();
    for (let j = 0; j < 35; j++) {
      const t = j / 35,
        x = 128 + length * t,
        h = y + Math.abs(length) * (0.4 * t - 0.35 * t * t);
      c.moveTo(128, y);
      c.lineTo(x, h);
      c.lineTo(x + length * 0.12, h - (rand() - 0.32) * 32);
    }
    c.stroke();
  }
  const map = new T.CanvasTexture(image);
  map.colorSpace = T.SRGBColorSpace;
  const tree = new T.InstancedMesh(
    new T.PlaneGeometry(1, 1),
    new T.MeshLambertMaterial({ map, alphaTest: 0.4, side: T.DoubleSide }),
    roots.size * 2,
  );
  // Irregular boughs give the evergreens depth between the needle silhouettes.
  const vertices = [],
    colors = [];
  for (let i = 0; i < 38; i++) {
    const u = i / 38,
      y = 0.15 + 0.8 * u,
      angle = i * 2.4,
      length = (0.12 + 0.13 * rand()) * (1 - u) ** 0.72;
    const x = Math.sin(angle) * length,
      z = Math.cos(angle) * length;
    const top = [0, y + 0.11, 0],
      tip = [x, y - 0.045, z],
      left = [x * 0.42 + z * 0.36, y, z * 0.42 - x * 0.36],
      right = [x * 0.42 - z * 0.36, y, z * 0.42 + x * 0.36];
    vertices.push(...top, ...left, ...tip, ...tip, ...right, ...top);
    for (const shade of [0.42, 0.82, 1, 1, 0.66, 0.42])
      colors.push(shade * 0.061, shade * (0.13 + u * 0.08), shade * 0.093);
  }
  const branches = new T.BufferGeometry();
  branches.setAttribute("position", new T.Float32BufferAttribute(vertices, 3));
  branches.setAttribute("color", new T.Float32BufferAttribute(colors, 3));
  branches.computeVertexNormals();
  const boughs = new T.InstancedMesh(
    branches,
    new T.MeshLambertMaterial({ side: T.DoubleSide, vertexColors: true }),
    roots.size,
  );
  const stones = new T.InstancedMesh(
    new T.DodecahedronGeometry(1),
    new T.MeshLambertMaterial({ color: 0x465249, flatShading: true }),
    roots.size,
  );
  const dummy = new T.Object3D();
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
    const height = 10 + rand() * 19,
      angle = rand() * Math.PI;
    dummy.position.set(x, y, z);
    dummy.rotation.set(0, angle, 0);
    dummy.scale.setScalar(height);
    dummy.updateMatrix();
    boughs.setMatrixAt(n / 2, dummy.matrix);
    const w = height * 0.098;
    dummy.scale.set(w * 1.7, w * 0.78, w);
    dummy.position.x += w;
    dummy.updateMatrix();
    stones.setMatrixAt(n / 2, dummy.matrix);
    dummy.position.set(x, y + height * 0.45, z);
    dummy.scale.set(height * 0.58, height, 1);
    const tint = new T.Color().setHSL(
      0.24 + rand() * 0.16,
      0.32,
      0.57 + rand() * 0.4,
    );
    for (let j = 0; j < 2; j++) {
      dummy.rotation.y = angle + (j * Math.PI) / 2;
      dummy.updateMatrix();
      tree.setColorAt(n, tint);
      tree.setMatrixAt(n++, dummy.matrix);
    }
  }
  tree.count = n;
  tree.castShadow = tree.receiveShadow = true;
  stones.count = boughs.count = n / 2;
  stones.receiveShadow = boughs.receiveShadow = true;
  scene.add(tree, stones, boughs);
}
const palette = [
  [/Snow/, 0xa0b5b8],
  [/Waterfall/, 0xbceadd],
  [/Water_/, 0x146e65],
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
function atmosphere(scene, noise) {
  const canvas = document.createElement("canvas");
  canvas.width = 1536;
  canvas.height = 768;
  const ctx = canvas.getContext("2d"),
    pixels = ctx.createImageData(1536, 768);
  for (let y = 0; y < 768; y++)
    for (let x = 0; x < 1536; x++) {
      const altitude = (384 - y) / 384;
      let cloud = 0;
      for (let scale = 1; scale <= 32; scale *= 2)
        cloud +=
          (noise((x * scale) / 96, (y * scale) / 22) - 0.5) / scale ** 0.65;
      const haze = Math.exp(-Math.abs(altitude) * 5);
      const glow = Math.exp(-(((x - 480) / 115) ** 2 + ((y - 357) / 58) ** 2));
      const light =
        cloud * (0.4 + haze * 0.5) +
        haze * 0.52 +
        glow * 0.65 +
        (y > 400 ? 0.16 : 0);
      const k = (y * 1536 + x) * 4;
      pixels.data[k] = 25 + light * 170 + glow * 55;
      pixels.data[k + 1] = 60 + light * 180;
      pixels.data[k + 2] = 62 + light * 146;
      pixels.data[k + 3] = 255;
    }
  ctx.putImageData(pixels, 0, 0);
  const sky = new T.CanvasTexture(canvas);
  sky.colorSpace = T.SRGBColorSpace;
  sky.mapping = T.EquirectangularReflectionMapping;
  scene.background = sky;
  scene.environment = sky;
  scene.environmentIntensity = 0.42;
}

function dress(scene, model, venues) {
  let seed = 2027;
  const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const roots = new Map(),
    sample = field(rand);
  atmosphere(scene, sample);
  const noise = new Uint8Array(256 * 256 * 4);
  for (let i = 0; i < noise.length; i += 4) {
    const x = (i / 4) % 256,
      y = Math.floor(i / 1024);
    const v =
      40 +
      rand() * 68 +
      sample(x / 32, y / 32) * 84 +
      sample(x / 8, y / 8) * 70 +
      sample(x / 2, y / 2) * 46;
    noise.set([v, v, v, 255], i);
  }
  const map = new T.DataTexture(noise, 256, 256);
  map.wrapS = map.wrapT = T.RepeatWrapping;
  map.magFilter = T.LinearFilter;
  map.minFilter = T.LinearMipmapLinearFilter;
  map.generateMipmaps = true;
  map.needsUpdate = true;
  model.updateMatrixWorld();
  model.traverse((m) => {
    if (/^(Arch_|Sat_|Celestial_Summit_Beacon)/.test(m.name)) m.visible = false;
    if (!m.isMesh) return;
    const name = m.material.name;
    if (name === "M_Grass_Plateau") {
      const pos = m.geometry.attributes.position;
      for (let i = 0; i < pos.count; i++) {
        const v = new T.Vector3()
          .fromBufferAttribute(pos, i)
          .applyMatrix4(m.matrixWorld);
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
    if (rough) {
      m.material.bumpMap = map;
      m.material.bumpScale = 0.68;
      m.material.specular.setHex(0x080908);
      const p = m.geometry.attributes.position,
        uv = [];
      for (let i = 0; i < p.count; i++)
        uv.push(
          (p.getX(i) + p.getY(i) * 0.45) / 58,
          (p.getZ(i) + p.getY(i) * 0.62) / 58,
        );
      m.geometry.setAttribute("uv", new T.Float32BufferAttribute(uv, 2));
      m.material.map = map;
    }
    m.receiveShadow = m.castShadow = true;
  });
  scene.add(model);
  kingdom(scene, sample, rand, roots, map);
  forest(scene, roots, rand);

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
    if (/Iron|Brass|Slate/.test(mat.name)) {
      const point = new T.Vector3(),
        p = m.geometry.attributes.position,
        uv = [];
      for (let i = 0; i < p.count; i++) {
        point.fromBufferAttribute(p, i).applyMatrix4(m.matrixWorld);
        uv.push(
          (point.x + 0.57 * point.z) / 12,
          (point.y + 0.33 * point.z) / 12,
        );
      }
      m.geometry.setAttribute("uv", new T.Float32BufferAttribute(uv, 2));
      mat.map = mat.bumpMap = map;
      mat.bumpScale = 0.14;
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
    new T.MeshLambertMaterial({ color: 0x4d5046 }),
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
}
export async function createWorld(canvas) {
  const draco = new DRACOLoader()
    .setDecoderPath("/gate/draco/")
    .setDecoderConfig({ type: "js" })
    .setWorkerLimit(3);
  const loader = new GLTFLoader().setDRACOLoader(draco);
  const [{ scene: model }, { scene: venues }, map] = await Promise.all([
    loader.loadAsync("/gate/island.glb"),
    loader.loadAsync("/gate/venues.glb"),
    new T.TextureLoader().loadAsync("/gate/planet.png"),
  ]).finally(() => draco.dispose());

  const renderer = new T.WebGLRenderer({
    canvas,
    antialias: devicePixelRatio < 1.5,
    powerPreference: "high-performance",
  });
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.autoUpdate = false;
  renderer.shadowMap.needsUpdate = true;
  const camera = new T.PerspectiveCamera(52, 1, 0.8, 6000),
    scene = new T.Scene();
  scene.background = new T.Color(0xa9cebb);
  scene.fog = new T.FogExp2(0x93bdaa, 0.00175);
  const sun = new T.DirectionalLight(0xffe2ab, 4.1);
  sun.position.set(-420, 540, -235);
  Object.assign(sun.shadow.camera, {
    left: -650,
    right: 650,
    top: 650,
    bottom: -650,
    far: 1650,
  });
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.normalBias = 0.55;
  sun.castShadow = true;
  scene.add(sun, new T.HemisphereLight(0xd5fff8, 0x5e7764, 1.62));
  const fill = new T.DirectionalLight(0x83dbed, 0.72);
  fill.position.set(350, 140, 490);
  scene.add(fill);
  dress(scene, model, venues);
  const descend = createOrbit(scene, map, canvas.parentElement, planetNoise());
  const ray = new T.Raycaster();
  let firstLandFrame = true;
  let w = 0,
    h = 0;
  return {
    pick(x, y) {
      ray.setFromCamera({ x: (x * 2) / w - 1, y: 1 - (y * 2) / h }, camera);
      let node = ray.intersectObject(venues, true)[0]?.object;
      while (node && !node.userData.stop) node = node.parent;
      return node?.userData.stop;
    },
    draw(progress, yaw = 0, zoom = 0) {
      if (w !== innerWidth || h !== innerHeight) {
        w = innerWidth;
        h = innerHeight;
        renderer.setPixelRatio(
          Math.min(devicePixelRatio, 1.5, Math.sqrt(1250000 / (w * h))),
        );
        renderer.setSize(w, h, false);
        camera.aspect = w / h;
        camera.fov = w < h ? 68 : 52;
        camera.updateProjectionMatrix();
      }

      const flight = progress + 1;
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
        0.000245 * T.MathUtils.smoothstep(flight, 0.43, 0.72) +
        0.00024 * T.MathUtils.smoothstep(local, 0, 1) +
        0.00081 * T.MathUtils.smoothstep(local, 1, 2.2);
      if (firstLandFrame) {
        renderer.shadowMap.needsUpdate = true;
        firstLandFrame = false;
      }
      renderer.render(scene, camera);
    },
    dispose() {
      scene.traverse((m) => {
        if (m.isMesh || m.isPoints) {
          m.geometry.dispose();
          m.material.map?.dispose();
          m.material.dispose();
          m.dispose?.();
        }
      });

      scene.background.dispose();
      sun.shadow.dispose();
      renderer.dispose();
    },
  };
}
