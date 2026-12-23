/**
 * THE INTRO, "LIGHTS UP" (2026-12-22). One continuous camera move on a dark stage, ~16 s, no cuts:
 *
 *   0.0 -  0.8  BLACKOUT  the loader's lamp has just gone out
 *   0.8 -  4.9  STRIKES   five spotlights hit the five giant letters of ASTRA, one squad each; the LED
 *                         wall behind them cuts to that squad's photo from last year
 *   4.9 -  8.4  CROWD     the camera swings round behind the letters: the audience, phone lights up,
 *                         and the lights link into a constellation
 *   8.4 - 10.7  LIGHTS UP back to the front over the crowd: 2027 rises out of the stage, every light on
 *  10.7 - 12.7  THE HOLD  from among the audience: people holding up their phones, the lit stage behind
 *  12.7 - 14.6  the stage lights go down, then the crowd slowly fades
 *  14.6 - 15.8  LANDING   the letters land EXACTLY on the hero's title (measured from the page), the
 *                         canvas fades and the real hero is simply there
 *
 * Space: the letters stand in CSS pixels (1 unit = 1 px on the landing frame, screen centre = 0,0,0).
 * The stage around them is a group scaled so 1 unit = the title's font size ("u"), with its origin on
 * the floor under the middle of ASTRA. All camera keys below are in those stage units.
 * Every frame is a pure function of the time t, so Skip can jump, a hidden tab can pause and a slow
 * phone drops frames, never time.
 * Contract (CinematicIntro.jsx): mountCinematicIntro(root, onDone, media) -> dispose().
 */
import * as THREE from "three";
import { TextGeometry } from "three/examples/jsm/geometries/TextGeometry.js";
import { toCreasedNormals } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { Font } from "three/examples/jsm/loaders/FontLoader.js";
import gsap from "gsap";
import { ease } from "@/lib/motion";
import { colors } from "@/lib/theme";
import { getLenis } from "@/lib/scrollStore";
import fontData from "./astraFont.json";

const DIR = "/intro/stage";
// One strike per letter of ASTRA. focus: where the subject is in the photo (0..1, from the bottom left).
const SQUADS = [
  { name: "Arts", photo: "arts", focus: [0.44, 0.5], wideY: 0.67, spill: "#b45cc8" },
  { name: "Tech", photo: "tech", focus: [0.36, 0.55], wideY: 0.55, spill: "#c9b48e" },
  { name: "Gaming", photo: "gaming", focus: [0.55, 0.5], wideY: 0.5, spill: "#8a6a4c" },
  { name: "Business", photo: "business", focus: [0.33, 0.6], wideY: 0.62, spill: "#8f8ba6" },
  { name: "Fun", photo: "fun", focus: [0.56, 0.55], wideY: 0.56, spill: "#d9a860" },
];
const FINALE = { photo: "finale", focus: [0.5, 0.5], spill: "#d8453c" };
export const MEDIA = {
  photos: [...SQUADS, FINALE].map((s) => `${DIR}/${s.photo}.webp`),
  videos: [],
};

// The film's beats (seconds).
const T = { strike: 0.8, beat: 0.82, turn: 4.9, crowd: 5.7, front: 8.4, rise: 8.7, hold: 10.7, dim: 12.7, land: 14.6, end: 15.8 };
// Skip (or a scroll) during the film jumps here: the title is complete, the camera settling.
const JUMP_TO = T.land - 1.1;
const LAND_FOV = 30;
const INK = "#06100b"; // the hero's own background (fresh.css .fxw)
const WALL_Z = -2.4;
const EDGE_Z = 1.25; // the front edge of the stage
const PIT = 1; // how far the audience's floor is below the stage

const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
const ramp = (t, a, b) => clamp01((t - a) / (b - a));
const mix = (a, b, p) => a + (b - a) * p;
const easeOut = gsap.parseEase(ease.out);
const easeInOut = gsap.parseEase(ease.inOut);
const easeExpo = gsap.parseEase(ease.expo);
const easeIn = (p) => p * p * p;
const strikeAt = (i) => T.strike + i * T.beat;
// A lamp being struck: on at once, one dip, then steady.
const struck = (t, s) => (t < s ? 0 : t < s + 0.05 ? 1.5 : t < s + 0.1 ? 0.35 : 1 + 0.7 * (1 - easeOut(ramp(t, s + 0.1, s + 0.7))));
const rgb = (hex) => new THREE.Color().setStyle(hex, THREE.LinearSRGBColorSpace); // raw sRGB values, as the shaders write them

/* ---------------------------------------------------------------- shaders
   Outputs are written raw: photos and colours are already sRGB. */
