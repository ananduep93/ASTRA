import * as T from "three";

// Individual beveled fragments move on radial paths, reversible with scroll.
export function makeRift(scene) {
  const root = new T.Group();
  scene.add(root);
  let seed = 413;
  const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const positions = [];
  for (let i = 0; i < 3400; i++) {
    positions.push((rand() - 0.5) * 44, (rand() - 0.5) * 30, -rand() * 15 - 2);
  }
  const stars = new T.Points(
    new T.BufferGeometry().setAttribute(
      "position",
      new T.Float32BufferAttribute(positions, 3),
    ),
    new T.PointsMaterial({
      color: 0xc3efe3,
      size: 0.014,
      transparent: true,
      opacity: 0.72,
    }),
  );
  scene.add(stars);
  const rock = new T.MeshStandardMaterial({
    color: 0x34494b,
    metalness: 0.58,
    roughness: 0.3,
  });
  const edges = new T.MeshBasicMaterial({ color: 0x72ffce });
  const key = new T.DirectionalLight(0xbefbea, 4);
  key.position.set(-3, 4, 3);
  scene.add(key, new T.AmbientLight(0x78cabd, 0.75));
  const parts = [];
  const count = 52;
  for (let i = 0; i < count; i++) {
    const a = (i * Math.PI * 2) / count;
    const radius = 1.31 + rand() * 0.06;
    const shape = new T.Shape();
    const width = 0.067 + rand() * 0.033;
    shape.moveTo(-0.073, 0);
    shape.lineTo(0.071, 0.009);
    shape.lineTo(0.085, width * 0.7);
    shape.lineTo(0.014, width + rand() * 0.09);
    shape.lineTo(-0.072, width);
    shape.closePath();
    const geo = new T.ExtrudeGeometry(shape, {
      depth: 0.05,
      bevelThickness: 0.012,
      bevelSize: 0.007,
      bevelSegments: 1,
    });
    const piece = new T.Mesh(geo, rock);
    const stripe = new T.Mesh(new T.BoxGeometry(0.119, 0.008, 0.009), edges);
    stripe.position.set(0, 0.013, 0.068);
    piece.add(stripe);
    root.add(piece);
    parts.push({ piece, a, radius, spin: rand() * 7 - 3.5, z: rand() - 0.5 });
  }
  const flare = new T.Mesh(
    new T.PlaneGeometry(4, 4),
    new T.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: T.AdditiveBlending,
      uniforms: { travel: { value: 0 } },
      vertexShader: `varying vec2 v;void main(){v=position.xy;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
      fragmentShader: `varying vec2 v;uniform float travel;
 void main(){
 float a=atan(v.y,v.x), r=length(v);
 float f=sin(a*7.+travel*13.)*.026+sin(a*19.-travel*23.)*.013+sin(a*57.)*.009+sin(a*129.)*.004;
 float d=abs(r-1.235-f);
 float rays=.6+.4*sin(a*173.+sin(a*29.)*7.);
 float strength=.009/(.006+d)+.65*exp(-d*7.)*rays;
 gl_FragColor=vec4(.26+.6*exp(-d*110.),1.,.73,strength);
 }`,
    }),
  );
  root.add(flare);
  return {
    update(t) {
      const split = T.MathUtils.smoothstep(t, 0.025, 0.48);
      root.rotation.set(0.29 - 0.17 * t, 0.13 + t * 0.6, -0.19 + t * 1.75);
      root.scale.setScalar(1 + split * 0.65);
      flare.material.uniforms.travel.value = t;
      stars.rotation.z = t * 0.15;
      for (const { piece, a, radius, spin, z } of parts) {
        const r = radius + split * (0.7 + Math.abs(spin) * 0.6);
        piece.position.set(
          -Math.sin(a) * r,
          Math.cos(a) * r,
          z * (0.12 + split * 2.5),
        );
        piece.rotation.set(spin * split, z * split * 7, a + split * spin);
      }
    },
    dispose() {
      root.traverse((o) => o.geometry?.dispose());
      stars.geometry.dispose();
      stars.material.dispose();
      rock.dispose();
      edges.dispose();
      flare.material.dispose();
    },
  };
}
