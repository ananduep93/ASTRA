/**
 * THE INTRO FILM, v2 (2026-12-21). Replaces cinematicRuntime.js (a 2D-canvas port that drew a
 * small picture and stretched it, so phones saw it soft).
 *
 * Everything is drawn by Three.js (WebGL) at the screen's real sharpness, from sharp copies of the
 * festival's own photos and reels (public/intro/v2). The same five parts as before, ~22 s:
 *
 *   0.0 - 2.1   SPARK     stars rush past (the loader's constellation, carried on)
 *   2.1 - 7.9   BRIEFING  four photos turn like pages, with the four lines of the old intro
 *   7.9 - 14.2  ROSTER    a ring of photo and video tiles around the camera, spinning faster
 *  14.2 - 21.0  ASSEMBLE  3D "ASTRA 2027" letters fly together, with the stage video on their faces
 *  21.0 - 22.0  LANDING   the letters land EXACTLY on the hero's title (measured from the page), the
 *                         film fades and the real hero is simply there. No second copy, no jump.
 *
 * Time is a single clock: every frame is a pure function of t, so Skip can jump, a hidden tab can
 * pause, and a slow phone drops frames, never time.
 * Contract (CinematicIntro.jsx): mountCinematicIntro(root, onDone, media) -> dispose().
 */
import * as THREE from "three";
import { TextGeometry } from "three/examples/jsm/geometries/TextGeometry.js";
import { Font } from "three/examples/jsm/loaders/FontLoader.js";
import gsap from "gsap";
import { ease } from "@/lib/motion";
import { getLenis } from "@/lib/scrollStore";
import fontData from "./astraFont.json";

const V2 = "/intro/v2";
export const MEDIA = {
  photos: Array.from({ length: 10 }, (_, i) => `${V2}/photo-${i + 1}.webp`),
  // Cut from the festival reels (reels/2.mp4 and reels/3.mp4); the last one plays on the letters.
  videos: ["stage-dance", "runway", "red-dress", "astra-stage"].map((n) => `${V2}/${n}.mp4`),
};

// The film's beats (seconds).
const T = { pages: 2.1, page: 1.45, roster: 7.9, letters: 14.2, land: 21.0, end: 22.0 };
// Skip (or a scroll) during the film jumps here: the letters are together, the camera settling.
const JUMP_TO = T.land - 1.2;
const WORDS = [
  ["Don Bosco College", "Mampetta"],
  ["The festival of", "Arts and Technology"],
  ["On stage", "On screen"],
  ["ASTRA", "February 05 · 2027"],
];
const DOOM = { green: "#2fd173", steel: "#aeb8bc", gold: "#d4a94a", ink: "#06100b" };

const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
const ramp = (t, a, b) => clamp01((t - a) / (b - a));
const mix = (a, b, p) => a + (b - a) * p;
const easeOut = gsap.parseEase(ease.out); // power3.out
const easeInOut = gsap.parseEase(ease.inOut); // power2.inOut
const easeExpo = gsap.parseEase(ease.expo);
const easeIn = (p) => p * p * p;
// Seeded random, so every visit builds the same film.
const rand = (() => {
  let s = 20270205;
  return () => ((s = (s * 16807) % 2147483647) / 2147483647);
})();

