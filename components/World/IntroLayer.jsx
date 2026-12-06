"use client";

/**
 * The emblem intro's non-dot layer (plan V2, phase A): ONE full-screen quad in the
 * shared canvas, one draw call, added on top of the black backdrop:
 *  - a faint dark-green fog (two octaves of value noise, drifting slowly),
 *  - a few slow ember specks (one cell grid, fewer rows on phones),
 *  - the crisp emblem image, revealed out of the fog by a noise threshold,
 *  - one narrow light band sweeping across it, and a soft glow breathing behind it.
 * Every value comes from lib/intro.js introFrame (the one timeline). The emblem box is the
 * SAME box the dots are placed in (HeroParticles: lib/intro.js emblemHeightPx), so the
 * image -> dots swap lands on the same pixels. Hidden (zero cost) outside the intro.
 */
import { useEffect, useMemo, useRef } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import * as THREE from "three";
import { colors } from "@/lib/theme";
import { emblemIntro as E } from "@/lib/motion";
import { introStatus, introFrame, emblemMeta, emblemHeightPx } from "@/lib/intro";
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

    // The glow behind it.
    float r = length(sp / (vec2(uAspect, 1.0) * uEmblemH * 0.5 * uScale));
    col += uAccent * uGlow * uGlowK * exp(-r * r * 1.1);

    gl_FragColor = vec4(col, 1.0);
    #include <colorspace_fragment>
  }
`;

export default function IntroLayer() {
  const mesh = useRef(null);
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
    return () => {
      alive = false;
      tex?.image?.close?.();
      tex?.dispose();
      material.dispose();
    };
  }, [material, gl, scene, camera]);

  // Runs AFTER HeroParticles (mounted after it in Scene.jsx), which advances the intro clock.
  useFrame((state) => {
    const m = mesh.current;
    if (!m) return;
    const playing = introStatus.state === "running" && (introStatus.variant === "full" || introStatus.variant === "short");
    if (!playing || detailUi.lifted) {
      m.visible = false;
      return;
    }
    const fr = introFrame(introStatus.t, introStatus.variant);
    const u = m.material.uniforms; // through the ref, like HeroParticles (the hook value stays untouched)
    const W = state.size.width;
    const H = state.size.height;
    m.visible = fr.fog > 0.001 || fr.image > 0.001 || fr.glow > 0.001 || fr.embers > 0.001;
    // The reveal itself is uEmerge (noise threshold); uImage only hands the emblem over to the dots.
    u.uImage.value = u.uTex.value ? fr.keep : 0; // fades out under the dots (imageOut), after they are in
    u.uEmerge.value = fr.emerge;
    u.uScale.value = fr.scale;
    u.uSweep.value = fr.sweep;
    u.uGlow.value = fr.glow;
    u.uFog.value = fr.fog;
    u.uEmbers.value = fr.embers;
    u.uTime.value = introStatus.t;
    u.uDpr.value = state.viewport.dpr;
    u.uEmberRows.value = W < 768 ? E.embers.rowsPhone : E.embers.rowsDesktop;
    u.uEmblemH.value = emblemHeightPx(W, H) / H; // the same box as the dots
  });

  return (
    <mesh ref={mesh} material={material} renderOrder={-0.5} frustumCulled={false} visible={false}>
      <planeGeometry args={[2, 2]} />
    </mesh>
  );
}
