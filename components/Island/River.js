import * as T from "three";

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
  let target;
  const material = new T.MeshPhongMaterial({
    color: 0x0d4343,
    side: T.DoubleSide,
    specular: 0x405354,
    shininess: 48,
  });
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, {
      bankMap: valley,
      riverBed: bed,
      mirrorMap: reflection,
      mirrorProjection: projection,
      mirrorStrength: strength,
    });
    shader.uniforms.riverTime = time;
    shader.uniforms.ripples = { value: map };
    shader.vertexShader =
      "varying vec3 riverPoint;\n" +
      shader.vertexShader.replace(
        "#include <begin_vertex>",
        "#include <begin_vertex>\nriverPoint = (modelMatrix * vec4(position,1.)).xyz;",
      );
    shader.fragmentShader =
      `
      varying vec3 riverPoint;
      uniform sampler2D bankMap;
      uniform sampler2D riverBed;
      uniform sampler2D mirrorMap;
      uniform mat4 mirrorProjection;
      uniform float mirrorStrength;
      uniform float riverTime;
      uniform sampler2D ripples;
    ` +
      shader.fragmentShader
        .replace(
          "#include <normal_fragment_maps>",
          `
      vec2 p = riverPoint.xz;
      // The two branches widen and turn outward downstream of the central moat.
      float turn = smoothstep(120.,420.,p.y);
      vec2 stream = vec2(p.x - sign(p.x)*turn*(p.y-120.)*.47,p.y);
      // Project flow along the circular moat and both widening tributaries.
      vec2 ring=p-vec2(0.,60.);
      float radial=length(ring);
      float arm=smoothstep(89.,143.,p.y);
      float center=85.-20.*(1.-smoothstep(110.,170.,p.y))
        +1.08*max(0.,p.y-290.);
      float width=11.+smoothstep(162.,420.,p.y)*24.;
      float bank=mix(abs(radial-67.5)/7.5,abs(abs(p.x)-center)/width,arm);
      vec2 uv = stream * vec2(.044,.067);
      float phase=mod(riverTime,4096.);
      float swell=sin(radial*2.3 + p.x*.35 - phase*1.9);
      uv += .045*vec2(swell, sin(p.x*.66+p.y*.22-phase*.64));
      vec3 wave = texture2D(ripples,uv - vec2(.012,.087)*riverTime).rgb;
      vec2 slope = wave.rg - .5;
      ${compact ? "" : "slope += .48*(texture2D(ripples,uv*1.91 + vec2(.048,-.113)*riverTime).gr-.5);"}
      slope += .07*swell*normalize(ring+vec2(.01));
      vec3 N = normalize(vec3(slope.x*.45,1.,slope.y*.55));
      normal = mat3(viewMatrix)*N;
    `,
        )
        .replace(
          "#include <opaque_fragment>",
          `
      vec3 V = normalize(cameraPosition-riverPoint);
      vec3 R = reflect(-V,N);
      float edge = pow(1.-clamp(dot(V,N),0.,1.),3.);
      vec3 sky = mix(vec3(.075,.19,.16),vec3(.75,.9,.81),smoothstep(-.06,.66,R.y));
      float shine = max(0.,dot(R,normalize(vec3(-420.,540.,-235.))));
      // Reuse the once-per-load valley survey as a local environment map.
      // Offset toward the reflected bank; waves break up its silhouette.
      vec2 samplePos=p+R.xz*clamp(22./max(R.y,.16),16.,115.)+slope*14.;
      vec3 bankColor=texture2D(bankMap,.5+vec2(samplePos.x,-samplePos.y)/3600.).rgb;
      float shore=smoothstep(.52,1.08,bank+.08*swell);
      vec3 reflection=mix(bankColor*.85,sky,smoothstep(.12,.79,R.y)*(1.-.7*shore));
      outgoingLight *= mix(vec3(.52,.78,.91),vec3(1.75,1.42,1.),shore);
      // Refract the view ray onto a shallow stone bed, without copying the framebuffer.
      float depth = mix(4.8,.42,shore);
      vec3 ray = refract(-V,N,.751);
      vec2 bottom = p + ray.xz * depth / max(.3,-ray.y);
      vec3 rock = texture2D(riverBed,bottom*.085).rgb;
      float caustic = wave.b * (.5+.5*swell);
      outgoingLight += (rock + vec3(.1,.18,.13)*caustic) * (.1+.65*shore)*(1.-edge);
      ${
        mobile
          ? ""
          : `
      if (mirrorStrength > 0. && riverPoint.y > 69.1) {
        vec4 projected = mirrorProjection * vec4(riverPoint,1.);
        vec2 st = projected.xy / max(projected.w,.001)*.5+.5+slope*.036;
        float border = max(abs(st.x-.5),abs(st.y-.5));
        reflection = mix(reflection, texture2D(mirrorMap,clamp(st,0.,1.)).rgb,
          mirrorStrength*(1.-smoothstep(.43,.5,border))*.85);
      }
      `
      }
      outgoingLight = mix(outgoingLight,reflection,.17+.69*edge);
      float foam = smoothstep(.88,1.05,bank+.09*swell)*(1.-smoothstep(1.07,1.22,bank));
      outgoingLight += vec3(.24,.38,.34)*foam*smoothstep(.06,.34,slope.x+slope.y);
      outgoingLight += vec3(1.,.84,.54)*(.36*pow(shine,14.)+2.8*pow(shine,155.));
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
      if (compact) return;
      // Small, depth-tested spray at the two downstream outlets.
      const points = new T.BufferGeometry();
      const positions = [];
      for (const side of [-1, 1]) {
        for (let i = 0; i < 18; i++) {
          const z = 385 + i * 4;
          positions.push(
            side * (85 + (z - 290) * 1.08 + Math.sin(i * 13) * 10),
            39 + (450 - z) * 0.065,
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
            weight = t*(1.-t)*.45*(1.-smoothstep(170.,410.,-eye.z));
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
      const height = 69.4;
      if (
        !settled ||
        camera.position.y <= height ||
        camera.position.distanceToSquared(volumes[0].center) > 190 ** 2 ||
        !this.visible(camera) ||
        !frustum.intersectsSphere(volumes[0])
      ) {
        strength.value = 0;
        return;
      }
      // One capture per stationary viewpoint, never a second render per scroll frame.
      if (strength.value > 0) {
        strength.value = Math.min(1, strength.value + 0.16);
        return;
      }
      if (!target) target = new T.WebGLRenderTarget(384, 256);
      const mirror = new T.PerspectiveCamera();
      mirror.position.copy(camera.position);
      mirror.position.y = 2 * height - camera.position.y;
      const forward = camera.getWorldDirection(new T.Vector3());
      forward.y *= -1;
      mirror.up.set(0, 1, 0).applyQuaternion(camera.quaternion);
      mirror.up.y *= -1;
      mirror.lookAt(forward.add(mirror.position));
      mirror.updateMatrixWorld();
      mirror.projectionMatrix.copy(camera.projectionMatrix);
      // Oblique near plane removes submerged terrain from the reflected view.
      const plane = new T.Plane(new T.Vector3(0, 1, 0), -height).applyMatrix4(
        mirror.matrixWorldInverse,
      );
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
