"use client";

/**
 * The emblem intro's non-dot layer (plan V2, phase A): ONE full-screen quad in the
 * shared canvas, one draw call, added on top of the black backdrop:
 *  - a faint dark-green fog (two octaves of value noise, drifting slowly),
 *  - a few slow ember specks (one cell grid, fewer rows on phones),
 *  - the crisp emblem image, revealed out of the fog by a noise threshold,
 *  - one narrow light band sweeping across it, and a soft glow breathing behind it,
 *  - ELECTRIC: emerald lightning crackling along the emblem's outline before the dots take over
 *    (the React Bits ElectricLogo idea, rebuilt here on the emblem's own alpha: a blurred mip level
 *    gives a smooth outline, animated noise knocks it off the edge, and the shape jumps
 *    emblemIntro.electric.rate times a second).
 * Every value comes from lib/intro.js introFrame (the one timeline). The emblem box is the
 * SAME box the dots are placed in (HeroParticles: lib/intro.js emblemHeightPx), so the
 * image -> dots swap lands on the same pixels. Hidden (zero cost) outside the intro.
 *
 * THE IRIS PORTAL (after ENTER, timeline `portal`): the same quad also draws a ring of emerald
 * light that opens around the emblem and rushes past the screen edges, curved iris blades inside
 * it, and light streaks flying out of it. A second mesh, the emblem baked in Blender
 * (public/intro/emblem3d.glb, scripts/blender/build-emblem-3d.py), takes over from the flat image on
 * the same pixels, swings in 3D and returns to the flat pose before the dots appear. Its vertex
 * shader places it in the SAME box (no camera maths), so the hand-over has no jump.
 */
import { useEffect, useMemo, useRef } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { colors } from "@/lib/theme";
import { emblemIntro as E } from "@/lib/motion";
import { introStatus, introFrame, emblemMeta, emblemHeightPx, readVariant } from "@/lib/intro";
import { detailUi } from "@/lib/detail";
import { worldUniforms } from "./worldUniforms";

const vertexShader = /* glsl */ `
  void main() { gl_Position = vec4(position.xy, 0.0, 1.0); } // full screen, ignores the camera
`;

