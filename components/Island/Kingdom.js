import * as T from "three";

// Extend the festival district into a mountain basin. The valley floor meets
// the original mesh below its riverbanks. Keep the southern flight path open.
export function kingdom(scene, noise, random, roots, materials, segments) {
  const smooth = T.MathUtils.smoothstep;
  function height(x, z) {
    const d = Math.hypot(x, z - 60);
    const outer = smooth(d + 95 * (noise(x / 210, z / 230) - 0.5), 390, 930);
    const valley = smooth(Math.abs(x + 90 * Math.sin(z * 0.007)), 80, 560);
    const ridge = z > 0 ? valley : 1;
    const warp = noise(x / 400, z / 400) * 130;
    let rock = 0;
    for (let scale = 360; scale >= 10; scale /= 2) {
      const n = noise((x + warp) / scale, (z - warp) / scale);
      rock += (1 - Math.abs(2 * n - 1)) ** 2 * scale * 0.69;
    }
    return (
      11 +
      outer * (rock * ridge + 18 + 55 * noise(x / 120, z / 130)) +
      outer * 85 * Math.max(0, -z / 1100)
    );
  }
  const land = new T.PlaneGeometry(5400, 5400, segments, segments);
  land.rotateX(-Math.PI / 2);
  const points = land.attributes.position;
  const colors = [];
  const color = new T.Color(),
    woodland = new T.Color(0x243f34),
    granite = new T.Color(0x84999a),
    ice = new T.Color(0xd6e5e8);
  for (let i = 0; i < points.count; i++) {
    const x = points.getX(i),
      z = points.getZ(i),
      y = height(x, z);
    const d = Math.hypot(x, z);
    points.setY(i, y - smooth(d, 1150, 2560) * ((d * d) / 14500 + 680));
    land.attributes.uv.setXY(i, x / 120, z / 120);
    const snow = y + 65 * noise(x / 60, z / 60);
    color
      .setHex(0x5c715c)
      .lerp(granite, smooth(snow, 145, 290))
      .lerp(ice, smooth(snow, 340, 493));
    const moss = noise(x / 160, z / 190);
    color.lerp(woodland, (1 - smooth(snow, 80, 215)) * (0.52 + 0.47 * moss));
    color.multiplyScalar(0.54 + 0.65 * noise(x / 120, z / 120));
    colors.push(...color.toArray());
    if (
      y > 30 &&
      y < 188 &&
      Math.hypot(x, z) > 530 &&
      Math.hypot(x, z) < 1130 &&
      Math.abs(x) > 55 &&
      random() < 0.64
    )
      roots.set("ridge" + i, [x, y - 3, z]);
  }
  land.setAttribute("color", new T.Float32BufferAttribute(colors, 3));
  land.computeVertexNormals();
  // Blend moss into flatter slopes and bake crevice darkening into the
  // terrain vertices. No depth buffer sampling or extra pass on phones.
  const albedo = land.attributes.color;
  const normal = land.attributes.normal;
  const pitch = segments + 1;
  for (let j = 1; j < segments; j++)
    for (let i = 1; i < segments; i++) {
      const k = j * pitch + i;
      const dip =
        0.25 *
          (points.getY(k - 1) +
            points.getY(k + 1) +
            points.getY(k - pitch) +
            points.getY(k + pitch)) -
        points.getY(k);
      const slope = 1 - Math.abs(normal.getY(k));
      const shade = 1 - 0.36 * smooth(dip, 1, 33);
      color.fromBufferAttribute(albedo, k);
      color.lerp(
        woodland,
        0.36 *
          (1 - smooth(slope, 0.09, 0.37)) *
          (1 - smooth(points.getY(k), 170, 340)),
      );
      color.multiplyScalar(shade);
      albedo.setXYZ(k, color.r, color.g, color.b);
    }
  const mountains = new T.Mesh(
    land,
    new T.MeshPhongMaterial({
      vertexColors: true,
      ...materials.cliff,

      specular: 0x101617,
    }),
  );
  mountains.receiveShadow = true;
  scene.add(mountains);
  // Paired walls and watchtowers frame the road from the lowlands.
  const blocks = [],
    gold = [],
    roofs = [],
    lights = [];
  const put = (list, x, y, z, w, h, d) =>
    list.push(new T.Matrix4().makeScale(w, h, d).setPosition(x, y, z));
  for (const side of [-1, 1]) {
    for (let i = 0; i <= 12; i++) {
      const x = side * (36 + i * 32),
        z = 535 - i * 6;
      const top = 62 + i * 2;
      put(blocks, x, top / 2, z, 12, top, 12);
      put(gold, x, top, z, 14, 2, 14);
      put(roofs, x, top + 10, z, 10, 20, 10);
      put(lights, x, top - 9, z + 6.2, 1.6, 9, 1);
      if (i < 12) {
        put(blocks, x + side * 16, top / 2 - 6, z - 3, 33, top - 10, 7);
        for (let j = 1; j <= 4; j++)
          put(blocks, x + side * j * 6, top - 10, z - 3, 3, 6, 7);
      }
    }
    for (let i = 0; i < 160; i++) {
      const x = side * (412 + random() * 130),
        z = random() * 750 - 340;
      const floor = height(x, z),
        h = 10 + random() ** 3 * 80,
        w = 6 + random() * 11;
      put(blocks, x, floor + h / 2 - 10, z, w, h + 20, w);
      put(roofs, x, floor + h + w * 0.9, z, w * 0.74, w * 1.8, w * 0.74);
      put(gold, x, floor + h, z, w + 1, 1.4, w + 1);
      put(lights, x, floor + h - 6, z + w / 2 + 0.1, 1.4, 8, 1);
    }
  }
  for (let i = 0; i < 44; i++) {
    const z = 538 + i * 10,
      h = height(0, z) + 2;
    put(blocks, 0, h / 2, z, 28, h, 11);
    for (const side of [-1, 1]) {
      put(gold, side * 12, h, z, 0.7, 1, 11);
      if (i % 3 === 0) put(lights, side * 15, h + 2, z, 1, 5, 1);
    }
  }
  for (const [list, tint] of [
    [blocks, 0x384244],
    [roofs, 0x122627],
    [gold, 0xb98547],
    [lights, 0xffba47],
  ]) {
    const geom =
      list === roofs ? new T.ConeGeometry(1, 1, 6) : new T.BoxGeometry();
    if (list === blocks) {
      const uv = geom.attributes.uv;
      for (let j = 0; j < uv.count; j++) uv.setY(j, uv.getY(j) * 4);
    }
    const mesh = new T.InstancedMesh(
      geom,
      new T.MeshLambertMaterial({
        ...(list === blocks
          ? materials.stone
          : list === roofs
            ? materials.slate
            : {}),
        color: list === blocks ? 0xb0bbb3 : list === roofs ? 0x809195 : tint,
        emissive: list === lights ? tint : 0,
      }),
      list.length,
    );
    list.forEach((m, i) => mesh.setMatrixAt(i, m));
    mesh.receiveShadow = mesh.castShadow = true;
    scene.add(mesh);
  }
}
