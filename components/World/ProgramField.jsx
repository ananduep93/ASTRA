"use client";

/**
 * The shape dots: ONE point cloud (one draw call) for two jobs.
 *
 *  - FINALE (scroll-driven): the last index shape's dots gather into the
 *    "ASTRA 2027" wordmark (sampled from its laid-out text, same sampler as the
 *    headline).
 *  - PROGRAM DETAIL (time-driven, lib/detail.js): when a program card is
 *    expanded, the dots start EXACTLY on the card's printed halftone dots
 *    (lib/halftone.js), burst a little outward, then converge into the shape
 *    in front of the camera, with the squad's signature (lib/motion.js):
 *      Arts curling ink, Tech grid snap + scan line, Gaming pixel glitch
 *      (square dots), Business rise like bars, Fun confetti burst.
 *    Next / previous: a short turbulence melting straight into the next shape
 *    (from wherever the dots are, so rapid presses never jump). Close: the
 *    dots fall back onto the card's printed dots. Only `detailCount` dots
 *    are drawn for a detail (tier). One shape at a time, never one canvas per card.
 *  - MISSION INDEX (time-driven, lib/missionIndex.js): the active row's shape in
 *    the sticky stage box, with the squad's signature. Every change of row starts
 *    a fresh morph (new buffers) from wherever the dots are, fully formed in
 *    missionIndex.form seconds, so a fast flick always lands on the right shape.
 *
 * Shapes are drawn on a hidden canvas and sampled into target points; the
 * vertex shader moves every dot between two targets.
 */
