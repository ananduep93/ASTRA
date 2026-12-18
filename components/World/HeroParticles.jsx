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
import { hero, scrollSmoothing, journey, heroExit as HX } from "@/lib/motion";
import { scrollState, rangeLinear, rangeSmooth, snapSmooth } from "@/lib/scrollStore";
import { waitForFont, sampleWords, fillTargets, seededRandom } from "@/lib/textTargets";
import { worldUniforms, bgMaskGLSL, heroStatus } from "./worldUniforms";
import { pointerUniforms, pointerGLSL } from "./pointerField";
import { heroProgress, toVh } from "@/lib/journey";
import { storyStatus } from "@/lib/storyStatus";
import { emblemIntro as EI } from "@/lib/motion";
import { detailUi } from "@/lib/detail";
import { exitState } from "@/lib/heroExit";
import { ROUTE_EVENT, allShown } from "@/lib/route";
import { qualityLive } from "@/lib/quality";
import { indexState } from "@/lib/missionIndex";
import { indexShape } from "./ProgramField";
import {
  introStatus,
  introFrame,
  posterTime,
  loadEmblemPoints,
  emblemHeightPx,
  emblemMeta,
  gateClamp,
} from "@/lib/intro";

const WHITE = new THREE.Color(colors.white);
const SHAPE_DOT = new THREE.Color(colors.shapeDot);
// The index shape lives on a plane journey.viewDistance in front of the camera; the letters on a plane
// hero.camera.startZ in front of it. A point drawn at the same screen spot is this much bigger in world units here.
const PLANE_K = hero.camera.startZ / journey.viewDistance;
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

/**
 * Phase C: give every letter dot its point of the first program's shape (the index shape,
 * ProgramField's own sample, converted from the index plane to the letter plane: same screen spot).
 * Letters and shape points are both sorted along the direction of travel (text centre -> shape
 * centre, with a little of the cross direction) and paired rank to rank, so the paths run side by
 * side instead of crossing. With more letter dots than shape points, the extra ones (keep 0) fade
 * on the way. Lead: the dots nearest the shape leave first, so the text unspools into the shape.
 */