const fragmentShader = /* glsl */ `
  uniform vec2 uResolution;
  uniform sampler2D uTex;
  uniform float uAspect, uEmblemH, uScale;
  uniform float uImage, uEmerge, uFaint, uSweep, uSweepW, uSweepK, uSweepHalo, uLevel, uGlow, uGlowK;
  uniform float uFog, uFogK, uEmbers, uEmberRows, uEmberShare, uDpr, uTime;
  uniform float uElec, uElecK, uElecArcs, uElecAmp, uElecRate;
  uniform float uRingA, uRingR, uRingW, uRingK, uBlades, uBladeK, uSpin, uWarp, uWarpT, uStreaks, uStreakK, uFlash, uFlashK;
  uniform vec3 uTint, uAccent, uAccentHi, uDeep;

  float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float vnoise(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x), u.y);
  }
  float fbm(vec2 p) { return 0.62 * vnoise(p) + 0.38 * vnoise(p * 2.03 + 7.1); }

  void main() {
    vec2 sp = (gl_FragCoord.xy - 0.5 * uResolution) / uResolution.y; // centred, in screen heights, y up
    vec3 col = vec3(0.0);

    // Fog: faint, darkest at the edges, drifting.
    if (uFog > 0.001) {
      float n = fbm(sp * 1.6 + vec2(uTime * 0.025, -uTime * 0.04));
      float vign = 1.0 - smoothstep(0.1, 0.95, length(sp * vec2(0.8, 1.1) - vec2(0.0, -0.05)));
      col += uDeep * uFog * uFogK * (0.3 + 0.7 * n) * vign;
    }

    // Embers: at most one per grid cell, rising very slowly, twinkling.
    if (uEmbers > 0.001) {
      vec2 g = sp * uEmberRows - vec2(0.0, uTime * 0.05);
      vec2 cell = floor(g);
      float h = hash(cell);
      if (h < uEmberShare) {
        vec2 c = vec2(hash(cell + 1.7), hash(cell + 9.2)) * 0.7 + 0.15;
        c += 0.1 * vec2(sin(uTime * 0.4 + h * 40.0), cos(uTime * 0.3 + h * 17.0));
        float px = length((fract(g) - c) / uEmberRows) * uResolution.y; // device pixels from the ember
        float tw = 0.55 + 0.45 * sin(uTime * (0.8 + h * 3.0) + h * 50.0);
        col += uAccentHi * uEmbers * (1.0 - smoothstep(0.0, 1.6 * uDpr, px)) * tw * 0.75;
      }
    }

    // The emblem box (same box as the dots), pushed in by uScale.
    vec2 halfBox = vec2(uEmblemH * uAspect, uEmblemH) * 0.5 * uScale;
    vec2 uv = sp / halfBox * 0.5 + 0.5; // 0..1 across the emblem, y up
    if (uImage > 0.001 && uv.x >= -0.05 && uv.x <= 1.05 && uv.y >= -0.05 && uv.y <= 1.05) {
      vec4 tex = texture2D(uTex, uv);
      if (uv.x < 0.0 || uv.x > 1.0 || uv.y < 0.0 || uv.y > 1.0) tex = vec4(0.0);
      // Out of the fog: a soft noise threshold sweeps from 0 (nothing) to 1 (all of it).
      // (smoky noise, biased so it materialises from the centre outward)
      float n = 0.62 * fbm(uv * vec2(uAspect, 1.0) * 2.2 + 3.7) + 0.38 * length((uv - 0.5) * vec2(uAspect, 1.0)) / 0.8;
      float reveal = max(uFaint, smoothstep(n - 0.24, n + 0.24, uEmerge * 1.5 - 0.25)); // a faint silhouette from frame one
      col += uTint * tex.rgb * tex.a * reveal * uImage * uLevel;
      // The light sweep: a narrow band along the emblem's diagonal (tail -> star tip).
      float s = (uv.x * uAspect * 0.8 + uv.y * 0.6) / (uAspect * 0.8 + 0.6);
      float band = exp(-pow((s - uSweep) / uSweepW, 2.0));
      // A blurred copy (a far mip level) lights a soft halo just around the edges as the band passes.
      vec2 outside = max(-uv, uv - 1.0); // > 0 beyond the box: the halo fades out there, no straight edge
      float fadeOut = 1.0 - smoothstep(0.0, 0.045, max(outside.x, outside.y));
      float halo = texture2D(uTex, clamp(uv, 0.0, 1.0), 4.5).a * (1.0 - tex.a) * fadeOut;
      col += uAccentHi * band * uSweepK * uImage * reveal * (tex.a + halo * uSweepHalo);
    }

    // Electric outline: lightning along the emblem's edge (a little outside the box too).
    if (uElec > 0.001 && uImage > 0.001 && uv.x >= -0.08 && uv.x <= 1.08 && uv.y >= -0.08 && uv.y <= 1.08) {
      float tt = floor(uTime * uElecRate); // the arcs jump to a new shape, they do not glide
      vec2 q = uv * vec2(uAspect, 1.0);
      vec2 j1 = vec2(fbm(q * 7.0 + tt * 1.73), fbm(q * 7.0 - tt * 2.31 + 11.0)) - 0.5;
      vec2 j2 = vec2(vnoise(q * 26.0 + tt * 3.1), vnoise(q * 26.0 - tt * 1.3 + 5.0)) - 0.5;
      vec2 ud = uv + (j1 + 0.4 * j2) * uElecAmp;
      vec2 inD = step(vec2(0.0), ud) * step(ud, vec2(1.0));
      float a = texture2D(uTex, clamp(ud, 0.0, 1.0), 2.0).a * inD.x * inD.y;
      float line = 1.0 - smoothstep(0.0, 0.13, abs(a - 0.3)); // the crackling contour, just outside the edge
      float aura = smoothstep(0.03, 0.3, a) * (1.0 - a); // its soft glow: only near the edge, none on the logo or far off it
      vec2 uo = uv + j1 * uElecAmp * 2.4;
      vec2 inO = step(vec2(0.0), uo) * step(uo, vec2(1.0));
      float a2 = texture2D(uTex, clamp(uo, 0.0, 1.0), 4.0).a * inO.x * inO.y;
      float arc = (1.0 - smoothstep(0.0, 0.06, abs(a2 - 0.16))) * step(0.42, vnoise(q * 3.0 + tt * 0.9)); // loose, broken arcs
      float flick = 0.6 + 0.4 * step(0.3, hash(vec2(tt, 1.7))); // the whole thing stutters
      vec3 hot = mix(uAccentHi, vec3(1.0), 0.5);
      col += (hot * line * line * uElecK + uAccentHi * (aura * 0.35 * uElecK + arc * uElecArcs)) * uElec * flick * uImage;
    }

    // The glow behind it.
    float r = length(sp / (vec2(uAspect, 1.0) * uEmblemH * 0.5 * uScale));
    col += uAccent * uGlow * uGlowK * exp(-r * r * 1.1);

    // The iris portal: a ring of light, curved blades inside it, streaks flying out of it.
    if (uRingA > 0.001 || uWarp > 0.001) {
      float pr = length(sp);
      float ang = atan(sp.y, sp.x);
      float spiral = sin(uBlades * (ang + 1.4 * pr) - uSpin);
      if (uRingA > 0.001) {
        float d = (pr - uRingR) / uRingW;
        float ring = exp(-d * d);
        float wide = exp(-abs(pr - uRingR) / (uRingW * 7.0));
        float blade = 0.6 + 0.4 * smoothstep(-0.3, 0.9, spiral);
        float inside = 1.0 - smoothstep(uRingR - 0.03, uRingR + 0.004, pr);
        float lines = pow(max(spiral, 0.0), 5.0) * inside * smoothstep(0.12, 0.6, pr / uRingR);
        col += (uAccentHi * ring * blade + vec3(0.9) * ring * ring * 0.3 + uAccent * wide * 0.12) * uRingK * uRingA;
        col += uAccent * lines * uBladeK * uRingA;
      }
      if (uWarp > 0.001) {
        float lanes = ang * uStreaks / 6.2831853;
        float id = floor(lanes);
        float h = hash(vec2(id, 3.1));
        float h2 = hash(vec2(id, 7.7));
        float across = abs(fract(lanes) - 0.5) * 2.0; // 0 = middle of the lane, 1 = its edge
        float lane = 1.0 - smoothstep(0.0, 0.2, across);
        float head = 0.25 + fract(uWarpT * (1.1 + h) + h2) * 1.5;
        float tail = 0.18 + 0.35 * h;
        float v = smoothstep(head - tail, head, pr) * (1.0 - smoothstep(head, head + 0.015, pr));
        float lit = step(0.35, h) * (0.35 + 0.65 * h) * smoothstep(0.22, 0.4, pr);
        col += mix(uAccentHi, vec3(1.0), 0.5) * v * lane * lit * uWarp * uStreakK;
      }
      col += uAccentHi * uFlash * uFlashK * (0.4 + 0.6 * smoothstep(0.1, 0.9, pr));
    }

    gl_FragColor = vec4(col, 1.0);
    #include <colorspace_fragment>
  }
`;

