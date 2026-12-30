import * as T from "three";

// Orbital debris follows two inclined paths. Keep the sky separate from
// the local valley fog so large camera distances never wash out the stars.
export function makeRift(scene) {
  let seed = 413;
  const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const positions = [];
  for (let i = 0; i < 4800; i++)
    positions.push((rand() - 0.5) * 33, (rand() - 0.5) * 27, -rand() * 9 - 2);
  const stars = new T.Points(
    new T.BufferGeometry().setAttribute(
      "position",
      new T.Float32BufferAttribute(positions, 3),
    ),
    new T.PointsMaterial({
      color: 0xbceee3,
      size: 1.35,
      sizeAttenuation: false,
      transparent: true,
      opacity: 0.65,
      fog: false,
    }),
  );
  scene.add(stars);
  const paths = [-0.32, 0.54].map((angle, k) => {
    const track = new T.Group();
    track.rotation.z = angle;
    const line = [],
      dust = [];
    const r = 1.36 + k * 0.19;
    for (let i = 0; i < 320; i++) {
      const a = (i * Math.PI) / 160;
      line.push(new T.Vector3(Math.cos(a) * r, Math.sin(a) * r, 0));
      for (let j = 0; j < 4; j++) {
        const d = r + (rand() - 0.5) * 0.045;
        dust.push(
          d * Math.cos(a + rand() * 0.02),
          d * Math.sin(a + rand() * 0.02),
          (rand() - 0.5) * 0.03,
        );
      }
    }
    const wire = new T.LineLoop(
      new T.BufferGeometry().setFromPoints(line),
      new T.LineBasicMaterial({
        color: 0x83f4d4,
        transparent: true,
        opacity: 0.38,
        fog: false,
      }),
    );
    const belt = new T.Points(
      new T.BufferGeometry().setAttribute(
        "position",
        new T.Float32BufferAttribute(dust, 3),
      ),
      new T.PointsMaterial({
        color: 0xc6fbe6,
        size: 1.2,
        sizeAttenuation: false,
        transparent: true,
        opacity: 0.52,
        fog: false,
      }),
    );
    wire.rotation.x = belt.rotation.x = 1.21 + k * 0.16;
    track.add(wire, belt);
    scene.add(track);
    return track;
  });
  return {
    update(t) {
      const drift = T.MathUtils.smoothstep(t, 0, 0.52);
      stars.rotation.z = t * 0.09;
      paths.forEach((track, i) => {
        track.rotation.z = (i ? 0.54 : -0.32) + drift * (i ? -1 : 1);
        track.scale.setScalar(1 + drift * 1.9);
        track.visible = drift < 1;
      });
    },
  };
}
