"use client";

/**
 * The MISSION GALLERY: every mission's card (its poster, or the card drawn from its facts,
 * lib/cardImage.js) on a gentle arc behind the mission list. Adapted from React Bits
 * "CircularGallery" (WebGL2, one textured, curved quad per card) for ASTRA:
 *  - portrait 3:4 cards, finite (no wrap-around), no titles (the list shows the active name);
 *  - it takes no wheel / drag scroll of its own: the PAGE scroll drives it. MissionIndex writes
 *    where the list is (indexState.pos, rows as a float) and the gallery glides after it, so the
 *    mission you scroll to comes to rest in the centre by itself;
 *  - a tap / click on a card opens THAT mission (onPick); a sideways mouse drag steps one mission
 *    (onStep; touch swipes are handled by MissionIndex on the whole deck);
 *  - cards away from the centre are darker and a little smaller; they ripple while moving;
 *  - all values come from lib/motion.js missionIndex.gallery; nothing draws while nothing moves.
 * Without WebGL2 it renders nothing and marks data-failed: the plain cards beside the list stay.
 */
import { useEffect, useRef } from "react";
import { missionIndex as MI, prefersReducedMotion } from "@/lib/motion";
import { indexState } from "@/lib/missionIndex";
import { exitState } from "@/lib/heroExit";
import { cardGpuImage } from "@/lib/cardImage";
import { colors } from "@/lib/theme";
import { programs } from "@/data/programs";

const G = MI.gallery;
const R = G.rays;
const SEG_X = 24;
const SEG_Y = 18;
const WORLD_HEIGHT = 16.57; // the original's bend unit (bend 3 = a curve this tall in its world units)

const VERTEX = `#version 300 es
in vec2 aPosition;
uniform vec2 uResolution;
uniform vec2 uCenter;
uniform vec2 uSize;
uniform float uAngle;
uniform float uPad;
uniform float uWave;
uniform float uWaveTime;
uniform float uFocal;
out vec2 vLocal;
void main() {
  vec2 local = aPosition * (uSize + 2.0 * uPad);
  vec2 unit = local / max(uSize, vec2(1.0));
  float z = uWave * (sin(unit.x * 4.0 + uWaveTime) + cos(unit.y * 2.0 + uWaveTime)) * 0.5;
  float depth = uFocal / max(uFocal - z, 1.0);
  float c = cos(uAngle);
  float s = sin(uAngle);
  vec2 turned = vec2(c * local.x - s * local.y, s * local.x + c * local.y);
  vLocal = local;
  gl_Position = vec4((uCenter + turned * depth) / (uResolution * 0.5), 0.0, 1.0);
}`;

// Cards whose picture is a transparent cut-out (every program poster, 2026-12-16): drawn without
// the soft box shadow under them.
const CUTOUT_CARDS = new Set(programs.filter((p) => p.poster).map((p) => p.id));

const FRAGMENT = `#version 300 es
precision highp float;
uniform sampler2D uTexture;
uniform vec2 uResolution;
uniform vec2 uSize;
uniform float uRadius;
uniform float uImageAspect;
uniform float uReady;
uniform vec3 uPlaceholder;
uniform float uDim;
uniform float uAlpha;
uniform float uFade;
uniform float uShadow;
uniform float uBlur;
uniform vec2 uShadowOffset;
in vec2 vLocal;
out vec4 outColor;
float roundBox(vec2 p, vec2 b, float r) {
  vec2 q = abs(p) - b + r;
  return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r;
}
float smoother(float x) {
  x = clamp(x, 0.0, 1.0);
  return x * x * x * (x * (x * 6.0 - 15.0) + 10.0);
}
float edgeFade() {
  if (uFade <= 0.0) return 1.0;
  float u = gl_FragCoord.x / uResolution.x;
  return smoother(u / uFade) * smoother((1.0 - u) / uFade);
}
void main() {
  vec2 extent = uSize * 0.5;
  if (uShadow > 0.0) {
    float d = roundBox(vLocal - uShadowOffset, extent, uRadius);
    float a = uShadow * (1.0 - smoothstep(-uBlur, uBlur, d)) * uAlpha * edgeFade();
    outColor = vec4(0.0, 0.0, 0.0, a);
    return;
  }
  float d = roundBox(vLocal, extent, uRadius);
  float pixel = max(length(vec2(dFdx(d), dFdy(d))), 1e-4);
  float cover = clamp(0.5 - d / pixel, 0.0, 1.0);
  vec2 uv = vLocal / uSize + 0.5;
  float aspect = uSize.x / uSize.y;
  vec2 crop = aspect > uImageAspect ? vec2(1.0, uImageAspect / aspect) : vec2(aspect / uImageAspect, 1.0);
  vec4 sampled = texture(uTexture, (uv - 0.5) * crop + 0.5);
  vec3 image = sampled.rgb;
  vec3 color = mix(uPlaceholder, image, uReady) * (1.0 - uDim);
  // A card with transparent pixels (a cut-out picture) lets the page show through there.
  float body = cover * mix(0.35, sampled.a, uReady);
  outColor = vec4(color * body, body) * uAlpha * edgeFade();
}`;

