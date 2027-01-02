import * as T from "three";

// One continuous camera axis, through the outer arch at z=0 and the
// sanctuary threshold at -62. Batch masonry by finish, not by tower.
export function buildCitadel(canvas) {
  const mobile = innerWidth < 800 || matchMedia("(pointer:coarse)").matches;
  const compact =
    navigator.hardwareConcurrency <= 4 || navigator.deviceMemory <= 4;
  const pixelBudget = compact ? 250000 : mobile ? 430000 : 1800000;
  const renderer = new T.WebGLRenderer({
    canvas,
    alpha: true,
    antialias: true,
  });
  const scene = new T.Scene();
  const camera = new T.PerspectiveCamera(58, 1, 1, 240);
  scene.fog = new T.FogExp2(0x1a4b3c, 0.007);
  const manager = new T.LoadingManager();
  const ready = new Promise((resolve) => {
    manager.onLoad = resolve;
  });
  const loader = new T.TextureLoader(manager);
  const sanctuary = canvas.parentElement.querySelector(".sanctuaryView");
  const textures = [];
  function surface(name, color) {
    const map = loader.load("/gate/" + name + "_diff.webp", () => {
      if (!dead) paint(progress, true);
    });
    map.wrapS = map.wrapT = T.RepeatWrapping;
    map.colorSpace = T.SRGBColorSpace;
    map.anisotropy = compact ? 1 : 4;
    textures.push(map);
    return new T.MeshLambertMaterial({ map, color });
  }
  const stone = surface("castle_brick_01", 0x839f92);
  const roof = surface("roof_slates_02", 0x385c56);
  const paving = surface("mossy_cobblestone", 0xa1b7a9);
  const brass = new T.MeshPhongMaterial({
    color: 0x987244,
    specular: 0x927748,
    shininess: 10,
  });
  // Broad highlights keep the narrow arch and overhead fittings from
  // flashing as they cross pixel boundaries on non-MSAA phones.
  const satin = new T.MeshPhongMaterial({
    color: 0xa47e4e,
    specular: 0x514631,
    shininess: 6,
  });
  const dark = new T.MeshLambertMaterial({ color: 0x101b19 });
  const light = new T.MeshBasicMaterial({ color: 0xffd276 });
  const glass = new T.MeshBasicMaterial({ color: 0x93edab });
  const exterior = new Map();
  let batches = exterior;
  const shapes = new Set();
  const block = new T.BoxGeometry(),
    drum = new T.CylinderGeometry(1, 1, 1, compact ? 8 : 10);
  const cone = new T.ConeGeometry(1, 1, 10);
  // Keep courses at the same world scale on a turret and on the tall keep.
  paving.defines = { AISLE: 1 };
  paving.transparent = true;
  for (const mat of [stone, roof, paving]) {
    mat.onBeforeCompile = (shader) => {
      shader.fragmentShader =
        "varying vec3 masonry;\n" +
        shader.fragmentShader.replace(
          "#include <map_fragment>",
          `
        #include <map_fragment>
        float threshold = smoothstep(48.,68.,-masonry.z);
        float warm = exp(-.24*abs(abs(masonry.x)-6.)) * (.55+.45*cos((masonry.z+6.)*.524));
        diffuseColor.rgb *= mix(vec3(.94,1.,.99),vec3(1.54,1.07,.65),threshold);
        diffuseColor.rgb += diffuseColor.rgb * warm * vec3(.93,.41,.09);
        #ifdef AISLE
          diffuseColor.a *= 1.-smoothstep(62.2,68.,-masonry.z);
          float trim = 1.-smoothstep(.035,.095+fwidth(masonry.x),abs(abs(masonry.x)-3.2));
          diffuseColor.rgb += vec3(.19,.123,.038)*trim*threshold;
        #endif
        `,
        );
      shader.vertexShader =
        "varying vec3 masonry;\n" +
        shader.vertexShader.replace(
          "#include <uv_vertex>",
          `
        #include <uv_vertex>
        vec3 stonePos=(instanceMatrix*vec4(position,1.)).xyz;
        vec3 face=abs(mat3(instanceMatrix)*normal);
        masonry = stonePos;
        vec2 planar = face.y > max(face.x,face.z) ? stonePos.xz :
          vec2(face.x > face.z ? stonePos.z : stonePos.x,stonePos.y);
        vMapUv = planar * .21;
      `,
        );
    };
  }
  const matrix = new T.Object3D(),
    tint = new T.Color();
  function place(shape, mat, x, y, z, w, h, d, angle = 0, turn = 0, shade = 1) {
    shapes.add(shape);
    if (!batches.has(shape)) batches.set(shape, new Map());
    const batch = batches.get(shape);
    if (!batch.has(mat)) batch.set(mat, []);
    matrix.position.set(x, y, z);
    matrix.rotation.set(0, turn, angle);
    matrix.scale.set(w, h, d);
    matrix.updateMatrix();
    batch.get(mat).push([matrix.matrix.clone(), shade]);
  }
  const box = (...args) => place(block, ...args);
  function pillar(mat, x, y, z, r, h) {
    place(drum, mat, x, y + h / 2, z, r, h, r);
  }
  function spire(x, y, z, r, h) {
    place(cone, roof, x, y + h / 2, z, r, h, r);
    pillar(brass, x, y + h * 0.87, z, 0.056 * r, h * 0.23);
    pillar(brass, x, y, z, r * 1.02, 0.15);
    for (let j = 1; j <= 3; j++)
      pillar(brass, x, y + j * h * 0.2, z, r * (1.016 - j * 0.2), 0.09);
  }
  function tower(x, z, r, h, tip) {
    const foot = x === 0 ? 26 : -18;
    pillar(stone, x, foot, z, r, h - foot);
    for (const level of [h * 0.32, h * 0.65, h - 1.5, h - 0.45]) {
      pillar(stone, x, level, z, r * 1.09, 0.55);
      pillar(brass, x, level + 0.54, z, r * 1.1, 0.105);
    }
    spire(x, h, z, r * 1.15, tip);
    for (let i = 0; i < 10; i++) {
      const a = (i * Math.PI) / 5,
        u = Math.sin(a),
        v = Math.cos(a);
      pillar(stone, x + u * r, foot, z + v * r, 0.108 * r, h + 1 - foot);
      if (i % 2 === 0) spire(x + u * r, h + 1, z + v * r, r * 0.18, tip * 0.38);
      if (v < -0.45) continue;
      const b = a + Math.PI / 10;
      for (let k = 0; k < 3; k++) {
        const y = h * (0.22 + k * 0.26),
          height = Math.min(5, h * 0.14);
        if (y < foot) continue;
        const wx = x + Math.sin(b) * r * 0.98,
          wz = z + Math.cos(b) * r * 0.98;
        box(dark, wx, y, wz, r * 0.34, height + 0.45, 0.12, 0, b);
        for (const s of [-1, 1]) {
          const dx = Math.cos(b) * r * 0.072 * s,
            dz = -Math.sin(b) * r * 0.072 * s;
          box(
            light,
            wx + dx + Math.sin(b) * 0.07,
            y,
            wz + dz + Math.cos(b) * 0.07,
            r * 0.085,
            height,
            0.16,
            0,
            b,
            0.16 + 0.65 * Math.cos(x + k * 7 + i) ** 4,
          );
        }
      }
    }
  }

  // Stepped skyline: a high keep, paired gatehouses and lower curtain walls.
  for (const s of [-1, 1]) {
    box(stone, s * 31, 2, 1.2, 48, 34, 2);
    box(stone, s * 34, 17, -19, 22, 26, 15);
    for (let j = 0; j < 5; j++) {
      const x = s * (11 + j * 10);
      tower(
        x,
        6 - (j % 2) * 2,
        j === 0 ? 5.6 : 3.6,
        29 - j * 3 + (j % 2) * 4,
        18 - j * 2,
      );
      tower(s * (28 + j * 7), -24, 4.1, 39 - j * 4.5, 18 - j * 2);
    }
    tower(s * 16, 0, 3.6, 42, 19);
    for (let i = 0; i < 7; i++) {
      const x = s * (9 + i * 6);
      box(stone, x, 8, -0.3, 1, 26, 2);
      spire(x, 21, -0.3, 1.1, 8);
    }
  }
  tower(0, -66, 6, 64, 40);

  const interior = new Map();
  batches = interior;
  // Pointed arch with an actual opening. Cut the intrados into a single
  // extruded profile and trace it with two recessed metal mouldings.
  const outline = new T.Shape();
  outline.moveTo(-8, 0);
  outline.lineTo(-5, 0);
  outline.lineTo(-5, 7);
  outline.quadraticCurveTo(-5, 10, 0, 13);
  outline.quadraticCurveTo(5, 10, 5, 7);
  outline.lineTo(5, 0);
  outline.lineTo(8, 0);
  outline.lineTo(8, 17);
  outline.lineTo(-8, 17);
  outline.closePath();
  const arch = new T.ExtrudeGeometry(outline, {
    depth: 1,
    bevelEnabled: false,
    curveSegments: 14,
  });
  const uv = arch.attributes.uv;
  for (let i = 0; i < uv.count; i++)
    uv.setXY(i, uv.getX(i) * 0.18, uv.getY(i) * 0.18);
  function vault(z) {
    place(arch, stone, 0, 0, z, 1, 1, 1);
    for (const s of [-1, 1]) {
      pillar(stone, s * 5.16, 0, z + 1, 0.47, 7.6);
      for (const y of [0.15, 0.58, 6.6, 7])
        pillar(satin, s * 5.16, y, z + 1, 0.56, 0.14);
    }
    for (const [shape, mat] of mouldings)
      place(shape, mat, 0, 0, z + 1.02, 1, 1, 1);
  }
  // Trace each pointed arch as one continuous band. Separate boxes
  // overlapped along the front face at every join and at the crown.
  function band(offset, thickness) {
    const r = 5 + offset,
      h = 13 + offset;
    const path = new T.Shape();
    path.moveTo(-r, 7);
    path.quadraticCurveTo(-r, 10, 0, h);
    path.quadraticCurveTo(r, 10, r, 7);
    path.lineTo(r + thickness, 7);
    path.quadraticCurveTo(r + thickness, 10 + thickness, 0, h + thickness);
    path.quadraticCurveTo(-r - thickness, 10 + thickness, -r - thickness, 7);
    path.closePath();
    return new T.ExtrudeGeometry(path, {
      depth: 0.13,
      bevelEnabled: false,
      curveSegments: 18,
    });
  }
  const mouldings = [
    [band(0, 0.19), satin],
    [band(0.34, 0.17), dark],
  ];
  vault(0);
  box(stone, 0, 23, -5, 16, 12, 10);
  for (let i = -5; i <= 5; i++) {
    const h = 8 - Math.abs(i) * 0.9;
    box(dark, i * 1.14, 18 + h / 2, 0.08, 0.95, h + 0.6, 0.24);
    box(glass, i * 1.14, 18 + h / 2, 0.23, 0.55, h, 0.1, 0, 0, 0.76);
    box(brass, i * 1.14, 18 + h / 2, 0.36, 0.09, h, 0.08);
    spire(i * 1.14, 29, 0, 0.59, 8 - Math.abs(i) * 0.65);
    for (let j = 1; j < 6; j++)
      box(dark, i * 1.14, 18 + (h * j) / 6, 0.46, 0.6, 0.13, 0.08);
  }
  // Three communicating spaces. The side chapels are open to the atrium
  // below their galleries, with thresholds, a dais and a lit apse in each.
  const velvet = new T.MeshLambertMaterial({ color: 0x074133 });
  // Flat gold tracery stays legible when smaller than a pixel.
  const ring = new T.RingGeometry(0.975, 1.025, compact ? 20 : 32);
  const stairTop = 6,
    innerZ = -62;
  const sideArch = arch.clone().rotateY(Math.PI / 2);
  const medallion = new T.TorusGeometry(1, 0.025, 6, 48).rotateX(-Math.PI / 2);
  const rail = new T.BoxGeometry(0.29, 0.24, 15.3).rotateX(Math.atan(6 / 14));
  const floors = new Map();
  function shaft(x, z, base, h, r) {
    pillar(stone, x, base, z, r, h);
    for (const j of [0, 0.45, h - 1.3, h - 0.45]) {
      pillar(stone, x, base + j, z, r * 1.41, 0.43);
      pillar(brass, x, base + j + 0.39, z, r * 1.44, 0.065);
    }
    for (let j = 0; j < 8; j++) {
      const a = (j * Math.PI) / 4;
      pillar(
        stone,
        x + r * Math.sin(a),
        base + 0.9,
        z + r * Math.cos(a),
        r * 0.18,
        h - 2.2,
      );
    }
    pillar(dark, x, base + 0.014, z, r * 1.8, 0.025);
  }
  function rose(x, y, z, r, turn = 0) {
    place(ring, satin, x, y, z, r, r, r, 0, turn);
    place(ring, satin, x, y, z, r * 0.9, r * 0.9, r * 0.9, 0, turn);
    for (let i = 0; i < 8; i++) {
      const a = (Math.PI * i) / 4;
      place(
        ring,
        brass,
        x + Math.cos(turn) * Math.cos(a) * r * 0.56,
        y + Math.sin(a) * r * 0.56,
        z - Math.sin(turn) * Math.cos(a) * r * 0.56,
        r * 0.33,
        r * 0.33,
        r * 0.33,
        0,
        turn,
      );
    }
  }
  function flag(x, y, z) {
    box(velvet, x, y, z, 2.35, 7, 0.09);
    for (const s of [-1, 1]) {
      box(brass, x + s * 1.04, y, z + 0.06, 0.047, 7, 0.05);
      box(brass, x + s * 0.36, y, z + 0.11, 0.115, 2.9, 0.055, s * 0.28);
    }
    box(brass, x, y - 0.27, z + 0.13, 1, 0.12, 0.055);
    rose(x, y, z + 0.07, 1.0);
    box(brass, x, y + 3.5, z, 2.9, 0.15, 0.16);
  }
  // Gold tracery and slender buttresses break up the large exterior walls.
  rose(0, 21.9, 0.54, 3.18);
  for (const s of [-1, 1]) {
    flag(s * 5.7, 14, 0.78);
    for (let i = 0; i < 4; i++) {
      const x = s * (16.6 + 10 * i);
      box(stone, x, 1, 1, 1.6, 29, 4.1);
      spire(x, 15.5, 1, 0.94, 6.4);
      for (let j = 0; j < 3; j++) {
        const y = 4 + j * 4.6;
        box(brass, x, y, 1, 1.85, 0.12, 4.3);
        box(stone, x, y - 0.22, 1, 2, 0.36, 4.4);
      }
      for (let k = -2; k <= 2; k++) {
        box(dark, x + k * 0.95, 16, -0.28, 0.8, 4, 0.6);
        box(light, x + k * 0.95, 16, 0.055, 0.23, 3.2, 0.12, 0, 0, 0.35);
      }
    }
  }
  // Floor and roof of the atrium. The stairs start 24 units past the gate.
  box(paving, 0, -0.55, -12, 44, 1.08, 24);
  box(stone, 0, 25, -31.6, 46, 1, 61.2);
  box(stone, 0, 20, -0.6, 44, 7, 1);
  box(stone, 0, 1, -50, 44, 9.4, 24);
  box(paving, 0, 5.74, -50, 44, 0.5, 24);
  for (let i = 0; i < 20; i++) {
    const z = -24.35 - i * 0.7,
      y = 0.3 * (i + 1);
    box(stone, 0, y / 2, z, 18, y, 0.705);
    box(brass, 0, y - 0.035, z + 0.35, 18, 0.055, 0.05);
    box(velvet, 0, y + 0.01, z, 5.2, 0.03, 0.7);
    box(velvet, 0, y - 0.15, z + 0.377, 5.2, 0.3, 0.025);
    for (const s of [-1, 1])
      box(brass, s * 2.38, y + 0.03, z, 0.063, 0.02, 0.7);
  }
  for (const s of [-1, 1]) {
    box(stone, s * 15, 10, -0.7, 14, 26, 1.2);
    box(stone, s * 22, 12, -31, 1, 25, 62);
    box(stone, s * 15, 14, -62, 14, 22, 1);
    box(stone, s * 15, 3, -31, 14, 6, 14);
    place(rail, brass, s * 8, 4.7, -31, 1, 1, 1);
    for (let i = 0; i <= 10; i++) {
      const z = -24 - i * 1.4;
      pillar(stone, s * 8, 0.6 * i, z, 0.29, 1.65);
      pillar(brass, s * 8, 0.6 * i + 1.62, z, 0.36, 0.14);
    }
    for (const z of [-6, -18, -44, -56]) {
      const base = z < -30 ? stairTop : 0;
      place(sideArch, stone, s * 10 - 0.5, base, z, 0.76, 1, 1);
      box(stone, s * 10, base + 18, z, 1, 4, 12);
      box(stone, s * 16, base + 8, z + 5.95, 11, 16, 0.35);
      box(stone, s * 16, base + 8, z - 5.95, 11, 16, 0.35);
      pillar(stone, s * 17, base, z, 3.8, 0.6);
      pillar(brass, s * 17, base + 0.6, z, 3.65, 0.08);
      pillar(stone, s * 17, base + 0.68, z, 1.2, 1.9);
      place(cone, glass, s * 17, base + 4, z, 0.78, 3.1, 0.78);
      for (let j = -3; j <= 3; j++) {
        const h = 12 - Math.abs(j) * 1.9;
        box(
          j % 2 ? glass : light,
          s * 21.4,
          base + 1 + h / 2,
          z + j * 0.98,
          0.14,
          h,
          0.72,
          0,
          0,
          0.66,
        );
        for (let k = 1; k < 5; k++)
          box(
            dark,
            s * 21.3,
            base + 1 + (k * h) / 5,
            z + j * 0.98,
            0.13,
            0.09,
            0.8,
          );
      }
      shaft(s * 7.6, z + 3.4, base, 24 - base, 0.85);
      flag(s * 7.6, base + 10, z + 4.5);
    }
    for (const z of [-24, -31, -38]) {
      shaft(s * 10, z, z === -24 ? 0 : 6, z === -24 ? 24 : 18, 1.1);
      flag(s * 10, 14, z + 1.4);
    }
    box(stone, s * 15, 17.7, -31, 12, 0.55, 61);
    for (let i = 0; i < 41; i++)
      pillar(brass, s * 9, 18, -1 - i * 1.5, 0.095, 1.3);
    box(brass, s * 9, 19.32, -31, 0.2, 0.2, 61);
  }
  // Filter the entire inlay as one surface. At grazing angles the old thin
  // round wires produced bright subpixel highlights and crossed each other.
  const inlayPlane = new T.PlaneGeometry(12, 24).rotateX(-Math.PI / 2);
  for (const z of [-12, -49]) {
    const upper = z < -30;
    const tile = document.createElement("canvas");
    tile.width = compact ? 512 : 1024;
    tile.height = 2 * tile.width;
    const ink = tile.getContext("2d");
    const density = tile.width / 12;
    ink.scale(density, density);
    ink.translate(6, 12);
    const gold = ink.createLinearGradient(-5, 4, 5, -4);
    for (const [stop, color] of [
      [0, "#c69c58"],
      [0.24, "#ffdc88"],
      [0.47, "#b48747"],
      [0.75, "#e4bd72"],
      [1, "#ac803f"],
    ])
      gold.addColorStop(stop, color);
    ink.strokeStyle = gold;
    ink.lineWidth = 0.07;
    ink.beginPath();
    for (const side of [-1, 1]) {
      for (const x of [3, 3.23, 5.7]) {
        ink.moveTo(side * x, -12);
        ink.lineTo(side * x, 12);
      }
    }
    ink.stroke();
    if (upper) ink.translate(0, 1);
    for (const r of [2, 4.4, 4.8]) {
      ink.beginPath();
      ink.arc(0, 0, r, 0, Math.PI * 2);
      ink.lineWidth = r * 0.032;
      ink.stroke();
    }
    ink.lineWidth = 0.058;
    ink.beginPath();
    for (let j = 0; j < 12; j++) {
      ink.moveTo(0, -4.4);
      ink.lineTo(0, 4.4);
      ink.rotate(Math.PI / 12);
    }
    ink.stroke();
    const map = new T.CanvasTexture(tile);
    map.colorSpace = T.SRGBColorSpace;
    map.anisotropy = compact ? 2 : 4;
    textures.push(map);
    const inlay = new T.MeshLambertMaterial({
      map,
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });
    place(inlayPlane, inlay, 0, upper ? 6 : 0, upper ? -50 : -12, 1, 1, 1);
    pillar(brass, 0, 15, z, 0.06, 10);
    for (const r of [2, 3.7]) {
      place(medallion, satin, 0, 15, z, r, 4, r);
      for (let i = 0; i < 16; i++) {
        const a = (Math.PI * i) / 8;
        pillar(light, r * Math.cos(a), 15, z + r * Math.sin(a), 0.09, 0.62);
      }
    }
  }
  // Coffered stone vault, lit underside and a continuous ridge. The two
  // pitches meet above the chandeliers, closing the view between the ribs.
  const vaultPanels = new T.MeshBasicMaterial({
    color: 0x26453d,
    map: roof.map,
  });
  const oak = new T.MeshBasicMaterial({ color: 0x674f2c });
  for (const s of [-1, 1]) {
    const a = -s * Math.atan(0.4);
    box(vaultPanels, s * 5, 22.55, -31, 10.85, 0.45, 61, a);
    for (let j = 0; j < 5; j++)
      box(oak, s * (j * 2 + 0.55), 23.96 - j * 0.8, -31, 0.055, 0.08, 61);
    for (let j = 0; j < 11; j++) {
      const z = -1 - 6 * j;
      box(stone, s * 5, 22.1, z, 10.85, 0.46, 0.59, a);
      box(oak, s * 5, 21.82, z, 10.85, 0.08, 0.61, a);
      // Cross-braces span the gaps between ribs, never the outer facade.
      if (j > 0)
        box(satin, s * 5.45, 21.88, z + 2.8, 10.5, 0.12, 0.1, a, 0.47 * s);
    }
    // Permanent lantern piers belong to the interior, never to the skyline.
    for (const z of [-5, -16, -39, -51]) {
      const base = z < -30 ? 6 : 0;
      const x = s * 6.3;
      shaft(x, z, base, 20 - base, 0.56);
      for (const v of [-1, 1]) {
        box(dark, x + 0.2 * v, base + 8.5, z + 0.65, 0.38, 6, 0.23);
        box(
          light,
          x + 0.2 * v,
          base + 8.5,
          z + 0.8,
          0.17,
          5.4,
          0.08,
          0,
          0,
          0.68,
        );
      }
      for (let k = 0; k < 4; k++)
        box(brass, x, base + 5.8 + 1.8 * k, z + 0.89, 1, 0.08, 0.12);
      box(brass, x, base + 5.6, z + 0.67, 1.28, 0.16, 0.62);
      box(brass, x, base + 11.4, z + 0.67, 1.28, 0.16, 0.62);
    }
  }
  box(oak, 0, 24, -31, 0.48, 0.45, 62);
  // The inner arch and its doors are on the upper landing.
  batches = floors;
  vault(innerZ);
  box(stone, 0, 17.5, innerZ + 0.5, 16, 1, 1);
  batches = interior;
  // Stone sill extends beyond the last pair of doors into the sanctuary.
  box(paving, 0, 5.73, -65.1, 16, 0.5, 6.25);
  for (const s of [-1, 1]) {
    box(brass, 2.5 * s, 6, -65, 0.085, 0.032, 6);
    box(stone, s * 7.6, 13, -65, 1, 15, 6);
  }
  const hinges = [];
  for (const z of [0, innerZ]) {
    for (const side of [-1, 1]) {
      const leaf = new Map();
      batches = leaf;
      const x = -side * 2.5;
      box(dark, x, 6.55, 0, 5.02, 13.12, 0.39);
      for (let i = 0; i < 9; i++) {
        box(velvet, -side * (0.3 + 0.55 * i), 6.52, 0.21, 0.49, 12.88, 0.1);
      }
      for (const dx of [0.12, 0.4, 4.59, 4.9])
        box(brass, -side * dx, 6.48, 0.27, 0.075, 12.94, 0.1);
      for (const y of [0.43, 1.9, 8.7, 10.2]) {
        box(brass, x, y, 0.3, 4.99, 0.16, 0.14);
        for (let i = 0; i < 8; i++)
          pillar(brass, -side * (0.46 + 0.58 * i), y - 0.12, 0.4, 0.07, 0.24);
      }
      for (const a of [-0.48, 0.48]) {
        box(brass, x + 1.05, 5.3, 0.35, 0.09, 4.52, 0.08, a);
        box(brass, x - 1.05, 5.3, 0.35, 0.09, 4.52, 0.08, a);
      }
      rose(x, 5.3, 0.42, 1.44);
      box(light, -side * 4.83, 5.25, 0.42, 0.044, 6.48, 0.06);
      box(brass, -side * 4.28, 4.9, 0.48, 0.18, 1.68, 0.31);
      const pivot = new T.Group();
      pivot.position.set(side * 5, z === 0 ? 0 : stairTop, z - 0.45);
      hinges.push({ pivot, side, leaf, inner: z !== 0 });
      scene.add(pivot);
    }
  }
  batches = interior;

  for (let i = 0; i <= 17; i++) {
    const z = i * 6;
    // End the bridge exactly at the atrium, without two coincident floors.
    box(paving, 0, -0.56, i ? z : 1.5, 15, 1.1, i ? 6 : 3);
    for (const s of [-1, 1]) {
      for (const w of [2.5, 2.72, 4.2])
        box(brass, s * w, 0.005, i ? z : 1.5, 0.07, 0.024, i ? 6 : 3);
      if (i) box(brass, s * 3.45, 0.005, z, 0.08, 0.026, 1.9, 0, s * 0.83);
      if (i > 0) {
        box(stone, s * 6, -2, z, 1.1, 6, 6);
        box(stone, s * 6, 1, z, 1.4, 0.24, 6);
        for (let j = 0; j < 3; j++)
          box(stone, s * 6, 1.48, z + j * 2 - 2, 1, 0.8, 1.1);
      }
    }
  }
  const glowCanvas = document.createElement("canvas");
  glowCanvas.width = glowCanvas.height = 96;
  const ctx = glowCanvas.getContext("2d");
  const g = ctx.createRadialGradient(48, 48, 0, 48, 48, 48);
  g.addColorStop(0, "#fff6cd");
  g.addColorStop(0.13, "#ffb94c9a");
  g.addColorStop(0.42, "#ff981c36");
  g.addColorStop(1, "#ff981c00");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 96, 96);
  const halo = new T.CanvasTexture(glowCanvas);
  textures.push(halo);
  const glow = new T.MeshBasicMaterial({
    opacity: 0.63,
    map: halo,
    transparent: true,
    blending: T.AdditiveBlending,
    depthWrite: false,
  });
  const plane = new T.PlaneGeometry();
  // Shared flame silhouettes, animated only when the camera renders.
  const draft = { value: 0 };
  const fire = new T.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: T.AdditiveBlending,
    uniforms: { draft },
    vertexShader: `
      varying vec2 st; varying float seed;
      void main(){
        st=uv; seed=instanceMatrix[3].z+instanceMatrix[3].x;
        gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(position,1.);
      }`,
    fragmentShader: `
      varying vec2 st; varying float seed; uniform float draft;
      void main(){
        float h=st.y;
        float x=st.x-.5+h*.11*sin(8.*h+draft+seed);
        float w=.32*(1.-h)*smoothstep(0.,.16,h);
        float edge=abs(x)+.042*sin(h*14.+seed+draft);
        float alpha=(1.-smoothstep(w*.44,w+.07,edge))*smoothstep(0.,.1,h)*(1.-smoothstep(.72,1.,h));
        gl_FragColor=vec4(mix(vec3(1.,.31,.04),vec3(1.,.98,.62),1.-smoothstep(.04,.4,abs(x)+h*.42)),alpha);
      }`,
  });
  const reflection = new T.PlaneGeometry().rotateX(-Math.PI / 2);
  for (const s of [-1, 1]) {
    for (let i = 0; i <= 9; i++) {
      const x = s * (i > 0 ? 5.65 : 4.72),
        z = i > 0 ? i * 10 : 7.5 * i + 1.5;
      pillar(stone, x, 0, z, 0.32, 2.65);
      pillar(brass, x, 2.6, z, 0.53, 0.32);
      place(plane, fire, x, 3.53, z, 0.96, 1.38, 1);
      place(plane, glow, x, 3.35, z + 0.38, 6, 6, 1);
      place(reflection, glow, x * 0.82, 0.04, z + 0.8, 2.1, 1, 6);
    }
  }

  for (const s of [-1, 1]) {
    for (const z of [-6, -18, -42, -53, -60]) {
      const x = s * (z === -60 ? 5.4 : 6.9),
        y = z < -24 ? 6 : 0;
      pillar(stone, x, y, z, 0.45, 2.5);
      pillar(brass, x, y + 2.5, z, 0.67, 0.3);
      place(plane, fire, x, y + 3.54, z, 1.36, 1.68, 1);
      place(plane, glow, x, y + 3.26, z + 0.38, 6, 6, 1);
      place(reflection, glow, x, y + 0.04, z + 1, 2.3, 1, 6);
    }
  }
  const skyline = new T.Group(),
    upperArch = new T.Group();
  upperArch.position.y = stairTop;
  scene.add(upperArch);
  scene.add(skyline);
  const slices = [];
  const groups = [
    [exterior, skyline],
    [interior, scene],
    [floors, upperArch],
    ...hinges.map((h) => [h.leaf, h.pivot]),
  ];
  for (const [group, parent] of groups)
    for (const [shape, materials] of group)
      for (const [mat, items] of materials) {
        const mesh = new T.InstancedMesh(shape, mat, items.length);
        // Sort static batches once by their back edge. Scroll only changes
        // the submitted instance count; the GPU buffers remain untouched.
        if (parent === scene && items.length > 8) {
          shape.computeBoundingBox();
          const bounds = new T.Box3();
          for (const item of items)
            item.push(
              bounds.copy(shape.boundingBox).applyMatrix4(item[0]).min.z,
            );
          items.sort((a, b) => a[2] - b[2]);
          slices.push([mesh, Float32Array.from(items, (item) => item[2])]);
        }
        items.forEach(([m, k], i) => {
          mesh.setMatrixAt(i, m);
          mesh.setColorAt(i, tint.setScalar(k));
        });
        mesh.computeBoundingSphere();
        mesh.updateMatrix();
        mesh.matrixAutoUpdate = false;
        parent.add(mesh);
      }
  const rim = new T.DirectionalLight(0xc1ffd4, 2.35);
  rim.position.set(-11, 14, 3);
  scene.add(rim, new T.HemisphereLight(0xa4ffdb, 0x4a3624, 1.42));
  const lamp = new T.PointLight(0xffc37a, 58, 21);
  scene.add(lamp);
  let dead = false,
    progress = -1,
    width = 0,
    height = 0;
  const smooth = (t, a, b) => T.MathUtils.smoothstep(t, a, b);
  const eye = new T.Vector3();
  const path = new T.CatmullRomCurve3(
    [
      [0, 94],
      [0, 78],
      [0, 53],
      [0, 29],
      [0, 12],
      [0, 1],
      [0, -6],
      [0, -13],
      [0, -21],
      [0, -30],
      [0, -40],
      [0, -48],
      [0, -54],
      [0, -60],
      [0, -64.8],
    ].map(([x, z]) => new T.Vector3(x, 0, z)),
  );
  function paint(p, force = false) {
    if (dead) return;
    const w = canvas.clientWidth,
      h = canvas.clientHeight;
    if (!w || !h || (!force && progress === p && width === w && height === h))
      return;
    if (width !== w || height !== h) {
      width = w;
      height = h;
      renderer.setDrawingBufferSize(
        w,
        h,
        Math.min(devicePixelRatio, 1.5, Math.sqrt(pixelBudget / (w * h))),
      );

      camera.aspect = w / h;
      camera.fov = w < h ? 76 : 58;
      camera.updateProjectionMatrix();
    }
    draft.value = p * 78;
    progress = p;
    // Sample one reversible path. The camera stays on the central aisle.
    const z = path.getPoint(smooth(p, 0.065, 0.858), eye).z;
    const look = smooth(z, 8, 88);
    const climb = smooth(-z, 22, 40);

    const y = 3.45 + look * 3.6 + climb * stairTop;

    camera.position.set(eye.x, y, z);
    camera.lookAt(
      0,
      y + look * 5.9 + smooth(-z, -2, 16) * (1 - smooth(-z, 28, 45)) * 5,
      z - 18,
    );
    lamp.position.set(0, y + 1, z - 5);
    scene.fog.density = 0.004 + look * 0.002;
    for (const { pivot, inner, side } of hinges) {
      const open = inner ? smooth(-z, 49, 58.5) : smooth(-z, -21, -4);
      pivot.rotation.y = -side * open * 1.52;
    }
    // The plate is physically occluded by both leaves. Also hide it on
    // approach to prevent any light leaking around the stone surround.
    sanctuary.style.visibility = z < -49 ? "visible" : "hidden";
    const depth = Math.max(1, z + 68);
    const focal = 0.5 / Math.tan(T.MathUtils.degToRad(camera.fov) / 2);
    const floor = 0.5 + ((y - stairTop) * focal) / depth;
    const handoff = smooth(-z, 59, 64.7);
    const scale = T.MathUtils.lerp(
      Math.min(0.74, (10 * focal) / depth),
      1,
      handoff,
    );
    const offset = Math.min(0, floor - 0.89) * (1 - handoff);
    sanctuary.style.transform =
      handoff === 1 ? "none" : `translateY(${100 * offset}%) scale(${scale})`;
    // Once looking straight ahead, no geometry behind the eye contributes.
    const back =
      z + 10 * (look + smooth(-z, -2, 16) * (1 - smooth(-z, 28, 45)));
    for (const [mesh, depths] of slices) {
      let lo = 0,
        hi = depths.length;
      while (lo < hi) {
        const mid = (lo + hi) >>> 1;
        if (depths[mid] <= back) lo = mid + 1;
        else hi = mid;
      }
      mesh.count = lo;
      mesh.visible = lo > 0;
    }
    skyline.visible = z >= -2;
    renderer.render(scene, camera);
  }
  return {
    ready,
    paint,
    dispose() {
      dead = true;
      scene.traverse((o) => o.dispose?.());
      shapes.forEach((g) => g.dispose());
      for (const [group] of groups)
        for (const batch of group.values())
          for (const mat of batch.keys()) mat.dispose();
      textures.forEach((t) => t.dispose());
      renderer.dispose();
    },
  };
}