// The hero title's own gradient (fresh.css .fxw-title, 176deg), which the letters turn into on landing.
const GRAD = /* glsl */ `
uniform vec4 uRect;
vec3 titleGrad(vec2 w){
  vec2 p = vec2(w.x - uRect.x, uRect.y - w.y);
  vec2 dir = vec2(0.069756, 0.997564);
  float len = abs(uRect.z * dir.x) + abs(uRect.w * dir.y);
  float g = dot(p - uRect.zw * 0.5, dir) / len + 0.5;
  vec3 c = vec3(250., 250., 250.);
  c = mix(c, vec3(246., 251., 247.), smoothstep(0.16, 0.44, g));
  c = mix(c, vec3(233., 246., 237.), smoothstep(0.44, 0.65, g));
  c = mix(c, vec3(201., 231., 211.), smoothstep(0.65, 0.88, g));
  return mix(c, vec3(185., 217., 196.), smoothstep(0.88, 1.0, g)) / 255.0;
}`;
const LETTER_VERT = /* glsl */ `
varying vec3 vW, vN;
void main(){
  vec4 w = modelMatrix * vec4(position, 1.0);
  vW = w.xyz;
  vN = mat3(modelMatrix) * normal;
  gl_Position = projectionMatrix * viewMatrix * w;
}`;
// Brushed steel under one spotlight, the LED wall behind and the hall in front.
const LETTER_FRAG = /* glsl */ `
uniform vec3 uO, uSpill; uniform float uU, uOn, uX, uLed, uHall, uLit, uMirror, uStage, uTurn;
varying vec3 vW, vN;
${GRAD}
float strip(float v, float c, float w){ return smoothstep(w, 0.0, abs(v - c)); }
void main(){
  vec3 P = (vW - uO) / uU, C = (cameraPosition - uO) / uU, N = normalize(vN);
  if (uMirror > 0.5) { P.y = -P.y; C.y = -C.y; N.y = -N.y; }
  if (P.y < 0.0) discard; // still under the stage
  vec3 V = normalize(C - P), R = reflect(-V, N);
  vec3 toLamp = vec3(uX, 3.4, 1.5) - P;
  vec3 L = normalize(toLamp);
  float cone = smoothstep(0.62, 0.1, length(P.xz - vec2(uX, 0.0)) * 0.9);
  float diff = max(dot(N, L), 0.0);
  float spec = pow(max(dot(R, L), 0.0), 26.0);
  // A small studio reflected in the metal: two long softboxes and a low one.
  float studio = strip(R.y, 0.52 + 0.1 * sin(uTurn), 0.2) + 0.8 * strip(R.x, 0.6 * cos(uTurn * 0.7), 0.16) * step(0.0, R.z) + 0.4 * strip(R.y, -0.35, 0.12);
  float rim = pow(1.0 - max(dot(N, V), 0.0), 3.0);
  float tall = smoothstep(-0.1, 1.0, P.y);
  vec3 steel = vec3(0.8, 0.86, 0.84);
  vec3 c = steel * 0.018;
  c += uOn * cone * (steel * (0.36 + 1.35 * diff) * mix(0.5, 1.16, tall) + vec3(1.0, 0.97, 0.9) * (0.9 * spec + 0.36 * studio));
  c += uLed * uSpill * (0.55 * max(-N.z, 0.0) + 0.55 * rim + 0.22 * abs(N.x));
  c += uHall * vec3(0.75, 0.95, 0.85) * (0.05 * max(N.z, 0.0) + 0.65 * rim + 0.12 * studio);
  c = c / (1.0 + 0.22 * dot(c, vec3(0.333)));
  c = mix(c, titleGrad(vW.xy), uLit);
  if (uMirror > 0.5) c *= uStage * 0.85 * exp(-P.y * 1.3);
  gl_FragColor = vec4(c, 1.0);
}`;
const LOCAL_VERT = /* glsl */ `
varying vec2 vUv; varying vec3 vP;
void main(){ vUv = uv; vP = (modelMatrix * vec4(position, 1.0)).xyz; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;
// The LED wall: the photo in round pixels (they melt together when too small to see).
const WALL_FRAG = /* glsl */ `
uniform sampler2D map; uniform vec2 uCover, uFocus, uSize; uniform vec3 uInk; uniform float uPower, uZoom, uMirror, uSeed;
varying vec2 vUv;
void main(){
  vec2 grid = floor(uSize * 58.0), cell = vUv * grid;
  vec2 half_ = uCover / uZoom * 0.5;
  vec2 f = clamp(uFocus, half_, 1.0 - half_);
  float seen = 1.0 - smoothstep(0.28, 0.6, max(fwidth(cell.x), fwidth(cell.y)));
  vec2 at = mix(vUv, (floor(cell) + 0.5) / grid, seen * 0.7);
  vec3 c = texture2D(map, (at - 0.5) * uCover / uZoom + f).rgb;
  float dot_ = smoothstep(0.62, 0.3, length(fract(cell) - 0.5));
  c = pow(c, vec3(1.18)) * mix(1.0, 0.35 + 0.95 * dot_, seen);
  // Cabinet seams, like the panels a real wall is built from.
  vec2 cab = abs(fract(vUv * vec2(8.0, 5.0)) - 0.5);
  c *= 1.0 - 0.35 * step(0.494, max(cab.x, cab.y));
  c *= 0.93 + 0.07 * sin(vUv.y * 40.0 + uSeed);
  c *= uPower;
  if (uMirror > 0.5) c *= 0.5 * smoothstep(1.0, 0.1, vUv.y);
  gl_FragColor = vec4(uInk * (1.0 - min(uPower, 1.0)) + c, 1.0);
}`;
// The floor: dark lacquer over the reflections, with a pool of light under each struck letter.
const FLOOR_FRAG = /* glsl */ `
uniform vec3 uO, uInk, uSpill; uniform float uU, uLed, uStage, uPoolX[9], uPool[9];
varying vec3 vP;
void main(){
  vec3 P = (vP - uO) / uU, V = normalize((cameraPosition - vP) / uU);
  float graze = pow(1.0 - max(V.y, 0.0), 4.0);
  vec3 c = uInk * 0.8;
  float light = 0.0;
  for (int i = 0; i < 9; i++) {
    vec2 d = (P.xz - vec2(uPoolX[i], 0.12)) * vec2(1.0, 0.85);
    light += uPool[i] * (exp(-dot(d, d) * 9.0) + 0.12 * exp(-dot(d, d) * 1.6));
  }
  light /= 1.0 + 0.4 * light;
  float plank = 0.92 + 0.08 * step(0.03, fract(P.x * 2.5));
  c += vec3(0.86, 0.92, 0.86) * light * 0.46 * plank;
  c += uSpill * uLed * 0.12 * smoothstep(0.6, ${WALL_Z.toFixed(1)}, P.z);
  float a = clamp(0.8 - 0.4 * graze + 0.1 * light, 0.0, 1.0);
  float far = smoothstep(3.0, 6.5, abs(P.x));
  gl_FragColor = vec4(mix(uInk, c, uStage * (1.0 - far)), mix(1.0, a, uStage * (1.0 - far)));
}`;
const LIP_FRAG = /* glsl */ `
uniform vec3 uInk, uAccent; uniform float uStage, uHall; varying vec2 vUv;
void main(){
  float line = smoothstep(0.022, 0.0, abs(vUv.y - 0.955)) * (1.0 - smoothstep(0.25, 0.48, abs(vUv.x - 0.5)));
  gl_FragColor = vec4(uInk * mix(1.0, 0.55, uStage) + uAccent * line * 0.9 * uHall * uStage, 1.0);
}`;
const BEAM_VERT = /* glsl */ `
varying float vH; varying vec3 vW, vN;
void main(){
  vH = uv.y; vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz;
  vN = normalize(mat3(modelMatrix) * normal);
  gl_Position = projectionMatrix * viewMatrix * w;
}`;
const BEAM_FRAG = /* glsl */ `
uniform vec3 uColor; uniform float uPower, uU, uTime; varying float vH; varying vec3 vW, vN;
void main(){
  vec3 V = normalize(cameraPosition - vW), p = vW / uU;
  float body = pow(abs(dot(normalize(vN), V)), 2.4);
  float haze = 0.8 + 0.2 * sin(p.x * 5.0 + p.y * 3.0 - uTime * 0.9) * sin(p.y * 4.0 + p.z * 6.0 + uTime * 0.6);
  float near = smoothstep(0.15, 0.9, length(cameraPosition - vW) / uU);
  gl_FragColor = vec4(uColor * uPower * body * haze * near * (0.12 + 0.88 * vH * vH), 1.0);
}`;
// One audience member. The raised hand (and its phone light) sways: body, light and link share handAt().
const PERSON = /* glsl */ `
attribute vec3 aPos; attribute vec4 aSeed; // seed: phase, scale, raised hand (-1 0 1), brightness
uniform float uTime;
const float BODY = 0.3;
float bob(){ return 0.035 * abs(sin(uTime * 3.6 + aSeed.x * 0.8)); }
vec2 handAt(){ return vec2(aSeed.z * 0.5 + 0.16 * sin(uTime * 1.9 + aSeed.x * 0.35), 1.98); }
vec3 lightAt(){
  vec2 h = handAt() * BODY * aSeed.y;
  return aPos + vec3(h.x, h.y + bob(), 0.0);
}`;
const CROWD_VERT = /* glsl */ `
${PERSON}
varying vec2 vQ; varying vec2 vHand; varying float vUp, vNear, vFrontLit, vStageSide, vHair;
void main(){
  vQ = vec2(position.x * 2.4, mix(-3.2, 2.4, position.y)); // down to the feet and past them: no cut-off bodies
  vHand = handAt(); vUp = aSeed.z; vHair = aSeed.w;
  vec3 p = aPos + vec3(vQ * BODY * aSeed.y, 0.0); p.y += bob();
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  vec4 w = modelMatrix * vec4(p, 1.0);
  // Seen from the stage, the front rows catch its light; the back rows are only their phone lights.
  vStageSide = step(cameraPosition.z, w.z);
  vFrontLit = vStageSide * (0.08 + 0.92 * exp(-(aPos.z - 1.6) * 0.6)) * smoothstep(8.0, 1.5, abs(aPos.x));
  float u = length(modelMatrix[0].xyz);
  vNear = smoothstep(0.35, 1.0, -mv.z / u);
  gl_Position = projectionMatrix * mv;
}`;
const CROWD_FRAG = /* glsl */ `
uniform vec3 uInk, uGlow; uniform float uStage, uHall; varying vec2 vQ, vHand; varying float vUp, vNear, vFrontLit, vStageSide, vHair;
// A limb that tapers from ra to rb.
float limb(vec2 p, vec2 a, vec2 b, float ra, float rb){ vec2 q = p - a, d = b - a; float h = clamp(dot(q, d) / dot(d, d), 0.0, 1.0); return length(q - d * h) - mix(ra, rb, h); }
float box(vec2 p, vec2 b, float r){ vec2 q = abs(p) - b + r; return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r; }
void main(){
  float head = (length((vQ - vec2(0.0, 1.36)) / vec2(0.82, 1.0)) - 0.23) * 0.9;
  if (vHair > 0.4) head = min(head, box(vQ - vec2(0.0, 1.2), vec2(0.215, 0.33), 0.19)); // long hair
  float torso = min((length((vQ - vec2(0.0, 0.42)) / vec2(0.5, 0.62)) - 1.0) * 0.5, box(vQ - vec2(0.0, -1.6), vec2(0.42, 2.45), 0.2));
  float d = min(min(head, torso), limb(vQ, vec2(0.0, 0.9), vec2(0.0, 1.25), 0.13, 0.09));
  float phone = 1.0;
  if (abs(vUp) > 0.5) {
    vec2 elbow = vec2(vUp * 0.6, 1.3), hand = vHand - vec2(0.0, 0.2);
    d = min(d, min(limb(vQ, vec2(vUp * 0.36, 0.82), elbow, 0.12, 0.08), limb(vQ, elbow, hand, 0.075, 0.045)));
    d = min(d, length((vQ - hand) / vec2(1.0, 1.2)) - 0.068);
    phone = box(vQ - vHand + vec2(0.0, 0.02), vec2(0.074, 0.135), 0.025);
    d = min(d, phone);
  }
  float aa = max(fwidth(d), 0.0001);
  float a = smoothstep(aa, -aa, d) * vNear;
  if (a < 0.02) discard;
  // Backlit: flat dark figures with a thin edge of stage light on top.
  vec2 up = vec2(dFdx(d), dFdy(d));
  float rim = smoothstep(-0.045, 0.0, d) * smoothstep(0.8, 1.5, vQ.y) * mix(0.12, 1.0, smoothstep(-0.1, 0.9, up.y / max(length(up), 1e-5)));
  vec3 c = uInk * 0.4 + uGlow * uHall * (0.36 * rim + 0.012 + vFrontLit * 0.36 * smoothstep(-0.1, 1.6, vQ.y));
  // From behind you see the screens of the phones.
  float screen = smoothstep(aa, -aa, phone + 0.018) * (1.0 - vStageSide);
  c = mix(c, mix(vec3(0.62, 0.86, 0.74), vec3(0.95, 1.0, 0.97), smoothstep(-0.15, 0.15, vQ.y - vHand.y)) * uHall * mix(1.0, 0.5, fract(vHair * 7.0)), screen);
  gl_FragColor = vec4(mix(uInk, c, uStage), a * uStage);
}`;
const PHONE_VERT = /* glsl */ `
${PERSON}
attribute vec3 aColor; uniform float uScale, uPower, uStage; varying vec3 vC; varying float vCore;
void main(){
  vec4 mv = modelViewMatrix * vec4(lightAt(), 1.0);
  float u = length(modelMatrix[0].xyz), z = max(-mv.z / u, 0.05);
  gl_PointSize = min(0.24 * uScale / z, uScale * 0.12);
  float wake = smoothstep(aSeed.w, aSeed.w + 0.12, uPower);
  float behind = step((modelMatrix * vec4(aPos, 1.0)).z, cameraPosition.z);
  vCore = 1.0 - behind;
  vC = aColor * mix(1.0, 0.75, behind) * wake * (0.8 + 0.2 * sin(uTime * 5.0 + aSeed.x * 7.0)) * smoothstep(0.4, 1.4, z) * uStage;
  gl_Position = projectionMatrix * mv;
}`;
const GLOW_FRAG = /* glsl */ `
varying vec3 vC; varying float vCore;
void main(){
  float d = length(gl_PointCoord - 0.5) * 2.0;
  float core = vCore * smoothstep(0.2, 0.08, d), halo = pow(max(1.0 - d, 0.0), 3.0);
  gl_FragColor = vec4(mix(vC, vec3(dot(vC, vec3(0.4))), core * 0.5) * (core + halo * 0.42), 1.0);
}`;
const LINK_VERT = /* glsl */ `
${PERSON}
attribute float aT; varying float vT;
void main(){ vT = aT; gl_Position = projectionMatrix * modelViewMatrix * vec4(lightAt(), 1.0); }`;
const LINK_FRAG = /* glsl */ `
uniform vec3 uColor; uniform float uDraw, uPower; varying float vT;
void main(){ if (vT > uDraw) discard; gl_FragColor = vec4(uColor * uPower * (0.6 + 0.9 * smoothstep(uDraw - 0.06, uDraw, vT)), 1.0); }`;
const LAMP_VERT = /* glsl */ `
attribute vec3 aColor; attribute float aPower, aSize; uniform float uScale; varying vec3 vC; varying float vCore;
void main(){
  vCore = 1.0;
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  float z = max(-mv.z / length(modelMatrix[0].xyz), 0.3);
  gl_PointSize = min(aSize * uScale / z, uScale * 0.55);
  vC = aColor * aPower;
  gl_Position = projectionMatrix * mv;
}`;
const CONFETTI_VERT = /* glsl */ `
attribute vec3 aFrom, aVel; attribute vec4 aSpin; attribute vec3 aColor; uniform float uAge; varying vec3 vC;
void main(){
  float a = max(uAge - aSpin.w, 0.0);
  float drag = (1.0 - exp(-a * 1.9)) / 1.9;
  vec3 p = aFrom + aVel * drag + vec3(0.07 * sin(a * 3.0 + aSpin.x), -0.2 * a * a / (1.0 + 0.35 * a), 0.0);
  float r = aSpin.x + a * aSpin.y, k = aSpin.z + a * aSpin.y * 1.3;
  vec2 q = position.xy * vec2(0.03, 0.05);
  q = mat2(cos(r), sin(r), -sin(r), cos(r)) * vec2(q.x, q.y * cos(k));
  p += vec3(q, 0.03 * sin(k) * position.y);
  vC = aColor * (0.55 + 0.45 * abs(cos(k)));
  gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0) * step(0.001, a);
}`;
const CONFETTI_FRAG = /* glsl */ `uniform float uStage; varying vec3 vC; void main(){ gl_FragColor = vec4(vC, uStage); }`;

export function mountCinematicIntro(root, onDone, assets = MEDIA) {
  const events = new AbortController();
  const { signal } = events;
  const reduced = matchMedia("(prefers-reduced-motion: reduce)");
  const html = document.documentElement;
  const skip = root.querySelector("[data-cinematic-skip]");
  const loader = root.querySelector("[data-loader]");
  const phone = matchMedia("(pointer: coarse)").matches || innerWidth < 760;

  let active = true;
  let raf = 0;
  let started = 0;
  let stopped = false;
  let held = 0;
  let quietUntil = 0;
  let inputY = null;
  let landed = false;
  let ready = false;
  let jumpWhenReady = false;
  const disposables = [];
  const keep = (o) => (disposables.push(o), o);
  // Seeded random, so every visit builds the same show.
  let seed = 20270205;
  const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;

  // ---- renderer
  const canvas = document.createElement("canvas");
  canvas.className = "astra-film-canvas";
  canvas.setAttribute("aria-hidden", "true");
  root.insertBefore(canvas, loader || null);
  let renderer = null;
  if (!reduced.matches) {
    try {
      renderer = new THREE.WebGLRenderer({
        canvas,
        antialias: true,
        preserveDrawingBuffer: process.env.NODE_ENV === "development",
        powerPreference: "high-performance",
      });
    } catch {
      /* no WebGL: the hero simply shows */
    }
  }
  if (!renderer) {
    canvas.remove();
    onDone({});
    return () => {};
  }
  let pixelRatio = Math.min(window.devicePixelRatio || 1, phone ? 2 : 1.75);
  renderer.setPixelRatio(pixelRatio);
  renderer.outputColorSpace = THREE.LinearSRGBColorSpace; // the shaders write sRGB themselves
  const ink = rgb(INK);
  renderer.setClearColor(ink, 1);
  let W = root.clientWidth || innerWidth;
  let H = innerHeight;
  const isTall = () => W < H;

  // ---- the words (only the college; the squads are shown by their photos), as plain DOM over the canvas (sharp at any size)
  const words = document.createElement("div");
  words.className = "astra-film-words";
  words.setAttribute("aria-hidden", "true");
  const cards = [
    { lines: ["Don Bosco College"], sub: "Mampetta", from: T.crowd + 0.3, to: T.front - 0.2 },
  ].map((c) => {
    const el = document.createElement("p");
    el.className = "astra-film-word";
    const row = (cls, text) => {
      const span = document.createElement("span");
      span.className = cls;
      const b = document.createElement("b");
      b.textContent = text;
      span.append(b);
      el.append(span);
      return b;
    };
    const rows = c.lines.map((l) => row("astra-film-line", l));
    if (c.sub) rows.push(row("astra-film-sub", c.sub));
    words.append(el);
    return { ...c, el, rows };
  });
  root.insertBefore(words, loader || null);

  // ---- photos: decoded off the main thread, uploaded before the clock starts
  const photos = assets.photos.map((src) => {
    const tex = keep(new THREE.Texture());
    tex.colorSpace = THREE.NoColorSpace;
    tex.anisotropy = Math.min(4, renderer.capabilities.getMaxAnisotropy());
    tex.userData.aspect = 1.5;
    const img = new Image();
    img.src = src;
    const done = img
      .decode()
      .then(() => {
        if (!active) return;
        tex.image = img;
        tex.userData.aspect = img.naturalWidth / img.naturalHeight;
        tex.needsUpdate = true;
        renderer.initTexture(tex);
      })
      .catch(() => {});
    return { tex, done };
  });

  // ======== the set
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(LAND_FOV, W / H, 1, 60000);
  const set = new THREE.Group();
  scene.add(set);
  const shared = {
    uO: { value: new THREE.Vector3() },
    uU: { value: 100 },
    uInk: { value: ink },
    uSpill: { value: new THREE.Color(0) },
    uLed: { value: 0 },
    uHall: { value: 0 },
    uStage: { value: 1 },
    uTime: { value: 0 },
    uScale: { value: 1 },
    uRect: { value: new THREE.Vector4(0, 0, 1, 1) },
    uLit: { value: 0 },
    uTurn: { value: 0 },
  };
  const shader = (vertexShader, fragmentShader, uniforms = {}, more = {}) =>
    keep(new THREE.ShaderMaterial({ vertexShader, fragmentShader, uniforms: { ...shared, ...uniforms }, ...more }));
  const GLOW = { transparent: true, depthWrite: false, blending: THREE.AdditiveBlending };
  const add = (geometry, material, order, parent = set, Type = THREE.Mesh) => {
    const m = new Type(keep(geometry), material);
    m.renderOrder = order;
    m.frustumCulled = false;
    parent.add(m);
    return m;
  };
  const tint = { white: rgb("#fff6e6"), accent: rgb(colors.accent), steel: rgb(colors.steel), gold: rgb(colors.gold) };

  // ---- the LED wall and its reflection
  const wallU = {
    map: { value: photos[0].tex },
    uCover: { value: new THREE.Vector2(1, 1) },
    uFocus: { value: new THREE.Vector2(0.5, 0.5) },
    uSize: { value: new THREE.Vector2(1, 1) },
    uPower: { value: 0 },
    uZoom: { value: 1 },
    uSeed: { value: 0 },
  };
  const wallGeo = new THREE.PlaneGeometry(1, 1);
  const wall = add(wallGeo, shader(LOCAL_VERT, WALL_FRAG, { ...wallU, uMirror: { value: 0 } }), 3);
  const wallMirror = add(wallGeo, shader(LOCAL_VERT, WALL_FRAG, { ...wallU, uMirror: { value: 1 } }), 0);
  let wallBox = { w: 4.7, h: 2.2, y: 0.16 };

  // ---- the floor and the front of the stage
  const pools = { uPoolX: { value: new Array(9).fill(0) }, uPool: { value: new Array(9).fill(0) } };
  const floor = add(new THREE.PlaneGeometry(18, EDGE_Z + 5), shader(LOCAL_VERT, FLOOR_FRAG, pools, { transparent: true, depthWrite: true }), 1);
  floor.rotation.x = -Math.PI / 2;
  floor.position.z = (EDGE_Z - 5) / 2;
  const lip = add(new THREE.PlaneGeometry(18, PIT * 1.6), shader(LOCAL_VERT, LIP_FRAG, { uAccent: { value: tint.accent } }), 2);
  lip.position.set(0, -PIT * 0.8, EDGE_Z);

  // ---- beams: one over each letter of ASTRA, and a fan from behind for the end
  const beam = (color, radius, length) => {
    const geo = new THREE.CylinderGeometry(0.03, radius, length, 40, 1, true);
    geo.translate(0, -length / 2, 0); // hangs from its lamp
    const mat = shader(BEAM_VERT, BEAM_FRAG, { uColor: { value: color }, uPower: { value: 0 } }, { ...GLOW, side: THREE.DoubleSide });
    return add(geo, mat, 6);
  };
  const LAMP_Y = 3.3;
  const spots = SQUADS.map(() => {
    const b = beam(tint.white, 0.4, LAMP_Y);
    b.position.set(0, LAMP_Y, 0.05);
    return b;
  });
  const FAN = 8;
  const fan = Array.from({ length: FAN }, (_, i) => {
    const b = beam([tint.accent, tint.white, tint.gold, tint.accent][i % 4], 0.5, 6);
    b.position.set(0, 0.02, WALL_Z + 0.5);
    return b;
  });

  // ---- lamps: the glare of every lamp head, and of the follow spots at the back of the hall
  const HALL_LAMPS = 3;
  const lampCount = SQUADS.length + HALL_LAMPS;
  const lampGeo = new THREE.BufferGeometry();
  const lampAttr = (name, size) => {
    const a = new THREE.BufferAttribute(new Float32Array(lampCount * size), size);
    lampGeo.setAttribute(name, a);
    return a;
  };
  const lampPos = lampAttr("position", 3);
  const lampCol = lampAttr("aColor", 3);
  const lampPow = lampAttr("aPower", 1);
  const lampSize = lampAttr("aSize", 1);
  for (let i = 0; i < lampCount; i++) {
    const c = i < SQUADS.length ? tint.white : i === lampCount - 2 ? tint.accent : tint.white;
    lampCol.setXYZ(i, c.r, c.g, c.b);
    lampSize.setX(i, i < SQUADS.length ? 0.8 : 3.2);
  }
  add(lampGeo, shader(LAMP_VERT, GLOW_FRAG, {}, GLOW), 7, set, THREE.Points);

  // ---- the audience
  const house = { uStage: { value: 1 }, uHall: { value: 0 } };
  const PEOPLE = phone ? 460 : 1100;
  const quad = new THREE.PlaneGeometry(1, 1).translate(0, 0.5, 0);
  const crowdGeo = new THREE.InstancedBufferGeometry();
  crowdGeo.index = quad.index;
  crowdGeo.setAttribute("position", quad.attributes.position);
  const crowdPos = new THREE.InstancedBufferAttribute(new Float32Array(PEOPLE * 3), 3);
  const crowdSeed = new THREE.InstancedBufferAttribute(new Float32Array(PEOPLE * 4), 4);
  for (let i = 0; i < PEOPLE; i++) crowdSeed.setXYZW(i, rand() * 6.28, 0.86 + rand() * 0.3, rand() < 0.68 ? (rand() < 0.5 ? -1 : 1) : 0, rand() * 0.8);
  crowdGeo.setAttribute("aPos", crowdPos);
  crowdGeo.setAttribute("aSeed", crowdSeed);
  const crowd = add(crowdGeo, shader(CROWD_VERT, CROWD_FRAG, { uGlow: { value: rgb("#a9c9b8") }, ...house }, { transparent: true, depthWrite: true, side: THREE.DoubleSide }), 4);
  const holders = [];
  for (let i = 0; i < PEOPLE; i++) if (crowdSeed.getZ(i) !== 0) holders.push(i);
  // The phone lights, on the same hands (positions are filled in by placeCrowd).
  const phoneGeo = new THREE.BufferGeometry();
  const phonePos = new THREE.BufferAttribute(new Float32Array(holders.length * 3), 3);
  const phoneSeed = new THREE.BufferAttribute(new Float32Array(holders.length * 4), 4);
  const phoneCol = new THREE.BufferAttribute(new Float32Array(holders.length * 3), 3);
  phoneGeo.setAttribute("position", phonePos);
  phoneGeo.setAttribute("aPos", phonePos);
  phoneGeo.setAttribute("aSeed", phoneSeed);
  phoneGeo.setAttribute("aColor", phoneCol);
  holders.forEach((p, k) => {
    phoneSeed.setXYZW(k, crowdSeed.getX(p), crowdSeed.getY(p), crowdSeed.getZ(p), crowdSeed.getW(p));
    const r = rand();
    const c = r < 0.6 ? tint.white : r < 0.85 ? tint.accent : tint.gold;
    phoneCol.setXYZ(k, c.r, c.g, c.b);
  });
  const phoneU = { uPower: { value: 0 }, uStage: house.uStage };
  const phones = add(phoneGeo, shader(PHONE_VERT, GLOW_FRAG, phoneU, GLOW), 8, set, THREE.Points);
  // The constellation: a line through some of those lights.
  const LINKS = 15;
  const linkGeo = new THREE.BufferGeometry();
  const linkPos = new THREE.BufferAttribute(new Float32Array(LINKS * 6), 3);
  const linkSeed = new THREE.BufferAttribute(new Float32Array(LINKS * 8), 4);
  const linkT = new THREE.BufferAttribute(new Float32Array(LINKS * 2), 1);
  linkGeo.setAttribute("position", linkPos);
  linkGeo.setAttribute("aPos", linkPos);
  linkGeo.setAttribute("aSeed", linkSeed);
  linkGeo.setAttribute("aT", linkT);
  const linkU = { uDraw: { value: 0 }, uPower: { value: 0 }, uColor: { value: tint.accent } };
  add(linkGeo, shader(LINK_VERT, LINK_FRAG, linkU, GLOW), 8, set, THREE.LineSegments);

  function placeCrowd(depth) {
    // Rows from the stage back to just short of the landing camera, wider the further back.
    seed = 5022027;
    const rows = Math.round(Math.sqrt(PEOPLE / 2.2));
    for (let i = 0; i < PEOPLE; i++) {
      const row = i % rows;
      const z = EDGE_Z + 0.5 + Math.pow((row + rand() * 0.6) / rows, 1.15) * (depth - EDGE_Z - 0.9);
      const x = (((Math.floor(i / rows) + 0.5) / Math.ceil(PEOPLE / rows)) * 2 - 1) * (2.6 + z * 0.55) * Math.min(1.7, Math.max(1, W / H / 1.45)) + (rand() - 0.5) * 0.3;
      crowdPos.setXYZ(i, x, -PIT, z);
    }
    crowdPos.needsUpdate = true;
    holders.forEach((p, k) => phonePos.setXYZ(k, crowdPos.getX(p), crowdPos.getY(p), crowdPos.getZ(p)));
    phonePos.needsUpdate = true;
    // Link lights left to right, stepping between near and far rows, so it reads as a constellation.
    const pool = holders.filter((p) => Math.abs(crowdPos.getX(p)) < 3.4 && crowdPos.getZ(p) < 5.4);
    const stops = [];
    for (let k = 0; k <= LINKS; k++) {
      const x = mix(-3, 3, k / LINKS);
      const z = [2.1, 4.4, 2.9, 5][k % 4];
      const best = pool
        .filter((p) => !stops.includes(p))
        .sort((a, b) => Math.hypot(crowdPos.getX(a) - x, (crowdPos.getZ(a) - z) * 0.6) - Math.hypot(crowdPos.getX(b) - x, (crowdPos.getZ(b) - z) * 0.6))[0];
      if (best !== undefined) stops.push(best);
    }
    linkGeo.setDrawRange(0, Math.max(0, stops.length - 1) * 2);
    for (let k = 0; k < stops.length - 1; k++)
      for (const e of [0, 1]) {
        const p = stops[k + e];
        const at = k * 2 + e;
        linkPos.setXYZ(at, crowdPos.getX(p), crowdPos.getY(p), crowdPos.getZ(p));
        linkSeed.setXYZW(at, crowdSeed.getX(p), crowdSeed.getY(p), crowdSeed.getZ(p), crowdSeed.getW(p));
        linkT.setX(at, (k + e) / LINKS);
      }
    linkPos.needsUpdate = linkSeed.needsUpdate = linkT.needsUpdate = true;
  }

  // ---- confetti, from two cannons at the ends of the stage
  const CONFETTI = phone ? 300 : 520;
  const flake = new THREE.PlaneGeometry(1, 1);
  const confettiGeo = new THREE.InstancedBufferGeometry();
  confettiGeo.index = flake.index;
  confettiGeo.setAttribute("position", flake.attributes.position);
  const conf = { aFrom: 3, aVel: 3, aSpin: 4, aColor: 3 };
  for (const [name, n] of Object.entries(conf)) confettiGeo.setAttribute(name, new THREE.InstancedBufferAttribute(new Float32Array(CONFETTI * n), n));
  const confettiU = { uAge: { value: 0 } };
  const confetti = add(confettiGeo, shader(CONFETTI_VERT, CONFETTI_FRAG, confettiU, { side: THREE.DoubleSide, transparent: true }), 5);
  function placeConfetti(cx, half) {
    seed = 777;
    const a = confettiGeo.attributes;
    for (let i = 0; i < CONFETTI; i++) {
      const s = i % 2 ? 1 : -1;
      const pow = 1.2 + rand() * 4.2;
      const c = [tint.accent, tint.white, tint.gold, tint.steel][Math.floor(rand() * 4)];
      a.aFrom.setXYZ(i, cx + s * (half + 0.35), 0.02, 0.35);
      a.aVel.setXYZ(i, -s * (0.25 + rand() * 0.75) * half * 1.7, pow, (rand() - 0.4) * 2.2);
      a.aSpin.setXYZW(i, rand() * 6.28, (rand() - 0.5) * 11, rand() * 6.28, rand() * 0.35);
      a.aColor.setXYZ(i, c.r, c.g, c.b);
    }
    for (const name of Object.keys(conf)) a[name].needsUpdate = true;
  }

  // ---- the letters, from the title's own typeface
  const font = new Font(fontData);
  const GLYPH = 100; // built at 100 px, scaled to the title's size
  const DEPTH = 26;
  const BEVEL = { z: 2.2, size: 1.7 };
  const glyphGeo = {};
  const geoFor = (ch) =>
    (glyphGeo[ch] ||= keep(
      toCreasedNormals(
        // The bevel grows inwards (bevelOffset), so the letter keeps the exact outline of the title.
        new TextGeometry(ch, {
          font,
          size: GLYPH,
          depth: DEPTH,
          curveSegments: phone ? 8 : 14,
          bevelEnabled: true,
          bevelThickness: BEVEL.z,
          bevelSize: BEVEL.size,
          bevelOffset: -BEVEL.size,
          bevelSegments: 1,
        }),
        0.6,
      ),
    ));
  let letters = [];
  let layout = null;

  // Where the hero's title really is (components/Fresh/TitleHero.jsx, under this overlay), glyph by glyph.
  function measureTitle() {
    const h1 = document.getElementById("fxw-title");
    if (!h1) return null;
    const fs = parseFloat(getComputedStyle(h1).fontSize);
    const ctx = document.createElement("canvas").getContext("2d");
    ctx.font = `800 ${fs}px "Big Shoulders"`;
    const asc = ctx.measureText("ASTRA").fontBoundingBoxAscent || fs * 0.9855;
    const range = document.createRange();
    const glyphs = [];
    for (const line of h1.querySelectorAll(".line")) {
      const node = line.firstChild;
      if (!node) continue;
      for (let i = 0; i < node.textContent.length; i++) {
        const ch = node.textContent[i];
        if (ch === " ") continue;
        range.setStart(node, i);
        range.setEnd(node, i + 1);
        const r = range.getBoundingClientRect();
        glyphs.push({ ch, x: r.left, right: r.right, base: r.top + asc });
      }
    }
    return glyphs.length === 9 ? { fs, glyphs, rect: h1.getBoundingClientRect() } : null;
  }
  function layoutStage() {
    const m = measureTitle();
    if (!m) return false;
    const u = m.fs;
    const s = u / GLYPH;
    const wx = (x) => x - W / 2;
    const wy = (y) => H / 2 - y;
    if (!letters.length)
      letters = m.glyphs.map((g) => {
        const geo = geoFor(g.ch);
        const own = { uOn: { value: 0 }, uX: { value: 0 } };
        return {
          own,
          mesh: add(geo, shader(LETTER_VERT, LETTER_FRAG, { ...own, uMirror: { value: 0 } }), 2, scene),
          mirror: add(geo, shader(LETTER_VERT, LETTER_FRAG, { ...own, uMirror: { value: 1 } }), 0, scene),
        };
      });
    const floorY = wy(m.glyphs[8].base) - 0.016 * u; // just under the round letters' overshoot
    const O = new THREE.Vector3((wx(m.glyphs[0].x) + wx(m.glyphs[4].right)) / 2, floorY, -(DEPTH / 2) * s);
    // If the title is ever on two lines, ASTRA stands on the floor until 2027 rises and lifts it.
    const lift = m.glyphs[8].base - m.glyphs[0].base;
    letters.forEach((l, i) => {
      const g = m.glyphs[i];
      l.home = new THREE.Vector3(wx(g.x), wy(g.base), -(DEPTH + BEVEL.z) * s);
      l.x = (wx((g.x + g.right) / 2) - O.x) / u;
      l.drop = i < 5 ? lift : Math.max(lift, 0.95 * u);
      l.own.uX.value = l.x;
      pools.uPoolX.value[i] = l.x;
    });
    const r = m.rect;
    shared.uRect.value.set(wx(r.left), wy(r.top), r.width, r.height);
    shared.uO.value.copy(O);
    shared.uU.value = u;
    set.position.copy(O);
    set.scale.setScalar(u);
    const D = H / 2 / Math.tan(THREE.MathUtils.degToRad(LAND_FOV / 2));
    const half = r.width / 2 / u;
    const cx = (wx(r.left + r.width / 2) - O.x) / u; // the whole title's centre, seen from ASTRA's
    layout = { u, s, O, D: D / u, cx, half, home: new THREE.Vector3(-O.x / u, -O.y / u, (D - O.z) / u) };
    camera.near = u * 0.04;
    camera.far = u * 80;
    spots.forEach((b, i) => (b.position.x = letters[i].x));
    for (let i = 0; i < SQUADS.length; i++) lampPos.setXYZ(i, letters[i].x, LAMP_Y, 0.05);
    for (let i = 0; i < HALL_LAMPS; i++) lampPos.setXYZ(SQUADS.length + i, (i - 1) * 3.1, 2 + (i === 1 ? 0.4 : 0), 10.5);
    lampPos.needsUpdate = true;
    // Upright, the camera lands behind the crowd: its last row stays a few steps ahead of the lens.
    placeCrowd(isTall() ? Math.min(10.5, Math.max(5, layout.D - 2.6)) : 10.5);
    placeConfetti(cx, half);
    wallBox = isTall() ? { w: 2.6, h: 2.5, y: 0.5 } : { w: 4.7, h: 2.2, y: 0.16 };
    wall.scale.set(wallBox.w, wallBox.h, 1);
    wallMirror.scale.set(wallBox.w, -wallBox.h, 1);
    wallU.uSize.value.set(wallBox.w, wallBox.h);
    buildPath();
    return true;
  }

  // ======== the camera: position, target and lens over time, in stage units
  let path = [];
  function strikeCam(t) {
    // From letter to letter: it leaves early and arrives as the lamp strikes.
    let x = letters[0].x - 0.22 * (1 - easeOut(ramp(t, 0, T.strike + 0.3)));
    for (let i = 1; i < SQUADS.length; i++) x += (letters[i].x - letters[i - 1].x) * easeInOut(ramp(t, strikeAt(i) - 0.4, strikeAt(i) + 0.12));
    const p = ramp(t, 0, T.turn);
    return isTall()
      ? [x + 0.1, 0.34, 2.25 - 0.2 * p, x, 0.52, 0, 52]
      : [x + 0.12, 0.26 + 0.08 * p, 1.85 - 0.15 * p, x + 0.34, 0.36, -0.3, 50];
  }
  function buildPath() {
    const { home, half } = layout;
    // Upright: far enough back for the whole title (one line) to be in view as 2027 rises.
    const back = Math.min(home.z - 1, (half * 1.1) / (Math.tan(THREE.MathUtils.degToRad(23)) * (W / H)));
    // ...then a seat just behind the last row (placeCrowd), with a lens that still holds the whole title.
    const seat = Math.min(home.z - 0.5, 12.8);
    const lens = 2 * THREE.MathUtils.radToDeg(Math.atan((half * 1.14) / (seat * (W / H))));
    path = [
      { t: T.turn, v: strikeCam(T.turn) },
      { t: 5.6, v: [2.3, 0.85, 0.4, 0.35, 0.3, 0.1, 54] },
      { t: 6.35, v: isTall() ? [1.4, 2.5, -2.5, 0.1, -0.2, 1.9, 54] : [1.5, 1.55, -2.1, 0.1, -0.2, 1.6, 54] },
      { t: 7.6, v: isTall() ? [-0.9, 2.75, -2.5, -0.05, -0.3, 2.4, 52] : [-0.9, 1.75, -2.3, -0.05, -0.36, 2, 50] },
      { t: 8.35, v: isTall() ? [-2.5, 2, 0.1, 0.75, -0.3, 2.5, 52] : [-2.9, 1.8, -0.2, 0.3, 0, 1.4, 50] },
      { t: 9.4, v: isTall() ? [layout.cx - 1.5, 1.6, back, layout.cx, 0.3, 0, 46] : [-1.9, 1.05, 3.1, layout.cx * 0.6, 0.45, 0, 43] },
      // The hold: down among the audience, drifting, their phones between us and the lit title.
      ...(isTall()
        ? [
            { t: T.hold, v: [layout.cx - 0.25, 0.42, seat, layout.cx, -0.1, 0, lens] },
            { t: T.dim, v: [layout.cx + 0.1, 0.34, seat + 0.3, layout.cx, -0.05, 0, lens - 1] },
          ]
        : [
            { t: T.hold, v: [layout.cx - 0.5, 0.3, home.z - 0.6, layout.cx, -0.12, 0, LAND_FOV + 7] },
            { t: T.dim, v: [layout.cx + 0.2, 0.22, home.z - 0.2, layout.cx, -0.1, 0, LAND_FOV + 5] },
          ]),
      { t: T.land, v: [home.x, home.y, home.z, home.x, home.y, -layout.O.z / layout.u, LAND_FOV] },
    ];
    // Hermite tangents from the neighbours (the ends are at rest): one smooth move, no corners.
    path.forEach((k, i) => {
      const a = path[i - 1];
      const b = path[i + 1];
      k.m = k.v.map((_, j) => (a && b ? (b.v[j] - a.v[j]) / (b.t - a.t) : 0));
    });
  }
  const camAt = new Array(7).fill(0);
  const look = new THREE.Vector3();
  function placeCamera(t) {
    let v;
    if (t <= T.turn) v = strikeCam(t);
    else {
      const i = Math.min(path.length - 2, Math.max(0, path.findIndex((k) => k.t > t) - 1));
      const a = path[i];
      const b = path[i + 1];
      const p = ramp(t, a.t, b.t);
      const h = b.t - a.t;
      const p2 = p * p;
      const p3 = p2 * p;
      for (let j = 0; j < 7; j++)
        camAt[j] = (2 * p3 - 3 * p2 + 1) * a.v[j] + (p3 - 2 * p2 + p) * h * a.m[j] + (3 * p2 - 2 * p3) * b.v[j] + (p3 - p2) * h * b.m[j];
      if (t >= T.land) path[path.length - 1].v.forEach((x, j) => (camAt[j] = x));
      v = camAt;
    }
    const { O, u } = layout;
    camera.position.set(v[0], v[1], v[2]).multiplyScalar(u).add(O);
    look.set(v[3], v[4], v[5]).multiplyScalar(u).add(O);
    camera.lookAt(look);
    if (Math.abs(camera.fov - v[6]) > 1e-4 || camera.userData.near !== camera.near) {
      camera.fov = v[6];
      camera.userData.near = camera.near;
      camera.updateProjectionMatrix();
    }
    return v;
  }

  function resize() {
    W = root.clientWidth || innerWidth;
    H = innerHeight;
    renderer.setSize(W, H, false);
    camera.aspect = W / H;
    camera.updateProjectionMatrix();
    return layoutStage();
  }

  // ======== the frame: everything as a function of t
  function wordsAt(t) {
    for (const { el, rows, from, to } of cards) {
      const on = t >= from && t < to;
      el.style.visibility = on ? "visible" : "hidden";
      if (!on) continue;
      const out = easeIn(ramp(t, to - 0.16, to));
      rows.forEach((row, r) => {
        const a = easeExpo(ramp(t, from + r * 0.08, from + 0.45 + r * 0.08));
        // Whole words that fade: never cut by an edge, also when the film is paused on one.
        row.style.opacity = (a * (1 - out)).toFixed(3);
        row.style.transform = `translate3d(0,${((1 - a) * 14).toFixed(2)}%,0)`;
      });
    }
  }
  function wallAt(t, camX) {
    // Which picture is on: one per strike, then the stage photo for the end.
    let i = 0;
    while (i < SQUADS.length - 1 && t >= strikeAt(i + 1)) i++;
    const last = t >= T.crowd;
    const s = last ? FINALE : SQUADS[i];
    const since = last ? T.front : strikeAt(i);
    const tex = photos[last ? SQUADS.length : i].tex;
    const wallAspect = wallBox.w / wallBox.h;
    const a = tex.userData.aspect;
    wallU.map.value = tex;
    if (wallAspect > a) wallU.uCover.value.set(1, a / wallAspect);
    else wallU.uCover.value.set(wallAspect / a, 1);
    // The wide wall crops top and bottom: wideY keeps the faces above the letters.
    wallU.uFocus.value.set(s.focus[0], isTall() || last ? s.focus[1] : s.wideY);
    wallU.uZoom.value = 1.05 + 0.05 * (t - since);
    wallU.uSeed.value = t * 9;
    const stage = shared.uStage.value;
    // Off while the camera is behind the letters: they stand black against the crowd.
    const power = last ? easeOut(ramp(t, T.front, T.front + 0.7)) * 0.62 : t < strikeAt(0) ? 0 : 0.8 * struck(t, since) * (1 - easeInOut(ramp(t, T.turn, T.crowd - 0.05)));
    wallU.uPower.value = power * stage;
    shared.uLed.value = Math.min(power, 1.2) * stage;
    shared.uSpill.value.setStyle(s.spill, THREE.LinearSRGBColorSpace);
    // While it tracks, the wall keeps the subject beside the letter; at the end it stands behind the title.
    const x = last ? layout.cx : isTall() ? camX - 0.1 : camX + 0.75;
    wall.visible = wallMirror.visible = power > 0.002;
    wall.position.set(x, wallBox.y + wallBox.h / 2, WALL_Z);
    wallMirror.position.set(x, -wall.position.y, WALL_Z);
  }
  function lettersAt(t) {
    const { u, s } = layout;
    const up = easeInOut(ramp(t, T.rise, T.rise + 1.25));
    // On landing the letters press flat onto the page: the hero's title has no depth.
    const flat = 1 - 0.985 * easeInOut(ramp(t, T.dim + 0.3, T.land - 0.12));
    const behind = easeInOut(ramp(t, T.turn + 0.2, T.crowd + 0.3)) * (1 - easeInOut(ramp(t, T.front - 0.5, T.front + 0.5)));
    letters.forEach((l, i) => {
      const y = l.home.y - l.drop * (1 - up);
      const z = l.home.z * flat;
      l.mesh.position.set(l.home.x, y, z);
      l.mesh.scale.set(s, s, s * flat);
      l.mirror.position.set(l.home.x, 2 * layout.O.y - y, z);
      l.mirror.scale.set(s, -s, s * flat);
      const on = i < 5 ? struck(t, strikeAt(i)) * (1 - 0.55 * behind) : easeOut(ramp(t, T.rise + 0.1, T.rise + 1)) * 1.05;
      l.own.uOn.value = on;
      l.mesh.visible = l.mirror.visible = i < 5 || t > T.rise;
      const stage = shared.uStage.value;
      pools.uPool.value[i] = on;
      if (i < 5) {
        spots[i].material.uniforms.uPower.value = on * 0.34 * stage;
        spots[i].visible = on * stage > 0.002;
        lampPow.setX(i, on * 0.8 * stage);
      }
    });
    lampPow.needsUpdate = true;
    return u;
  }
  function hallAt(t) {
    const stage = shared.uStage.value;
    const hall = easeInOut(ramp(t, T.turn, T.crowd + 0.4));
    shared.uHall.value = hall * stage;
    house.uHall.value = hall * (1 + 0.35 * easeInOut(ramp(t, T.hold - 1, T.hold)) * (1 - easeInOut(ramp(t, T.dim, T.land))));
    house.uStage.value = 1 - easeInOut(ramp(t, T.dim + 0.3, T.land)); // the people fade last, gone before the hero shows its own
    crowd.visible = t > T.turn - 0.3;
    phoneU.uPower.value = ramp(t, T.turn + 0.2, T.crowd + 1.1) * 0.95;
    linkU.uDraw.value = easeInOut(ramp(t, T.crowd + 0.35, T.front - 0.45));
    linkU.uPower.value = (t > T.crowd ? 1.5 : 0) * (1 - ramp(t, T.front + 0.3, T.front + 1.2)) * stage;
    for (let i = 0; i < HALL_LAMPS; i++) lampPow.setX(SQUADS.length + i, struck(t, T.crowd - 0.1 + i * 0.16) * 0.6 * (1 - ramp(t, T.front - 0.2, T.front + 0.6)) * stage);
    fan.forEach((b, i) => {
      const k = i / (FAN - 1) - 0.5;
      const on = easeOut(ramp(t, T.rise + 0.15 + Math.abs(k) * 0.5, T.rise + 0.9 + Math.abs(k) * 0.5));
      b.position.x = layout.cx + k * 2 * Math.max(layout.half * 1.15, 1.6);
      b.rotation.set(0, 0, Math.PI - k * 1.5 + 0.2 * Math.sin(t * 1.7 + i * 1.9));
      b.material.uniforms.uPower.value = on * 0.3 * stage;
      b.visible = on * stage > 0.002;
    });
    confettiU.uAge.value = t - (T.rise + 0.55);
    confetti.visible = t > T.rise + 0.55 && stage > 0.01;
  }
  // The page under the film must be at its top: the hero is the landing frame, and it is measured
  // there (a refresh further down the page restores the old scroll position first).
  function toTop() {
    getLenis()?.scrollTo(0, { immediate: true, force: true });
    window.scrollTo(0, 0);
  }
  function landAt(t) {
    if (!landed && t >= T.land - 0.15) {
      landed = true;
      toTop();
      root.classList.add("is-landed");
      html.dataset.astraCinematic = "landing";
    }
    canvas.style.opacity = (1 - easeInOut(ramp(t, T.land + 0.05, T.end - 0.2))).toFixed(3);
  }
  function paint(t) {
    shared.uTime.value = t;
    shared.uTurn.value = t * 0.9;
    shared.uStage.value = 1 - easeInOut(ramp(t, T.dim, T.land - 0.3)); // the house goes dark, the title stays
    shared.uLit.value = easeInOut(ramp(t, T.dim + 0.2, T.land - 0.08));
    const v = placeCamera(t);
    shared.uScale.value = (H * pixelRatio) / (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)));
    wallAt(t, v[0]);
    lettersAt(t);
    hallAt(t);
    wordsAt(t);
    landAt(t);
    renderer.render(scene, camera);
  }

  // Phones that cannot keep up get a lower pixel ratio (twice at most), not a slower film.
  let slow = 0;
  let drops = 0;
  let lastFrame = 0;
  function adapt(now) {
    const dt = now - lastFrame;
    lastFrame = now;
    if (dt <= 0 || dt > 200 || drops >= 2) return;
    slow = dt > 25 ? slow + 1 : Math.max(0, slow - 1);
    if (slow > 20 && pixelRatio > 1) {
      pixelRatio = Math.max(1, pixelRatio * 0.75);
      renderer.setPixelRatio(pixelRatio);
      renderer.setSize(W, H, false);
      slow = 0;
      drops++;
    }
  }

  const clock = () =>
    !ready ? (jumpWhenReady ? JUMP_TO : 0) : stopped ? held : Math.min(Math.max(0, (performance.now() - started) / 1000), T.end);
  function draw(now) {
    if (!active || stopped) return;
    const t = clock();
    try {
      // Before painting (a resize blanks the canvas), and never while landing.
      if (t < T.dim) adapt(now);
      paint(t);
    } catch (e) {
      console.warn("Intro skipped because rendering failed.", e);
      finish({});
      return;
    }
    if (t >= T.end) finish({ completed: true, leave: true });
    else raf = requestAnimationFrame(draw);
  }

  function jumpToTitle() {
    if (!active || clock() >= JUMP_TO) return false;
    if (!ready) {
      jumpWhenReady = true;
      return true;
    }
    if (stopped) {
      held = JUMP_TO;
      paint(JUMP_TO);
    } else started = performance.now() - JUMP_TO * 1000;
    // A short dark veil hides the cut (CinematicIntro.css .is-jumping).
    root.classList.remove("is-jumping");
    void root.offsetWidth;
    root.classList.add("is-jumping");
    quietUntil = performance.now() + 900;
    return true;
  }
  function dispose() {
    if (!active) return;
    active = false;
    cancelAnimationFrame(raf);
    events.abort();
    new Set(disposables).forEach((d) => d.dispose());
    renderer.dispose();
    renderer.forceContextLoss();
    canvas.remove();
    words.remove();
    // "is-landed" stays: CinematicIntro.jsx reads it (no fade needed) and clears it.
    root.classList.remove("is-jumping");
  }
  function finish(result) {
    if (!active) return;
    dispose();
    onDone(result);
  }
  function scrollPast(distance) {
    if (!active || distance <= 0) return;
    const n = performance.now();
    if (n < quietUntil) {
      quietUntil = Math.max(quietUntil, n + 220);
      return;
    }
    if (jumpToTitle()) return;
    if (!landed) {
      quietUntil = n + 200;
      return;
    }
    finish({ leave: true });
  }

  // ---- input (the wrapper's own listeners only run before the film starts)
  addEventListener("resize", () => {
    if (!active || !ready) return;
    if (!resize()) finish({});
    else if (stopped) paint(held);
  }, { signal });
  skip.addEventListener("click", () => {
    if (!jumpToTitle()) {
      finish({ focus: true, leave: true });
      return;
    }
    // Skip fades out on the title: keep keyboard focus inside the intro.
    root.tabIndex = -1;
    root.focus({ preventScroll: true });
  }, { signal });
  addEventListener("keydown", (e) => {
    if (!active) return;
    if (e.key === "Escape") {
      e.preventDefault();
      finish({ focus: true, leave: true });
      return;
    }
    if (e.target?.closest?.("a,button,input,select,textarea")) return;
    if (["ArrowDown", "PageDown", "End", " "].includes(e.key)) {
      e.preventDefault();
      scrollPast(e.key === "ArrowDown" ? 72 : innerHeight);
    }
  }, { signal });
  addEventListener("wheel", (e) => {
    if (active && !e.ctrlKey && e.deltaY > 0) scrollPast(e.deltaY);
  }, { passive: true, signal });
  addEventListener("touchstart", (e) => {
    inputY = active && e.touches.length === 1 ? e.touches[0].clientY : null;
  }, { passive: true, signal });
  addEventListener("touchend", (e) => {
    if (active && inputY !== null && e.changedTouches.length && inputY - e.changedTouches[0].clientY > 45) scrollPast(inputY - e.changedTouches[0].clientY);
    inputY = null;
  }, { passive: true, signal });
  reduced.addEventListener("change", (e) => {
    if (e.matches) finish({});
  }, { signal });
  document.addEventListener("visibilitychange", () => {
    if (!active || !ready) return;
    if (document.hidden && !stopped) {
      held = clock();
      stopped = true;
      cancelAnimationFrame(raf);
    } else if (!document.hidden && stopped) {
      stopped = false;
      started = performance.now() - held * 1000;
      lastFrame = 0;
      raf = requestAnimationFrame(draw);
    }
  }, { signal });
  addEventListener("pagehide", () => finish({}), { signal });
  canvas.addEventListener("webglcontextlost", (e) => {
    e.preventDefault();
    finish({});
  }, { signal });

  // ---- start: photos on the GPU, letters built and shaders compiled BEFORE the clock runs, while
  // the loader still shows. So the first second is as smooth as the rest, also on a phone.
  const nextFrame = () => new Promise((r) => requestAnimationFrame(r));
  const within = (promise, ms) => Promise.race([promise, new Promise((r) => setTimeout(r, ms))]);
  async function prepare() {
    toTop();
    // One letter shape per frame: built together they would freeze the loader.
    for (const ch of new Set("ASTRA2027")) {
      geoFor(ch);
      await nextFrame();
      if (!active) return;
    }
    await within(Promise.all([document.fonts.load('800 100px "Big Shoulders"'), ...photos.map((p) => p.done)]), 1500);
    if (!active) return;
    toTop();
    await nextFrame();
    if (!active) return;
    if (!resize()) {
      finish({});
      return;
    }
    await within(renderer.compileAsync(scene, camera), 1500).catch(() => {});
    if (!active) return;
    // One frame with everything in view, so nothing uploads in the middle of the shot.
    paint(T.rise + 1);
    paint(0);
    ready = true;
    // CinematicIntro.jsx holds the loader at 100% until now.
    root.dispatchEvent(new CustomEvent("astra:film-ready"));
    started = performance.now() - (jumpWhenReady ? JUMP_TO * 1000 : 0);
    if (document.hidden) {
      stopped = true;
      held = jumpWhenReady ? JUMP_TO : 0;
    } else raf = requestAnimationFrame(draw);
  }
  if (process.env.NODE_ENV === "development") {
    // Tests: hold the film at time t. `only` ("crowd" | "lights") draws just the audience: that is how
    // public/home/crowd*.webp were made.
    window.__astraFilm = (t, only) => {
      if (!ready) return;
      if (only) {
        for (const o of [...scene.children, ...set.children]) o.layers.set(o === set || o === phones || (only === "crowd" && o === crowd) ? 0 : 1);
        canvas.style.opacity = 1;
      }
      stopped = true;
      held = t;
      cancelAnimationFrame(raf);
      paint(t);
    };
  }
  prepare().catch((e) => {
    console.warn("Intro skipped because it could not start.", e);
    finish({});
  });
  return dispose;
}
