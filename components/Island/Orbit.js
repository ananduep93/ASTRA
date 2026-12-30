import * as T from "three";
import { makeRift } from "./Rift";

const radius = 7600;
const center = new T.Vector3(0, -radius, 0);
const smooth = T.MathUtils.smoothstep;
const inclination = 0.54;
const trace = new T.Vector3();
const north = new T.Vector3(0, Math.cos(inclination), -Math.sin(inclination));
const normal = new T.Vector3(0, Math.sin(inclination), Math.cos(inclination));

// The festival valley occupies the north pole. The outer terrain curves
// into the surrounding crust, in the same units as the Blender meshes.
export function makePlanet(map, noise, segments = 384) {
  const terrain = new T.SphereGeometry(radius, segments, segments * 0.625);
  const p = terrain.attributes.position,
    uv = terrain.attributes.uv;
  const colors = [];
  for (let i = 0; i < p.count; i++) {
    const n = trace.fromBufferAttribute(p, i).normalize();
    const distance = Math.acos(Math.min(1, n.y)) * radius;
    let level = 0;
    for (let scale = 3; scale <= 192; scale *= 2) {
      const sample = noise(
        (n.x + 0.57 * n.z) * scale,
        (n.y - 0.82 * n.z) * scale,
      );
      level += ((1 - Math.abs(sample * 2 - 1)) ** 3 * 480) / scale;
    }
    const height = (level - 56) * smooth(distance, 1750, 3000) - 80;
    const depth = n.dot(normal);
    const magnify = 3 / Math.max(2.93 - depth, 1.93);
    const u = 0.5 + n.x * magnify * 0.382;
    const v = 0.493 + n.dot(north) * magnify * 0.444;
    uv.setXY(i, u, Math.max(0.096, v));
    const rock =
      (0.6 + level * 0.003) * (0.23 + 0.77 * smooth(distance, 2000, 4800));
    colors.push(rock, rock, rock);
    n.multiplyScalar(radius + height).add(center);
    p.setXYZ(i, n.x, n.y, n.z);
  }
  terrain.setAttribute("color", new T.Float32BufferAttribute(colors, 3));
  terrain.computeVertexNormals();
  map.colorSpace = T.SRGBColorSpace;
  const planet = new T.Mesh(
    terrain,
    new T.MeshPhongMaterial({
      map,
      vertexColors: true,
      fog: false,
      shininess: 13,
      specular: 0x183433,
    }),
  );
  terrain.translate(0, radius, 0);
  planet.position.copy(center);
  return planet;
}
export function createOrbit(scene, map, viewport, noise) {
  const planet = makePlanet(map, noise);
  scene.add(planet);
  const riftGroup = new T.Group();
  riftGroup.position.copy(center);
  riftGroup.scale.setScalar(radius);
  riftGroup.rotation.x = -inclination;
  const rift = makeRift(riftGroup);
  // The main world's sun lights the fragments too.
  for (const obj of [...riftGroup.children])
    if (obj.isLight) riftGroup.remove(obj);
  scene.add(riftGroup);
  const nodes = [
    [-0.46, 0.32],
    [0.25, 0.04],
    [-0.25, -0.36],
  ].map(([x, y]) =>
    normal
      .clone()
      .multiplyScalar(Math.sqrt(1 - x * x - y * y))
      .addScaledVector(north, y)
      .add(new T.Vector3(x, 0, 0))
      .multiplyScalar(radius + 100)
      .add(center),
  );
  const signals = viewport.querySelectorAll("[data-node]");
  const panel = viewport.querySelector(".incursion");
  return function descend(camera, flight, turn) {
    const t = Math.min(1, flight / 0.66);
    const ease = t * t * (3 - 2 * t);
    const initial =
      radius *
      (Math.hypot(
        1,
        (camera.aspect < 0.85 ? 2.56 : 3.14) / Math.min(1, camera.aspect),
      ) -
        1);
    const altitude = initial * Math.pow(2450 / initial, ease);
    const angle = (Math.PI / 2 - inclination) * (1 - ease) + 0.018 * ease;
    const yaw = 0.24 * Math.sin(Math.PI * ease) + turn * 0.32 * (1 - ease);
    if (flight < 0.66) {
      camera.position
        .setFromSphericalCoords(radius + altitude, angle, yaw)
        .add(center);
      camera.lookAt(0, T.MathUtils.lerp(-radius, 100, ease), -50 * ease);
    }
    planet.visible = flight < 1.2;
    riftGroup.visible = t < 0.85;
    if (riftGroup.visible) rift.update(t);
    camera.near = T.MathUtils.lerp(22, 0.8, smooth(t, 0.2, 0.9));
    camera.far = radius * 10 + initial;
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
    scene.backgroundIntensity = smooth(t, 0.59, 1);
    const alpha = 1 - smooth(t, 0.13, 0.37);
    panel.style.visibility = alpha > 0.05 ? "visible" : "hidden";
    viewport.style.setProperty("--display", alpha);
    if (alpha > 0.05)
      signals.forEach((button, i) => {
        const v = trace.copy(nodes[i]).project(camera);
        button.style.left =
          Math.min(
            innerWidth - button.offsetWidth + 8,
            Math.max(14, ((v.x + 1) * innerWidth) / 2),
          ) + "px";
        button.style.top = ((1 - v.y) * innerHeight) / 2 + "px";
      });
  };
}

// Tileable value noise for cloud layers and moss.
export function field(rand) {
  const values = Float32Array.from({ length: 65536 }, rand);
  function at(x, y) {
    return values[(x & 255) + ((y & 255) << 8)];
  }
  return (x, y) => {
    const i = Math.floor(x),
      j = Math.floor(y),
      t = x - i,
      u = y - j;
    return T.MathUtils.lerp(
      T.MathUtils.lerp(at(i, j), at(i + 1, j), t),
      T.MathUtils.lerp(at(i, j + 1), at(i + 1, j + 1), t),
      u,
    );
  };
}
export function planetNoise() {
  let seed = 3047;
  return field(() => (seed = (seed * 16807) % 2147483647) / 2147483647);
}