import { useEffect, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import gsap from "gsap";
import { colors, squadAccent } from "@/lib/theme";
import { hero, journey, finale as FIN, detail as DET, missionIndex as MI, ambientGlow as AG } from "@/lib/motion";
import { scrollState } from "@/lib/scrollStore";
import { programs, SQUADS } from "@/data/programs";
import { SHAPES, POSTER_SHAPE, shapeFor } from "@/data/shapes";
import { sampleShape, sampleWords, waitForFont, fillTargets, seededRandom } from "@/lib/textTargets";
import { toVh, screenToLocal, finaleAt } from "@/lib/journey";
import { detailState } from "@/lib/detail";
import { indexState, overlayUi } from "@/lib/missionIndex";
import { exitState } from "@/lib/heroExit";
import { HALFTONE } from "@/lib/halftone";
import { loadPoster, posterPixels, posterColor, punch } from "@/lib/posterDots";
import { qualityLive } from "@/lib/quality";
import { worldUniforms, bgMaskGLSL } from "./worldUniforms";
import { pointerUniforms, pointerGLSL } from "./pointerField";

const F = journey.field;
const HALF_FOV = THREE.MathUtils.degToRad(hero.camera.fov / 2);
const SQUARE_DOTS = ["Gaming"]; // pixel-like dots for this squad's detail
const ACCENT = new THREE.Color(colors.accent);
const TMP = new THREE.Vector3();
const AMBIENT_TO = new THREE.Color(); // the ambient glow's target colour this frame

/**
 * Poster programs (data/programs.js `poster`): every dot carries the colour of the poster under
 * it (lib/posterDots.js), as a vec4 per dot (linear rgb, then 1 = "use this colour"). Dots of the
 * other shapes carry NONE (0 = the usual white / squad-accent look). The colour moves with the
 * dot: aCFrom -> aCTo along the same eased path as its position.
 */
const PR = DET.print;
const POSTER_GAIN = 1.3; // a touch brighter: the dots are drawn as they are (normal blending), the gaps show the page

const SRGB_TO_LINEAR = Float32Array.from({ length: 256 }, (_, i) => {
  const c = i / 255;
  return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
});
const linear = (v) => SRGB_TO_LINEAR[Math.max(0, Math.min(255, Math.round(v)))] * POSTER_GAIN;

/** World units per screen pixel on a plane journey.viewDistance in front of the camera. */
const localPerPx = () => (2 * journey.viewDistance * Math.tan(HALF_FOV)) / window.innerHeight;

/**
 * Finale target: the "ASTRA 2027" wordmark (Finale.jsx, transparent text laid out like the
 * footer's), on the plane in front of the camera (the same plane the index shapes use). No
 * scattered start buffer: the finale starts from wherever the dots already are (finaleFrom).
 */
function sampleFinale(count) {
  const section = document.querySelector(".finale");
  const wordEl = section?.querySelector(".finale-word");
  const words = section ? [...section.querySelectorAll(".finale-word-in")] : [];
  if (!wordEl || !words.length) return null;
  // The footer's recede may have it scaled right now (Footer.jsx): sample the layout as it rests.
  const tf = section.style.transform;
  section.style.transform = "";
  const ws = sampleWords(words);
  const b = wordEl.getBoundingClientRect();
  section.style.transform = tf;
  if (!ws) return null;
  const wpp = localPerPx();
  const word = new Float32Array(count * 3);
  fillTargets(word, ws, wpp, seededRandom(2027), () => false);
  for (let i = 0; i < count; i++) word[i * 3 + 2] *= 0.5;
  const [cx, cy] = screenToLocal(b.left + b.width / 2, b.top + b.height / 2, hero.camera.fov);
  return { word, cx, cy, r: (Math.max(b.width, b.height) / 2) * wpp };
}

/**
 * Where the finale's dots start: the `n` dots of the shape on screen (`shape`, plane
 * coordinates), shared out over all `count` dots (each extra dot starts on a shape dot,
 * a hair apart), so nothing appears anywhere else. Without a shape (a reload or a
 * jump straight into the finale): a soft round cloud around the wordmark, never a rectangle.
 */
function finaleFrom(count, shape, n, fin) {
  const out = new Float32Array(count * 3);
  const rand = seededRandom(909);
  if (shape && n > 0) {
    for (let i = 0; i < count; i++) {
      const k = (i % n) * 3;
      const j = i < n ? 0 : 0.035;
      out[i * 3] = shape[k] + (rand() - 0.5) * j;
      out[i * 3 + 1] = shape[k + 1] + (rand() - 0.5) * j;
      out[i * 3 + 2] = shape[k + 2] + (rand() - 0.5) * j;
    }
    return out;
  }
  const g = () => (rand() + rand() + rand() - 1.5) / 1.5;
  for (let i = 0; i < count; i++) {
    out[i * 3] = fin.cx + g() * fin.r * 1.2;
    out[i * 3 + 1] = fin.cy + g() * fin.r * 1.2;
    out[i * 3 + 2] = g() * 0.4;
  }
  return out;
}

/**
 * Detail targets for one program inside `rect` (screen px), plus the frame info the
 * signatures need. Only the first `n` dots (the ones a detail draws) are filled.
 */
function sampleDetail(count, program, rect, n = count, fit = false) {
  const wpp = localPerPx();
  const out = new Float32Array(count * 3);
  const rand = seededRandom(31 + programs.indexOf(program));
  // A program with a poster: the dots ARE the poster, a grid of dots each in the poster's colour
  // there (until its pixels are read: the plain card shape, white).
  const pixels = posterPixels(program);
  let sample = null;
  let colors = null;
  let grid = null;
  if (pixels) {
    ({ colors, grid } = posterTargets(out, n, pixels, rect, wpp, rand));
    sample = true;
  } else {
    const shape = program.poster ? POSTER_SHAPE : SHAPES[shapeFor(program)];
    sample = sampleShape(shape, rect, F.framePadding, HALFTONE.bold);
    if (sample) fillTargets(out.subarray(0, n * 3), sample, wpp, rand, () => false);
  }
  for (let i = 0; i < n; i++) out[i * 3 + 2] *= 0.6; // nearly flat, a hint of depth
  const [cx, cy] = screenToLocal(rect.left + rect.width / 2, rect.top + rect.height / 2, hero.camera.fov);
  if (fit && sample) {
    // Mission index: every shape gets the SAME box (its larger side = the box side), centred,
    // whatever share of its own drawing square the shape happens to fill.
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (let i = 0; i < n; i++) {
      const x = out[i * 3], y = out[i * 3 + 1];
      if (x < x0) x0 = x;
      if (x > x1) x1 = x;
      if (y < y0) y0 = y;
      if (y > y1) y1 = y;
    }
    const side = Math.min(rect.width, rect.height) * (1 - 2 * F.framePadding) * wpp;
    const k = side / Math.max(1e-6, x1 - x0, y1 - y0);
    const mx = (x0 + x1) / 2, my = (y0 + y1) / 2;
    if (grid) {
      const b = grid.box;
      grid = { ...grid, dot: grid.dot * k, box: { cx: cx + (b.cx - mx) * k, cy: cy + (b.cy - my) * k, hw: b.hw * k, hh: b.hh * k } };
    }
    for (let i = 0; i < n; i++) {
      out[i * 3] = cx + (out[i * 3] - mx) * k;
      out[i * 3 + 1] = cy + (out[i * 3 + 1] - my) * k;
    }
  }
  const halfW = (rect.width / 2) * wpp;
  const bottom = screenToLocal(0, rect.bottom - rect.height * F.framePadding, hero.camera.fov)[1];
  return { points: out, colors, grid, frame: { cx, cy, halfW, bottom } };
}

/**
 * The poster as dots: a straight grid (`grid.cols` x `grid.rows`, 3:4, row by row) over the
 * poster card's box in `rect` (the same box POSTER_SHAPE draws in), each dot in the poster's
 * colour there. Dots past the grid sit on random cells, black (invisible: they add nothing).
 * Fills `out` (xyz); returns the colours (vec4 per dot) and the grid.
 */
function posterTargets(out, n, pixels, rect, wpp, rand) {
  const W = window.innerWidth;
  const H = window.innerHeight;
  const size = Math.min(rect.width, rect.height) * (1 - 2 * F.framePadding);
  const bw = size * 0.75;
  const bh = size;
  const left = rect.left + (rect.width - bw) / 2;
  const top = rect.top + (rect.height - bh) / 2;
  const rows = Math.max(1, Math.floor(Math.sqrt((n * 4) / 3)));
  const cols = Math.max(1, Math.min(Math.floor(n / rows), Math.round(rows * 0.75)));
  const cells = cols * rows;
  const colors = new Float32Array(out.length / 3 * 4);
  const c = [0, 0, 0];
  for (let i = 0; i < n; i++) {
    // Dots past the grid double a random cell (same spot, same colour: they vanish into it).
    const cell = i < cells ? i : Math.floor(rand() * cells);
    const q = cell % cols;
    const r = Math.floor(cell / cols);
    const u = (q + 0.5) / cols;
    const v = (r + 0.5) / rows;
    // A clean grid: the picture reads best when the dots line up (the dots still breathe in the shader).
    const px = left + u * bw;
    const py = top + v * bh;
    out[i * 3] = (px - W / 2) * wpp;
    out[i * 3 + 1] = -(py - H / 2) * wpp;
    out[i * 3 + 2] = 0;
    {
      posterColor(pixels, u, v, 1 / cols, c);
      punch(c);
      colors[i * 4] = linear(c[0]);
      colors[i * 4 + 1] = linear(c[1]);
      colors[i * 4 + 2] = linear(c[2]);
      colors[i * 4 + 3] = 1;
    }
  }
  // The dot's size: the grid spacing in world units (ProgramField's uPosterDot).
  // box: the poster's centre and half size on the plane (the print sweep and its frame).
  const box = { cx: (left + bw / 2 - W / 2) * wpp, cy: -(top + bh / 2 - H / 2) * wpp, hw: (bw / 2) * wpp, hh: (bh / 2) * wpp };
  return { colors, grid: { cols, rows, cells, dot: (bw / cols) * wpp, box } };
}

/**
 * Put the first `n` dots on a POSTER's printed dots (halftone from dotsOnScreen, with its
 * `poster` grid), each on the printed dot of the same place in the poster as its own cell of
 * `grid` (the live poster's grid), in that dot's colour (into `colOut`, vec4 per dot).
 */
function fillPosterPrint(out, colOut, n, halftone, grid, wpp, rand) {
  const W = window.innerWidth;
  const H = window.innerHeight;
  const { xy, r, poster } = halftone;
  const { cols: pc, rows: pr, rgb } = poster;
  const cells = grid.cols * grid.rows;
  for (let i = 0; i < n; i++) {
    const dot = i < cells
      ? Math.min(pr - 1, Math.floor(((Math.floor(i / grid.cols) + 0.5) * pr) / grid.rows)) * pc +
        Math.min(pc - 1, Math.floor((((i % grid.cols) + 0.5) * pc) / grid.cols))
      : Math.floor(rand() * pc * pr);
    const a = rand() * Math.PI * 2;
    const d = Math.sqrt(rand()) * r * 0.7;
    out[i * 3] = (xy[dot * 2] + Math.cos(a) * d - W / 2) * wpp;
    out[i * 3 + 1] = -(xy[dot * 2 + 1] + Math.sin(a) * d - H / 2) * wpp;
    out[i * 3 + 2] = 0;
    colOut[i * 4] = rgb ? linear(rgb[dot * 3]) : 0;
    colOut[i * 4 + 1] = rgb ? linear(rgb[dot * 3 + 1]) : 0;
    colOut[i * 4 + 2] = rgb ? linear(rgb[dot * 3 + 2]) : 0;
    colOut[i * 4 + 3] = 1;
  }
}

/**
 * The print's frame point for a dot at (x, y): straight out to the nearest side of the poster
 * box, `gap` outside it. The vertex shader's framePoint is the same formula.
 */
function framePoint(x, y, box, gap, out) {
  const dx = x - box.cx;
  const dy = y - box.cy;
  if (box.hw - Math.abs(dx) < box.hh - Math.abs(dy)) {
    out[0] = box.cx + Math.sign(dx) * (box.hw + gap);
    out[1] = y;
  } else {
    out[0] = x;
    out[1] = box.cy + Math.sign(dy) * (box.hh + gap);
  }
  return out;
}

/** The print's progress for one dot (0 before the sweep reaches it, 1 once it has passed). Shader twin. */
function printLocal(y, box, p) {
  const v = Math.min(1, Math.max(0, (box.cy + box.hh - y) / (2 * box.hh)));
  return Math.min(1, Math.max(0, (p * (1 + PR.band) - v) / PR.band));
}
const fract = (x) => x - Math.floor(x);

/**
 * Where the dots are while a poster prints at progress `p` (the formed poster `points`): the
 * frame dots on their way out to the frame (the others stay, faded). CPU twin of the shader,
 * so a change mid-print starts from exactly there.
 */
function printedPoints(points, seed, n, p, box, keep = PR.keep) {
  const out = Float32Array.from(points);
  const gap = PR.gap * box.hh;
  const f = [0, 0];
  for (let i = 0; i < n; i++) {
    if (fract(seed[i] * 53.71) > keep) continue;
    const x = points[i * 3];
    const y = points[i * 3 + 1];
    const e = easeInOut(printLocal(y, box, p));
    framePoint(x, y, box, gap, f);
    out[i * 3] = x + (f[0] - x) * e;
    out[i * 3 + 1] = y + (f[1] - y) * e;
  }
  return out;
}

/**
 * The sharp poster under the print (ProgramDetail .detail-poster, MissionIndex .mindex-poster):
 * revealed top to bottom with the sweep (clip-path), so the picture and the dots share one clock.
 * `kind` "detail" | "index"; id null hides it. Writes only on change.
 */
const POSTER_IDS = new Set(programs.filter((p) => p.poster).map((p) => p.id));
const posterShown = { detail: { el: null, v: -1, o: -1 }, index: { el: null, v: -1, o: -1 } };
function syncPoster(kind, id, p, opacity = 1) {
  const s = posterShown[kind];
  const el = id ? document.querySelector(`.${kind === "detail" ? "detail" : "mindex"}-poster[data-id="${id}"]`) : null;
  if (s.el && s.el !== el) {
    s.el.style.clipPath = "";
    s.el.style.opacity = "";
  }
  if (s.el !== el) {
    s.el = el;
    s.v = s.o = -1;
  }
  if (!el) return;
  const v = Math.round(Math.min(1, p * (1 + PR.band)) * 1000) / 1000;
  if (v !== s.v) {
    s.v = v;
    el.style.clipPath = `inset(0 0 ${((1 - v) * 100).toFixed(1)}% 0)`;
  }
  const o = Math.round(opacity * 100) / 100;
  if (o !== s.o) {
    s.o = o;
    el.style.opacity = String(o);
  }
}

/** Where the dots' colours are now (vec4 per dot), like currentPoints for their positions. */
function currentColors(cFrom, cTo, stagger, seed, n, m) {
  const out = Float32Array.from(cTo);
  for (let i = 0; i < n; i++) {
    const st = Math.min(1, Math.max(0, (m - seed[i] * stagger) / (1 - stagger)));
    const e = easeInOut(st);
    for (let c = 0; c < 4; c++) out[i * 4 + c] = cFrom[i * 4 + c] + (cTo[i * 4 + c] - cFrom[i * 4 + c]) * e;
  }
  return out;
}

/**
 * sampleDetail, remembered per program, box and screen size (the result is only read,
 * never written). Sampling draws the shape and reads its pixels back, 10-30ms on a slow
 * phone, so it is done ahead (detailState.warm) and reused on every later open.
 */
const sampleCache = new Map();
function sampleDetailCached(count, program, rect, n, fit = false) {
  const r = (v) => Math.round(v);
  const key = `${program.id}|${posterPixels(program) ? "p" : ""}|${count}|${n}|${fit}|${r(rect.left)},${r(rect.top)},${r(rect.width)},${r(rect.height)}|${window.innerWidth}x${window.innerHeight}`;
  let hit = sampleCache.get(key);
  if (!hit) {
    if (sampleCache.size > 64) sampleCache.clear();
    hit = sampleDetail(count, program, rect, n, fit);
    sampleCache.set(key, hit);
  }
  return hit;
}

/**
 * Phase C: the mission index's shape for program `id` in its stage box (indexState.rect), on the
 * index plane, exactly as the index draws it (same sample, same cache): the hero's letter dots fly
 * into these points (components/World/HeroParticles.jsx). null until the box is known.
 */
export function indexShape(count, n, id) {
  const program = programs.find((p) => p.id === id);
  if (!program || !indexState.rect) return null;
  return sampleDetailCached(count, program, indexState.rect, n, true);
}

/** A loose cloud around (cx, cy): where a detail shape gathers from. */
function cloudPoints(count, cx, cy) {
  const rand = seededRandom(808);
  const g = () => (rand() + rand() + rand() - 1.5) / 1.5;
  const out = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    out[i * 3] = cx + g() * F.cloudRadius * 1.6;
    out[i * 3 + 1] = cy + g() * F.cloudRadius * 1.2;
    out[i * 3 + 2] = g() * F.cloudRadius * 0.5;
  }
  return out;
}