function placeShape(attrs, count, shapePts, n, seed) {
  const target = attrs.aTarget.array;
  const shape = attrs.aShape.array;
  const lead = attrs.aLead.array;
  const keep = attrs.aKeep.array;
  const letters = [];
  let mx = 0;
  let my = 0;
  for (let i = 0; i < count; i++) {
    if (isAmbient(i)) continue;
    letters.push(i);
    mx += target[i * 3];
    my += target[i * 3 + 1];
  }
  const L = letters.length;
  if (!L || !n) return false;
  mx /= L;
  my /= L;
  let sx = 0;
  let sy = 0;
  for (let j = 0; j < n; j++) {
    sx += shapePts[j * 3] * PLANE_K;
    sy += shapePts[j * 3 + 1] * PLANE_K;
  }
  sx /= n;
  sy /= n;
  let dx = sx - mx;
  let dy = sy - my;
  const dl = Math.hypot(dx, dy) || 1;
  dx /= dl;
  dy /= dl;
  const key = (x, y) => x * dx + y * dy + KEY_Y * (-x * dy + y * dx);
  const lk = new Float32Array(count);
  for (const i of letters) lk[i] = key(target[i * 3], target[i * 3 + 1]);
  letters.sort((a, b) => lk[a] - lk[b]);
  const order = Array.from({ length: n }, (_, j) => j);
  const sk = new Float32Array(n);
  for (let j = 0; j < n; j++) sk[j] = key(shapePts[j * 3], shapePts[j * 3 + 1]);
  order.sort((a, b) => sk[a] - sk[b]);
  let prev = -1;
  for (let r = 0; r < L; r++) {
    const i = letters[r];
    const j = Math.min(n - 1, Math.floor((r * n) / L));
    const q = order[j];
    shape[i * 3] = shapePts[q * 3] * PLANE_K;
    shape[i * 3 + 1] = shapePts[q * 3 + 1] * PLANE_K;
    shape[i * 3 + 2] = shapePts[q * 3 + 2] * PLANE_K;
    keep[i] = j !== prev ? 1 : 0;
    prev = j;
    // Rank r runs from the far side of the text (0) to the side facing the shape (L - 1).
    lead[i] = 0.8 * (1 - r / Math.max(1, L - 1)) + 0.2 * seed[i];
  }
  for (const name of ["aShape", "aLead", "aKeep"]) attrs[name].needsUpdate = true;
  return true;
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
  const shape = new Float32Array(count * 3); // phase C: this dot's point of the first program's shape
  const lead = new Float32Array(count).fill(1); // phase C: departure order (0 leaves first)
  const keep = new Float32Array(count); // phase C: 1 = this dot ends as its shape point's own dot, 0 = a duplicate (fades)
  const rand = seededRandom(31);
  for (let i = 0; i < count; i++) {
    seed[i] = rand();
    const r = rand();
    if (isAmbient(i)) size[i] = P.starSize * (r > 0.96 ? 2 : 0.7 + r * 0.6);
    else if (isRed(i)) size[i] = P.redSize;
    else size[i] = P.size * (0.8 + r * 0.4);
    kind[i] = isAmbient(i) ? 2 : isRed(i) ? 1 : 0;
  }
  return { scatter, target, seed, size, kind, emblem, delay, edge, bright, shape, lead, keep };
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
  attribute vec3 aShape;    // phase C: this dot's point of the first program's shape (letter plane)
  attribute float aLead;    // phase C: departure order (0 leaves first)
  attribute float aKeep;    // phase C: 1 = ends as its shape point's dot, 0 = a duplicate that fades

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
  uniform float uSpark;       // share of dots flashing with the intro's electric charge (0 = none)
  uniform float uSparkRate, uSparkSize;
  uniform float uSurge;       // the charge's surge across the finished text: band centre, 0..1 of the width (-9 = off)
  uniform float uSurgeW, uSurgeShare;
  varying float vSpark;
  uniform float uEmblemPx;    // dot size (device px) while on the emblem: covers it like the solid image
  uniform float uEmblemLevel; // dot brightness while on the emblem: the image's level
  uniform float uEmblemEdge;  // dot's solid core radius on the emblem (0.12 = the soft letter dot, 0.5 = a hard disc)
  uniform float uEdgeDepthPx; // device px from the outline at aEdge = 1 (lib/emblem-meta.json edgeDepth, on screen)
  uniform float uEdgeOver;    // device px an outline dot may reach past the emblem's edge
  uniform vec3 uGlowCol;      // the intro glow behind the emblem (IntroLayer: accent x glow x glowStrength), linear
  uniform float uEmblemHalfH; // half the emblem box height / screen height (IntroLayer's box)
  uniform float uEmblemAspect;
  uniform vec2 uResolution;
  ${pointerGLSL}
  // Phase C, hero -> index (lib/heroExit.js): the page sheet's pose (rotate uSheetA about uSheetO,
  // scale uSheetK, then move uSheetT: world units on the letter plane), its opacity, and the flight.
  uniform float uExit;        // the transition's progress p
  uniform float uFlow;        // 1: the dots fly into the shape; 0 (tilt / fade): they ride the sheet
  uniform float uShapeReady;  // the shape points are placed
  uniform vec3 uRelease;      // start, spread (by aLead), flight length: shares of p
  uniform float uArc;
  uniform vec2 uSheetO, uSheetT;
  uniform float uSheetA, uSheetK, uSheetFade;
  uniform float uHand;        // 0..1 the index's own dots take over (cross-fade on the same points)
  uniform float uShapeDy;     // the shape box's offset from its stuck place (world units)
  uniform float uShapeSize;   // the index dots' size, in letter-plane units
  uniform float uBurst;       // 0..1 the dots breaking apart as the hero scrolls away (heroExit.burst)
  uniform vec4 uBurstK;       // spread, depth, curl, spark share

  varying float vAlpha;
  varying float vShape;
  varying float vRed;
  varying float vSize;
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

    // 3. Hero -> index: the dot rides the hero page as it tilts away, then (letters only, flow mode)
    // peels off and flies on an arc into its point of the first program's shape.
    float isLetterK = 1.0 - step(1.5, aKind);
    vec2 sr = pos.xy - uSheetO;
    float sca = cos(uSheetA), ssa = sin(uSheetA);
    vec2 onSheet = uSheetO + uSheetK * vec2(sca * sr.x - ssa * sr.y, ssa * sr.x + sca * sr.y) + uSheetT;
    float fl = uFlow * uShapeReady * isLetterK * clamp((uExit - uRelease.x - aLead * uRelease.y) / uRelease.z, 0.0, 1.0);
    float fe = easeInOutCubic(fl);
    vec3 a0 = vec3(onSheet, pos.z);
    vec3 b0 = vec3(aShape.x, aShape.y + uShapeDy, aShape.z);
    vec2 dd = b0.xy - a0.xy;
    vec2 ctrl = 0.5 * (a0.xy + b0.xy) + vec2(-dd.y, dd.x) * uArc * (0.55 + 0.9 * fract(aSeed * 7.31));
    float u1 = 1.0 - fe;
    pos = vec3(u1 * u1 * a0.xy + 2.0 * u1 * fe * ctrl + fe * fe * b0.xy, mix(a0.z, b0.z, fe));
    // Still on the sheet: fades with it. In flight: the duplicates fade, and all hand over at the end.
    float riding = 1.0 - smoothstep(0.0, 0.2, fl);
    float exitA = mix(1.0 - uHand, uSheetFade, riding) * mix(1.0, aKeep, smoothstep(0.35, 0.95, fl));
    // Scroll-away burst: each dot leaves at its own moment, outward + toward the camera on a curl,
    // flashing (a share of them) as it breaks off, and fading out before it is far.
    float burstSpark = 0.0;
    if (uBurst > 0.0) {
      float bl = clamp((uBurst - aSeed * 0.4) / 0.6, 0.0, 1.0);
      float be = bl * bl * (3.0 - 2.0 * bl);
      vec2 dir = normalize(aTarget.xy + vec2(aSeed - 0.5, fract(aSeed * 7.13) - 0.5) * 0.9 + 1e-4);
      pos.xy += dir * be * uBurstK.x * (0.4 + aSeed) + curl2(aTarget.xy * 1.3 + aSeed * 5.0, uTime * 0.6) * be * uBurstK.z;
      pos.z += be * uBurstK.y * (0.3 + aSeed);
      exitA *= 1.0 - smoothstep(0.45, 1.0, bl);
      float hb = fract(sin(aSeed * 311.7) * 43758.5453);
      burstSpark = step(1.0 - uBurstK.w, hb) * sin(3.14159265 * min(bl * 1.6, 1.0));
    }
    vShape = fe;

    vec4 mvPosition = modelViewMatrix * vec4(pos, 1.0);
    float dist = -mvPosition.z;
    float px = aSize * grow * uScale / max(dist, 0.001);
    px = mix(px, uShapeSize * uScale / max(dist, 0.001), fe); // on arrival: the index dots' size
    // On the emblem a dot is at most its depth inside the shape + uEdgeOver in radius, so the outline
    // dots (denser there) stay on the emblem's own pixels instead of thickening its edge.
    float rFull = 0.5 * uEmblemPx * uEmblemScale;
    float rDot = clamp(aEdge * uEdgeDepthPx * uEmblemScale + uEdgeOver, 0.75, rFull);
    px = mix(px, 2.0 * rDot, onEmblem) * (1.0 + 0.15 * pulse);
    // ELECTRIC CHARGE (intro only): random dots flash and re-pick uSparkRate times a second (jumpy,
    // like current jumping between them); then a surge runs across the finished text.
    vSpark = 0.0;
    if (uSpark > 0.0 || uSurge > -1.0) {
      float tick = floor(uIntroTime * uSparkRate);
      float h = fract(sin(aSeed * 917.3 + tick * 12.9898) * 43758.5453);
      vSpark = step(1.0 - uSpark, h) * (0.55 + 0.45 * fract(h * 37.0));
      if (uSurge > -1.0) {
        vec4 clipP = projectionMatrix * mvPosition;
        float sx = clipP.x / clipP.w * 0.5 + 0.5; // 0..1 across the screen
        float band = exp(-pow((sx - uSurge) / uSurgeW, 2.0));
        vSpark = max(vSpark, band * step(1.0 - uSurgeShare, h) + band * 0.35);
      }
      vSpark *= max(isLetter, onEmblem); // only dots that are seen (star dots only while on the emblem)
      vSpark = clamp(vSpark, 0.0, 1.0);
      px *= 1.0 + uSparkSize * vSpark;
    }
    vSpark = max(vSpark, burstSpark * isLetter);
    gl_PointSize = clamp(px, 1.0, uMaxPx);
    vSize = gl_PointSize;
    gl_Position = projectionMatrix * mvPosition;
    // Lean away from the mouse / ripple on a click, once off the emblem (on it, a moved dot would
    // uncover the crisp emblem image underneath).
    gl_Position.xy += pointerShift(gl_Position) * (1.0 - onEmblem);
    vHard = onEmblem;
    // The image layer adds a soft glow over the emblem (IntroLayer, same formula and box). An opaque dot
    // hides it, so the dot carries it while it is still on the emblem: same tint as the image at the swap.
    vec2 sp = gl_Position.xy / gl_Position.w * 0.5 * vec2(uResolution.x / uResolution.y, 1.0);
    vec2 q = sp / (vec2(uEmblemAspect, 1.0) * uEmblemHalfH * uEmblemScale);
    vGlow = uGlowCol * exp(-dot(q, q) * 1.1) * onEmblem;

    float twinkle = 1.0 - uShimmer * e * 0.25 * (0.5 + 0.5 * sin(t * 2.3 + aSeed * 60.0));
    float nearFade = smoothstep(0.3, 2.0, dist);                // fade points right at the lens
    float farFade = 1.0 - smoothstep(uFogNear, uFogFar, dist);  // fog: fade out, works on any background
    vAlpha = nearFade * farFade * twinkle * glow * uAlpha * exitA;
    vRed = step(0.5, aKind) * (1.0 - step(1.5, aKind));
    // No background stars: the "star" dots are only seen while they are part of the emblem, and fade
    // out as they leave it (the hero and the intro keep a clean dark background).
    vAlpha *= mix(1.0, onEmblem, step(1.5, aKind));
  }
