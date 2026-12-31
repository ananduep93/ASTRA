import * as T from "three";

// Tileable wave slopes. Bake once so the phone samples a small filtered
// texture instead of evaluating the full wave field per fragment.
export function riverSurface(compact) {
  const size = 128;
  const data = new Uint8Array(size * size * 4);
  const waves = [[1,4,.36],[-3,7,.25],[4,11,.16],[-6,17,.12],[9,23,.09],[-13,29,.07]];
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      let a = 0, b = 0;
      for (const [u,v,w] of waves) {
        const phase = (x*u+y*v)*2*Math.PI/size;
        a += w*Math.sin(phase);
        b += w*Math.cos(phase+u);
      }
      const i = (y*size+x)*4;
      data[i] = 127 + 116*a;
      data[i+1] = 127 + 116*b;
      data[i+3] = 255;
    }
  }
  const map = new T.DataTexture(data,size,size);
  map.wrapS = map.wrapT = T.RepeatWrapping;
  map.generateMipmaps = true;
  map.magFilter = T.LinearFilter;
  map.minFilter = T.LinearMipmapLinearFilter;
  map.needsUpdate = true;
  const time = { value: 0 };
  const material = new T.MeshPhongMaterial({
    color: 0x12605e, side: T.DoubleSide, specular: 0x405354, shininess: 48,
  });
  material.onBeforeCompile = shader => {
    shader.uniforms.riverTime = time;
    shader.uniforms.ripples = { value: map };
    shader.vertexShader = "varying vec3 riverPoint;\n" + shader.vertexShader.replace(
      "#include <begin_vertex>",
      "#include <begin_vertex>\nriverPoint = (modelMatrix * vec4(position,1.)).xyz;",
    );
    shader.fragmentShader = `
      varying vec3 riverPoint;
      uniform float riverTime;
      uniform sampler2D ripples;
    ` + shader.fragmentShader.replace("#include <normal_fragment_maps>", `
      vec2 p = riverPoint.xz;
      // The two branches widen and turn outward downstream of the central moat.
      float turn = smoothstep(120.,420.,p.y);
      vec2 stream = vec2(p.x - sign(p.x)*turn*(p.y-120.)*.47,p.y);
      vec2 uv = stream * vec2(.038,.046);
      vec2 slope = texture2D(ripples,uv - vec2(.012,.087)*riverTime).rg - .5;
      ${compact ? "" : "slope += .48*(texture2D(ripples,uv*1.91 + vec2(.048,-.113)*riverTime).gr-.5);"}
      vec3 N = normalize(vec3(slope.x*.36,1.,slope.y*.48));
      normal = mat3(viewMatrix)*N;
    `).replace("#include <opaque_fragment>", `
      vec3 V = normalize(cameraPosition-riverPoint);
      vec3 R = reflect(-V,N);
      float edge = pow(1.-clamp(dot(V,N),0.,1.),3.);
      vec3 sky = mix(vec3(.075,.19,.16),vec3(.75,.9,.81),smoothstep(-.06,.66,R.y));
      float shine = max(0.,dot(R,normalize(vec3(-420.,540.,-235.))));
      outgoingLight = mix(outgoingLight,sky,.15+.69*edge);
      outgoingLight += vec3(1.,.84,.54)*(.36*pow(shine,14.)+2.8*pow(shine,155.));
      #include <opaque_fragment>
    `);
  };
  material.addEventListener("dispose", () => map.dispose());
  // Test the moat and the two river arms independently before scheduling idle draws.
  const volumes = [new T.Sphere(new T.Vector3(0,69,60),80)];
  for (const side of [-1,1]) {
    for (const [x,z,r] of [[80,173,72],[85,270,68],[147,356,75],[237,423,86]])
      volumes.push(new T.Sphere(new T.Vector3(side*x,70-z*.06,z),r));
  }
  const clip = new T.Matrix4(), frustum = new T.Frustum();
  return {
    material, time,
    visible(camera) {
      frustum.setFromProjectionMatrix(clip.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse));
      return volumes.some(s => frustum.intersectsSphere(s));
    },
  };
}