/**
 * Put the first `n` dots on printed halftone dots ({ xy: screen px, r: radius px }):
 * every printed dot gets its share, spread inside its disc. Screen px -> plane units
 * like fillTargets (the plane faces the camera, its centre at the screen's centre).
 */
function fillHalftone(out, n, halftone, wpp, rand) {
  const W = window.innerWidth;
  const H = window.innerHeight;
  const { xy, r } = halftone;
  const dots = xy.length / 2;
  if (!dots) return;
  for (let i = 0; i < n; i++) {
    const k = (i % dots) * 2;
    const a = rand() * Math.PI * 2;
    const d = Math.sqrt(rand()) * r * 0.8;
    out[i * 3] = (xy[k] + Math.cos(a) * d - W / 2) * wpp;
    out[i * 3 + 1] = -(xy[k + 1] + Math.sin(a) * d - H / 2) * wpp;
    out[i * 3 + 2] = 0;
  }
}

const easeInOut = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
/** Turbulence level of a switch at morph progress m (same curve as the shader). */
const turbCurve = (m) => Math.sin(Math.PI * Math.min(1, Math.max(0, m / 0.45)));

/**
 * Where the first `n` dots are now (CPU estimate of the shader's default path), so an
 * interrupted morph (rapid next / previous, close) starts from there instead of jumping.
 */
function currentPoints(d, seed, n, m) {
  const out = new Float32Array(d.to.length);
  out.set(d.to);
  for (let i = 0; i < n; i++) {
    const st = Math.min(1, Math.max(0, (m - seed[i] * d.stagger) / (1 - d.stagger)));
    const e = easeInOut(st);
    for (let c = 0; c < 3; c++) out[i * 3 + c] = d.from[i * 3 + c] + (d.to[i * 3 + c] - d.from[i * 3 + c]) * e;
  }
  return out;
}

/** Shader parameters for each squad's signature, packed as vec4. */
function signatureParams(squad, frame) {
  const s = journey.signatures[squad];
  switch (squad) {
    case "Arts":
    case "Social Work": // the shader's default (curl) branch, with its own calmer settings
      return [s.curl, s.swirl, 0, 0];
    case "Tech":
      return [0, s.grid, frame.halfW, frame.cx];
    case "Gaming":
      return [s.jitter, s.pixel, s.steps, 0];
    case "Business":
      return [frame.cx, frame.bottom, frame.halfW, s.stagger];
    default:
      return [s.burst, s.fall, 0, 0]; // Fun
  }
}

