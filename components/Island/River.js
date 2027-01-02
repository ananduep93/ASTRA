import * as T from "three";

// Cross sections surveyed from the two river strips in island.glb.
// Each row is inner x,z, outer x,z, then surface elevation.
const sections = [
  [57.7, 119.5, 72.3, 100.5, 68],
  [73.8, 178.7, 96.3, 161.3, 64],
  [70.3, 237.3, 99.7, 222.7, 60],
  [67.6, 296.4, 102.4, 283.5, 56],
  [131.4, 369.3, 168.6, 350.7, 50],
  [200.4, 432, 239.6, 408, 42],
  [249.1, 474.1, 290.9, 445.9, 32],
];

// Resample just the level moat; retain the original downhill channels.
function contourMoat(scene, material, compact) {
  let replaced = false;
  scene.traverse((mesh) => {
    if (mesh.material !== material || !mesh.geometry.index) return;
    const g = mesh.geometry,
      a = g.index.array,
      p = g.attributes.position;
    const keep = [];
    for (let i = 0; i < a.length; i += 3) {
      if (Math.min(p.getY(a[i]), p.getY(a[i + 1]), p.getY(a[i + 2])) > 69.35)
        replaced = true;
      else keep.push(a[i], a[i + 1], a[i + 2]);
    }
    if (keep.length !== a.length) g.setIndex(keep);
  });
  if (!replaced) return;
  const g = new T.RingGeometry(
    59.7,
    75.2,
    compact ? 112 : 192,
    compact ? 6 : 10,
  );
  g.rotateX(-Math.PI / 2);
  g.translate(0, 69.4, 60);
  const moat = new T.Mesh(g, material);
  moat.receiveShadow = true;
  scene.add(moat);
}
function riverBanks(scene, stone, compact) {
  const pos = [],
    uv = [],
    colors = [],
    indices = [],
    rocks = [];
  const dummy = new T.Object3D();
  for (const side of [-1, 1])
    for (const edge of [0, 2]) {
      const sign = edge ? 1 : -1;
      for (let j = 1; j < sections.length; j++) {
        const a = sections[j - 1],
          b = sections[j];
        for (let i = 0; i <= 16; i++) {
          const t = i / 16,
            at = (k) => T.MathUtils.lerp(a[k], b[k], t);
          const x = at(edge),
            z = at(edge + 1),
            y = at(4);
          const width = Math.hypot(at(2) - at(0), at(3) - at(1));
          const dx = (sign * (at(2) - at(0))) / width,
            dz = (sign * (at(3) - at(1))) / width;
          const offset =
            Math.sin(z * 0.38 + side) +
            0.6 * Math.sin(x * 1.31) +
            1.15 * Math.sin(z * 0.1);
          // Sink both ends into the riverbed and ground. The wet lip hides
          // the straight mesh edge even when viewed from below the bank.
          const first = pos.length / 3;
          for (const [d, h, c] of [
            [-4.5, -1.9, 0.18],
            [-1, 0.44, 0.39],
            [1, 1.22 + 0.38 * offset, 0.52 + 0.11 * offset],
            [4, 0.21 + 0.29 * offset, 0.43],
            [10, -12, 0.3],
          ]) {
            pos.push(
              side * (x + dx * (d + offset)),
              y + h,
              z + dz * (d + offset),
            );
            uv.push(z / 11, (d + h) / 9);
            colors.push(c * 0.8, c, c * 0.81);
          }
          if (i > 0)
            for (let k = 0; k < 4; k++) {
              const p = first + k;
              indices.push(p - 5, p, p + 1, p - 5, p + 1, p - 4);
            }
          if (i > 0 && offset > -0.37) {
            dummy.position.set(side * (x - dx * 1.6), y + 0.26, z - dz * 1.6);
            dummy.rotation.set(0.15, z, 0.19);
            dummy.scale.set(1.55 + offset, 1.2 + offset * 0.55, 2.25);
            dummy.updateMatrix();
            rocks.push(dummy.matrix.clone());
          }
        }
      }
    }
  // Wet shelf and broken rock line on both sides of the moat. Leave
  // openings for the tributaries and the north and south crossings.
  for (const sign of [-1, 1]) {
    const steps = compact ? 128 : 208;
    for (let i = 0; i <= steps; i++) {
      const a = (i * 2 * Math.PI) / steps,
        x = Math.cos(a),
        z = Math.sin(a);
      const gap = sign > 0 && z > 0.36 && z < 0.79;
      const noise =
        Math.sin(17 * a + sign) * 0.68 +
        Math.cos(33 * a) * 0.52 +
        Math.cos(9 * a) * 0.65;
      const first = pos.length / 3;
      const base = 67.5 + sign * 7.5;
      const crossing = Math.abs(x) < 0.14;
      for (const [d, h, c] of [
        [-3.3, -1.6, 0.16],
        [-1, 0.26, 0.36],
        [0.75, 1.15, 0.57],
        [3.5, 1, 0.49],
        [7, -7, 0.27],
      ]) {
        const r = base + sign * (d + noise);
        pos.push(x * r, 69.4 + h + (crossing ? -1 : 0.34 * noise), 60 + z * r);
        uv.push(i / 5, d / 7);
        colors.push(c * 0.75, c, c * 0.82);
      }
      if (!i || gap) continue;
      for (let k = 0; k < 4; k++) {
        const p = first + k;
        indices.push(p - 5, p, p + 1, p - 5, p + 1, p - 4);
      }
      if (!crossing && Math.sin(91 * a + sign) > 0.1) {
        const r = base + sign * (noise - 1.15);
        dummy.position.set(x * r, 69.65, 60 + z * r);
        dummy.rotation.set(0.23, -a, 0.35 * noise);
        dummy.scale.set(
          1.35 + 0.23 * noise,
          0.98 + 0.32 * noise,
          1.82 + 0.47 * noise,
        );
        dummy.updateMatrix();
        rocks.push(dummy.matrix.clone());
      }
    }
  }
  const geo = new T.BufferGeometry();
  geo.setAttribute("position", new T.Float32BufferAttribute(pos, 3));
  geo.setAttribute("uv", new T.Float32BufferAttribute(uv, 2));
  geo.setAttribute("color", new T.Float32BufferAttribute(colors, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  const banks = new T.Mesh(
    geo,
    new T.MeshLambertMaterial({
      map: stone,
      color: 0x839888,
      vertexColors: true,
      side: T.DoubleSide,
    }),
  );
  const stones = new T.InstancedMesh(
    new T.IcosahedronGeometry(1, compact ? 0 : 1),
    new T.MeshLambertMaterial({ map: stone, color: 0x81938a }),
    rocks.length,
  );
  rocks.forEach((m, i) => stones.setMatrixAt(i, m));
  stones.receiveShadow = banks.receiveShadow = true;
  scene.add(banks, stones);
}

// Tileable wave slopes. Bake once so the phone samples a small filtered
// texture instead of evaluating the full wave field per fragment.
export function riverSurface(compact, mobile) {
  const size = 128;
  const data = new Uint8Array(size * size * 4);
  const waves = [
    [1, 4, 0.36],
    [-3, 7, 0.25],
    [4, 11, 0.16],
    [-6, 17, 0.12],
    [9, 23, 0.09],
    [-13, 29, 0.07],
  ];
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      let a = 0,
        b = 0;
      for (const [u, v, w] of waves) {
        const phase = ((x * u + y * v) * 2 * Math.PI) / size;
        a += w * Math.sin(phase);
        b += w * Math.cos(phase + u);
      }
      const i = (y * size + x) * 4;
      data[i] = T.MathUtils.clamp(127 + 116 * a, 0, 255);
      data[i + 1] = T.MathUtils.clamp(127 + 116 * b, 0, 255);
      // Store light focusing along wave folds in the unused blue channel.
      data[i + 2] = 255 * Math.exp(-48 * (a + b * 0.6) ** 2);
      data[i + 3] = 255;
    }
  }
  const map = new T.DataTexture(data, size, size);
  map.wrapS = map.wrapT = T.RepeatWrapping;
  map.generateMipmaps = true;
  map.magFilter = T.LinearFilter;
  map.minFilter = T.LinearMipmapLinearFilter;
  map.needsUpdate = true;
  const time = { value: 0 };
  const valley = { value: null };
  const bed = { value: null },
    reflection = { value: null };
  const projection = { value: new T.Matrix4() },
    strength = { value: 0 };
  const mirrorPlane = { value: new T.Vector4() };
  let target,
    captured = false;
  const material = new T.MeshPhongMaterial({
    color: 0x07424a,
    side: T.DoubleSide,
    specular: 0x0a171c,
    shininess: 48,
  });
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, {
      bankMap: valley,
      riverBed: bed,
      mirrorMap: reflection,
      mirrorProjection: projection,
      mirrorStrength: strength,
      mirrorPlane,
    });
    shader.uniforms.riverTime = time;
    shader.uniforms.ripples = { value: map };
    shader.vertexShader =
      "varying vec3 riverPoint; uniform float riverTime;\n" +
      shader.vertexShader.replace(
        "#include <begin_vertex>",
        `#include <begin_vertex>
        if(position.y>69.35){
          vec2 r=position.xz-vec2(0.,60.);
          float a=atan(r.y,r.x);
          transformed.y += (.13*sin(41.*a-riverTime*1.65+length(r)*.42)
             + .07*cos(28.*a+riverTime*1.2-length(r)))*smoothstep(0.,3.,7.5-abs(length(r)-67.5));
        }
        riverPoint=(modelMatrix*vec4(transformed,1.)).xyz;`,
      );
    shader.fragmentShader =
      `
      varying vec3 riverPoint;
      uniform sampler2D bankMap;
      uniform sampler2D riverBed;
      uniform sampler2D mirrorMap;
      uniform mat4 mirrorProjection;
      uniform float mirrorStrength;
      uniform vec4 mirrorPlane;
      uniform float riverTime;
      uniform sampler2D ripples;
    ` +
      shader.fragmentShader
        .replace(
          "#include <normal_fragment_maps>",
          `
      vec2 p = riverPoint.xz;
      // The two branches widen and turn outward downstream of the central moat.
      float bend = max(0.,p.y-290.);
      vec2 stream = vec2(p.x-sign(p.x)*bend*1.025,p.y+.42*bend);
      // Project flow along the circular moat and both widening tributaries.
      vec2 ring=p-vec2(0.,60.);
      float radial=length(ring);
      float arm=smoothstep(75.,89.,radial)*smoothstep(85.,115.,p.y);
      float center=85.-20.*(1.-smoothstep(110.,170.,p.y))
        +1.025*bend;
      float width=11.+smoothstep(162.,290.,p.y)*6.+smoothstep(285.,425.,p.y)*17.;
      float bank=mix(abs(radial-67.5)/7.5,abs(abs(p.x)-center)/width,arm);
      vec2 radialDir=normalize(ring+vec2(.001));
      vec2 tangent=vec2(-radialDir.y,radialDir.x);
      vec2 uv = mix(p*.063-tangent*.9*sin(.34*riverTime),stream * vec2(.031,.038),arm);
      float phase=mod(riverTime,4096.);
      float swell=sin(radial*2.3 + p.x*.35 - phase*1.9);
      uv += .045*vec2(swell, sin(p.x*.66+p.y*.22-phase*.64));
      vec3 wave = texture2D(ripples,uv - vec2(.012,.087)*riverTime).rgb;
      if(arm<.99){
        float angle=atan(ring.y,ring.x);
        vec3 current=texture2D(ripples,vec2(radial*.064,angle*3.18309886-.081*riverTime+.018*swell)).rgb;
        wave=mix(current,wave,arm);
      }
      vec2 slope = wave.rg - .5;
      ${compact ? "" : "slope += .48*(texture2D(ripples,uv*1.91 + vec2(.048,-.113)*riverTime).gr-.5);"}
      slope += .07*swell*normalize(ring+vec2(.01));
      slope=mix(radialDir*slope.x+tangent*slope.y,slope,arm);
      vec3 N = normalize(vec3(slope.x*.27,1.,slope.y*.34));
      normal = mat3(viewMatrix)*N;
    `,
        )
        .replace(
          "#include <opaque_fragment>",
          `
      vec3 V = normalize(cameraPosition-riverPoint);
      vec3 R = reflect(-V,N);
      float edge = pow(1.-clamp(dot(V,N),0.,1.),3.);
      vec3 sky = mix(vec3(.075,.19,.16),vec3(.29,.49,.54),smoothstep(-.06,.66,R.y));
      float shine = max(0.,dot(R,normalize(vec3(-420.,540.,-235.))));
      // Reuse the once-per-load valley survey as a local environment map.
      // Offset toward the reflected bank; waves break up its silhouette.
      vec2 samplePos=p+R.xz*clamp(22./max(R.y,.16),16.,115.)+slope*14.;
      vec3 bankColor=texture2D(bankMap,.5+vec2(samplePos.x,-samplePos.y)/3600.).rgb;
      float shore=smoothstep(.52,1.08,bank+.08*swell);
      vec3 reflection=mix(bankColor*.68,sky,smoothstep(.12,.79,R.y)*(1.-.7*shore));
      outgoingLight *= mix(vec3(.4,.65,.84),vec3(.89,1.36,1.1),shore);
      outgoingLight += vec3(.003,.046,.059)*(1.-shore);
      // Refract the view ray onto a shallow stone bed, without copying the framebuffer.
      float depth = mix(4.8,.42,shore);
      vec3 ray = refract(-V,N,.751);
      vec2 bottom = p + ray.xz * depth / max(.3,-ray.y);
      vec3 rock = texture2D(riverBed,bottom*.085).rgb;
      float caustic = wave.b * (.55+.45*swell);
      outgoingLight += (rock * vec3(.22,.47,.37) + vec3(.14,.32,.21)*caustic) * (.18+.58*shore)*(1.-edge);
      ${
        mobile
          ? ""
          : `
      float planeError=abs(dot(mirrorPlane,vec4(riverPoint,1.)));
      if (mirrorStrength > 0. && planeError < 1.8) {
        vec4 projected = mirrorProjection * vec4(riverPoint,1.);
        vec2 st = projected.xy / max(projected.w,.001)*.5+.5+slope*.036;
        float border = max(abs(st.x-.5),abs(st.y-.5));
        reflection = mix(reflection, texture2D(mirrorMap,clamp(st,0.,1.)).rgb,
          mirrorStrength*(1.-smoothstep(.43,.5,border))*(1.-smoothstep(.35,1.8,planeError))*.85);
      }
      `
      }
      outgoingLight = mix(outgoingLight,reflection,.23+.63*edge);
      outgoingLight*=1.-.47*smoothstep(.57,.96,bank);
      float foam = smoothstep(.65,.94,bank+.105*swell)*(1.-smoothstep(.95,1.1,bank));
      outgoingLight += vec3(.24,.38,.34)*foam*smoothstep(.12,.48,slope.x+slope.y+.19*wave.b);
      outgoingLight += vec3(1.,.84,.54)*(.045*pow(shine,34.)+.85*pow(shine,530.));
      #include <opaque_fragment>
    `,
        );
  };
  material.addEventListener("dispose", () => map.dispose());
  // Test the moat and the two river arms independently before scheduling idle draws.
  const volumes = [new T.Sphere(new T.Vector3(0, 69, 60), 80)];
  for (const side of [-1, 1]) {
    for (const [x, z, r] of [
      [80, 173, 72],
      [85, 270, 68],
      [147, 356, 75],
      [237, 423, 86],
    ])
      volumes.push(new T.Sphere(new T.Vector3(side * x, 70 - z * 0.06, z), r));
  }
  const clip = new T.Matrix4(),
    frustum = new T.Frustum();
  return {
    material,
    time,
    valley,
    prepare(scene, stone) {
      bed.value = stone;
      contourMoat(scene, material, compact);
      riverBanks(scene, stone, compact);
      if (compact) return;
      // Small, depth-tested spray at the two downstream outlets.
      const points = new T.BufferGeometry();
      const positions = [];
      for (const side of [-1, 1]) {
        for (let i = 0; i < 18; i++) {
          const z = 319 + i * 8;
          positions.push(
            side * (85 + (z - 290) * 1.025 + Math.sin(i * 13) * 13),
            z < 360 ? 57 - (z - 290) * 0.086 : 51 - (z - 360) * 0.133,
            z,
          );
        }
      }
      points.setAttribute(
        "position",
        new T.Float32BufferAttribute(positions, 3),
      );
      const spray = new T.ShaderMaterial({
        uniforms: { clock: time },
        transparent: true,
        depthWrite: false,
        vertexShader: `
          uniform float clock;
          varying float weight;
          void main() {
            float t = fract(clock*.16 + position.z*.073);
            vec3 p = position + vec3(6.*t, 8.*t, 5.*t);
            vec4 eye = modelViewMatrix * vec4(p,1.);
            weight = t*(1.-t)*.68*(1.-smoothstep(170.,410.,-eye.z));
            gl_PointSize = clamp(8000./max(1.,-eye.z),1.,130.);
            gl_Position = projectionMatrix * eye;
          }`,
        fragmentShader: `
          varying float weight;
          void main() {
            vec2 r = gl_PointCoord*2.-1.;
            float fog = max(0.,1.-dot(r,r));
            gl_FragColor = vec4(.72,.87,.83,weight*fog*fog);
          }`,
      });
      scene.add(new T.Points(points, spray));
    },
    reflect(renderer, scene, camera, settled) {
      if (mobile) return;
      if (!settled || !this.visible(camera)) {
        captured = false;
        strength.value = Math.max(0, strength.value - 0.13);
        return;
      }
      // One capture per stationary viewpoint, never a second render per scroll frame.
      if (captured) {
        strength.value = Math.min(1, strength.value + 0.16);
        return;
      }
      // Fit the reflection to the closest visible reach of the sloping river.
      // Other reaches blend back into the static valley map in the shader.
      let nearest = 190 ** 2;
      let plane = null;
      for (const sphere of volumes) {
        const d = sphere.center.distanceToSquared(camera.position);
        if (d >= nearest || !frustum.intersectsSphere(sphere)) continue;
        nearest = d;
        const { x, z } = sphere.center;
        if (!x) {
          plane = new T.Plane(new T.Vector3(0, 1, 0), -69.4);
          continue;
        }
        const i = sections.findIndex((row) => row[1] >= z);
        const a = sections[i - 1],
          b = sections[i];
        const side = Math.sign(x);
        plane = new T.Plane().setFromCoplanarPoints(
          new T.Vector3(side * a[0], a[4], a[1]),
          new T.Vector3(side * a[2], a[4], a[3]),
          new T.Vector3(side * b[0], b[4], b[1]),
        );
        if (plane.normal.y < 0) plane.negate();
      }
      if (!plane || plane.distanceToPoint(camera.position) < 1) return;
      mirrorPlane.value.set(...plane.normal.toArray(), plane.constant);
      if (!target) target = new T.WebGLRenderTarget(384, 256);
      const mirror = new T.PerspectiveCamera();
      mirror.position.copy(camera.position);
      mirror.position.addScaledVector(
        plane.normal,
        -2 * plane.distanceToPoint(camera.position),
      );
      const forward = camera.getWorldDirection(new T.Vector3());
      forward.reflect(plane.normal);
      mirror.up.set(0, 1, 0).applyQuaternion(camera.quaternion);
      mirror.up.reflect(plane.normal);
      mirror.lookAt(forward.add(mirror.position));
      mirror.updateMatrixWorld();
      mirror.projectionMatrix.copy(camera.projectionMatrix);
      // Oblique near plane removes submerged terrain from the reflected view.
      plane.applyMatrix4(mirror.matrixWorldInverse);
      const clip = new T.Vector4(...plane.normal.toArray(), plane.constant);
      const q = new T.Vector4(
        Math.sign(clip.x),
        Math.sign(clip.y),
        1,
        1,
      ).applyMatrix4(camera.projectionMatrixInverse);
      if (clip.dot(q) <= 0.001) return;
      clip.multiplyScalar(2 / clip.dot(q));
      const e = mirror.projectionMatrix.elements;
      e[2] = clip.x;
      e[6] = clip.y;
      e[10] = clip.z + 1;
      e[14] = clip.w;
      mirror.projectionMatrixInverse.copy(mirror.projectionMatrix).invert();
      projection.value.multiplyMatrices(
        mirror.projectionMatrix,
        mirror.matrixWorldInverse,
      );
      const previous = renderer.getRenderTarget();
      material.visible = false;
      try {
        renderer.setRenderTarget(target);
        renderer.render(scene, mirror);
      } finally {
        renderer.setRenderTarget(previous);
        material.visible = true;
      }
      reflection.value = target.texture;
      captured = true;
      strength.value = 0.12;
    },
    dispose() {
      target?.dispose();
    },
    visible(camera) {
      frustum.setFromProjectionMatrix(
        clip.multiplyMatrices(
          camera.projectionMatrix,
          camera.matrixWorldInverse,
        ),
      );
      return volumes.some((s) => frustum.intersectsSphere(s));
    },
  };
}