// The 3D emblem. No camera: the vertex shader maps the model straight into the SAME screen box the flat
// image and the dots use (uK), then adds a mild perspective of its own, so at rest it IS the image.
const emblemVertex = /* glsl */ `
  uniform mat3 uRot;
  uniform vec3 uCenter;
  uniform vec2 uK;       // clip units per model unit, x and y
  uniform float uPop, uPersp;
  varying vec3 vN;
  void main() {
    vec3 p = uRot * ((position - uCenter) * (1.0 + uPop));
    vN = normalize(uRot * normal);
    float w = max(0.25, 1.0 - uPersp * p.z);
    gl_Position = vec4(p.x * uK.x, p.y * uK.y, -p.z * 0.3, w);
  }
`;
const emblemFragment = /* glsl */ `
  uniform vec3 uTint, uAccent, uAccentHi;
  uniform float uLevel, uMesh, uSpec, uSpecK, uRimK, uLx;
  varying vec3 vN;
  void main() {
    vec3 n = normalize(vN);
    float f = clamp(n.z, 0.0, 1.0);
    vec3 col = uTint * uLevel * (0.5 + 0.5 * f); // facing the screen = the flat image's brightness
    vec3 L = normalize(vec3(uLx * 0.9, 0.45, 0.8));
    vec3 H = normalize(L + vec3(0.0, 0.0, 1.0));
    float spec = pow(max(dot(n, H), 0.0), 36.0);
    float rim = pow(1.0 - f, 1.5);
    col += uAccentHi * spec * uSpecK * uSpec + uAccent * rim * uRimK * uSpec;
    gl_FragColor = vec4(col * uMesh, 1.0);
    #include <colorspace_fragment>
  }
`;

