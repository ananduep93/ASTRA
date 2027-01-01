import flightPath from "./descent.json";
import * as T from "three";
import { makeRift } from "./Rift";

const up = new T.Vector3(0, 1, 0);
const radius = 7600;
const center = new T.Vector3(0, -radius, 0);
const smooth = T.MathUtils.smoothstep;
const inclination = 0.54;
const trace = new T.Vector3();
const north = new T.Vector3(0, Math.cos(inclination), -Math.sin(inclination));
const normal = new T.Vector3(0, Math.sin(inclination), Math.cos(inclination));

// The festival valley occupies the north pole. The outer terrain curves
// into the surrounding crust, in the same units as the Blender meshes.
export function makePlanet(map, noise, relief, segments = 384) {
  const terrain = new T.SphereGeometry(radius, segments, segments * 0.625);
  const p = terrain.attributes.position,
    uv = terrain.attributes.uv;
  const colors = new Float32Array(p.count * 3);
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
    if (relief?.length === 385 * 241) {
      // Preserve the same relief field on the lighter sphere.
      const row = Math.round((Math.floor(i / (segments + 1)) * 384) / segments);
      const col = Math.round(((i % (segments + 1)) * 384) / segments);
      level = level * 0.25 + relief[row * 385 + col] * 1.02;
    }
    const height = (level - 118) * smooth(distance, 1750, 3000) - 80;
    const depth = n.dot(normal);
    const magnify = 3.14 / (3.296 - depth);
    const u = 0.494 + n.x * magnify * 0.407;
    const v = 0.518 + n.dot(north) * magnify * 0.46;
    uv.setXY(i, u, Math.max(0.105, v));
    const rock =
      (0.53 + level * 0.0028) * (0.23 + 0.77 * smooth(distance, 2000, 4800));
    colors[3 * i] = colors[3 * i + 1] = colors[3 * i + 2] = rock;
    n.multiplyScalar(radius + height).add(center);
    p.setXYZ(i, n.x, n.y, n.z);
  }
  terrain.setAttribute("color", new T.BufferAttribute(colors, 3));
  terrain.computeVertexNormals();
  map.colorSpace = T.SRGBColorSpace;
  const planet = new T.Mesh(
    terrain,
    new T.MeshPhongMaterial({
      map,
      vertexColors: true,
      fog: false,
      shininess: 16,
      bumpMap: map,
      bumpScale: 0.12,
      specular: 0x183433,
    }),
  );
  terrain.translate(0, radius, 0);
  planet.position.copy(center);
  return planet;
}
// One inexpensive noise field shared by two curved cloud decks. The camera
// passes through their altitude; there is no fullscreen white transition.
function weather(scene, noise, compact) {
  const size = compact ? 128 : 256,
    data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      let density = 0;
      for (let i = 1; i <= 16; i *= 2)
        density += noise((x * 9 * i) / size, (y * 13 * i) / size) / i;
      const edge =
        1 - smooth(Math.hypot(x / size - 0.5, y / size - 0.5), 0.32, 0.5);
      const a = 4 * (y * size + x);
      data[a] = 192 + Math.min(63, 34 * density);
      data[a + 1] = 210 + Math.min(45, 24 * density);
      data[a + 2] = 215 + Math.min(40, 23 * density);
      data[a + 3] = 255 * edge * smooth(density, 0.74, 1.36);
    }
  const texture = new T.DataTexture(data, size, size);
  texture.magFilter = T.LinearFilter;
  texture.minFilter = T.LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.needsUpdate = true;
  const layers = [
    [10500, 1960, 0.57],
    [6900, 1380, 0.6],
    [4600, 790, 0.5],
  ]
    .filter((_, i) => !compact || i !== 1)
    .map(([width, y, opacity], i) => {
      const g = new T.PlaneGeometry(
        width,
        width,
        compact ? 20 : 36,
        compact ? 20 : 36,
      ).rotateX(-Math.PI / 2);
      const p = g.attributes.position;
      for (let j = 0; j < p.count; j++) {
        const x = p.getX(j),
          z = p.getZ(j);
        p.setY(
          j,
          y - (x * x + z * z) / (2 * radius) + noise(x / 330, z / 330) * 190,
        );
      }
      const m = new T.Mesh(
        g,
        new T.MeshBasicMaterial({
          map: texture,
          transparent: true,
          depthWrite: false,
          fog: false,
          toneMapped: false,
        }),
      );
      m.rotation.y = i * 1.59 + 0.42;
      scene.add(m);
      return { m, opacity, y };
    });
  // Feathered local wisps frame the shot at successive depths. The lens
  // travels between these planes, leaving a clear line of sight to the valley.
  const wisps = Array.from({ length: compact ? 4 : 12 }, (_, i) => {
    const f = (i + 0.5) / (compact ? 4 : 12);
    const sample = flightPath[Math.round(55 + f * 30)];
    const width = 1500 - 850 * f;
    const mesh = new T.Mesh(
      new T.PlaneGeometry(width, width * 0.64),
      new T.MeshBasicMaterial({
        map: texture,
        transparent: true,
        depthWrite: false,
        fog: false,
        toneMapped: false,
      }),
    );
    mesh.position.set(
      sample[0] + (i % 2 ? 1 : -1) * width * 0.35,
      sample[1] - 160,
      sample[2] - 260,
    );
    scene.add(mesh);
    return mesh;
  });
  return (flight, eye) => {
    for (const mesh of wisps) {
      const d = eye.distanceTo(mesh.position);
      mesh.material.opacity =
        0.52 *
        smooth(flight, 0.55, 0.68) *
        (1 - smooth(flight, 0.8, 0.94)) *
        smooth(d, 100, 420) *
        (1 - smooth(d, 1200, 2550));
      mesh.visible = mesh.material.opacity > 0.01;
      if (mesh.visible) mesh.lookAt(eye);
    }
    for (const { m, opacity, y } of layers) {
      m.material.opacity =
        opacity *
        smooth(flight, 0.505, 0.615) *
        (1 - smooth(flight, 0.79, 0.9)) *
        smooth(eye.y, y + 50, y + 370);
      m.visible = m.material.opacity > 0.005;
    }
  };
}
export function createOrbit(
  scene,
  map,
  viewport,
  noise,
  relief,
  profile,
  region,
  aerial,
) {
  const planet = makePlanet(
    map,
    noise,
    relief,
    profile.compact ? 100 : profile.mobile ? 192 : 288,
  );
  const clouds = weather(scene, noise, profile.compact);
  // A single projected map from orbit down to the basin. Both levels
  // follow the globe's actual geometry rather than the camera viewport.
  region.colorSpace = T.SRGBColorSpace;
  const descent = { value: 0 };
  planet.material.transparent = true;
  planet.renderOrder = -5;
  planet.material.onBeforeCompile = (shader) => {
    shader.uniforms.region = { value: region };
    shader.uniforms.aerial = { value: aerial };
    shader.uniforms.descent = descent;
    shader.vertexShader =
      "varying vec3 groundPos;\n" +
      shader.vertexShader.replace(
        "#include <begin_vertex>",
        `
      #include <begin_vertex>
      groundPos=position;
    `,
      );
    shader.fragmentShader =
      "varying vec3 groundPos; uniform sampler2D region; uniform sampler2D aerial; uniform float descent;\n" +
      shader.fragmentShader.replace(
        "#include <opaque_fragment>",
        `
      float d=length(groundPos.xz);
      vec2 coord=vec2(groundPos.x,-groundPos.z);
      float mask=smoothstep(0.,3500.,groundPos.y)*(1.-smoothstep(4200.,6100.,d));
      vec3 country=texture2D(region,.5+coord/12288.).rgb;
      vec3 city=texture2D(aerial,.5+coord/3600.).rgb;
      vec3 tile=mix(country,city,1.-smoothstep(880.,1720.,d));
      outgoingLight=mix(outgoingLight,tile*1.12,mask*smoothstep(.08,.4,descent));
      float detail=1.-smoothstep(1200.,1850.,d);
      diffuseColor.a*=1.-smoothstep(.555,.686,descent)*detail;
      diffuseColor.a*=1.-smoothstep(.665,.77,descent);
      #include <opaque_fragment>
    `,
      );
  };
  scene.add(planet);
  // Optical depth peaks along the sunlit limb. Use the camera-space
  // surface normal so the highlight follows the curvature during entry.
  const glow = new T.Mesh(
    new T.SphereGeometry(
      radius * 1.018,
      profile.compact ? 64 : 108,
      profile.compact ? 40 : 68,
    ),
    new T.ShaderMaterial({
      uniforms: { power: { value: 1 } },
      transparent: true,
      depthWrite: false,
      blending: T.AdditiveBlending,
      vertexShader: `varying vec3 axis;
    varying vec3 sight;
    void main(){
      vec4 view=modelViewMatrix*vec4(position,1.);
      axis=normalMatrix*normal;
      sight=-view.xyz;
      gl_Position=projectionMatrix*view;
    }`,
      fragmentShader: `varying vec3 axis;
    varying vec3 sight;
    uniform float power;
    void main(){
      vec3 n=normalize(axis);
      float light=smoothstep(-.42,.85,dot(n,normalize(vec3(-.8,.95,.16))));
      float horizon=1.-max(dot(n,normalize(sight)),0.);
      float strength=(pow(horizon,4.)*.32+pow(horizon,14.)*.62)*light;
      gl_FragColor=vec4(.16,.94,1.,strength*power);
    }`,
    }),
  );
  glow.position.copy(center);
  scene.add(glow);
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
  const aim = new T.Vector3(),
    landing = new T.Vector3(),
    orientation = new T.Quaternion();
  const telemetry = viewport.querySelector(".flightCoords");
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
    if (flight < 1) {
      // Scrub the Blender shot in either direction, with an aspect-correct
      // start and a tangent-preserving handoff to the existing venue spline.
      const frame = Math.max(0, flight) * (flightPath.length - 1);
      const i = Math.floor(frame),
        a = flightPath[i],
        b = flightPath[i + 1];
      const coord = (k) => T.MathUtils.lerp(a[k], b[k], frame - i);
      const adapt =
        (initial - radius * (Math.hypot(1, 3.14) - 1)) *
        (1 - smooth(flight, 0, 0.52));
      landing.copy(camera.position);
      orientation.copy(camera.quaternion);
      camera.position.set(
        coord(0),
        coord(1) + Math.sin(inclination) * adapt,
        coord(2) + Math.cos(inclination) * adapt,
      );
      camera.position.applyAxisAngle(up, turn * 0.56 * (1 - ease));
      camera.lookAt(aim.set(coord(3), coord(4), coord(5)));
      camera.rotateZ(0.032 * Math.sin(Math.PI * 2 * flight));
      if (flight > 0.88) {
        const settle = smooth(flight, 0.88, 1);
        camera.position.lerp(landing, settle);
        camera.quaternion.slerp(orientation, settle);
      }
    }
    if (telemetry) {
      const fade =
        smooth(flight, 0.12, 0.25) * (1 - smooth(flight, 0.79, 0.94));
      telemetry.style.opacity = String(fade);
      if (fade > 0) {
        const { x, y, z } = camera.position;
        const latitude =
          (Math.atan2(y + radius, Math.hypot(x, z)) * 180) / Math.PI;
        const longitude = (Math.atan2(x, z) * 180) / Math.PI;
        const reading =
          latitude.toFixed(2) +
          "° N   /   " +
          Math.abs(longitude).toFixed(2) +
          "° " +
          (longitude < 0 ? "W" : "E");
        if (telemetry.textContent !== reading) telemetry.textContent = reading;
      }
    }
    descent.value = flight;
    planet.material.depthTest = flight < 0.52;
    planet.material.depthWrite = flight < 0.52;
    clouds(flight, camera.position);
    glow.material.uniforms.power.value = 1 - smooth(t, 0.35, 0.79);
    glow.visible = t < 0.79;
    planet.visible = flight < 0.77;
    riftGroup.visible = t < 0.85;
    if (riftGroup.visible) rift.update(t);
    // Preserve depth resolution for thin brass trim during the aerial approach.
    camera.near = T.MathUtils.lerp(22, 2, smooth(flight, 0.84, 1.55));
    camera.far = flight < 0.95 ? radius * 10 + initial : 6000;
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
    scene.backgroundIntensity = smooth(flight, 0.56, 0.79);
    const alpha = 1 - smooth(t, 0.13, 0.37);
    if (!alpha && panel.style.visibility === "hidden") return;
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