// LIGHT RAYS (adapted from React Bits "LightRays"): one full-screen triangle drawn under the cards.
// Two sets of beams from a source above the section, shimmering, brighter near the top.
const RAYS_VERTEX = `#version 300 es
void main() {
  vec2 p = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2));
  gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0);
}`;

const RAYS_FRAGMENT = `#version 300 es
precision highp float;
uniform vec2 uRes;
uniform float uTime;
uniform vec2 uOrigin;
uniform vec2 uDir;
uniform vec3 uColor;
uniform float uSpread;
uniform float uLength;
uniform float uFadeLen;
uniform float uSpeed;
uniform float uDistort;
uniform float uNoise;
uniform float uGlow;
uniform float uStrength;
out vec4 outColor;
float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
float beam(vec2 p, float a, float b, float speed) {
  vec2 d = p - uOrigin;
  float len = length(d);
  float c = dot(d / max(len, 1e-3), uDir);
  float ang = c + uDistort * sin(uTime * 2.0 + len / uRes.y * 6.0) * 0.2;
  float cone = pow(max(ang, 0.0), 1.0 / max(uSpread, 0.001));
  float reach = uRes.x * uLength;
  float fall = clamp((reach - len) / reach, 0.0, 1.0);
  float far = uRes.x * uFadeLen;
  float fade = clamp((far - len) / far, 0.5, 1.0);
  float body = clamp(0.75 + 0.15 * sin(ang * a + uTime * speed) + 0.2 * cos(-ang * b + uTime * speed), 0.0, 1.0);
  return body * fall * fade * cone;
}
void main() {
  vec2 p = vec2(gl_FragCoord.x, uRes.y - gl_FragCoord.y);
  float r = beam(p, 36.2214, 21.11349, 1.5 * uSpeed) * 0.5 + beam(p, 22.3991, 18.0234, 1.1 * uSpeed) * 0.4;
  r *= 1.0 - uNoise + uNoise * hash(p * 0.01 + uTime * 0.1);
  float top = 1.0 - p.y / uRes.y;
  // A wider, softer halo at the source (falls off as a smooth bell, no hard core).
  float hd = length(p - uOrigin) / (uRes.y * 0.55);
  float halo = uGlow * exp(-hd * hd);
  vec3 c = uColor * (r * (0.3 + top * 0.7) + halo) * uStrength;
  // Dither: about one shade of per-pixel noise, so the dark gradient has no visible rings (banding).
  float n = hash(gl_FragCoord.xy + fract(uTime) * 61.0) + hash(gl_FragCoord.yx * 1.37 + 7.0) - 1.0;
  c = max(c + n / 255.0, 0.0);
  outColor = vec4(c, max(c.r, max(c.g, c.b)));
}`;

const hexRgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const mix = (a, b, t) => a + (b - a) * t;
const smooth = (v) => v * v * (3 - 2 * v);

function compile(gl, type, src) {
  const sh = gl.createShader(type);
  if (!sh) return null;
  gl.shaderSource(sh, src);
  gl.compileShader(sh);
  if (gl.getShaderParameter(sh, gl.COMPILE_STATUS)) return sh;
  gl.deleteShader(sh);
  return null;
}