const vertexShader = /* glsl */ `
  attribute vec3 aFrom;
  attribute vec3 aTo;
  attribute float aSeed;
  attribute vec4 aCFrom;    // poster colour (rgb) and how much it is used (w), at the start / end
  attribute vec4 aCTo;

  uniform float uMorph;     // 0..1 from shape "from" to shape "to"
  uniform float uTime;
  uniform float uAlpha;
  uniform float uScale, uMaxPx, uSize, uStagger;
  uniform float uPosterDot; // a poster dot's size: its grid spacing (world units), so the dots nearly touch
  uniform int uSig;         // 0 Arts, 1 Tech, 2 Gaming, 3 Business, 4 Fun, 5 Social Work (curl branch)
  uniform vec4 uSigParams;
  uniform float uAccentShare; // share of dots in the accent colour
  uniform float uBurst;       // open: dots first fly this far outward from uCenter (world units)
  uniform vec2 uCenter;
  uniform float uTurb;        // switch: turbulence amplitude (world units)
  uniform float uTurbStart;   // turbulence already there when this morph began (an interrupted switch)
  uniform vec2 uResolution;
  uniform float uPrint;     // poster print progress (0 = none), DET.print
  uniform vec4 uPrintBox;   // the poster box: centre xy, half width, half height (plane units)
  uniform vec3 uPrintP;     // band, keep share, frame gap
  ${pointerGLSL}

  varying float vAlpha;
  varying float vAccent;
  varying float vBoost;
  varying float vSize;
  varying vec4 vCol;

  float easeInOut(float t) { return t < 0.5 ? 4.0 * t * t * t : 1.0 - pow(-2.0 * t + 2.0, 3.0) / 2.0; }
  float hash(float n) { return fract(sin(n) * 43758.5453); }
  // Straight out to the nearest side of the poster box, gap outside it (JS twin: framePoint).
  vec2 framePoint(vec2 q, vec4 b, float gap) {
    vec2 d = q - b.xy;
    if (b.z - abs(d.x) < b.w - abs(d.y)) return vec2(b.x + sign(d.x) * (b.z + gap), q.y);
    return vec2(q.x, b.y + sign(d.y) * (b.w + gap));
  }

  void main() {
    vec4 P = uSigParams;
    // Default: each dot leaves at its own moment (stagger by seed).
    float st = clamp((uMorph - aSeed * uStagger) / (1.0 - uStagger), 0.0, 1.0);
    float boost = 0.0;
    vec3 p;

    if (uSig == 1) {
      // Tech: a scan line sweeps left to right; dots move as it passes, snapping to a grid mid-flight.
      float across = clamp((aTo.x - P.w) / max(P.z, 0.001) * 0.5 + 0.5, 0.0, 1.0);
      st = clamp(uMorph * 1.6 - across * 0.6, 0.0, 1.0);
      float bump = sin(3.14159 * st);
      p = mix(aFrom, aTo, easeInOut(st));
      vec3 q = floor(p / P.y + 0.5) * P.y;
      p = mix(p, q, bump);
      float scanX = P.w + mix(-P.z * 1.2, P.z * 1.2, uMorph);
      boost = exp(-abs(p.x - scanX) * 5.0) * sin(3.14159 * uMorph);
    } else if (uSig == 2) {
      // Gaming: progress moves in blocky steps; dots jitter and snap to a coarse pixel grid.
      float steps = P.z;
      float qs = floor(st * steps) / steps;
      float bump = sin(3.14159 * st);
      p = mix(aFrom, aTo, easeInOut(qs));
      vec2 j = vec2(hash(aSeed * 13.0 + floor(st * steps)), hash(aSeed * 7.0 + floor(st * steps))) - 0.5;
      p.xy += j * P.x * bump;
      p.xy = mix(p.xy, floor(p.xy / P.y + 0.5) * P.y, step(0.05, bump));
    } else if (uSig == 3) {
      // Business: drop to a baseline, then rise into place like bars, left to right.
      float across = clamp((aTo.x - P.x) / max(P.z, 0.001) * 0.5 + 0.5, 0.0, 1.0);
      st = clamp(uMorph * (1.0 + P.w) - across * P.w, 0.0, 1.0);
      vec3 mid = vec3(aTo.x, P.y, aTo.z);
      p = st < 0.5 ? mix(aFrom, mid, easeInOut(st * 2.0)) : mix(mid, aTo, easeInOut(st * 2.0 - 1.0));
    } else if (uSig == 4) {
      // Fun: confetti bursts outward, falls, flutters and settles.
      float bump = sin(3.14159 * st);
      p = mix(aFrom, aTo, easeInOut(st));
      vec2 dir = normalize(vec2(hash(aSeed * 3.1) - 0.5, hash(aSeed * 5.7) - 0.5) + 1e-4);
      p.xy += dir * P.x * bump * (0.4 + aSeed);
      p.y -= P.y * bump * st;
      p.x += sin(st * 12.0 + aSeed * 20.0) * 0.06 * bump;
    } else {
      // Arts (and the finale, with its own settings): curling, ink-like flow.
      float bump = sin(3.14159 * st);
      p = mix(aFrom, aTo, easeInOut(st));
      float a = aSeed * 6.2832 + st * P.y;
      p += vec3(sin(a + p.y * 2.0), cos(a * 1.3 + p.x * 2.0), sin(a * 0.7) * 0.3) * P.x * bump;
    }

    // Open: a slight outward burst first (zero at the start: the dots begin exactly on the print).
    float bm = clamp(uMorph / 0.55, 0.0, 1.0);
    vec2 outward = aFrom.xy - uCenter;
    float ol = length(outward);
    p.xy += (ol > 1e-4 ? outward / ol : vec2(0.0)) * uBurst * sin(3.14159 * bm) * (0.6 + 0.8 * aSeed);

    // Switch: a short turbulence that melts into the next shape (continues an interrupted one).
    float tb = max(sin(3.14159 * clamp(uMorph / 0.45, 0.0, 1.0)), uTurbStart * (1.0 - smoothstep(0.0, 0.45, uMorph)));
    p += vec3(
      sin(aSeed * 91.0 + uTime * 6.0 + p.y * 3.0),
      cos(aSeed * 57.0 + uTime * 5.0 + p.x * 3.0),
      sin(aSeed * 23.0 + uTime * 4.0) * 0.5
    ) * uTurb * tb;

    // Poster print: behind the sweep most dots fade (the sharp poster shows there, in the page)
    // and a few fly out onto a thin frame; a bright edge runs along the sweep.
    float printFade = 1.0;
    float printWhite = 0.0;
    if (uPrint > 0.0) {
      float v = clamp((uPrintBox.y + uPrintBox.w - aTo.y) / (2.0 * uPrintBox.w), 0.0, 1.0);
      float lp = clamp((uPrint * (1.0 + uPrintP.x) - v) / uPrintP.x, 0.0, 1.0);
      float keep = step(fract(aSeed * 53.71), uPrintP.y);
      p.xy = mix(p.xy, framePoint(aTo.xy, uPrintBox, uPrintP.z * uPrintBox.w), easeInOut(lp) * keep);
      printFade = mix(1.0, keep, smoothstep(0.0, 0.6, lp));
      printWhite = keep * smoothstep(0.2, 1.0, lp);
      boost = max(boost, step(0.0001, lp) * (1.0 - smoothstep(0.0, 0.45, lp)) * (1.0 - keep));
    }

    // Barely-there life while a shape holds (time-based).
    p += vec3(sin(uTime * 1.3 + aSeed * 40.0), cos(uTime * 1.1 + aSeed * 23.0), 0.0) * 0.006;

    vec4 mvPosition = modelViewMatrix * vec4(p, 1.0);
    float dist = -mvPosition.z;
    // Poster dots grow to their grid spacing (a full disc a little wider: a dense mosaic of colour).
    float poster = mix(aCFrom.w, aCTo.w, easeInOut(clamp(st, 0.0, 1.0)));
    float size = mix(uSize * (1.0 + boost * 0.8), max(uSize, uPosterDot * 1.12), poster);
    gl_PointSize = clamp(size * uScale / max(dist, 0.001), 1.0, uMaxPx);
    vSize = gl_PointSize; // device px: the fragment shader keeps the edge exactly one device pixel wide
    gl_Position = projectionMatrix * mvPosition;
    gl_Position.xy += pointerShift(gl_Position); // lean away from the mouse, ripple on a click
    vAlpha = uAlpha * smoothstep(0.3, 2.0, dist) * mix(0.9, 1.0, boost) * printFade;
    vAccent = step(fract(aSeed * 91.71), uAccentShare);
    vBoost = boost;
    vCol = mix(aCFrom, aCTo, easeInOut(clamp(st, 0.0, 1.0)));
    vCol.w *= 1.0 - printWhite; // the frame dots turn to the plain look (white, some in the squad colour)
  }
`;

const fragmentShader = /* glsl */ `
  uniform vec3 uLight;
  uniform vec3 uDark;
  uniform vec3 uAccent;
  uniform float uSquare;    // 1 = square, pixel-like dots
  uniform float uGlow;      // 0 = plain dot; > 0 = a smaller core with a faint soft halo (detail, additive)
  varying float vAlpha;
  varying float vAccent;
  varying float vBoost;
  varying float vSize;
  varying vec4 vCol;
  ${bgMaskGLSL}

  void main() {
    vec2 c = abs(gl_PointCoord - 0.5);
    float d = mix(length(c), max(c.x, c.y), uSquare);
    // Crisp: a solid disc (or square) whose edge is ONE device pixel wide (aa, in sprite units),
    // whatever the point size or pixel ratio. uGlow > 0 (the shapes on black) draws a slightly
    // smaller core plus a thin, faint rim (no wide soft falloff: that is what read as blur on phones).
    float aa = 1.0 / max(vSize, 1.0);
    // Poster dots (vCol.w): a fuller disc and no rim, so the picture reads as solid dots of colour.
    float r = uGlow > 0.0 ? mix(0.26, 0.5, vCol.w) : 0.5 - aa;
    float core = 1.0 - smoothstep(r - aa, r, d);
    float rim = uGlow * 0.3 * (1.0 - vCol.w) * (1.0 - smoothstep(r, r + 2.0 * aa, d)) * step(r - aa, d);
    float a = (core + rim) * vAlpha;
    if (a < 0.01) discard;
    vec3 col = mix(uLight, uDark, bgWhite(gl_FragCoord.xy)); // opposite of the background
    col = mix(col, uAccent, vAccent);
    col = mix(col, vCol.rgb, vCol.w); // a poster dot: the poster's own colour
    gl_FragColor = vec4(col, min(1.0, a * (1.0 + vBoost)));
    #include <colorspace_fragment>
  }
`;

/** The soft squad-colour glow behind a detail shape: one additive quad, a radial falloff. */
const glowVertex = /* glsl */ `
  varying vec2 vUv;
  void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
`;
const glowFragment = /* glsl */ `
  uniform vec3 uColor;
  uniform float uAlpha;
  varying vec2 vUv;
  void main() {
    float d = length(vUv - 0.5) * 2.0;
    float a = (1.0 - smoothstep(0.0, 1.0, d)) * uAlpha;
    gl_FragColor = vec4(uColor * a, a);
    #include <colorspace_fragment>
  }
`;

/**
 * The AMBIENT glow behind the mission index shape: much bigger and fainter than the
 * detail glow, a very soft falloff, and a tiny ordered-noise dither so the low-alpha
 * gradient never shows 8-bit bands on black. One additive quad.
 */
const ambientFragment = /* glsl */ `
  uniform vec3 uColor;
  uniform float uAlpha;
  varying vec2 vUv;
  float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
  void main() {
    float d = length(vUv - 0.5) * 2.0;
    float f = 1.0 - smoothstep(0.0, 1.0, d);
    float a = f * f * uAlpha;
    gl_FragColor = vec4(uColor, 1.0);
    #include <colorspace_fragment>
    // Added in display (sRGB) space: uAlpha reads like a plain layer opacity on black.
    gl_FragColor = vec4(max(gl_FragColor.rgb * a + (hash(gl_FragCoord.xy) - 0.5) / 255.0, 0.0), 1.0);
  }
`;