export default function IntroLayer() {
  const mesh = useRef(null);
  const emblem = useRef(null);
  const meshReady = useRef(false); // the 3D emblem has loaded (until then the flat image just stays)
  const rot = useMemo(() => new THREE.Euler(), []);
  const rotM4 = useMemo(() => new THREE.Matrix4(), []);
  const emblemMaterial = useMemo(
    () =>
      new THREE.ShaderMaterial({
        vertexShader: emblemVertex,
        fragmentShader: emblemFragment,
        uniforms: {
          uRot: { value: new THREE.Matrix3() },
          uCenter: { value: new THREE.Vector3() },
          uK: { value: new THREE.Vector2(1, 1) },
          uPop: { value: 0 },
          uPersp: { value: E.portal.persp },
          uTint: { value: new THREE.Color(colors.white) },
          uAccent: { value: new THREE.Color(colors.accent) },
          uAccentHi: { value: new THREE.Color(colors.accentHover) },
          uLevel: { value: E.imageLevel },
          uMesh: { value: 0 },
          uSpec: { value: 0 },
          uSpecK: { value: E.portal.specStrength },
          uRimK: { value: E.portal.rimStrength },
          uLx: { value: 0 },
        },
        transparent: true,
        blending: THREE.AdditiveBlending,
        depthTest: true, // the extruded emblem hides its own back and sides correctly
        depthWrite: true,
      }),
    []
  );
  const emblemHalf = useRef({ x: 1, y: 0.82 }); // half width / height of the model (set when it loads)
  const material = useMemo(
    () =>
      new THREE.ShaderMaterial({
        vertexShader,
        fragmentShader,
        uniforms: {
          uResolution: worldUniforms.uResolution, // shared object: the drawing buffer size
          uTex: { value: null },
          uAspect: { value: emblemMeta.aspect },
          uEmblemH: { value: 0.46 },
          uScale: { value: 1 },
          uImage: { value: 0 },
          uEmerge: { value: 0 },
          // The poster's faint emblem is a CSS opacity (screen colour); this shader adds light in LINEAR
          // colour, so the same look needs the floor converted (exponent 1.8: measured against the poster
          // over this backdrop, test-results/intro/faint-poster-vs-canvas.png).
          uFaint: { value: Math.pow(E.faint * E.imageLevel, 1.8) / E.imageLevel },
          uSweep: { value: -9 },
          uSweepW: { value: E.sweepWidth },
          uSweepK: { value: E.sweepStrength },
          uSweepHalo: { value: E.sweepHalo },
          uLevel: { value: E.imageLevel },
          uGlow: { value: 0 },
          uGlowK: { value: E.glowStrength },
          uFog: { value: 0 },
          uFogK: { value: E.fogStrength },
          uEmbers: { value: 0 },
          uEmberRows: { value: E.embers.rowsDesktop },
          uEmberShare: { value: E.embers.share },
          uDpr: { value: 1 },
          uTime: { value: 0 },
          uElec: { value: 0 },
          uElecK: { value: E.electric.strength },
          uElecArcs: { value: E.electric.arcs },
          uElecAmp: { value: E.electric.amp },
          uElecRate: { value: E.electric.rate },
          uRingA: { value: 0 },
          uRingR: { value: E.portal.ringFrom },
          uRingW: { value: E.portal.ringWidth },
          uRingK: { value: E.portal.ringStrength },
          uBlades: { value: E.portal.blades },
          uBladeK: { value: E.portal.bladeStrength },
          uSpin: { value: 0 },
          uWarp: { value: 0 },
          uWarpT: { value: 0 },
          uStreaks: { value: E.portal.streaks.desktop },
          uStreakK: { value: E.portal.streakStrength },
          uFlash: { value: 0 },
          uFlashK: { value: E.portal.flash },
          uTint: { value: new THREE.Color(colors.white) },
          uAccent: { value: new THREE.Color(colors.accent) },
          uAccentHi: { value: new THREE.Color(colors.accentHover) },
          uDeep: { value: new THREE.Color(colors.accentDeep) },
        },
        transparent: true,
        blending: THREE.AdditiveBlending, // light on the black backdrop
        depthTest: false,
        depthWrite: false,
      }),
    []
  );

  const gl = useThree((s) => s.gl);
  const scene = useThree((s) => s.scene);
  const camera = useThree((s) => s.camera);

  // Warm-up, all BEFORE the canvas takes over from the poster (HeroParticles waits for both flags),
  // so nothing is compiled, decoded or uploaded while the intro plays:
  //  - every shader in the scene, this one included (it is still hidden), compiled in the
  //    background (KHR_parallel_shader_compile where the browser has it);
  //  - the emblem image decoded off the main thread (ImageBitmap) and uploaded with its mipmaps now.
  useEffect(() => {
    let tex = null;
    let alive = true;
    gl.compileAsync(scene, camera).then(
      () => (introStatus.glReady = true),
      () => (introStatus.glReady = true) // could not pre-compile: the first frame compiles instead
    );
    const loader = new THREE.ImageBitmapLoader();
    loader.setOptions({ imageOrientation: "flipY", premultiplyAlpha: "none" }); // = a normal texture's defaults
    loader.load(
      emblemMeta.texture.src,
      (bitmap) => {
        if (!alive) return bitmap.close?.();
        tex = new THREE.Texture(bitmap);
        tex.flipY = false; // already flipped by createImageBitmap
        tex.colorSpace = THREE.SRGBColorSpace;
        tex.anisotropy = 4;
        tex.needsUpdate = true;
        gl.initTexture(tex); // upload + mipmaps now, not on the first frame that draws it
        material.uniforms.uTex.value = tex;
        introStatus.texReady = true;
      },
      undefined,
      () => {
        introStatus.texReady = true; // no image plane then: the dots still carry the intro
        introStatus.texFailed = true;
      }
    );
    // The 3D emblem, only for the full intro (the short repeat has no portal). It is not part of the
    // warm-up gate: it is needed ~2.5 s in AND after the visitor presses Enter, long after it has
    // arrived. If it never loads the flat image simply stays and the ring and streaks still play.
    let geo = null;
    // Off while the iris portal is removed (E.full.portal is null): nothing to load then.
    if (readVariant() === "full" && E.full.portal) {
      new GLTFLoader().load(
        "/intro/emblem3d.glb",
        (gltf) => {
          if (!alive) return;
          let g = null;
          gltf.scene.traverse((o) => {
            if (o.isMesh && !g) g = o.geometry;
          });
          if (!g || !emblem.current) return;
          g.computeBoundingBox();
          const c = g.boundingBox.getCenter(new THREE.Vector3());
          emblemMaterial.uniforms.uCenter.value.copy(c);
          emblemHalf.current = { x: (g.boundingBox.max.x - g.boundingBox.min.x) / 2, y: (g.boundingBox.max.y - g.boundingBox.min.y) / 2 };
          geo = g;
          emblem.current.geometry = g;
          meshReady.current = true;
        },
        undefined,
        () => {} // no 3D emblem: the flat image stays
      );
    }
    return () => {
      alive = false;
      tex?.image?.close?.();
      tex?.dispose();
      material.dispose();
      emblemMaterial.dispose();
      geo?.dispose();
    };
  }, [material, emblemMaterial, gl, scene, camera]);

  // Runs AFTER HeroParticles (mounted after it in Scene.jsx), which advances the intro clock.
  useFrame((state) => {
    const m = mesh.current;
    if (!m) return;
    const playing = introStatus.state === "running" && (introStatus.variant === "full" || introStatus.variant === "short");
    if (!playing || detailUi.lifted) {
      m.visible = false;
      if (emblem.current) emblem.current.visible = false;
      return;
    }
    const fr = introFrame(introStatus.t, introStatus.variant);
    const u = m.material.uniforms; // through the ref, like HeroParticles (the hook value stays untouched)
    const W = state.size.width;
    const H = state.size.height;
    m.visible = fr.fog > 0.001 || fr.image > 0.001 || fr.glow > 0.001 || fr.embers > 0.001 || fr.ring > 0.001 || fr.warp > 0.001;
    // The 3D emblem takes over from the flat image (same pixels) only once it has loaded.
    const meshVis = meshReady.current ? fr.mesh : 0;
    // The reveal itself is uEmerge (noise threshold); uImage only hands the emblem over to the dots.
    u.uImage.value = u.uTex.value ? fr.keep * (1 - meshVis) : 0; // fades out under the dots (imageOut), after they are in
    u.uRingA.value = fr.ring;
    // Ring radius (screen heights): from just outside the emblem to past the screen corners, on any screen.
    const eh = emblemHeightPx(W, H) / H;
    const from = E.portal.ringFrom * 0.5 * Math.hypot(eh * emblemMeta.aspect, eh) * fr.scale;
    const to = E.portal.ringTo * 0.5 * Math.hypot(W / H, 1);
    u.uRingR.value = from + (to - from) * fr.ringE;
    u.uSpin.value = fr.spin;
    u.uWarp.value = fr.warp;
    u.uWarpT.value = fr.warpT;
    u.uFlash.value = fr.flash;
    u.uStreaks.value = W < 768 ? E.portal.streaks.phone : E.portal.streaks.desktop;
    u.uEmerge.value = fr.emerge;
    u.uScale.value = fr.scale;
    u.uSweep.value = fr.sweep;
    u.uGlow.value = fr.glow;
    u.uElec.value = fr.electric;
    u.uFog.value = fr.fog;
    u.uEmbers.value = fr.embers;
    u.uTime.value = introStatus.t;
    u.uDpr.value = state.viewport.dpr;
    u.uEmberRows.value = W < 768 ? E.embers.rowsPhone : E.embers.rowsDesktop;
    u.uEmblemH.value = emblemHeightPx(W, H) / H; // the same box as the dots

    // The 3D emblem, in that same box (screen heights from the centre): half width / height of the box.
    const e = emblem.current;
    if (e) {
      e.visible = meshVis > 0.001;
      if (e.visible) {
        const eu = e.material.uniforms;
        const hx = u.uEmblemH.value * emblemMeta.aspect * 0.5 * fr.scale;
        const hy = u.uEmblemH.value * 0.5 * fr.scale;
        eu.uK.value.set(2 * hx / emblemHalf.current.x / (W / H), 2 * hy / emblemHalf.current.y);
        rot.set(fr.pitch, fr.yaw, fr.roll, "YXZ");
        rotM4.makeRotationFromEuler(rot);
        eu.uRot.value.setFromMatrix4(rotM4);
        eu.uPop.value = fr.pop;
        eu.uMesh.value = meshVis;
        eu.uSpec.value = fr.spec;
        eu.uLx.value = fr.lightX;
      }
    }
  });

  return (
    <>
      <mesh ref={mesh} material={material} renderOrder={-0.5} frustumCulled={false} visible={false}>
        <planeGeometry args={[2, 2]} />
      </mesh>
      {/* The Blender emblem: an empty geometry until the .glb has loaded (the shader is compiled with the rest). */}
      <mesh ref={emblem} material={emblemMaterial} renderOrder={-0.4} frustumCulled={false} visible={false}>
        <bufferGeometry />
      </mesh>
    </>
  );
}