`;

const fragmentShader = /* glsl */ `
  uniform vec3 uLight;
  uniform vec3 uDark;
  uniform vec3 uRedColor;
  uniform float uRedMix;
  varying float vAlpha;
  varying float vRed;
  varying float vSize;
  varying float vHard;
  varying float vLevel;
  varying vec3 vGlow;
  varying float vShape;
  uniform vec3 uShapeCol;
  uniform float uEmblemEdge;
  uniform vec3 uBackScreen; // the backdrop under the emblem (screen values); zero outside the emblem intro
  uniform vec3 uSparkCol;   // the electric charge's colour (the accent, lifted towards white)
  varying float vSpark;
  ${bgMaskGLSL}

  void main() {
    float d = length(gl_PointCoord - 0.5);
    // Round dot with a ONE-device-pixel edge (crisp at any pixel ratio); on the emblem the tuned
    // edge that matches the image at the swap; arriving at the index shape, the shape dots' disc.
    float aa = 1.0 / max(vSize, 1.0);
    float R = mix(0.5 - aa * 0.5, 0.26, vShape);
    float crisp = 1.0 - smoothstep(R - aa, R, d);
    float a = mix(crisp, smoothstep(0.5, uEmblemEdge, d), vHard) * vAlpha;
    if (a < 0.01) discard;
    // Always the opposite of the background right behind this dot.
    vec3 col = mix(uLight, uDark, bgWhite(gl_FragCoord.xy));
    col = mix(col, uRedColor, vRed * uRedMix * (1.0 - vShape)) * vLevel + vGlow;
    col = mix(col, uShapeCol, vShape); // on arrival: the index dots' colour
    col = mix(col, uSparkCol * 1.6, vSpark * (1.0 - vShape)); // the electric flash: bright emerald
    gl_FragColor = vec4(col, a);
    #include <colorspace_fragment>
    // The image layer adds its light onto the backdrop (screen values), so the image reads backdrop + light.
    // An opaque dot replaces the backdrop instead: while on the emblem it adds it back, same as the image.
    gl_FragColor.rgb += uBackScreen * vHard;
  }
