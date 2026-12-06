"use client";

/**
 * The hero: one THREE.Points whose every particle knows where it starts
 * (scattered star), where it ends (a pixel of "ASTRA 2027"), a random seed and
 * a size. ALL movement happens in the vertex shader, driven by a few uniforms
 * computed from the shared smoothed scroll value. No per-particle JavaScript
 * runs per frame.
 *
 * Emblem intro (plan V2, phase A): the same particles can start on the ASTRA emblem
 * instead (aEmblem: one pixel of public/intro/emblem-points.bin each), break away from
 * it edges first and stream into the letters (left of the emblem to left of the text,
 * so paths do not cross). uEmblemMix picks the start: 0 = scattered stars (reload, menu
 * Home, fallback), 1 = the emblem. The timeline is lib/intro.js introFrame; the clock
 * lives here (capped per frame, paused with the tab, seekable with ?debug=1).
 */
import { useEffect, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import gsap from "gsap";
import { colors } from "@/lib/theme";
import { hero, scrollSmoothing } from "@/lib/motion";
import { scrollState, rangeLinear, rangeSmooth, snapSmooth } from "@/lib/scrollStore";
import { waitForFont, sampleWords, fillTargets, seededRandom } from "@/lib/textTargets";
import { worldUniforms, bgMaskGLSL, heroStatus } from "./worldUniforms";
import { heroProgress, toVh } from "@/lib/journey";
import { storyStatus } from "@/lib/storyStatus";
import { emblemIntro as EI } from "@/lib/motion";
import { detailUi } from "@/lib/detail";
import {
  introStatus,
  introFrame,
  posterTime,
  loadEmblemPoints,
  emblemHeightPx,
  emblemMeta,
} from "@/lib/intro";

const WHITE = new THREE.Color(colors.white);
const BLACK = new THREE.Color(colors.black);
const GLOW = new THREE.Color(colors.accent); // the intro glow's colour (IntroLayer uAccent)
// The page black as SCREEN values (0..1, not linear): the image layer ADDS its light onto this backdrop.
const BACK_SCREEN = new THREE.Vector3(...[1, 3, 5].map((i) => parseInt(colors.black.slice(i, i + 2), 16) / 255));
const { particles: P, camera: CAM } = hero;
const HALF_FOV = THREE.MathUtils.degToRad(CAM.fov / 2);

const isAmbient = (i) => i % P.ambientEvery === 0;
const isRed = (i) => !isAmbient(i) && i % P.redEvery === 3;

/** World units per screen pixel on the letter plane (z = 0) at the start camera. */
const worldPerPx = () => (2 * CAM.startZ * Math.tan(HALF_FOV)) / window.innerHeight;

/** Scattered star positions filling the start view, from near to far. */
function fillScatter(out, aspect) {
  const rand = seededRandom(2027);
  const n = out.length / 3;
  for (let i = 0; i < n; i++) {
    // Distance in front of the start camera, biased far so the opening sky is calm.
    const dist = hero.scatter.near + Math.pow(rand(), 0.6) * (hero.scatter.far - hero.scatter.near);
    const halfH = dist * Math.tan(HALF_FOV) * 1.15;
    out[i * 3] = (rand() * 2 - 1) * halfH * aspect;
    out[i * 3 + 1] = (rand() * 2 - 1) * halfH;
    out[i * 3 + 2] = CAM.startZ - dist;
  }
}

/**
 * Place every particle on an emblem pixel and give it its stream order.
 * Letter particles and emblem points are both sorted along the same screen direction
 * (mostly left -> right) and paired rank to rank: the emblem's tail feeds the "A",
 * its star tip the "7", so paths flow side by side instead of crossing.
 * Background-star particles take the remaining points and fly out into the sky.
 */
const KEY_Y = 0.35; // sort key = x + KEY_Y * y (world units)
function fillEmblem(attrs, target, pts, count) {
  const W = window.innerWidth;
  const H = window.innerHeight;
  const k = worldPerPx();
  const hpx = emblemHeightPx(W, H);
  const sx = hpx * pts.aspect * k;
  const sy = hpx * k;
  const M = pts.count;
  const ex = new Float32Array(count);
  const ey = new Float32Array(count);
  for (let j = 0; j < count; j++) {
    ex[j] = (pts.u[j % M] - 0.5) * sx;
    ey[j] = -(pts.v[j % M] - 0.5) * sy;
  }
  const letters = [];
  const ambient = [];
  for (let i = 0; i < count; i++) (isAmbient(i) ? ambient : letters).push(i);
  const L = letters.length;
  const tKey = new Float32Array(count);
  for (const i of letters) tKey[i] = target[i * 3] + KEY_Y * target[i * 3 + 1];
  letters.sort((a, b) => tKey[a] - tKey[b]);
  const order = Array.from({ length: L }, (_, j) => j);
  const eKey = new Float32Array(L);
  for (let j = 0; j < L; j++) eKey[j] = ex[j] + KEY_Y * ey[j];
  order.sort((a, b) => eKey[a] - eKey[b]);

  const emb = attrs.aEmblem.array;
  const delay = attrs.aDelay.array;
  const edge = attrs.aEdge.array;
  const bright = attrs.aBright.array;
  const seed = attrs.aSeed.array;
  const place = (i, j) => {
    emb[i * 3] = ex[j];
    emb[i * 3 + 1] = ey[j];
    emb[i * 3 + 2] = 0;
    edge[i] = pts.edge[j % M];
    bright[i] = pts.bright[j % M];
    // Stream order: mostly left -> right along the emblem, with enough randomness that the
    // leaving front is soft (no hard edge or hole marching across the emblem).
    delay[i] = 0.7 * pts.u[j % M] + 0.3 * seed[i];
  };
  for (let r = 0; r < L; r++) place(letters[r], order[r]);
  ambient.forEach((i, a) => place(i, L + a));
  for (const name of ["aEmblem", "aDelay", "aEdge", "aBright"]) attrs[name].needsUpdate = true;
}

/** All per-particle data. Targets start equal to scatter until the font is sampled. */
function buildParticles(count) {
  const scatter = new Float32Array(count * 3);
  fillScatter(scatter, window.innerWidth / window.innerHeight);
  const target = scatter.slice();
  const emblem = new Float32Array(count * 3); // filled once the emblem points have loaded
  const delay = new Float32Array(count);
  const edge = new Float32Array(count);
  const bright = new Float32Array(count).fill(1);
  const seed = new Float32Array(count);
  const size = new Float32Array(count);
  const kind = new Float32Array(count); // 0 letter, 1 red letter, 2 background star
  const rand = seededRandom(31);
  for (let i = 0; i < count; i++) {
    seed[i] = rand();
    const r = rand();
    if (isAmbient(i)) size[i] = P.starSize * (r > 0.96 ? 2 : 0.7 + r * 0.6);
    else if (isRed(i)) size[i] = P.redSize;
    else size[i] = P.size * (0.8 + r * 0.4);
    kind[i] = isAmbient(i) ? 2 : isRed(i) ? 1 : 0;
  }
  return { scatter, target, seed, size, kind, emblem, delay, edge, bright };
}

const vertexShader = /* glsl */ `
  attribute vec3 aScatter;
  attribute vec3 aTarget;
  attribute float aSeed;
  attribute float aSize;
  attribute float aKind;    // 0 letter, 1 red letter, 2 background star
  attribute vec3 aEmblem;   // emblem intro: this particle's pixel of the emblem
  attribute float aDelay;   // emblem intro: stream order (0 leaves first)
  attribute float aEdge;    // emblem intro: 0 on the outline .. 1 deep inside (dissolve order)
  attribute float aBright;  // emblem intro: the source pixel's brightness

  uniform float uTime;
  uniform float uFogNear, uFogFar;
  uniform float uScatterSize, uScatterAlpha;
  uniform float uAlpha;     // global fade-in once the letter shapes are ready
  uniform float uForm;      // 0..1 assembled (time-based intro, or finished by scrolling)
  uniform float uShimmer;   // 0..1 hold shimmer strength
  uniform float uStream;    // 0..1 through the "stream" range
  uniform float uScale;     // pixels per world unit at distance 1
  uniform float uMaxPx;
  uniform float uStagger, uCurl, uSwirl;
  uniform float uDriftAmp, uDriftSpeed, uShimmerAmp, uShimmerSpeed;
  uniform float uSpread, uDepth;
  uniform float uEmblemMix;   // 0 start from the scattered stars, 1 start from the emblem
  uniform float uEmblemScale; // the emblem's slow push-in (same as the image plane)
  uniform float uDissolve;    // 0..1 the emblem dots breaking away
  uniform float uDrift, uTurb, uPulse, uEdgeFirst;
  uniform float uIntroTime;   // the intro clock (seekable), drives the dissolve flow
  uniform float uEmblemPx;    // dot size (device px) while on the emblem: covers it like the solid image
  uniform float uEmblemLevel; // dot brightness while on the emblem: the image's level
  uniform float uEmblemEdge;  // dot's solid core radius on the emblem (0.12 = the soft letter dot, 0.5 = a hard disc)
  uniform float uEdgeDepthPx; // device px from the outline at aEdge = 1 (lib/emblem-meta.json edgeDepth, on screen)
  uniform float uEdgeOver;    // device px an outline dot may reach past the emblem's edge
  uniform vec3 uGlowCol;      // the intro glow behind the emblem (IntroLayer: accent x glow x glowStrength), linear
  uniform float uEmblemHalfH; // half the emblem box height / screen height (IntroLayer's box)
  uniform float uEmblemAspect;
  uniform vec2 uResolution;

  varying float vAlpha;
  varying float vRed;
  varying float vHard;
  varying float vLevel;
  varying vec3 vGlow;

  float easeInOutCubic(float t) {
    return t < 0.5 ? 4.0 * t * t * t : 1.0 - pow(-2.0 * t + 2.0, 3.0) / 2.0;
  }

  // Divergence-free 2D flow (the curl of a sum of sines): drifting dots swirl, never clump.
  vec2 curl2(vec2 p, float t) {
    float a = 1.3 * p.x + 0.6 * t, b = 1.1 * p.y - 0.4 * t, c = 2.3 * p.y + 0.5 * t + 1.7, d = 2.1 * p.x;
    float dpdy = -1.1 * sin(a) * sin(b) + 1.15 * cos(c) * cos(d);
    float dpdx = 1.3 * cos(a) * cos(b) - 1.05 * sin(c) * sin(d);
    return vec2(dpdy, -dpdx);
  }

  void main() {
    // 0. Emblem intro start: the dot sits on its emblem pixel, then breaks away, edges first.
    float dl = clamp((uDissolve - aEdge * uEdgeFirst) / (1.0 - uEdgeFirst), 0.0, 1.0);
    float de = dl * dl * (3.0 - 2.0 * dl);
    vec3 emb = vec3(aEmblem.xy * uEmblemScale, aEmblem.z);
    emb.xy += curl2(aEmblem.xy * 0.8 + aSeed * 3.0, uIntroTime) * de * uDrift;
    emb.xy += vec2(sin(uIntroTime * 2.1 + aSeed * 30.0), cos(uIntroTime * 1.7 + aSeed * 20.0)) * uTurb * de;
    emb.z += (aSeed - 0.5) * 0.6 * de * uDrift;
    vec3 start = mix(aScatter, emb, uEmblemMix);
    float order = mix(aSeed, aDelay, uEmblemMix);

    // 1. Gather: each particle leaves at its own moment (stagger by seed, or stream order).
    float local = clamp((uForm - order * uStagger) / (1.0 - uStagger), 0.0, 1.0);
    float e = easeInOutCubic(local);

    // Spiral in: rotate the "still to travel" vector as it shrinks. From the stars the rotation is
    // largest at the start (they are scattered anyway); from the emblem it must be ZERO at the start,
    // or every dot would sit off its emblem pixel at the swap: there it rises and falls mid-flight.
    vec3 away = start - aTarget;
    float turn = mix(1.0 - e, 0.6 * sin(3.14159265 * e), uEmblemMix);
    float ang = turn * uSwirl * (aSeed - 0.5) * 2.0;
    float c = cos(ang), s = sin(ang);
    away.xy = vec2(c * away.x - s * away.y, s * away.x + c * away.y);
    vec3 pos = aTarget + away * (1.0 - e);

    // Curl: a sideways bow that peaks mid-flight, so paths curve, not line up.
    vec3 bow = normalize(vec3(sin(aSeed * 91.7), cos(aSeed * 47.3), sin(aSeed * 23.1) * 0.6) + 1e-4);
    pos += bow * sin(3.14159265 * e) * uCurl * (0.4 + aSeed);

    // Idle: scattered stars float (almost invisible), letters shimmer during the hold.
    float t = uTime;
    pos += vec3(sin(t * uDriftSpeed + aSeed * 6.2832), cos(t * uDriftSpeed * 0.8 + aSeed * 12.566), 0.0)
           * uDriftAmp * (1.0 - e) * (1.0 - uEmblemMix); // the emblem holds still until it dissolves
    pos += vec3(sin(t * uShimmerSpeed + aSeed * 40.0), cos(t * uShimmerSpeed * 0.8 + aSeed * 23.0), 0.0)
           * uShimmerAmp * e * uShimmer;

    // 2. Stream: letters dissolve outward and rush toward / past the camera.
    float st = clamp((uStream - aSeed * 0.3) / 0.7, 0.0, 1.0);
    st *= st;
    vec2 radial = normalize(aTarget.xy + vec2(aSeed - 0.5, fract(aSeed * 7.13) - 0.5) * 0.4 + 1e-4);
    pos.xy += radial * st * uSpread * (0.5 + aSeed);
    pos.z += st * uDepth * (0.4 + aSeed);

    // Letter particles stay small and dim while scattered, so the opening sky is calm.
    float isLetter = 1.0 - step(1.5, aKind);
    // (From the emblem every dot starts at full brightness: the emblem terms below take over.)
    float grow = mix(mix(1.0, mix(uScatterSize, 1.0, e), isLetter), 1.0, uEmblemMix);
    float glow = mix(mix(1.0, mix(uScatterAlpha, 1.0, e), isLetter), 1.0, uEmblemMix);
    // Emblem stage: while a dot still belongs to the emblem (it fades as its own flight eases in),
    // it has the emblem's size, brightness and hard edge; a soft pulse as it breaks away.
    float onEmblem = uEmblemMix * (1.0 - e);
    float pulse = sin(3.14159265 * de) * uPulse * onEmblem;
    glow *= 1.0 + pulse;
    // The emblem's brightness goes into the dot's COLOUR (an opaque dot at the image's level), not its
    // opacity: an opaque dot over the crisp image then shows exactly the image, no brighter.
    // Exactly the image's level (no per-dot variation): at the swap the dots match the image's brightness.
    vLevel = mix(1.0, uEmblemLevel, onEmblem);

    vec4 mvPosition = modelViewMatrix * vec4(pos, 1.0);
    float dist = -mvPosition.z;
    float px = aSize * grow * uScale / max(dist, 0.001);
    // On the emblem a dot is at most its depth inside the shape + uEdgeOver in radius, so the outline
    // dots (denser there) stay on the emblem's own pixels instead of thickening its edge.
    float rFull = 0.5 * uEmblemPx * uEmblemScale;
    float rDot = clamp(aEdge * uEdgeDepthPx * uEmblemScale + uEdgeOver, 0.75, rFull);
    px = mix(px, 2.0 * rDot, onEmblem) * (1.0 + 0.15 * pulse);
    gl_PointSize = clamp(px, 1.0, uMaxPx);
    gl_Position = projectionMatrix * mvPosition;
    vHard = onEmblem;
    // The image layer adds a soft glow over the emblem (IntroLayer, same formula and box). An opaque dot
    // hides it, so the dot carries it while it is still on the emblem: same tint as the image at the swap.
    vec2 sp = gl_Position.xy / gl_Position.w * 0.5 * vec2(uResolution.x / uResolution.y, 1.0);
    vec2 q = sp / (vec2(uEmblemAspect, 1.0) * uEmblemHalfH * uEmblemScale);
    vGlow = uGlowCol * exp(-dot(q, q) * 1.1) * onEmblem;

    float twinkle = 1.0 - uShimmer * e * 0.25 * (0.5 + 0.5 * sin(t * 2.3 + aSeed * 60.0));
    float nearFade = smoothstep(0.3, 2.0, dist);                // fade points right at the lens
    float farFade = 1.0 - smoothstep(uFogNear, uFogFar, dist);  // fog: fade out, works on any background
    vAlpha = nearFade * farFade * twinkle * glow * uAlpha;
    vRed = step(0.5, aKind) * (1.0 - step(1.5, aKind));
  }
`;

const fragmentShader = /* glsl */ `
  uniform vec3 uLight;
  uniform vec3 uDark;
  uniform vec3 uRedColor;
  uniform float uRedMix;
  varying float vAlpha;
  varying float vRed;
  varying float vHard;
  varying float vLevel;
  varying vec3 vGlow;
  uniform float uEmblemEdge;
  uniform vec3 uBackScreen; // the backdrop under the emblem (screen values); zero outside the emblem intro
  ${bgMaskGLSL}

  void main() {
    float d = length(gl_PointCoord - 0.5);
    float a = smoothstep(0.5, mix(0.12, uEmblemEdge, vHard), d) * vAlpha; // soft round dot (firmer on the emblem)
    if (a < 0.01) discard;
    // Always the opposite of the background right behind this dot.
    vec3 col = mix(uLight, uDark, bgWhite(gl_FragCoord.xy));
    col = mix(col, uRedColor, vRed * uRedMix) * vLevel + vGlow;
    gl_FragColor = vec4(col, a);
    #include <colorspace_fragment>
    // The image layer adds its light onto the backdrop (screen values), so the image reads backdrop + light.
    // An opaque dot replaces the backdrop instead: while on the emblem it adds it back, same as the image.
    gl_FragColor.rgb += uBackScreen * vHard;
  }
`;

export default function HeroParticles({ count }) {
  const points = useRef();
  const data = useMemo(() => buildParticles(count), [count]);

  const material = useMemo(
    () =>
      new THREE.ShaderMaterial({
        vertexShader,
        fragmentShader,
        uniforms: {
          ...worldUniforms, // shared objects: inversion + resolution
          uTime: { value: 0 },
          uForm: { value: 0 },
          uShimmer: { value: 0 },
          uStream: { value: 0 },
          uScale: { value: 1 },
          uMaxPx: { value: P.maxPointPx },
          uStagger: { value: hero.path.stagger },
          uCurl: { value: hero.path.curl },
          uSwirl: { value: hero.path.swirl },
          uDriftAmp: { value: hero.idle.driftAmp },
          uDriftSpeed: { value: hero.idle.driftSpeed },
          uShimmerAmp: { value: hero.idle.shimmerAmp },
          uShimmerSpeed: { value: hero.idle.shimmerSpeed },
          uSpread: { value: hero.stream.spread },
          uDepth: { value: hero.stream.depth },
          uFogNear: { value: hero.fog.near },
          uFogFar: { value: hero.fog.far },
          uScatterSize: { value: hero.scatter.letterSize },
          uScatterAlpha: { value: hero.scatter.letterAlpha },
          uLight: { value: WHITE },
          uDark: { value: BLACK },
          uRedColor: { value: new THREE.Color(colors.accent) },
          uRedMix: { value: 0 },
          uAlpha: { value: 0 },
          uEmblemMix: { value: 0 },
          uEmblemScale: { value: 1 },
          uDissolve: { value: 0 },
          uDrift: { value: EI.dissolve.drift },
          uTurb: { value: EI.dissolve.turbulence },
          uPulse: { value: EI.dissolve.pulse },
          uEdgeFirst: { value: EI.dissolve.edgeFirst },
          uIntroTime: { value: 0 },
          uEmblemPx: { value: 2 },
          uEmblemLevel: { value: EI.imageLevel },
          uEmblemEdge: { value: EI.emblemDots.hardness },
          uEdgeDepthPx: { value: 0 },
          uEdgeOver: { value: 1 },
          uGlowCol: { value: new THREE.Color(0, 0, 0) },
          uBackScreen: { value: new THREE.Vector3() },
          uEmblemHalfH: { value: 0.23 },
          uEmblemAspect: { value: emblemMeta.aspect },
        },
        transparent: true,
        depthWrite: false,
      }),
    []
  );
  useEffect(() => () => material.dispose(), [material]);

  // Intro state. "waiting" until the letter shapes are sampled, then the frame
  // loop starts the intro: the emblem intro (mode "emblem", lib/intro.js), or the star
  // assemble (mode "stars": menu Home, ?intro=stars, the points file failed), or none
  // (reloaded mid-page, Skip, repeat visit set to "none": fade in settled).
  const intro = useRef({ phase: "waiting", start: 0, skip: false, mode: "stars", waitFrom: 0, emblemReady: false, calm: 0 });
  const emblem = useRef(null); // decoded emblem points, or "failed"

  // Sample the headline into letter positions; again after a resize.
  useEffect(() => {
    const html = document.documentElement;
    html.dataset.world = "live"; // DOM: headline is visually hidden, scroll room is added
    let cancelled = false;
    let timer;
    let lastW = window.innerWidth;
    let lastH = window.innerHeight;
    let sampled = false;

    // Emblem dots follow the letters (they are paired by position), so they are placed after every sample.
    const placeEmblem = () => {
      const pts = emblem.current;
      if (!sampled || !pts || pts === "failed" || !points.current) return;
      const geo = points.current.geometry;
      fillEmblem(geo.attributes, geo.attributes.aTarget.array, pts, count);
      intro.current.emblemReady = true;
    };

    async function resample() {
      const words = [...document.querySelectorAll("[data-hero-word]")];
      if (!words.length) return;
      await waitForFont(words[0]);
      // Wait one ticker frame so the layout change above has been applied.
      await new Promise((resolve) => gsap.ticker.add(resolve, true));
      if (cancelled || !points.current) return;
      const sample = sampleWords(words);
      if (!sample) return;
      const geo = points.current.geometry;
      const scatter = geo.attributes.aScatter.array;
      const target = geo.attributes.aTarget.array;
      fillScatter(scatter, window.innerWidth / window.innerHeight);
      target.set(scatter); // ambient stars keep target = scatter
      fillTargets(target, sample, worldPerPx(), seededRandom(11), isAmbient);
      geo.attributes.aScatter.needsUpdate = true;
      geo.attributes.aTarget.needsUpdate = true;
      sampled = true;
      placeEmblem();
      if (intro.current.phase === "waiting") intro.current.phase = "sampled"; // first time only
    }

    // The emblem points (preloaded with the HTML by IntroPoster), only if an emblem intro can play.
    if (introStatus.variant === "full" || introStatus.variant === "short") {
      loadEmblemPoints().then(
        (pts) => {
          if (cancelled) return;
          emblem.current = pts;
          placeEmblem();
        },
        (err) => {
          console.warn("[intro] emblem points unavailable, using the star intro:", err);
          emblem.current = "failed";
        }
      );
    }

    resample();
    const onResize = () => {
      const w = window.innerWidth;
      const h = window.innerHeight;
      // Phones resize a little when the address bar hides: ignore that.
      if (w === lastW && Math.abs(h - lastH) < 150) return;
      lastW = w;
      lastH = h;
      clearTimeout(timer);
      timer = setTimeout(resample, hero.resampleDebounceMs);
    };
    window.addEventListener("resize", onResize);
    return () => {
      cancelled = true;
      clearTimeout(timer);
      window.removeEventListener("resize", onResize);
      delete html.dataset.world;
    };
  }, [count]);

  useFrame((state, delta) => {
    const field = points.current;
    if (!field) return;
    // A program detail raises the canvas above the page: only its own shape may draw then,
    // never the hero headline (it would show through the mission file, e.g. when the detail
    // is opened from the cards overlay near the top of the page).
    field.visible = !detailUi.lifted;
    const u = field.material.uniforms;
    const p = heroProgress(toVh(scrollState.smooth)); // 0..1 over the hero flight
    const tl = hero.timeline;
    const now = state.clock.elapsedTime;
    const it = intro.current;

    // Start on the first frame after the letters are sampled.
    if (it.phase === "sampled") {
      const v = introStatus.variant;
      const emblemWanted = (v === "full" || v === "short") && introStatus.state === "pending";
      const scrolledDown = scrollState.progress > hero.intro.skipAbove;
      if (emblemWanted && !scrolledDown) {
        // Wait (dots hidden, the poster still plays on the compositor) until the canvas is WARM (points
        // placed, emblem image decoded + uploaded, every shader compiled: IntroLayer) and the main thread
        // is CALM (a few short frames in a row: start-up work such as the page's own layout pass is
        // over), then take over. Nothing is compiled, uploaded or decoded once the intro runs.
        if (!it.waitFrom) it.waitFrom = now;
        const warm = it.emblemReady && introStatus.texReady && introStatus.glReady;
        it.calm = warm && delta * 1000 < EI.calmFrameMs ? it.calm + 1 : 0;
        if (it.calm >= EI.calmFrames) {
          it.phase = "running";
          it.mode = "emblem";
          introStatus.state = "running";
          // Pick the timeline up where the first-paint poster is (no jump), never past the handoff point.
          introStatus.t = Math.min(EI.handoffMax[v], Math.max(0, posterTime() ?? 0));
        } else if (emblem.current === "failed" || now - it.waitFrom > EI.assetWait) {
          introStatus.variant = "stars"; // the old star assemble instead; the poster fades out
          introStatus.state = "done";
        }
      } else {
        it.phase = "running";
        it.start = now;
        it.mode = "stars";
        // Reloaded while scrolled down, Skip / a stall already ended the intro, or no intro this visit:
        // skip the assemble, just fade in. (The star assemble only plays for ?intro=stars / a failed file.)
        it.skip = scrolledDown || v === "none" || introStatus.state === "skipped";
        if (introStatus.state === "pending") introStatus.state = it.skip ? "skipped" : "done";
        if (it.skip) snapSmooth(); // show the exact state for this position, no glide
      }
    }

    // Debug replay (?debug=1: window.__astraIntro.replay()).
    if (introStatus.restart && it.phase === "running" && it.emblemReady) {
      introStatus.variant = introStatus.restart;
      introStatus.restart = null;
      introStatus.state = "running";
      introStatus.t = 0;
      it.mode = "emblem";
      it.skip = false;
      it.replay = false;
    }

    // Menu Home: form the headline again from the stars (time-based), at full brightness.
    // Ignored while the emblem intro itself is still playing.
    if (storyStatus.replayHero && it.phase === "running") {
      storyStatus.replayHero = false;
      if (it.mode !== "emblem") {
        it.start = now;
        it.skip = false;
        it.replay = true;
        it.mode = "stars";
      }
    }

    // The emblem intro: the clock and the timeline.
    let fr = null;
    if (it.mode === "emblem") {
      if (introStatus.state === "skipped") {
        it.mode = "stars"; // Skip / a stall / a menu jump: the settled hero, at once (behind the veil)
        it.skip = true;
        it.start = now - 10;
      } else {
        if (introStatus.seek != null) {
          introStatus.t = Math.max(0, introStatus.seek);
          introStatus.seek = null;
        } else if (!introStatus.paused && !introStatus.frozen) {
          introStatus.t += Math.min(delta, scrollSmoothing.maxDelta); // a long frame or a hidden tab never jumps ahead
        }
        fr = introFrame(introStatus.t, introStatus.variant);
        if (fr.done && !introStatus.paused) {
          introStatus.state = "done";
          it.mode = "stars"; // every dot is on its letter: the star-mode uniforms draw the same picture
          it.skip = true;
          it.start = now - 10;
          fr = null;
        }
      }
    }

    const running = it.phase === "running";
    let form;
    if (fr) {
      form = fr.form;
      u.uAlpha.value = fr.dots;
      u.uEmblemMix.value = 1;
      u.uEmblemScale.value = fr.scale;
      u.uDissolve.value = fr.dissolve;
      u.uIntroTime.value = introStatus.t;
      u.uStagger.value = EI.path.stagger;
      u.uCurl.value = EI.path.curl;
      u.uSwirl.value = EI.path.swirl;
      // Dot size on the emblem: N dots over the emblem's solid area (device px), each `cover`
      // spacings wide, so at the swap the dots read as solid as the image they replace.
      const dpr = state.viewport.dpr;
      const eh = emblemHeightPx(state.size.width, state.size.height) * dpr;
      const spacing = Math.sqrt((eh * eh * emblemMeta.aspect * emblemMeta.fill) / count);
      u.uEmblemPx.value = Math.min(EI.emblemDots.maxPx * dpr, Math.max(1.5, spacing * EI.emblemDots.cover));
      u.uEdgeDepthPx.value = (emblemMeta.edgeDepth * eh) / emblemMeta.rasterHeight;
      u.uEdgeOver.value = EI.emblemDots.edgeOver * dpr;
      u.uEmblemHalfH.value = (0.5 * eh) / (state.size.height * dpr);
      u.uGlowCol.value.copy(GLOW).multiplyScalar(fr.glow * EI.glowStrength); // = IntroLayer's glow term
      u.uBackScreen.value.copy(BACK_SCREEN);
      introStatus.drawn = true; // this frame shows the intro: the poster may fade
    } else {
      const elapsed = running ? now - it.start : 0;
      const introDuration = it.replay ? hero.intro.replayDuration : hero.intro.duration;
      const timeIntro = it.skip ? 1 : Math.min(1, elapsed / introDuration);
      // Scrolling through the hold also finishes the assemble, so it is never left half-built.
      form = running ? Math.max(timeIntro, rangeLinear(p, tl.hold)) : 0;
      u.uAlpha.value = !running ? 0 : it.replay ? 1 : Math.min(1, elapsed / (it.skip ? hero.intro.skipFadeIn : hero.intro.fadeIn));
      u.uEmblemMix.value = 0;
      u.uGlowCol.value.setRGB(0, 0, 0);
      u.uBackScreen.value.set(0, 0, 0);
      u.uStagger.value = hero.path.stagger;
      u.uCurl.value = hero.path.curl;
      u.uSwirl.value = hero.path.swirl;
    }
    u.uTime.value = now;
    u.uForm.value = form;
    u.uShimmer.value = rangeSmooth(form, hero.intro.shimmerIn) * (1 - rangeSmooth(p, tl.shimmerOut));
    u.uRedMix.value = rangeSmooth(form, hero.intro.redIn);
    u.uStream.value = rangeLinear(p, tl.stream);
    heroStatus.intro = form;
    heroStatus.alpha = u.uAlpha.value;
    heroStatus.skipped = it.skip;
    // For the DOM story beats (opening transmission, HUD): no three.js needed there.
    storyStatus.heroForm = form;
    storyStatus.heroRunning = running;
    storyStatus.heroSkipped = it.skip && !it.replay && introStatus.state !== "done";
    u.uScale.value = (state.size.height * state.viewport.dpr * 0.5) / Math.tan(HALF_FOV);
    u.uMaxPx.value = P.maxPointPx * state.viewport.dpr;
  });

  return (
    <points ref={points} material={material} frustumCulled={false}>
      <bufferGeometry>
        <bufferAttribute attach="attributes-position" args={[data.target, 3]} />
        <bufferAttribute attach="attributes-aScatter" args={[data.scatter, 3]} />
        <bufferAttribute attach="attributes-aTarget" args={[data.target, 3]} />
        <bufferAttribute attach="attributes-aSeed" args={[data.seed, 1]} />
        <bufferAttribute attach="attributes-aSize" args={[data.size, 1]} />
        <bufferAttribute attach="attributes-aKind" args={[data.kind, 1]} />
        <bufferAttribute attach="attributes-aEmblem" args={[data.emblem, 3]} />
        <bufferAttribute attach="attributes-aDelay" args={[data.delay, 1]} />
        <bufferAttribute attach="attributes-aEdge" args={[data.edge, 1]} />
        <bufferAttribute attach="attributes-aBright" args={[data.bright, 1]} />
      </bufferGeometry>
    </points>
  );
}