// ---- shaders (outputs are written raw: photos, videos and colours are all already sRGB)
const MEDIA_VERT = /* glsl */ `
varying vec2 vUv; varying float vEdge;
void main(){
  vUv = uv;
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  vEdge = abs(mv.x) / max(-mv.z, 0.001);
  gl_Position = projectionMatrix * mv;
}`;
const MEDIA_FRAG = /* glsl */ `
uniform sampler2D map; uniform vec2 uCover; uniform float uZoom, uDim, uGrade, uEdge, uOpacity;
varying vec2 vUv; varying float vEdge;
void main(){
  vec2 uv = (vUv - 0.5) * uCover / uZoom + 0.5;
  vec3 c = texture2D(map, uv).rgb;
  float l = dot(c, vec3(0.299, 0.587, 0.114));
  // Doom grade: the shadows lean green, the highlights stay true.
  c = mix(c, c * mix(vec3(0.82, 1.06, 0.9), vec3(1.0), l), uGrade);
  float edge = 1.0 - smoothstep(0.35, 1.25, vEdge) * uEdge;
  float face = gl_FrontFacing ? 1.0 : 0.35;
  gl_FragColor = vec4(c * (1.0 - uDim) * edge * face, uOpacity);
}`;
const STAR_VERT = /* glsl */ `
attribute float aSize; attribute vec3 aColor; uniform float uScale; varying vec3 vColor; varying float vFade;
void main(){
  vColor = aColor;
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  gl_PointSize = aSize * uScale / max(-mv.z, 0.01);
  vFade = smoothstep(0.0, 2.0, -mv.z);
  gl_Position = projectionMatrix * mv;
}`;
const STAR_FRAG = /* glsl */ `
uniform float uOpacity; varying vec3 vColor; varying float vFade;
void main(){
  float d = length(gl_PointCoord - 0.5);
  float a = smoothstep(0.5, 0.0, d);
  gl_FragColor = vec4(vColor * a * a * uOpacity * vFade, 1.0);
}`;
// The letters' faces: the stage video, mapped across the whole title, turning into the hero title's
// own gradient (fresh.css .fxw-title: linear-gradient(176deg, ...)) as they land.
const FACE_VERT = /* glsl */ `
uniform vec2 uOrigin; uniform float uS; varying vec2 vL;
void main(){
  vL = position.xy * uS + uOrigin;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;
const FACE_FRAG = /* glsl */ `
uniform sampler2D uVideo; uniform vec2 uCover; uniform vec4 uRect; uniform float uLit, uFlare;
varying vec2 vL;
vec3 hex(float r, float g, float b){ return vec3(r, g, b) / 255.0; }
vec3 grad(float g){
  vec3 c = hex(250.,250.,250.);
  c = mix(c, hex(246.,251.,247.), smoothstep(0.16, 0.44, g));
  c = mix(c, hex(233.,246.,237.), smoothstep(0.44, 0.65, g));
  c = mix(c, hex(201.,231.,211.), smoothstep(0.65, 0.88, g));
  c = mix(c, hex(185.,217.,196.), smoothstep(0.88, 1.0, g));
  return c;
}
void main(){
  // uRect: the h1's box in world px (left, top, width, height); screen y runs down.
  vec2 p = vec2(vL.x - uRect.x, uRect.y - vL.y);
  vec2 uv = vec2(p.x / uRect.z, 1.0 - p.y / uRect.w);
  uv = (uv - 0.5) * uCover + 0.5;
  vec3 vid = texture2D(uVideo, uv).rgb;
  float l = dot(vid, vec3(0.299, 0.587, 0.114));
  // Doom grade: steel-green, with a little of the stage's own colour left in.
  vid = mix(vec3(l) * vec3(0.74, 1.0, 0.84), vid, 0.38) * 1.3 + vec3(0.015, 0.045, 0.025);
  vec2 dir = vec2(0.069756, 0.997564); // 176deg
  float len = abs(uRect.z * dir.x) + abs(uRect.w * dir.y);
  float g = dot(p - uRect.zw * 0.5, dir) / len + 0.5;
  vec3 col = mix(vid, grad(g), uLit) + uFlare * vec3(0.4, 1.0, 0.6) * 0.35;
  gl_FragColor = vec4(col, 1.0);
}`;
const GLOW_FRAG = /* glsl */ `
uniform float uOpacity; uniform vec3 uColor; varying vec2 vUv;
void main(){
  float d = length(vUv - 0.5) * 2.0;
  gl_FragColor = vec4(uColor * pow(1.0 - clamp(d, 0.0, 1.0), 2.2) * uOpacity, 1.0);
}`;
const UV_VERT = /* glsl */ `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;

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
  const disposables = [];
  const keep = (o) => (disposables.push(o), o);

  // ---- renderer
  const canvas = document.createElement("canvas");
  canvas.className = "astra-film-canvas";
  canvas.setAttribute("aria-hidden", "true");
  root.insertBefore(canvas, loader || null);
  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: (window.devicePixelRatio || 1) < 2,
      alpha: false,
      powerPreference: "high-performance",
    });
  } catch {
    renderer = null;
  }
  if (!renderer || reduced.matches) {
    canvas.remove();
    onDone({});
    return () => {};
  }
  let pixelRatio = Math.min(window.devicePixelRatio || 1, phone ? 2 : 1.75);
  renderer.setPixelRatio(pixelRatio);
  renderer.setClearColor(DOOM.ink, 1);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  let W = innerWidth;
  let H = innerHeight;

  // ---- DOM layers over the canvas: the briefing words, the flash, the HUD frame
  const words = document.createElement("div");
  words.className = "astra-film-words";
  words.setAttribute("aria-hidden", "true");
  const wordEls = WORDS.map(([big, sub], i) => {
    const el = document.createElement("div");
    el.className = "astra-film-word";
    // "The festival of" is a lead-in: small, above its subject. The others: subject, then detail.
    const lead = i === 1;
    el.innerHTML =
      `<p class="astra-film-count"><b>0${i + 1}</b> / 04</p>` +
      (lead
        ? `<span class="astra-film-row is-sub is-lead">${big}</span><span class="astra-film-row">${sub}</span>`
        : `<span class="astra-film-row">${big}</span><span class="astra-film-row is-sub">${sub}</span>`);
    words.append(el);
    return { el, rows: [...el.querySelectorAll(".astra-film-row,.astra-film-count")] };
  });
  const flash = document.createElement("div");
  flash.className = "astra-film-flash";
  const hud = document.createElement("div");
  hud.className = "astra-film-hud";
  hud.setAttribute("aria-hidden", "true");
  hud.innerHTML = '<i></i><i></i><i></i><i></i><p>ASTRA 2027 <span>· Mission briefing</span></p>';
  root.insertBefore(words, loader || null);
  root.insertBefore(flash, loader || null);
  root.insertBefore(hud, loader || null);

  // ---- media
  // Photos decode off the main thread (img.decode), then go to the GPU one per frame (uploads), so
  // no 1600px decode or upload lands in the middle of a shot.
  const textures = [];
  const uploads = [];
  const photoTex = assets.photos.map((src) => {
    const tex = new THREE.Texture();
    tex.colorSpace = THREE.NoColorSpace;
    tex.anisotropy = Math.min(4, renderer.capabilities.getMaxAnisotropy());
    tex.userData.aspect = 1.5;
    textures.push(tex);
    const img = new Image();
    img.decoding = "async";
    img.src = src;
    img
      .decode()
      .then(() => {
        if (!active) return;
        tex.image = img;
        tex.userData.aspect = img.naturalWidth / img.naturalHeight;
        tex.needsUpdate = true;
        coverAll();
        uploads.push(tex);
      })
      .catch(() => {});
    return tex;
  });
  const films = assets.videos.map((src) => {
    const v = document.createElement("video");
    v.muted = true;
    v.defaultMuted = true;
    v.playsInline = true;
    v.setAttribute("playsinline", "");
    v.setAttribute("muted", "");
    v.loop = true;
    v.preload = "auto";
    v.className = "astra-film-source";
    v.src = src;
    root.append(v);
    return v;
  });
  const videoTex = films.map((v) => {
    const tex = new THREE.VideoTexture(v);
    tex.colorSpace = THREE.NoColorSpace;
    tex.generateMipmaps = false;
    tex.minFilter = THREE.LinearFilter;
    tex.userData.aspect = 720 / 1280;
    textures.push(tex);
    return tex;
  });
  // Which clips play when (only what is on screen decodes, which phones need).
  const filmWindows = [
    [T.roster - 0.4, T.letters + 0.3],
    [T.roster - 0.4, T.letters + 0.3],
    [T.roster - 0.4, T.letters + 0.3],
    [T.letters - 0.4, T.end],
  ];

  // "cover" crop, like CSS object-fit: cover.
  const cover = (planeAspect, imageAspect) =>
    planeAspect > imageAspect ? new THREE.Vector2(1, imageAspect / planeAspect) : new THREE.Vector2(planeAspect / imageAspect, 1);
  const mediaMaterial = (tex, planeAspect) => {
    const m = keep(
      new THREE.ShaderMaterial({
        vertexShader: MEDIA_VERT,
        fragmentShader: MEDIA_FRAG,
        side: THREE.DoubleSide,
        transparent: true,
        uniforms: {
          map: { value: tex },
          uCover: { value: cover(planeAspect, tex.userData.aspect) },
          uZoom: { value: 1 },
          uDim: { value: 0 },
          uGrade: { value: 0.55 },
          uEdge: { value: 0 },
          uOpacity: { value: 1 },
        },
      }),
    );
    m.userData = { tex, planeAspect };
    return m;
  };
  const covered = [];
  function coverAll() {
    for (const m of covered) {
      const a = typeof m.userData.planeAspect === "function" ? m.userData.planeAspect() : m.userData.planeAspect;
      m.uniforms.uCover.value.copy(cover(a, m.userData.tex.userData.aspect));
    }
  }

  // ---- stars (the SPARK, and the sky behind the letters)
  const starMaterial = (scale) =>
    keep(
      new THREE.ShaderMaterial({
        vertexShader: STAR_VERT,
        fragmentShader: STAR_FRAG,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        uniforms: { uScale: { value: scale }, uOpacity: { value: 1 } },
      }),
    );
  const palette = [new THREE.Color(DOOM.green), new THREE.Color(DOOM.steel), new THREE.Color(DOOM.gold), new THREE.Color("#ffffff")];
  const pickColor = () => {
    const r = rand();
    return palette[r < 0.5 ? 0 : r < 0.82 ? 1 : r < 0.92 ? 2 : 3];
  };
  function starField(count, place, size) {
    const pos = new Float32Array(count * 3);
    const col = new Float32Array(count * 3);
    const siz = new Float32Array(count);
    for (let i = 0; i < count; i++) {
      place(pos, i * 3);
      const c = pickColor();
      col.set([c.r, c.g, c.b], i * 3);
      siz[i] = size * (0.4 + rand() * 1.1);
    }
    const g = keep(new THREE.BufferGeometry());
    g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    g.setAttribute("aColor", new THREE.BufferAttribute(col, 3));
    g.setAttribute("aSize", new THREE.BufferAttribute(siz, 1));
    return g;
  }
  // ======== SCENE 1: SPARK
  const spark = { scene: new THREE.Scene(), camera: new THREE.PerspectiveCamera(70, W / H, 0.05, 200) };
  const sparkMat = starMaterial(H * 0.5);
  const sparkStars = new THREE.Points(
    starField(
      phone ? 900 : 1800,
      (a, i) => {
        const r = 0.6 + Math.pow(rand(), 0.6) * 7;
        const th = rand() * Math.PI * 2;
        a[i] = Math.cos(th) * r;
        a[i + 1] = Math.sin(th) * r;
        a[i + 2] = -rand() * 90;
      },
      0.09,
    ),
    sparkMat,
  );
  spark.scene.add(sparkStars);

  // ======== SCENE 2: BRIEFING (pages)
  const pages = { scene: new THREE.Scene(), camera: new THREE.PerspectiveCamera(40, W / H, 0.05, 100), list: [] };
  const PAGE_Z = -5;
  const pageGeo = keep(new THREE.PlaneGeometry(1, 1, 1, 1));
  pageGeo.translate(0.5, 0, 0); // hinge on the left edge
  const pageSize = () => {
    const h = 2 * -PAGE_Z * Math.tan(THREE.MathUtils.degToRad(20)) * 1.13;
    return { w: h * (W / H), h };
  };
  for (let i = 0; i < 4; i++) {
    const mat = mediaMaterial(photoTex[i], () => W / H);
    covered.push(mat);
    const mesh = new THREE.Mesh(pageGeo, mat);
    mesh.renderOrder = 4 - i;
    pages.scene.add(mesh);
    pages.list.push(mesh);
  }
  function layoutPages() {
    const { w, h } = pageSize();
    pages.list.forEach((m, i) => {
      m.scale.set(w, h, 1);
      m.position.set(-w / 2, 0, PAGE_Z - i * 0.04);
    });
  }

  // ======== SCENE 3: ROSTER (the ring)
  const ring = { scene: new THREE.Scene(), camera: new THREE.PerspectiveCamera(50, W / H, 0.05, 100), rows: [] };
  const R = 3.2;
  const COLS = 24;
  const TILE = { w: 0.75, h: 1 };
  const tileGeo = keep(new THREE.PlaneGeometry(TILE.w, TILE.h));
  const tileMats = [
    ...videoTex.slice(0, 3).map((t) => mediaMaterial(t, TILE.w / TILE.h)),
    ...photoTex.slice(4).map((t) => mediaMaterial(t, TILE.w / TILE.h)),
  ];
  tileMats.forEach((m) => {
    m.uniforms.uEdge.value = 0.85;
    m.side = THREE.FrontSide;
    m.transparent = false;
    covered.push(m);
  });
  for (let r = 0; r < 3; r++) {
    const row = new THREE.Group();
    for (let c = 0; c < COLS; c++) {
      let k;
      if (r === 1 && c === 0) k = 0; // the first thing seen, full screen: a performance
      else if ((c + r * 2) % 3 === 0) k = (c + r) % 3; // a video every third tile
      else k = 3 + ((c * 5 + r * 3) % 6);
      const th = (c / COLS) * Math.PI * 2;
      const tile = new THREE.Mesh(tileGeo, tileMats[k]);
      tile.position.set(R * Math.sin(th), (r - 1) * 1.1, -R * Math.cos(th));
      tile.rotation.y = -th;
      row.add(tile);
    }
    ring.scene.add(row);
    ring.rows.push(row);
  }
  // ======== SCENE 4: ASSEMBLE (the letters), in CSS pixels: 1 unit = 1 px on the landing frame
  const letters = { scene: new THREE.Scene(), camera: new THREE.PerspectiveCamera(30, W / H, 1, 60000), list: [] };
  const LAND_FOV = 30;
  const font = new Font(fontData);
  const GLYPH = 100; // geometry is built at 100 px, then scaled to the title's font size
  const DEPTH = 15;
  const glyphGeo = {};
  const geoFor = (ch) =>
    (glyphGeo[ch] ||= keep(
      new TextGeometry(ch, { font, size: GLYPH, depth: DEPTH, curveSegments: phone ? 7 : 12, bevelEnabled: false }),
    ));
  const sideMat = keep(
    new THREE.MeshStandardMaterial({ color: "#16402b", metalness: 0.45, roughness: 0.34 }),
  );
  const videoForLetters = videoTex[3];
  const faceUniforms = {
    uVideo: { value: videoForLetters },
    uCover: { value: new THREE.Vector2(1, 1) },
    uRect: { value: new THREE.Vector4(0, 0, 1, 1) },
    uLit: { value: 0 },
    uFlare: { value: 0 },
  };
  const key = new THREE.PointLight(DOOM.green, 2.6, 0, 0);
  const rim = new THREE.PointLight(DOOM.gold, 1.6, 0, 0);
  const fill = new THREE.DirectionalLight(DOOM.steel, 0.7);
  letters.scene.add(key, rim, fill, new THREE.AmbientLight("#ffffff", 0.18));
  const glowMat = keep(
    new THREE.ShaderMaterial({
      vertexShader: UV_VERT,
      fragmentShader: GLOW_FRAG,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms: { uOpacity: { value: 0 }, uColor: { value: new THREE.Color(DOOM.green) } },
    }),
  );
  const glow = new THREE.Mesh(keep(new THREE.PlaneGeometry(1, 1)), glowMat);
  letters.scene.add(glow);
  const skyMat = starMaterial(H * 0.5);
  let sky = null;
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
      const text = node.textContent;
      for (let i = 0; i < text.length; i++) {
        if (text[i] === " ") continue;
        range.setStart(node, i);
        range.setEnd(node, i + 1);
        const r = range.getBoundingClientRect();
        glyphs.push({ ch: text[i], x: r.left, base: r.top + asc });
      }
    }
    const rect = h1.getBoundingClientRect();
    return glyphs.length ? { fs, glyphs, rect } : null;
  }
  // Screen px -> world (origin at the screen centre, y up, the title plane at z = 0).
  const wx = (x) => x - W / 2;
  const wy = (y) => H / 2 - y;
  function layoutLetters() {
    const m = measureTitle();
    if (!m) return false;
    layout = m;
    const s = m.fs / GLYPH;
    if (letters.list.length !== m.glyphs.length) {
      letters.list.forEach((l) => letters.scene.remove(l.mesh));
      letters.list = m.glyphs.map((g, i) => {
        const face = keep(
          new THREE.ShaderMaterial({
            vertexShader: FACE_VERT,
            fragmentShader: FACE_FRAG,
            uniforms: { ...faceUniforms, uOrigin: { value: new THREE.Vector2() }, uS: { value: 1 } },
          }),
        );
        const mesh = new THREE.Mesh(geoFor(g.ch), [face, sideMat]);
        letters.scene.add(mesh);
        return {
          mesh,
          face,
          seed: { z: -(2.4 + rand() * 2.6), y: (rand() - 0.5) * 1.6, x: (rand() - 0.5) * 1.2, ry: (rand() - 0.5) * 1.8, rx: (rand() - 0.5) * 1.1, d: i * 0.11 },
        };
      });
    }
    letters.list.forEach((l, i) => {
      const g = m.glyphs[i];
      l.home = new THREE.Vector3(wx(g.x), wy(g.base), -DEPTH * s);
      l.mesh.scale.setScalar(s);
      l.face.uniforms.uOrigin.value.set(wx(g.x), wy(g.base));
      l.face.uniforms.uS.value = s;
    });
    const r = m.rect;
    faceUniforms.uRect.value.set(wx(r.left), wy(r.top), r.width, r.height);
    faceUniforms.uCover.value.copy(cover(r.width / r.height, videoForLetters.userData.aspect));
    const C = new THREE.Vector3(wx(r.left + r.width / 2), wy(r.top + r.height / 2), 0);
    layout.C = C;
    const u = m.fs;
    glow.position.set(C.x, C.y, -4 * u);
    glow.scale.set(14 * u, 14 * u, 1);
    if (!sky) {
      sky = new THREE.Points(
        starField(
          phone ? 450 : 900,
          (a, i) => {
            const th = rand() * Math.PI * 2;
            const ph = Math.acos(rand() * 2 - 1);
            const rr = 9 + rand() * 6;
            a[i] = Math.sin(ph) * Math.cos(th) * rr;
            a[i + 1] = Math.sin(ph) * Math.sin(th) * rr;
            a[i + 2] = Math.cos(ph) * rr;
          },
          0.05,
        ),
        skyMat,
      );
      letters.scene.add(sky);
    }
    sky.position.copy(C);
    sky.scale.setScalar(u);
    skyMat.uniforms.uScale.value = H * 0.5;
    // The camera's path, relative to the title centre in font-size units (u); the last key is the
    // landing frame: straight on, at the distance where 1 unit is 1 CSS px.
    const D = H / 2 / Math.tan(THREE.MathUtils.degToRad(LAND_FOV / 2));
    const rel = (x, y, z) => new THREE.Vector3(C.x + x * u, C.y + y * u, z * u);
    const portrait = W < H;
    const k = portrait ? 1 : 1.35;
    layout.path = new THREE.CatmullRomCurve3([
      rel(-1.8 * k, -0.7, 0.85),
      rel(-0.3 * k, -0.95, 1.6),
      rel(1.7 * k, 0.35, 2.7),
      rel(0.7 * k, 0.8, Math.min(5.2, (D / u) * 0.78)),
      new THREE.Vector3(0, 0, D),
    ]);
    layout.look = new THREE.CatmullRomCurve3([
      rel(-0.7 * k, 0.05, -0.2),
      rel(0.1 * k, 0.05, 0),
      rel(0, 0, 0),
      rel(0, 0, 0),
      new THREE.Vector3(0, 0, 0),
    ]);
    return true;
  }

  // ---- sizes
  function resize() {
    W = innerWidth;
    H = innerHeight;
    renderer.setSize(W, H, false);
    for (const c of [spark.camera, pages.camera, ring.camera, letters.camera]) {
      c.aspect = W / H;
      c.updateProjectionMatrix();
    }
    sparkMat.uniforms.uScale.value = H * 0.5;
    ring.camera.fov = W < H ? 62 : 46;
    ring.camera.updateProjectionMatrix();
    layoutPages();
    coverAll();
    if (layout || clock() > T.letters - 1) layoutLetters();
  }

  // ======== the frame: everything as a function of t
  const camTarget = new THREE.Vector3();
  function wordsAt(t) {
    wordEls.forEach(({ el, rows }, i) => {
      const s = T.pages + i * T.page;
      const outA = i === 3 ? T.roster - 0.35 : s + T.page - 0.42;
      const outB = i === 3 ? T.roster - 0.05 : s + T.page - 0.05;
      const out = easeIn(ramp(t, outA, outB));
      const visible = t > s && t < outB;
      el.style.visibility = visible ? "visible" : "hidden";
      if (!visible) return;
      rows.forEach((row, r) => {
        const a = easeExpo(ramp(t, s + 0.1 + r * 0.07, s + 0.75 + r * 0.07));
        row.style.clipPath = `inset(-0.2em ${((1 - a) * 100).toFixed(2)}% -0.2em 0)`;
        row.style.transform = `translate3d(${((1 - a) * -1.2 - out * 4).toFixed(3)}rem,0,0)`;
        row.style.opacity = (1 - out).toFixed(3);
      });
    });
    words.style.opacity = t > T.pages - 0.1 && t < T.roster ? "1" : "0";
  }
  function flashAt(t) {
    const f = Math.max(
      ramp(t, T.pages - 0.28, T.pages) * (1 - ramp(t, T.pages, T.pages + 0.45)),
      0.75 * ramp(t, T.roster - 0.18, T.roster) * (1 - ramp(t, T.roster, T.roster + 0.4)),
      ramp(t, T.letters - 0.45, T.letters) * (1 - ramp(t, T.letters, T.letters + 0.75)),
    );
    flash.style.opacity = f.toFixed(3);
  }
  function hudAt(t) {
    hud.style.opacity = (ramp(t, T.pages + 0.1, T.pages + 0.9) * (1 - ramp(t, T.letters - 0.6, T.letters))).toFixed(3);
  }
  function filmsAt(t) {
    films.forEach((v, i) => {
      const [a, b] = filmWindows[i];
      const on = t >= a && t < b && !stopped;
      if (on && v.paused) v.play().catch(() => {});
      else if (!on && !v.paused) v.pause();
    });
  }

  function drawSpark(t) {
    const p = ramp(t, 0, T.pages);
    const cam = spark.camera;
    cam.position.set(0, 0, -mix(0, 62, easeIn(p) * 0.85 + p * 0.15));
    cam.rotation.z = p * 0.6;
    sparkMat.uniforms.uOpacity.value = ramp(t, 0, 0.35);
    return spark;
  }
  function drawPages(t) {
    const cam = pages.camera;
    const p = ramp(t, T.pages, T.roster);
    cam.position.set(Math.sin(p * 5) * 0.05, Math.cos(p * 4) * 0.03, -0.42 * p);
    cam.rotation.set(0, 0, 0);
    pages.list.forEach((m, i) => {
      const s = T.pages + i * T.page;
      const u = m.material.uniforms;
      // Ken Burns inside the photo.
      u.uZoom.value = 1 + 0.07 * ramp(t, s - T.page, s + T.page);
      if (i < 3) {
        const turn = easeInOut(ramp(t, s + T.page - 0.55, s + T.page + 0.05));
        m.rotation.y = turn * 1.95;
        u.uDim.value = turn * 0.65;
        m.visible = turn < 1;
      }
      // The first page arrives out of the spark.
      if (i === 0) {
        const a = easeOut(ramp(t, T.pages - 0.1, T.pages + 0.7));
        m.position.z = PAGE_Z + (1 - a) * 1.6;
      }
      // A page about to be revealed sits a little darker and catches up.
      if (i > 0) {
        const prev = T.pages + (i - 1) * T.page;
        u.uDim.value = Math.max(i < 3 ? u.uDim.value : 0, 0.45 * (1 - ramp(t, prev + T.page - 0.5, prev + T.page + 0.15)));
      }
    });
    return pages;
  }
  function drawRing(t) {
    const cam = ring.camera;
    const tanV = Math.tan(THREE.MathUtils.degToRad(cam.fov / 2));
    const d0 = Math.min(0.5 / tanV, (TILE.w / 2) / (tanV * (W / H))) * 0.97;
    const pull = easeOut(ramp(t, T.roster, T.roster + 2.2));
    const spin = 0.18 * ramp(t, T.roster, T.roster + 2.2) + 2.6 * Math.pow(ramp(t, T.roster + 1.6, T.letters), 2.1);
    cam.rotation.set(0, -spin, 0);
    const dir = new THREE.Vector3(-Math.sin(-spin), 0, -Math.cos(-spin));
    cam.position.copy(dir.multiplyScalar((R - d0) * (1 - pull)));
    const warp = easeIn(ramp(t, T.letters - 0.9, T.letters));
    cam.fov = (W < H ? 62 : 46) + warp * 40;
    cam.updateProjectionMatrix();
    ring.rows.forEach((row, r) => {
      row.rotation.y = (r - 1) * 0.42 * easeInOut(ramp(t, T.roster + 0.8, T.letters));
    });
    tileMats.forEach((m) => {
      m.uniforms.uZoom.value = 1.04;
      m.uniforms.uEdge.value = 0.85 * pull;
    });
    return ring;
  }
  function drawLetters(t) {
    if (!layout && !layoutLetters()) return null;
    const cam = letters.camera;
    const p = ramp(t, T.letters, T.land);
    const s = 1 - Math.pow(1 - p, 2.4); // fast after the flash, settling to a stop on the title
    layout.path.getPoint(s, cam.position);
    layout.look.getPoint(s, camTarget);
    cam.fov = mix(52, LAND_FOV, easeInOut(p));
    cam.updateProjectionMatrix();
    const roll = 0.2 * (1 - s);
    cam.up.set(Math.sin(roll), Math.cos(roll), 0);
    cam.lookAt(camTarget);
    if (p >= 1) {
      // The landing frame, exactly: straight on, nothing left over from the curve.
      cam.position.set(0, 0, H / 2 / Math.tan(THREE.MathUtils.degToRad(LAND_FOV / 2)));
      cam.up.set(0, 1, 0);
      cam.lookAt(0, 0, 0);
    }
    const u = layout.fs;
    letters.list.forEach((l) => {
      const a = easeOut(ramp(t, T.letters + l.seed.d, T.letters + 2.4 + l.seed.d));
      const b = 1 - a;
      l.mesh.position.set(l.home.x + l.seed.x * u * b, l.home.y + l.seed.y * u * b, l.home.z + l.seed.z * u * b);
      l.mesh.rotation.set(l.seed.rx * b, l.seed.ry * b, 0);
    });
    const C = layout.C;
    const orbit = t * 0.9;
    key.position.set(C.x + Math.cos(orbit) * 3 * u, C.y + 1.2 * u, Math.sin(orbit) * 3 * u + 2 * u);
    rim.position.set(C.x - Math.cos(orbit * 0.7) * 4 * u, C.y - 1.5 * u, -2.5 * u);
    fill.position.set(0, 1, 1);
    faceUniforms.uLit.value = easeInOut(ramp(t, T.land - 1.3, T.land - 0.1));
    faceUniforms.uFlare.value = 1 - ramp(t, T.letters, T.letters + 1.2);
    glowMat.uniforms.uOpacity.value = 0.32 * ramp(t, T.letters, T.letters + 0.8) * (1 - ramp(t, T.land - 1.2, T.land));
    skyMat.uniforms.uOpacity.value = 1 - ramp(t, T.land - 1.4, T.land - 0.2);
    sky.rotation.y = t * 0.02;
    return letters;
  }

  function landAt(t) {
    if (!landed && t >= T.land - 0.15) {
      landed = true;
      // The page under the film must be at its top: the hero is the landing frame.
      const lenis = getLenis();
      if (lenis) lenis.scrollTo(0, { immediate: true, force: true });
      window.scrollTo(0, 0);
      root.classList.add("is-landed");
      html.dataset.astraCinematic = "landing";
    }
    canvas.style.opacity = (1 - easeInOut(ramp(t, T.land + 0.05, T.end - 0.2))).toFixed(3);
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
    if (slow > 24 && pixelRatio > 1) {
      pixelRatio = Math.max(1, pixelRatio * 0.78);
      renderer.setPixelRatio(pixelRatio);
      renderer.setSize(W, H, false);
      slow = 0;
      drops++;
    }
  }

  function paint(t) {
    wordsAt(t);
    flashAt(t);
    hudAt(t);
    let shot;
    if (t < T.pages) shot = drawSpark(t);
    else if (t < T.roster) shot = drawPages(t);
    else if (t < T.letters) shot = drawRing(t);
    else shot = drawLetters(t);
    if (t >= T.letters - 1 && !layout) layoutLetters();
    landAt(t);
    if (shot) renderer.render(shot.scene, shot.camera);
  }

  const duration = T.end;
  const clock = () =>
    !ready ? (jumpWhenReady ? JUMP_TO : 0) : stopped ? held : Math.min(Math.max(0, (performance.now() - started) / 1000), duration);
  function draw(now) {
    if (!active || stopped) return;
    const t = clock();
    try {
      // Before painting: a resize blanks the canvas, so it must never come after a frame is drawn.
      // And never while landing, where any blank frame would show.
      if (t < T.land - 1) adapt(now);
      // One decoded photo onto the GPU per frame, early in the film (they are needed from 2.1 s).
      if (uploads.length) renderer.initTexture(uploads.shift());
      filmsAt(t);
      paint(t);
    } catch (e) {
      console.warn("Intro skipped because rendering failed.", e);
      finish({});
      return;
    }
    if (t >= duration) finish({ completed: true, leave: true });
    else raf = requestAnimationFrame(draw);
  }

  function jumpToTitle() {
    if (!active || clock() >= JUMP_TO) return false;
    if (!ready) {
      jumpWhenReady = true;
      return true;
    }
    if (!layout) layoutLetters();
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
    films.forEach((v) => {
      v.pause();
      v.removeAttribute("src");
      v.load();
      v.remove();
    });
    textures.forEach((t) => t.dispose());
    disposables.forEach((d) => d.dispose?.());
    renderer.dispose();
    renderer.forceContextLoss?.();
    canvas.remove();
    words.remove();
    flash.remove();
    hud.remove();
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
    resize();
    if (active && stopped) paint(held);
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
    if (active && !e.ctrlKey && e.deltaY > 0) scrollPast(e.deltaY * (e.deltaMode === 1 ? 18 : e.deltaMode === 2 ? innerHeight : 1));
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
      stopped = true;
      held = Math.max(0, (performance.now() - started) / 1000);
      cancelAnimationFrame(raf);
      films.forEach((v) => v.pause());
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

  // ---- start: everything the film needs is made ready BEFORE its clock runs (shaders compiled,
  // photos decoded and on the GPU, the letters measured), while the loader is still leaving. So the
  // first second is as smooth as the rest, also on a phone.
  const nextFrame = () => new Promise((r) => requestAnimationFrame(r));
  const within = (promise, ms) => Promise.race([promise, new Promise((r) => setTimeout(r, ms))]);
  let ready = false;
  let jumpWhenReady = false;
  async function prepare() {
    resize();
    renderer.render(spark.scene, spark.camera);
    layoutLetters();
    await nextFrame();
    for (const shot of [pages, ring, letters]) {
      if (!active) return;
      try {
        await within(renderer.compileAsync(shot.scene, shot.camera), 1500);
      } catch {
        /* compiled on first use instead */
      }
      await nextFrame();
    }
    if (!active) return;
    ready = true;
    // CinematicIntro.jsx holds the loader at 100% until now, so its exit is never stuttered by this.
    root.dispatchEvent(new CustomEvent("astra:film-ready"));
    started = performance.now() - (jumpWhenReady ? JUMP_TO * 1000 : 0);
    lastFrame = 0;
    if (document.hidden) {
      stopped = true;
      held = jumpWhenReady ? JUMP_TO : 0;
    } else raf = requestAnimationFrame(draw);
  }
  prepare().catch((e) => {
    console.warn("Intro skipped because it could not start.", e);
    finish({});
  });
  return dispose;
}