function link(gl, vertex = VERTEX, fragment = FRAGMENT) {
  const v = compile(gl, gl.VERTEX_SHADER, vertex);
  const f = compile(gl, gl.FRAGMENT_SHADER, fragment);
  const program = gl.createProgram();
  if (!v || !f || !program) return null;
  gl.attachShader(program, v);
  gl.attachShader(program, f);
  gl.bindAttribLocation(program, 0, "aPosition");
  gl.linkProgram(program);
  gl.deleteShader(v);
  gl.deleteShader(f);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    gl.deleteProgram(program);
    return null;
  }
  const u = {};
  const n = gl.getProgramParameter(program, gl.ACTIVE_UNIFORMS);
  for (let i = 0; i < n; i++) {
    const info = gl.getActiveUniform(program, i);
    if (info) u[info.name] = gl.getUniformLocation(program, info.name);
  }
  return { program, u };
}

/**
 * track (optional, 2026-12-17): where to read the position from instead of indexState: a ref to
 * { pos, drag, on } kept current by its owner (the home programs row, components/Programs/MissionRow.jsx).
 */
export default function MissionGallery({ ids, onPick, onStep, onFail, track = null, className = "mgallery" }) {
  const rootRef = useRef(null);
  const canvasRef = useRef(null);
  const cb = useRef({ onPick, onStep, onFail, track });
  useEffect(() => {
    cb.current = { onPick, onStep, onFail, track };
  });

  useEffect(() => {
    const root = rootRef.current;
    const canvas = canvasRef.current;
    const gl = canvas?.getContext("webgl2", { alpha: true, premultipliedAlpha: true, antialias: false, depth: false, stencil: false });
    const prog = gl && link(gl);
    if (!root || !gl || !prog) {
      if (root) root.dataset.failed = "true";
      cb.current.onFail?.(); // the plain cards beside the list take over
      return undefined;
    }
    const { u } = prog;
    const reduce = prefersReducedMotion();
    const touch = window.matchMedia("(pointer: coarse)").matches;
    // The light rays (none with reduced motion; if their shader fails, the cards simply draw alone).
    const rays = R.on && !reduce ? link(gl, RAYS_VERTEX, RAYS_FRAGMENT) : null;
    const raysVao = rays && gl.createVertexArray();
    const raysColor = hexRgb(colors.accent);
    const aim = { x: 0, y: 0, tx: 0, ty: 0 }; // the mouse lean (desktop), -1..1 across the section
    let raysAt = 0;
    const count = ids.length;

    // One shared grid of (SEG_X x SEG_Y) cells: bent by the vertex shader's wave.
    const verts = [];
    for (let y = 0; y <= SEG_Y; y++) for (let x = 0; x <= SEG_X; x++) verts.push(x / SEG_X - 0.5, y / SEG_Y - 0.5);
    const idx = [];
    for (let y = 0; y < SEG_Y; y++) {
      for (let x = 0; x < SEG_X; x++) {
        const a = y * (SEG_X + 1) + x;
        const c = a + SEG_X + 1;
        idx.push(a, a + 1, c + 1, a, c + 1, c);
      }
    }
    const vao = gl.createVertexArray();
    gl.bindVertexArray(vao);
    const vbo = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(verts), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    const ibo = gl.createBuffer();
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ibo);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(idx), gl.STATIC_DRAW);
    const blank = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, blank);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([0, 0, 0, 0]));

    // Each mission's card texture (its poster or its drawn card), loaded as it becomes ready.
    let alive = true;
    const tex = ids.map(() => ({ texture: null, aspect: 0.75, ready: 0, loaded: false }));
    // Uploads (texImage2D + mipmaps) run one per frame: several landing in the same frame was a hitch.
    const uploads = [];
    let pumping = false;
    const pump = () => {
      const job = uploads.shift();
      if (job && alive) job();
      if (uploads.length && alive) requestAnimationFrame(pump);
      else pumping = false;
    };
    const queueUpload = (job) => {
      uploads.push(job);
      if (!pumping) {
        pumping = true;
        requestAnimationFrame(pump);
      }
    };
    ids.forEach((id, k) => {
      // Posters decode in the background, drawn cards come straight from their canvas (lib/cardImage.js):
      // the upload is only a copy, no frame stalls.
      cardGpuImage(id)
        .then((img) => {
          if (!alive || !img) return img?.close();
          queueUpload(() => upload(k, img));
        })
        .catch(() => {
          /* the card stays a placeholder */
        });
    });
    function upload(k, img) {
      const t = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, t);
      if (!img.flipped) gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img.source);
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
      img.close();
      gl.generateMipmap(gl.TEXTURE_2D);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      tex[k].texture = t;
      tex[k].aspect = img.width / Math.max(1, img.height);
      tex[k].loaded = true;
      dirty = true;
    }

    const view = { w: 1, h: 1, ratio: 1 };
    const st = { scroll: 0, velocity: 0, waveTime: 0, intro: reduce ? 1 : 0, introOn: false, spacing: 1, time: 0 };
    let cards = [];
    let dirty = true;
    let visible = true;
    let raf = 0;
    let last = 0;

    // The free band for the centre card (px from the top of the gallery), or null = the whole height.
    // /programs puts its title + filter chips at the TOP of the same sticky deck: the card must sit
    // under them (it was drawn over them on phones), and above the mission name (with room for the
    // swipe hint between). Measured on resize.
    let band = null;
    const findBand = () => {
      band = null;
      if (view.h <= view.w * 1.2) return; // wide screens: the header sits to the left, beside the card
      const deck = root.closest(".mindex-deck");
      const bar = deck?.querySelector(".programs-bar");
      const rb = root.getBoundingClientRect();
      const b = bar?.getBoundingClientRect();
      if (!b || !b.height || b.bottom - rb.top > view.h * 0.5) return; // no header up there (home)
      const win = deck.querySelector(".mindex-window")?.getBoundingClientRect();
      const top = b.bottom - rb.top + G.band.gap;
      const bottom = (win && win.height ? win.top - rb.top : view.h) - G.band.hint;
      if (bottom - top > 40) band = { top, bottom };
    };

    // Tall (phone) screens: the centre card sits higher, so the hint and the name under it have room.
    const centerY = () => (view.h > view.w * 1.2 ? G.centerYTall : G.centerY);

    // The centre card's size and where its centre sits (lift: px above the middle, y up).
    const measure = () => {
      const h = 0.6 * view.h * G.itemSize;
      const w = h * G.aspect;
      let s = Math.min(1, (view.w * 0.82) / w);
      let lift = view.h * centerY();
      const top = view.h / 2 - lift - (h * s) / 2;
      if (band && top < band.top) {
        // Under the header: shrink to the band if needed, its top edge just under the chips.
        s = Math.min(s, (band.bottom - band.top) / h);
        lift = view.h / 2 - (band.top + (h * s) / 2);
      }
      return { w: w * s, h: h * s, spacing: w * s * (1 + G.gap), lift };
    };
    const arcOf = (x) => {
      if (!G.bend) return { y: 0, angle: 0 };
      const depth = (Math.abs(G.bend) * view.h) / WORLD_HEIGHT;
      const half = Math.max(view.w, view.h * 1.9) / 2;
      const radius = (half * half + depth * depth) / (2 * depth);
      const reach = Math.min(Math.abs(x), half, radius * 0.999);
      const arc = radius - Math.sqrt(radius * radius - reach * reach);
      const angle = Math.sign(x) * Math.asin(reach / radius);
      return G.bend > 0 ? { y: -arc, angle: -angle } : { y: arc, angle };
    };

    const resize = () => {
      view.w = Math.max(1, root.clientWidth);
      view.h = Math.max(1, root.clientHeight);
      view.ratio = Math.min(window.devicePixelRatio || 1, touch ? G.dprTouch : G.dpr);
      canvas.width = Math.round(view.w * view.ratio);
      canvas.height = Math.round(view.h * view.ratio);
      findBand();
      const m = measure();
      if (st.spacing > 1 && m.spacing !== st.spacing) st.scroll = (st.scroll / st.spacing) * m.spacing;
      st.spacing = m.spacing;
      // Where the centre card's bottom edge is (px from the top): the swipe hint sits under it.
      const bottom = view.h / 2 - m.lift + m.h / 2;
      root.parentElement?.style.setProperty("--mg-card-bottom", `${Math.round(bottom)}px`);
      dirty = true;
    };

    const layout = () => {
      const m = measure();
      const lift = m.lift;
      const introE = 1 - Math.pow(1 - st.intro, 3);
      const scroll = st.scroll + (1 - introE) * m.spacing * 1.6; // the intro: cards slide in from the right
      const out = [];
      for (let k = 0; k < count; k++) {
        const x = k * m.spacing - scroll;
        if (Math.abs(x) > view.w / 2 + m.spacing) continue;
        const arc = arcOf(x);
        const off = Math.abs(x) / m.spacing; // 0 at the centre, 1 one card away
        const order = Math.abs(k * m.spacing - st.scroll) / m.spacing;
        const shown = smooth(clamp(st.intro * 2.2 - order * 0.22, 0, 1));
        const scale = 1 - Math.min(1, off) * G.sideScale;
        out.push({
          k,
          x,
          y: arc.y + lift - (1 - shown) * m.h * 0.18,
          angle: arc.angle,
          w: m.w * scale,
          h: m.h * scale,
          radius: G.radius * Math.min(m.w, m.h),
          alpha: shown,
          dim: Math.min(1, off) * G.sideDim,
        });
      }
      out.sort((a, b) => Math.abs(b.x) - Math.abs(a.x)); // the centre card draws last (on top)
      cards = out;
      return m;
    };

    const draw = (m) => {
      const r = view.ratio;
      const speed = Math.min(Math.abs(st.velocity) / Math.max(m.spacing * 4, 1), 1);
      const wavePx = reduce ? 0 : G.wave * speed * view.h * 0.08 * r;
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      if (rays) {
        const ru = rays.u;
        const ox = canvas.width / 2;
        const oy = R.originY * canvas.height;
        // Straight down, leaning towards the mouse (desktop) by R.follow.
        const lx = aim.x * R.follow;
        const ly = 1 + aim.y * R.follow * 0.5;
        const ll = Math.hypot(lx, ly) || 1;
        gl.useProgram(rays.program);
        gl.bindVertexArray(raysVao);
        gl.uniform2f(ru.uRes, canvas.width, canvas.height);
        gl.uniform1f(ru.uTime, st.time);
        gl.uniform2f(ru.uOrigin, ox, oy);
        gl.uniform2f(ru.uDir, lx / ll, ly / ll);
        gl.uniform3f(ru.uColor, raysColor[0], raysColor[1], raysColor[2]);
        gl.uniform1f(ru.uSpread, R.spread);
        gl.uniform1f(ru.uLength, R.length);
        gl.uniform1f(ru.uFadeLen, R.fade);
        gl.uniform1f(ru.uSpeed, R.speed);
        gl.uniform1f(ru.uDistort, R.distortion);
        gl.uniform1f(ru.uNoise, R.noise);
        gl.uniform1f(ru.uGlow, R.glow);
        gl.uniform1f(ru.uStrength, R.intensity * smooth(clamp(st.intro, 0, 1)));
        gl.drawArrays(gl.TRIANGLES, 0, 3);
      }
      gl.useProgram(prog.program);
      gl.bindVertexArray(vao);
      gl.uniform2f(u.uResolution, canvas.width, canvas.height);
      gl.uniform1f(u.uFocal, view.h * 1.207 * r);
      gl.uniform1f(u.uWaveTime, st.waveTime);
      gl.uniform1f(u.uFade, G.fadeEdges);
      gl.uniform3f(u.uPlaceholder, 0.09, 0.1, 0.09);
      gl.activeTexture(gl.TEXTURE0);
      gl.uniform1i(u.uTexture, 0);
      const n = SEG_X * SEG_Y * 6;
      const blur = Math.max(10, m.h * 0.09) * r;
      const place = (c) => {
        gl.uniform2f(u.uCenter, c.x * r, c.y * r);
        gl.uniform2f(u.uSize, c.w * r, c.h * r);
        gl.uniform1f(u.uAngle, c.angle);
        gl.uniform1f(u.uRadius, Math.min(c.radius, c.w / 2, c.h / 2) * r);
        gl.uniform1f(u.uWave, wavePx);
        gl.uniform1f(u.uAlpha, c.alpha);
      };
      if (G.shadow > 0) {
        gl.uniform1f(u.uShadow, G.shadow);
        gl.uniform1f(u.uBlur, blur);
        gl.uniform2f(u.uShadowOffset, 0, -blur * 0.45);
        gl.uniform1f(u.uPad, blur * 1.6);
        gl.bindTexture(gl.TEXTURE_2D, blank);
        cards.forEach((c) => {
          if (CUTOUT_CARDS.has(ids[c.k])) return; // a cut-out card has no box, so no shadow of one
          place(c);
          gl.drawElements(gl.TRIANGLES, n, gl.UNSIGNED_SHORT, 0);
        });
      }
      gl.uniform1f(u.uShadow, 0);
      gl.uniform1f(u.uPad, 4 * r);
      cards.forEach((c) => {
        place(c);
        const t = tex[c.k];
        gl.bindTexture(gl.TEXTURE_2D, t.texture || blank);
        gl.uniform1f(u.uImageAspect, t.aspect);
        gl.uniform1f(u.uReady, t.ready);
        gl.uniform1f(u.uDim, c.dim);
        gl.drawElements(gl.TRIANGLES, n, gl.UNSIGNED_SHORT, 0);
      });
    };

    const frame = (now) => {
      raf = requestAnimationFrame(frame);
      const dt = last ? clamp((now - last) / 1000, 0.0005, 0.05) : 1 / 60;
      last = now;
      if (!visible || document.hidden) return;
      // The list's position (rows, float) -> the gallery's target; it glides after it.
      const src = cb.current.track?.current || indexState;
      const pos = clamp(src.pos || 0, 0, count - 1);
      // A finger pulling sideways (MissionIndex, touch) drags the cards with it, at most one card.
      const drag = clamp(src.drag || 0, -st.spacing, st.spacing);
      const target = pos * st.spacing - drag;
      // The first time the list shows, the cards glide in. On home that starts with the hero -> index
      // transition itself (exitState "out"), so they arrive with the rising deck, not after it.
      const showing = cb.current.track?.current ? cb.current.track.current.on : indexState.on || (exitState.enabled && exitState.state === "out");
      if (showing && !st.introOn) {
        st.introOn = true;
        if (!reduce && st.intro >= 1) st.intro = 0;
        if (!last || st.scroll === 0) st.scroll = target;
      }
      const follow = reduce ? 1 : 1 - Math.pow(1 - G.follow, dt * 60);
      const before = st.scroll;
      st.scroll += (target - st.scroll) * follow;
      if (Math.abs(target - st.scroll) < 0.05) st.scroll = target;
      const v = (st.scroll - before) / dt;
      st.velocity += (v - st.velocity) * (1 - Math.exp(-dt / 0.08));
      if (Math.abs(st.velocity) < 0.5) st.velocity = 0;
      let moving = st.scroll !== before || st.velocity !== 0;
      if (st.introOn && st.intro < 1) {
        st.intro = Math.min(1, st.intro + dt / G.intro);
        moving = true;
      }
      tex.forEach((t) => {
        if (!t.loaded || t.ready >= 1) return;
        t.ready = reduce ? 1 : Math.min(1, t.ready + dt / 0.45);
        moving = true;
      });
      if (moving) st.waveTime += dt * 2.4;
      // The rays move all the time: a redraw at most R.fps (R.fpsTouch on phones) times a second.
      let raysDue = false;
      if (rays && st.introOn) {
        st.time += dt;
        const ease = 1 - Math.pow(1 - R.followEase, dt * 60);
        aim.x += (aim.tx - aim.x) * ease;
        aim.y += (aim.ty - aim.y) * ease;
        raysDue = now - raysAt >= 1000 / (touch ? R.fpsTouch : R.fps) - 2;
      }
      if (!moving && !dirty && !raysDue) return; // nothing changed: no draw
      if (rays) raysAt = now;
      dirty = false;
      draw(layout());
      if (root.dataset.ready !== "true") root.dataset.ready = "true";
    };

    // Pointer: a tap / click opens the card under it; a sideways mouse drag steps one mission.
    const point = (e) => {
      const b = root.getBoundingClientRect();
      return { x: e.clientX - b.left - b.width / 2, y: b.height / 2 - (e.clientY - b.top) };
    };
    const hit = ({ x, y }) => {
      for (let i = cards.length - 1; i >= 0; i--) {
        const c = cards[i];
        if (c.alpha < 0.05) continue;
        const dx = x - c.x;
        const dy = y - c.y;
        const cs = Math.cos(-c.angle);
        const sn = Math.sin(-c.angle);
        if (Math.abs(cs * dx - sn * dy) <= c.w / 2 && Math.abs(sn * dx + cs * dy) <= c.h / 2) return c;
      }
      return null;
    };
    let press = null;
    const onDown = (e) => {
      if (e.button !== 0) return;
      press = { x: e.clientX, y: e.clientY, type: e.pointerType, p: point(e) };
    };
    const onUp = (e) => {
      if (!press) return;
      const dx = e.clientX - press.x;
      const dy = e.clientY - press.y;
      const was = press;
      press = null;
      if (Math.hypot(dx, dy) <= MI.dragSlop) {
        const c = hit(was.p);
        if (c) cb.current.onPick?.(c.k);
        return;
      }
      // Touch swipes: MissionIndex's deck listener steps (it covers the whole deck).
      if (was.type === "mouse" && Math.abs(dx) >= MI.swipe && Math.abs(dx) > Math.abs(dy) * MI.swipeRatio) {
        cb.current.onStep?.(dx < 0 ? 1 : -1);
      }
    };
    // Desktop: the rays lean towards the mouse (anywhere over the section).
    const onAim = (e) => {
      if (e.pointerType !== "mouse") return;
      const b = root.getBoundingClientRect();
      aim.tx = clamp(((e.clientX - b.left) / Math.max(b.width, 1)) * 2 - 1, -1, 1);
      aim.ty = clamp(((e.clientY - b.top) / Math.max(b.height, 1)) * 2 - 1, -1, 1);
    };
    const onMove = (e) => {
      if (e.pointerType !== "mouse") return;
      if (hit(point(e))) root.setAttribute("data-pointer", "");
      else root.removeAttribute("data-pointer");
    };
    const onLeave = () => root.removeAttribute("data-pointer");

    const ro = new ResizeObserver(resize);
    ro.observe(root);
    // The /programs header (chips wrap, fonts load): the card's band changes with it.
    const headBar = root.closest(".mindex-deck")?.querySelector(".programs-bar");
    if (headBar) ro.observe(headBar);
    const io = new IntersectionObserver((entries) => {
      visible = entries.some((en) => en.isIntersecting);
      dirty = true;
    });
    io.observe(root);
    root.addEventListener("pointerdown", onDown);
    window.addEventListener("pointerup", onUp);
    root.addEventListener("pointermove", onMove);
    if (rays && !touch && R.follow > 0) window.addEventListener("pointermove", onAim, { passive: true });
    root.addEventListener("pointerleave", onLeave);
    resize();
    raf = requestAnimationFrame(frame);

    return () => {
      alive = false;
      cancelAnimationFrame(raf);
      ro.disconnect();
      io.disconnect();
      root.removeEventListener("pointerdown", onDown);
      window.removeEventListener("pointerup", onUp);
      root.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointermove", onAim);
      root.removeEventListener("pointerleave", onLeave);
      tex.forEach((t) => t.texture && gl.deleteTexture(t.texture));
      gl.deleteTexture(blank);
      gl.deleteProgram(prog.program);
      gl.deleteBuffer(vbo);
      gl.deleteBuffer(ibo);
      gl.deleteVertexArray(vao);
      if (rays) {
        gl.deleteProgram(rays.program);
        gl.deleteVertexArray(raysVao);
      }
    };
  }, [ids]);

  return (
    <div ref={rootRef} className={className} aria-hidden="true">
      <canvas ref={canvasRef} className="mgallery-canvas" />
    </div>
  );
}