`;

export default function HeroParticles({ count, detailCount = count }) {
  const points = useRef();
  // Phase C: the shape points' state (placed for `key`), and the stars fading back in after the transition.
  const exitRef = useRef({ key: "", pending: false, version: 0, starsIn: 1, wasExit: false });
  const data = useMemo(() => buildParticles(count), [count]);

  const material = useMemo(
    () =>
      new THREE.ShaderMaterial({
        vertexShader,
        fragmentShader,
        uniforms: {
          ...worldUniforms, // shared objects: inversion + resolution
          ...pointerUniforms, // shared objects (components/World/pointerField.js)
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
          uSpark: { value: 0 },
          uSparkRate: { value: EI.electric.sparkRate },
          uSparkSize: { value: EI.electric.sparkSize },
          uSurge: { value: -9 },
          uSurgeW: { value: EI.electric.surgeWidth },
          uSurgeShare: { value: EI.electric.surgeShare },
          uSparkCol: { value: new THREE.Color(colors.accentHover) }, // vivid emerald: reads against the white dots
          uEmblemHalfH: { value: 0.23 },
          uEmblemAspect: { value: emblemMeta.aspect },
          uExit: { value: 0 },
          uFlow: { value: 0 },
          uShapeReady: { value: 0 },
          uRelease: { value: new THREE.Vector3(HX.release.start, HX.release.spread, HX.release.flight) },
          uArc: { value: HX.arc },
          uSheetO: { value: new THREE.Vector2() },
          uSheetT: { value: new THREE.Vector2() },
          uSheetA: { value: 0 },
          uSheetK: { value: 1 },
          uSheetFade: { value: 1 },
          uBurst: { value: 0 },
          uBurstK: { value: new THREE.Vector4(HX.burst.spread, HX.burst.depth, HX.burst.curl, HX.burst.spark) },
          uHand: { value: 0 },
          uShapeDy: { value: 0 },
          uShapeSize: { value: journey.field.size * PLANE_K },
          uShapeCol: { value: SHAPE_DOT },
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
    // ?debug=1: window.__astraHero shows the sampling and the intro phase (tests).
    const debugHero = new URLSearchParams(window.location.search).has("debug") ? { samples: [], intro: intro.current } : null;
    if (debugHero) window.__astraHero = debugHero;

    // Emblem dots follow the letters (they are paired by position), so they are placed after every sample.
    const placeEmblem = () => {
      const pts = emblem.current;
      if (!sampled || !pts || pts === "failed" || !points.current) return;
      const geo = points.current.geometry;
      fillEmblem(geo.attributes, geo.attributes.aTarget.array, pts, count);
      intro.current.emblemReady = true;
    };

    async function resample() {
      const words = allShown("[data-hero-word]"); // not the hidden home page's copy (lib/route.js shown)
      if (!words.length) {
        // A page without the hero (/programs, loaded directly): the dots are just the background
        // stars until home shows (astra:route below samples the letters then).
        if (sampled || !points.current) return;
        const geo = points.current.geometry;
        fillScatter(geo.attributes.aScatter.array, window.innerWidth / window.innerHeight);
        geo.attributes.aTarget.array.set(geo.attributes.aScatter.array);
        geo.attributes.aScatter.needsUpdate = true;
        geo.attributes.aTarget.needsUpdate = true;
        if (intro.current.phase === "waiting") intro.current.phase = "sampled";
        return;
      }
      await waitForFont(words[0]);
      // Wait one ticker frame so the layout change above has been applied.
      await new Promise((resolve) => gsap.ticker.add(resolve, true));
      if (cancelled || !points.current) return;
      // Measure the letters where they sit at rest. Loaded part-way down the page, the hero sheet is
      // already tilted away (components/Story/HeroExit.jsx): measured like that, the letters are off
      // screen, nothing is sampled and the headline stays blank when you scroll back up. So the
      // sheet's transform is lifted for this synchronous read only (no paint happens in between).
      const sheet = document.getElementById("top");
      const tf = sheet?.style.transform ?? "";
      if (sheet && tf) sheet.style.transform = "none";
      const sample = sampleWords(words);
      if (sheet && tf) sheet.style.transform = tf;
      if (debugHero) debugHero.samples.push({ at: Math.round(performance.now()), lit: sample?.lit.length ?? 0, w: window.innerWidth, h: window.innerHeight });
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
      exitRef.current.version += 1; // the shape points are paired with the letters: place them again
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
    // Back on home from /programs (lib/route.js): its letters are on the page again.
    const onRoute = (e) => e.detail?.page === "home" && resample();
    window.addEventListener(ROUTE_EVENT, onRoute);
    // Self-heal: if the letters could not be measured when sampled (hidden, not laid out yet: the
    // canvas rebuilt after a phone took its GPU context away, a page change mid-way), the hero was
    // left as plain stars with nothing to try again. Until a sample succeeds, look again now and then.
    let busy = false;
    const heal = setInterval(async () => {
      if (sampled || busy || document.hidden || !allShown("[data-hero-word]").length) return;
      busy = true;
      try {
        await resample();
        // Found late, while the stars were already up: form the headline from them (Menu Home's replay).
        if (sampled && intro.current.phase === "running") storyStatus.replayHero = true;
      } finally {
        busy = false;
      }
    }, hero.resampleRetryMs);
    return () => {
      cancelled = true;
      clearInterval(heal);
      clearTimeout(timer);
      window.removeEventListener("resize", onResize);
      window.removeEventListener(ROUTE_EVENT, onRoute);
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
          // A long frame or a hidden tab never jumps ahead; the ENTER hold stops the clock (lib/intro.js).
          introStatus.t = gateClamp(introStatus.t + Math.min(delta, scrollSmoothing.maxDelta));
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
      u.uSpark.value = fr.spark;
      u.uSurge.value = fr.surge;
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
      u.uSpark.value = 0;
      u.uSurge.value = -9;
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

    /* ---- phase C: hero -> index (lib/heroExit.js) ---- */
    const ex = exitState;
    const xr = exitRef.current;
    const nDetail = Math.min(count, detailCount, qualityLive.detail ?? Infinity);
    const shapeKey = () => {
      const r = indexState.rect;
      if (!r || !xr.version) return null;
      return `${xr.version}|${Math.round(r.left)},${Math.round(r.top)},${Math.round(r.width)},${Math.round(r.height)}|${window.innerWidth}x${window.innerHeight}|${ex.firstId}`;
    };
    if (ex.enabled && ex.live && running) {
      const key = shapeKey();
      const urgent = ex.state === "out" || ex.state === "in";
      // Placed ahead of time, in an idle moment once the headline is formed (sampling the shape can
      // take 10-30ms on a slow phone); only if a gesture comes first is it done in that frame.
      if (key && key !== xr.key && (urgent || (!xr.pending && form >= 1))) {
        const place = () => {
          xr.pending = false;
          const k = shapeKey();
          const geo = points.current?.geometry;
          if (!k || k === xr.key || !geo) return;
          const sample = indexShape(count, nDetail, ex.firstId);
          const ok = !!sample && placeShape(geo.attributes, count, sample.points, nDetail, geo.attributes.aSeed.array);
          xr.key = k;
          points.current.material.uniforms.uShapeReady.value = ok ? 1 : 0;
        };
        if (urgent) place();
        else {
          xr.pending = true;
          if (window.requestIdleCallback) window.requestIdleCallback(place, { timeout: 600 });
          else setTimeout(place, 200);
        }
      }
    }
    if (!ex.enabled || ex.state === "index") {
      // As before phase C (the scene at the hold, the letters long gone); the few background stars
      // fade back in after the transition instead of popping.
      xr.starsIn = xr.wasExit ? Math.min(1, xr.starsIn + Math.min(delta, 0.1) / 0.6) : 1;
      u.uExit.value = 0;
      u.uFlow.value = 0;
      u.uSheetA.value = 0;
      u.uSheetK.value = 1;
      u.uSheetT.value.set(0, 0);
      u.uSheetFade.value = xr.starsIn;
      u.uHand.value = 0;
      u.uBurst.value = 0;
    } else {
      xr.wasExit = true;
      xr.starsIn = 0;
      const W = state.size.width;
      const H = state.size.height;
      const k = worldPerPx();
      const sh = ex.sheet;
      u.uExit.value = ex.p;
      u.uFlow.value = ex.flow;
      u.uSheetO.value.set((-W / 2) * k, (-H / 2) * k);
      u.uSheetA.value = (-sh.rotation * Math.PI) / 180; // CSS turns clockwise with y down; the world has y up
      u.uSheetK.value = sh.scale;
      u.uSheetT.value.set(sh.x * k, -sh.y * k);
      u.uSheetFade.value = sh.opacity;
      u.uHand.value = ex.flow ? ex.fieldAlpha : 0;
      u.uBurst.value = ex.burst;
      u.uShapeDy.value = -indexState.offsetY * k;
    }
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
        <bufferAttribute attach="attributes-aShape" args={[data.shape, 3]} />
        <bufferAttribute attach="attributes-aLead" args={[data.lead, 1]} />
        <bufferAttribute attach="attributes-aKeep" args={[data.keep, 1]} />
      </bufferGeometry>
    </points>
  );
}