export default function ProgramField({ count, detailCount = count }) {
  const ambient = useRef();
  const ambientMaterial = useMemo(
    () =>
      new THREE.ShaderMaterial({
        vertexShader: glowVertex,
        fragmentShader: ambientFragment,
        uniforms: { uColor: { value: new THREE.Color(colors.accent) }, uAlpha: { value: 0 } },
        transparent: true,
        depthWrite: false,
        depthTest: false,
        // Plain add (one + one): the shader already scaled the colour, and the dither survives.
        blending: THREE.CustomBlending,
        blendEquation: THREE.AddEquation,
        blendSrc: THREE.OneFactor,
        blendDst: THREE.OneFactor,
      }),
    []
  );
  useEffect(() => () => ambientMaterial.dispose(), [ambientMaterial]);
  const glow = useRef();
  const glowMaterial = useMemo(
    () =>
      new THREE.ShaderMaterial({
        vertexShader: glowVertex,
        fragmentShader: glowFragment,
        uniforms: { uColor: { value: new THREE.Color(colors.accent) }, uAlpha: { value: 0 } },
        transparent: true,
        depthWrite: false,
        depthTest: false,
        blending: THREE.AdditiveBlending,
      }),
    []
  );
  useEffect(() => () => glowMaterial.dispose(), [glowMaterial]);
  const ref = useRef();
  const finale = useRef(null); // { word, cx, cy, r } once sampled
  // The finale's morph: from (where the dots were when it began) / to (the wordmark), and how visible.
  const Fs = useRef({ from: null, to: null, alpha: 0, t: null, accent: new THREE.Color() });
  const mode = useRef(null); // "finale" | "detail" | null: which targets are in the buffers
  // The detail's morph: from / to buffers, timing, and how it fades.
  const det = useRef({ version: -1, active: false, phase: null, from: null, to: null, start: 0, duration: 1, stagger: F.stagger, alpha: 0, t: null, turb: 0 });
  const nDetailMax = Math.min(count, detailCount); // the governor (lib/quality.js qualityLive) may lower it
  // The index's morph: which program, from / to buffers, timing, how visible, where the plane sits.
  const ix = useRef({ id: null, from: null, to: null, start: 0, alpha: 0, t: null, warm: [], warmKey: "", formedAt: -1, frame: 0 });

  const data = useMemo(() => {
    const from = new Float32Array(count * 3);
    const to = new Float32Array(count * 3);
    const seed = new Float32Array(count);
    const rand = seededRandom(1515);
    for (let i = 0; i < count; i++) seed[i] = rand();
    const cFrom = new Float32Array(count * 4);
    const cTo = new Float32Array(count * 4);
    return { from, to, seed, cFrom, cTo, none: new Float32Array(count * 4) };
  }, [count]);

  const material = useMemo(
    () =>
      new THREE.ShaderMaterial({
        vertexShader,
        fragmentShader,
        uniforms: {
          ...worldUniforms,
          ...pointerUniforms, // shared objects (components/World/pointerField.js)
          uMorph: { value: 0 },
          uTime: { value: 0 },
          uAlpha: { value: 0 },
          uScale: { value: 1 },
          uMaxPx: { value: 24 },
          uSize: { value: F.size },
          uPosterDot: { value: 0 },
          uPrint: { value: 0 },
          uPrintBox: { value: new THREE.Vector4() },
          uPrintP: { value: new THREE.Vector3(PR.band, PR.keep, PR.gap) },
          uStagger: { value: F.stagger },
          uSig: { value: 0 },
          uSigParams: { value: new THREE.Vector4() },
          uAccentShare: { value: FIN.redShare },
          uBurst: { value: 0 },
          uCenter: { value: new THREE.Vector2() },
          uTurb: { value: 0 },
          uTurbStart: { value: 0 },

          uSquare: { value: 0 },
          uGlow: { value: 0 },
          uLight: { value: new THREE.Color(colors.shapeDot) },
          uDark: { value: new THREE.Color(colors.black) },
          uAccent: { value: ACCENT.clone() },
        },
        transparent: true,
        depthWrite: false,
      }),
    []
  );
  useEffect(() => () => material.dispose(), [material]);

  // Sample the finale targets once the layout and the wordmark's font are ready, and again after a real resize.
  useEffect(() => {
    let timer;
    let lastW = window.innerWidth;
    let lastH = window.innerHeight;
    let cancelled = false;
    const run = () =>
      waitForFont(document.querySelector(".finale-word-in") ?? document.body).then(() => {
        if (cancelled) return;
        const fin = sampleFinale(count);
        if (!fin) return;
        finale.current = fin;
        if (mode.current === "finale") mode.current = null; // refill the buffers
      });
    const first = afterFonts(run);
    const onResize = () => {
      const w = window.innerWidth;
      const h = window.innerHeight;
      if (w === lastW && Math.abs(h - lastH) < 150) return; // phone address bar: ignore
      lastW = w;
      lastH = h;
      clearTimeout(timer);
      timer = setTimeout(run, hero.resampleDebounceMs);
    };
    window.addEventListener("resize", onResize);
    return () => {
      cancelled = true;
      first();
      clearTimeout(timer);
      window.removeEventListener("resize", onResize);
    };
  }, [count]);

  // Positions, and the colours (null: the plain look, no poster colour).
  const fill = (pts, from, to, cFrom = null, cTo = null) => {
    const geo = pts.geometry;
    geo.attributes.aFrom.array.set(from);
    geo.attributes.aTo.array.set(to);
    geo.attributes.aCFrom.array.set(cFrom ?? data.none);
    geo.attributes.aCTo.array.set(cTo ?? data.none);
    geo.attributes.aFrom.needsUpdate = true;
    geo.attributes.aTo.needsUpdate = true;
    geo.attributes.aCFrom.needsUpdate = true;
    geo.attributes.aCTo.needsUpdate = true;
  };

  // Read the posters early (small, cached): their dots need the pixels the moment a shape forms.
  useEffect(() => {
    let live = true;
    for (const p of programs) {
      if (!p.poster) continue;
      // If its plain card is on screen already (read too late), it re-forms as the poster, from where it is.
      loadPoster(p).then(() => {
        if (live && ix.current.id === p.id) ix.current.id = null;
      });
    }
    return () => {
      live = false;
    };
  }, []);

  useFrame((state) => {
    const pts = ref.current;
    if (!pts) return;
    const u = pts.material.uniforms;
    const now = state.clock.elapsedTime;
    const nDetail = Math.min(nDetailMax, qualityLive.detail ?? nDetailMax);
    u.uTime.value = now;
    u.uScale.value = (state.size.height * state.viewport.dpr * 0.5) / Math.tan(HALF_FOV);
    u.uMaxPx.value = 24 * state.viewport.dpr;
    // The ambient glow belongs to the mission index only: off unless that branch (or the finale's fade) turns it on.
    const amb = ambient.current;
    if (amb) amb.visible = false;

    /* ---- program detail: time-driven, in front of wherever the camera is ---- */
    if (detailState.warm?.length) {
      // Prepare a shape in a quiet frame (while the card grows, or the neighbours of the open
      // mission once it has landed), one per frame, so the frame that needs it is light.
      const { programId, rect } = detailState.warm.shift();
      const program = programs.find((p) => p.id === programId);
      if (program && rect) sampleDetailCached(count, program, rect, nDetail);
    }
    const d = det.current;
    if (detailState.open || d.active) {
      if (d.version !== detailState.version) {
        d.version = detailState.version;
        const phase = detailState.phase;
        if (!detailState.open) {
          // Hidden: at once (the printed card took over), or fading (nothing to land on), or
          // "index": the swap's close has flown the dots back onto the list shape, so the mission
          // index takes them over exactly where they are (no fade, no re-form).
          if (phase === "index") {
            const I1 = ix.current;
            I1.handFrom = d.indexTo ?? d.to;
            I1.handCol = d.cTo;
            I1.handId = detailState.programId;
            I1.handAt = now; // only good for a moment: the index must take it over right away
            I1.alpha = Math.max(I1.alpha, d.alpha);
          }
          d.indexTo = null;
          d.phase = phase === "fade" ? "fade" : null;
          if (phase !== "fade") {
            d.active = false;
            d.alpha = 0;
            d.from = null; // nothing of this program is reused by the next open
            d.to = null;
            d.cFrom = d.cTo = null;
            d.grid = null;
            d.turb = 0;
          }
        } else {
          const n = nDetail;
          const wpp = localPerPx();
          const m = Math.min(1, (now - d.start) / d.duration);
          // Where the dots are right now (if a detail morph is on screen): interrupted moves start there.
          let current = d.active && mode.current === "detail" && d.to ? currentPoints(d, data.seed, n, m) : null;
          // Mid-print (or printed): the poster dissolves back into dots from where they are.
          if (current && d.printP > 0 && d.grid?.box) current = printedPoints(current, data.seed, n, d.printP, d.grid.box);
          d.printAt = null;
          d.printP = 0;
          let currentCol = current && d.cTo ? currentColors(d.cFrom, d.cTo, d.stagger, data.seed, n, m) : null;
          // Opened from the mission index: the dots leave the index shape (no cloud, no jump).
          const I0 = ix.current;
          const fromIndex = !current && phase === "cloud" && mode.current === "index" && !!I0.to && I0.alpha > 0.05;
          if (fromIndex) {
            const mi = Math.min(1, (now - I0.start) / MI.form);
            current = currentPoints({ from: I0.from, to: I0.to, stagger: F.stagger }, data.seed, n, mi);
            if (I0.printP > 0 && I0.box) current = printedPoints(current, data.seed, n, I0.printP, I0.box);
            currentCol = I0.cTo ? currentColors(I0.cFrom, I0.cTo, F.stagger, data.seed, n, mi) : null;
          }
          I0.id = null; // the index re-forms fresh after the detail
          I0.printAt = null;
          I0.printP = 0;
          syncPoster("index", null, 0);
          const turbNow = current && d.phase === "switch" ? Math.max(turbCurve(m), d.turb * (1 - Math.min(1, m / 0.45))) : 0;
          if (phase === "open" || phase === "cloud" || !current) {
            // The plane sits journey.viewDistance in front of the camera, facing it square-on.
            const cam = state.camera;
            pts.quaternion.copy(cam.quaternion);
            pts.position.copy(cam.position).add(new THREE.Vector3(0, 0, -journey.viewDistance).applyQuaternion(cam.quaternion));
          }
          let from;
          let to;
          let cFrom = null;
          let cTo = null;
          let grid = d.grid;
          const sig = detailState.squad;
          u.uBurst.value = 0;
          u.uTurb.value = 0;
          u.uTurbStart.value = 0;
          d.turb = 0;
          if (phase === "close") {
            // Close: from wherever they are back onto the card's printed dots (a plain fall).
            to = new Float32Array(count * 3);
            if (detailState.to?.poster && grid) {
              // A poster: each dot falls onto the printed dot of its own place in the poster, in its colour.
              cTo = new Float32Array(count * 4);
              fillPosterPrint(to, cTo, n, detailState.to, grid, wpp, seededRandom(77));
            } else fillHalftone(to, n, detailState.to, wpp, seededRandom(77));
            from = current ?? to;
            cFrom = currentCol ?? cTo;
            d.duration = DET.collapseDots;
            d.stagger = 0.15;
            u.uSigParams.value.set(0, 0, 0, 0);
          } else {
            const program = programs.find((p) => p.id === detailState.programId);
            // "return" (the swap's close): back onto the mission index's shape, as the index draws it.
            const back = phase === "return" && !!indexState.rect;
            const next = back ? sampleDetailCached(count, program, indexState.rect, n, true) : sampleDetailCached(count, program, detailState.rect, n);
            to = next.points;
            cTo = next.colors;
            grid = next.grid;
            d.indexTo = null;
            if (back) {
              // The index plane sits offsetY px lower; this plane does not: shift the target to match.
              d.indexTo = next.points;
              const dy = indexState.offsetY * wpp;
              if (dy) {
                to = Float32Array.from(next.points);
                for (let i = 1; i < to.length; i += 3) to[i] -= dy;
              }
            }
            u.uCenter.value.set(next.frame.cx, next.frame.cy);
            if (glow.current) {
              glow.current.position.set(next.frame.cx, next.frame.cy, -0.2);
              glow.current.scale.setScalar(next.frame.halfW * 3.2);
              glow.current.material.uniforms.uColor.value.set(squadAccent(detailState.squad));
            }
            u.uSigParams.value.fromArray(signatureParams(detailState.squad, next.frame));
            d.stagger = F.stagger;
            cFrom = cTo; // default: each dot keeps its colour (cloud)
            if (back) {
              from = current ?? to;
              cFrom = currentCol ?? cTo;
              d.duration = DET.swap.close;
            } else if (phase === "open" && detailState.from) {
              // A fresh buffer every open: nothing of a previous program can survive.
              from = new Float32Array(count * 3);
              if (detailState.from.poster && grid) {
                // A poster: every dot leaves the printed dot of its own place in the poster.
                cFrom = new Float32Array(count * 4);
                fillPosterPrint(from, cFrom, n, detailState.from, grid, wpp, seededRandom(55));
              } else fillHalftone(from, n, detailState.from, wpp, seededRandom(55));
              u.uBurst.value = DET.burst;
              d.duration = DET.form;
            } else if (phase === "switch" && current) {
              from = current;
              cFrom = currentCol;
              u.uTurb.value = DET.turbulence;
              u.uTurbStart.value = turbNow;
              d.turb = turbNow;
              d.duration = DET.switchForm;
            } else if (fromIndex) {
              // The swap's open: one clean ease-in-out flight from the list shape (right) into the
              // detail's art (left; up on phones), no turbulence.
              from = current;
              cFrom = currentCol;
              d.duration = DET.swap.open;
            } else {
              from = cloudPoints(count, next.frame.cx, next.frame.cy);
              d.duration = DET.form * 2;
            }
          }
          fill(pts, from, to, cFrom, cTo);
          Object.assign(d, { active: true, phase, from, to, cFrom: cFrom ?? data.none, cTo: cTo ?? data.none, grid, start: now });
          // A poster that has just formed in the detail prints (not on the way back to a card or the list).
          if (cTo && grid?.box && phase !== "close" && phase !== "return") d.printAt = now + d.duration + PR.hold;
          detailState.fresh = d.version; // every buffer now belongs to this change
          if (phase !== "cloud" || fromIndex) d.alpha = 1; // the dots replace the printed dots in the same frame
          mode.current = "detail";
          pts.geometry.setDrawRange(0, n);
          const plain = phase === "close"; // the fall back onto the print has no signature
          u.uSig.value = plain ? 0 : SQUADS.indexOf(sig);
          u.uSquare.value = !plain && SQUARE_DOTS.includes(sig) ? 1 : 0;
          u.uAccent.value.set(squadAccent(detailState.squad));
          u.uAccentShare.value = DET.accentShare;
          u.uStagger.value = d.stagger;
          // On the black detail: additive blending and a faint halo (overlapping dots glow a little).
          u.uGlow.value = DET.halo;
          // A poster is drawn in its own colours (normal blending: its darks stay dark, the page
          // does not shine through), with no squad glow behind it. The other shapes glow (additive).
          d.poster = !!(cTo || cFrom);
          if (grid?.dot) u.uPosterDot.value = grid.dot;
          pts.material.blending = d.poster ? THREE.NormalBlending : THREE.AdditiveBlending;
          u.uSize.value = F.size;
        }
      }
      // Alpha: 1 while shown (cloud: eases in; fade: eases out), time-based.
      const dt = Math.min(0.1, now - (d.t ?? now));
      d.t = now;
      if (d.phase === "cloud") d.alpha += (1 - d.alpha) * (1 - Math.exp(-10 * dt));
      else if (d.phase === "fade") {
        d.alpha += (0 - d.alpha) * (1 - Math.exp(-12 * dt));
        if (d.alpha < 0.01) {
          d.alpha = 0;
          d.active = false;
          d.phase = null;
        }
      }
      u.uAlpha.value = d.alpha;
      u.uMorph.value = Math.min(1, (now - d.start) / d.duration);
      d.printP = d.printAt != null && detailState.open && now > d.printAt ? Math.min(1, (now - d.printAt) / PR.sweep) : 0;
      u.uPrint.value = d.printP;
      if (d.printP > 0) {
        const b = d.grid.box;
        u.uPrintBox.value.set(b.cx, b.cy, b.hw, b.hh);
      }
      u.uPrintP.value.y = PR.keep;
      syncPoster("detail", d.printP > 0 ? detailState.programId : null, d.printP);
      pts.visible = d.alpha > 0.001;
      if (glow.current) {
        const formed = d.phase === "close" ? 1 - u.uMorph.value : Math.min(1, u.uMorph.value * 1.5);
        const gu = glow.current.material.uniforms;
        gu.uAlpha.value = DET.glow * d.alpha * (d.phase === "switch" ? 1 : formed) * (d.poster ? 0 : 1);
        glow.current.visible = pts.visible && gu.uAlpha.value > 0.002;
      }
      detailState.shown = d.version; // this change is in the frame being drawn now
      if (d.active) return;
      syncPoster("detail", null, 0);
      if (glow.current) glow.current.visible = false;
      pts.geometry.setDrawRange(0, Infinity);
      mode.current = null; // the finale refills its buffers when it is next needed
    } else if (glow.current?.visible && state.clock.elapsedTime > 1) {
      glow.current.visible = false; // its shader has compiled by now (drawn at zero strength)
    }

    /* ---- mission index: the active row's shape, time-driven ---- */
    const I = ix.current;
    if (!MI.cards && indexState.near && indexState.rect && !detailState.open) {
      // Pre-sample the 15 shapes for the stage box, one every third frame (cached: later visits are free).
      const r = indexState.rect;
      const key = `${Math.round(r.left)},${Math.round(r.top)},${Math.round(r.width)},${Math.round(r.height)}|${window.innerWidth}x${window.innerHeight}`;
      if (key !== I.warmKey) {
        if (I.warmKey && I.id) I.id = null; // the box changed: the shape on screen re-forms at the new size
        I.warmKey = key;
        I.warm = programs.map((p) => p.id);
      }
      I.frame += 1;
      if (I.warm.length && I.frame % 3 === 0) {
        const p = programs.find((q) => q.id === I.warm.shift());
        if (p) sampleDetailCached(count, p, r, nDetail, true);
      }
    }
    // The cards overlay covers the page: keep the index shape exactly as it is (only hidden),
    // so it is there, fully formed, the moment the overlay closes (no empty frame, no re-form).
    if (overlayUi.open && !detailState.open && mode.current === "index") {
      pts.visible = false;
      if (glow.current) glow.current.visible = false;
      I.t = null;
      return;
    }
    // Phase C (lib/heroExit.js): while the hero -> index transition plays, the index's shape is the
    // first program's, already formed (the hero's dots fly into exactly these points) and simply
    // cross-fades in on them (exitState.fieldAlpha): no cloud, no re-form, one picture.
    const handing = exitState.enabled && exitState.state !== "index";
    const wantRaw = handing
      ? exitState.fieldAlpha > 0 && indexState.rect ? exitState.firstId : null
      : indexState.on && indexState.rect
        ? indexState.id
        : I.handFrom && now - I.handAt < 0.5
          ? I.handId
          : null;
    // A poster program with the lanyard card (components/Programs/PosterLanyard.jsx): the card drops
    // in on its own; the dots step aside (fade) instead of forming the poster, the hero's hand-off
    // included (the first mission is a poster: the hero's dots ride its sheet away instead).
    // A card shows the poster (the lanyard, or the list's decay card): the dots step aside.
    const cardOnly = (indexState.lanyard || indexState.decay) && POSTER_IDS.has(wantRaw);
    // Cards mode (missionIndex.cards): the stage shows a DOM card, the dots never form a shape there.
    const want = cardOnly || MI.cards ? null : wantRaw;
    const fin = finaleAt(toVh(scrollState.smooth));
    // Into the finale, the index shape does not fade: the finale takes its dots over as they are.
    if (want || (I.alpha > 0 && !fin)) {
      let fromFinale = null;
      if (mode.current !== "index") {
        // Back from the finale: start from where its dots are now (no cloud, no pop).
        if (mode.current === "finale" && Fs.current.to) {
          const f = Fs.current;
          fromFinale = currentPoints({ from: f.from, to: f.to, stagger: FIN.stagger }, data.seed, nDetail, u.uMorph.value);
          I.finaleCol = f.cFrom ? currentColors(f.cFrom, data.none, FIN.stagger, data.seed, nDetail, u.uMorph.value) : null;
          I.alpha = Math.max(I.alpha, f.alpha);
          f.from = f.to = null;
          f.cFrom = null;
          f.alpha = 0;
        }
        I.id = null; // the buffers hold something else: start fresh
        I.from = I.to = null;
        I.cFrom = I.cTo = null;
      }
      if (want && want !== I.id) {
        // A new active row: fresh buffers, from wherever the dots are now (or a tight cloud).
        const program = programs.find((p) => p.id === want);
        const next = sampleDetailCached(count, program, indexState.rect, nDetail, true);
        const m = Math.min(1, (now - I.start) / MI.form);
        const moving = mode.current === "index" && !!I.to && I.alpha > 0.05;
        // Handed back by the detail's swap close: the dots are on this very shape already.
        const handed = !handing && !!I.handFrom && I.handId === want;
        const from = handing
          ? next.points
          : handed
            ? I.handFrom
            : moving
              ? I.printP > 0 && I.box
                ? printedPoints(currentPoints({ from: I.from, to: I.to, stagger: F.stagger }, data.seed, nDetail, m), data.seed, nDetail, I.printP, I.box, u.uPrintP.value.y)
                : currentPoints({ from: I.from, to: I.to, stagger: F.stagger }, data.seed, nDetail, m)
              : fromFinale ?? cloudPoints(count, next.frame.cx, next.frame.cy);
        const to = next.points;
        const cTo = next.colors ?? data.none;
        const cFrom = handing
          ? cTo
          : handed
            ? I.handCol ?? cTo
            : moving && I.cTo
              ? currentColors(I.cFrom, I.cTo, F.stagger, data.seed, nDetail, m)
              : fromFinale
                ? I.finaleCol ?? data.none
                : cTo;
        fill(pts, from, to, cFrom, cTo);
        Object.assign(I, { id: want, from, to, cFrom, cTo, start: handing || handed ? now - MI.form : now });
        // A poster prints once formed (the hero's hand-off too).
        I.box = next.grid?.box ?? null;
        I.printAt = next.colors && I.box ? I.start + MI.form + PR.hold : null;
        I.printP = 0;
        I.handFrom = null;
        I.handCol = null;
        I.finaleCol = null;
        const sq = program.squad;
        u.uCenter.value.set(next.frame.cx, next.frame.cy);
        u.uSigParams.value.fromArray(signatureParams(sq, next.frame));
        u.uSig.value = SQUADS.indexOf(sq);
        u.uSquare.value = SQUARE_DOTS.includes(sq) ? 1 : 0;
        u.uAccent.value.set(squadAccent(sq));
        u.uAccentShare.value = DET.accentShare;
        u.uStagger.value = F.stagger;
        u.uBurst.value = 0;
        u.uTurb.value = moving && !handing ? MI.turbulence : 0;
        u.uTurbStart.value = 0;
        u.uGlow.value = DET.halo;
        u.uSize.value = F.size;
        I.poster = !!next.colors;
        if (next.grid?.dot) u.uPosterDot.value = next.grid.dot;
        pts.material.blending = I.poster || cFrom !== data.none ? THREE.NormalBlending : THREE.AdditiveBlending;
        pts.geometry.setDrawRange(0, nDetail);
        if (glow.current) {
          glow.current.position.set(next.frame.cx, next.frame.cy, -0.2);
          glow.current.scale.setScalar(next.frame.halfW * 3.2);
          glow.current.material.uniforms.uColor.value.set(squadAccent(sq));
        }
        if (amb) {
          amb.position.set(next.frame.cx, next.frame.cy, -0.3);
          amb.scale.setScalar(next.frame.halfW * AG.scale);
          I.squad = sq; // the ambient colour eases toward this squad (below)
          if (!I.ambientLit) amb.material.uniforms.uColor.value.set(squadAccent(sq)); // first row: no fade from the accent
          I.ambientLit = true;
        }
        mode.current = "index";
      }
      // Visibility: eases in while wanted, out when not (time-based).
      const dt = Math.min(0.1, now - (I.t ?? now));
      I.t = now;
      I.alpha += ((want ? 1 : 0) - I.alpha) * (1 - Math.exp(-MI.fadeIn * dt));
      if (want && I.alpha > 0.995) I.alpha = 1;
      if (handing && want) I.alpha = exitState.fieldAlpha; // the transition's own cross-fade, exactly
      if (!want) I.printAt = null; // leaving: the dots, not the picture, fade out
      if (!want && I.alpha < 0.01) {
        I.alpha = 0;
        I.id = null;
        I.printP = 0;
        u.uPrint.value = 0;
        syncPoster("index", null, 0);
        I.t = null;
        if (glow.current) glow.current.visible = false;
        if (mode.current === "index") {
          pts.geometry.setDrawRange(0, Infinity);
          mode.current = null; // the finale refills its buffers when it is next needed
        }
      } else if (mode.current === "index") {
        // The plane rides in front of the camera EVERY frame (it may still be settling into
        // the hold when the first row appears: a plane placed once would sit too close, too
        // big and off-centre), and follows the stage box while it slides in / out.
        const cam = state.camera;
        pts.quaternion.copy(cam.quaternion);
        pts.position
          .copy(cam.position)
          .add(TMP.set(0, -indexState.offsetY * localPerPx(), -journey.viewDistance).applyQuaternion(cam.quaternion));
        const morph = Math.min(1, (now - I.start) / MI.form);
        u.uMorph.value = morph;
        u.uAlpha.value = I.alpha;
        I.printP = I.printAt != null && now > I.printAt ? Math.min(1, (now - I.printAt) / PR.sweep) : 0;
        u.uPrint.value = I.printP;
        u.uPrintP.value.y = PR.keep;
        if (I.printP > 0) u.uPrintBox.value.set(I.box.cx, I.box.cy, I.box.hw, I.box.hh);
        syncPoster("index", I.printP > 0 ? I.id : null, I.printP, I.alpha);
        if (morph >= 1 && want === I.id && I.formedAt !== indexState.version) {
          I.formedAt = indexState.version;
          indexState.formed = indexState.version; // tests: this row's shape is complete
        }
        pts.visible = I.alpha > 0.001;
        if (glow.current) {
          const gu = glow.current.material.uniforms;
          gu.uAlpha.value = MI.glow * I.alpha * Math.min(1, morph * 1.5) * (I.poster ? 0 : 1);
          glow.current.visible = pts.visible && gu.uAlpha.value > 0.002;
        }
        if (amb && I.squad) {
          // Eased crossfade between squad colours (about AG.crossfade seconds to settle), time-based.
          const au = amb.material.uniforms;
          au.uColor.value.lerp(AMBIENT_TO.set(squadAccent(I.squad)), 1 - Math.exp((-4 / AG.crossfade) * dt));
          au.uAlpha.value = AG.alpha * I.alpha * (I.poster ? 0.25 : 1); // a poster: only a faint light, no wash
          amb.visible = pts.visible && au.uAlpha.value > 0.002;
        }
        return;
      }
    }

    /* ---- finale: the dots already on screen gather into the wordmark (scroll-driven, paced) ---- */
    const Fz = Fs.current;
    if (!fin || !finale.current) {
      if (mode.current === "finale") mode.current = null;
      Fz.from = Fz.to = null;
      Fz.alpha = 0;
      Fz.t = null;
      u.uAlpha.value = 0;
      pts.visible = false;
      return;
    }
    const wpp = localPerPx();
    if (mode.current !== "finale" || !Fz.to) {
      // Start from wherever the dots are: the last index shape (as it is, mid-morph or not),
      // or a soft round cloud when there is nothing on screen (a reload / jump into the finale).
      let shape = null;
      let shapeCol = null;
      let alpha0 = 0;
      Fz.accent.copy(ACCENT);
      if (mode.current === "index" && I.to && I.alpha > 0.01) {
        const mi = Math.min(1, (now - I.start) / MI.form);
        shape = currentPoints({ from: I.from, to: I.to, stagger: F.stagger }, data.seed, nDetail, mi);
        if (I.printP > 0 && I.box) shape = printedPoints(shape, data.seed, nDetail, I.printP, I.box, u.uPrintP.value.y);
        I.printAt = null;
        I.printP = 0;
        syncPoster("index", null, 0);
        if (I.cTo) shapeCol = currentColors(I.cFrom, I.cTo, F.stagger, data.seed, nDetail, mi);
        const dy = -indexState.offsetY * wpp; // the index plane followed its box; bake that in
        for (let i = 0; i < nDetail; i++) shape[i * 3 + 1] += dy;
        alpha0 = I.alpha;
        Fz.accent.copy(u.uAccent.value); // the squad colour, easing to red as the wordmark forms
        I.alpha = 0;
        I.id = null;
        I.t = null;
      }
      Fz.from = finaleFrom(count, shape, nDetail, finale.current);
      Fz.to = finale.current.word;
      Fz.alpha = alpha0;
      Fz.fromShape = !!shape;
      Fz.t = null;
      Fz.cFrom = shapeCol; // a poster's colours ease back to the wordmark's white as it gathers
      fill(pts, Fz.from, Fz.to, shapeCol, null);
      pts.geometry.setDrawRange(0, Infinity);
      // Dissolve outward from the shape's own centre, then curl into the wordmark.
      let mx = finale.current.cx;
      let my = finale.current.cy;
      if (shape) {
        mx = 0;
        my = 0;
        for (let i = 0; i < nDetail; i++) {
          mx += shape[i * 3];
          my += shape[i * 3 + 1];
        }
        mx /= nDetail;
        my /= nDetail;
      }
      u.uCenter.value.set(mx, my);
      u.uBurst.value = FIN.dissolve;
      u.uTurb.value = 0;
      u.uTurbStart.value = 0;
      u.uSig.value = 0; // the curling path, with the finale's own settings
      u.uSigParams.value.set(FIN.mergePath[0], FIN.mergePath[1], 0, 0);
      u.uSquare.value = 0;
      u.uPrint.value = 0;
      u.uStagger.value = FIN.stagger;
      pts.material.blending = THREE.AdditiveBlending; // black world: the same look as the shapes
      mode.current = "finale";
    }
    // The plane rides in front of the camera through its glide (at the end the camera faces
    // the wordmark square-on, exactly where it was always drawn).
    const cam = state.camera;
    pts.quaternion.copy(cam.quaternion);
    pts.position.copy(cam.position).add(TMP.set(0, 0, -journey.viewDistance).applyQuaternion(cam.quaternion));
    const fdt = Math.min(0.1, now - (Fz.t ?? now));
    Fz.t = now;
    // Eases in, never pops. Dots taken over from the last shape are already on screen: they stay
    // at full presence (easing toward the field's fade-in would dim them for a moment first).
    const presence = Fz.fromShape ? 1 : fin.presence;
    Fz.alpha += (presence - Fz.alpha) * (1 - Math.exp(-6 * fdt));
    const t = fin.t;
    const e = t * t * (3 - 2 * t);
    u.uMorph.value = t;
    // From the shape's look to the wordmark's: size, halo and accent colour ease across the gather.
    u.uSize.value = F.size + (FIN.size - F.size) * e;
    u.uGlow.value = DET.halo * (1 - e) * (Fz.fromShape ? 1 : 0);
    u.uAccentShare.value = Fz.fromShape ? DET.accentShare + (FIN.redShare - DET.accentShare) * e : FIN.redShare;
    u.uAccent.value.copy(Fz.accent).lerp(ACCENT, e);
    // Formed: a very slow, faint breathing.
    const breath = t >= 1 ? 0.93 + 0.07 * Math.sin(now * 1.6) : 1;
    u.uAlpha.value = Fz.alpha * breath;
    pts.visible = Fz.alpha > 0.001;
    if (glow.current) {
      // The last shape's soft glow fades out as it dissolves.
      const gu = glow.current.material.uniforms;
      gu.uAlpha.value = Fz.fromShape ? MI.glow * Fz.alpha * Math.pow(Math.max(0, 1 - t * 2), 2) : 0;
      glow.current.visible = pts.visible && gu.uAlpha.value > 0.002;
    }
    if (amb) {
      // The ambient light fades out with the last shape as the wordmark gathers.
      const au = amb.material.uniforms;
      au.uAlpha.value = Fz.fromShape ? AG.alpha * Fz.alpha * Math.pow(Math.max(0, 1 - t * 2), 2) : 0;
      amb.visible = pts.visible && au.uAlpha.value > 0.002;
    }
  });

  return (
    <points ref={ref} material={material} frustumCulled={false} visible={false}>
      {/* Behind the shape (drawn first): the soft squad-colour glow of a program detail. */}
      {/* Visible (at zero strength) for the first frames only, so its shader compiles at load, not on the first open. */}
      <mesh ref={glow} material={glowMaterial} visible renderOrder={-1} frustumCulled={false}>
        <planeGeometry args={[1, 1]} />
      </mesh>
      {/* Mission index: the big, faint ambient squad light behind everything (drawn first). */}
      <mesh ref={ambient} material={ambientMaterial} visible renderOrder={-2} frustumCulled={false}>
        <planeGeometry args={[1, 1]} />
      </mesh>
      <bufferGeometry>
        <bufferAttribute attach="attributes-position" args={[data.from, 3]} />
        <bufferAttribute attach="attributes-aFrom" args={[data.from, 3]} />
        <bufferAttribute attach="attributes-aTo" args={[data.to, 3]} />
        <bufferAttribute attach="attributes-aSeed" args={[data.seed, 1]} />
        <bufferAttribute attach="attributes-aCFrom" args={[data.cFrom, 4]} />
        <bufferAttribute attach="attributes-aCTo" args={[data.cTo, 4]} />
      </bufferGeometry>
    </points>
  );
}

/** Run `fn` after fonts and layout are ready (one ticker frame later); returns a cancel function. */
function afterFonts(fn) {
  let cancelled = false;
  document.fonts.ready.then(() => {
    gsap.ticker.add(() => {
      if (!cancelled) fn();
    }, true); // once: no extra requestAnimationFrame loop
  });
  return () => {
    cancelled = true;
  };
}
