/**
 * THE INTRO FILM, v4 (2026-12-23, branch `intro`). One continuous move, ~18 s, no cuts:
 *
 *   0.7 - 4.7   PAGES     three comic pages: slanted panels of photos and reels slam in over huge type;
 *                         one panel of the last page grows until it is the whole screen...
 *   4.7 - 10.5  PRINTS    ...and is a photo print on a dark table. One print per squad is thrown onto
 *                         the pile, one at a time; the last is the trophy, and the camera pushes into it...
 *  10.5 - 17.0  TITLE     ...which is playing inside the T of a chrome ASTRA 2027. The camera pulls back
 *                         out of the letter; every letter has its own clip (letters.mp4, 5 x 2 cells).
 *  17.0 - 18.0  LANDING   the letters land EXACTLY on the hero's title (measured from the page), the
 *                         film fades and the real hero is simply there. No second copy, no jump.
 *
 * Everything is drawn by Three.js (WebGL) at the screen's real sharpness. Time is a single clock:
 * every frame is a pure function of t, so Skip can jump, a hidden tab can pause, and a slow phone
 * drops frames, never time.
 * Contract (CinematicIntro.jsx): mountCinematicIntro(root, onDone, media) -> dispose().
 */
import * as THREE from "three";
import { TextGeometry } from "three/examples/jsm/geometries/TextGeometry.js";
import { toCreasedNormals } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { Font } from "three/examples/jsm/loaders/FontLoader.js";
import gsap from "gsap";
import { ease } from "@/lib/motion";
import { getLenis } from "@/lib/scrollStore";
import fontData from "./astraFont.json";

const DIR = "/intro/v3";
export const MEDIA = {
  photos: Array.from({ length: 10 }, (_, i) => `${DIR}/photo-${i + 1}.webp`),
  videos: ["crowd", "jacket", "dress", "trophy", "letters"].map((n) => `${DIR}/${n}.mp4`),
};
const VID = { crowd: 0, jacket: 1, dress: 2, trophy: 3, letters: 4 };
const VIDEO_ASPECT = [9 / 16, 9 / 16, 9 / 16, 9 / 16, 384 / 540];

// The film's beats (seconds). The pages wait for the loader to clear (CinematicIntro.jsx, loaderExit).
const T = { pages: 0.7, page: 1.25, prints: 4.7, letters: 10.5, land: 17, end: 18 };
// The prints, in the order they are thrown: Arts, Tech, Gaming, Business, Fun, everyone, the trophy.
// (Photo numbers; the first print, already on the table, is the crowd clip that ends the pages.)
const PRINTS = [{ p: 1 }, { p: 2 }, { p: 6 }, { p: 5 }, { p: 9 }, { p: 3 }, { v: 3 }];
const THROW = { first: 0.75, every: 0.57, flight: 0.62 };
// Skip (or a scroll) during the film jumps here: the letters are together, the camera settling.
const JUMP_TO = T.land - 1.2;
// The panels' share of the screen height on the comic pages; the type has the rest.
const ART = 0.66;
// The comic pages. Panels: p = photo number, v = video; w = share of the row. "wide" is one row,
// "tall" (phones) is rows. The panel with grow: true becomes the first print on the table.
const PAGES = [
  {
    wide: [[{ p: 1, w: 1.5 }, { v: VID.jacket, w: 0.8 }, { p: 4, w: 1.35 }]],
    tall: [[{ p: 4, w: 1 }], [{ p: 1, w: 1.15 }, { v: VID.jacket, w: 0.85 }]],
    text: { wide: ["Don Bosco College"], tall: ["Don Bosco", "College"], sub: "Mampetta" },
  },
  {
    wide: [[{ p: 2, w: 1.45 }, { v: VID.dress, w: 0.8 }, { p: 8, w: 1.1 }, { p: 10, w: 1.1 }]],
    tall: [[{ v: VID.dress, w: 0.85 }, { p: 8, w: 1.15 }], [{ p: 2, w: 1 }]],
    text: { wide: ["Arts and Technology"], tall: ["Arts and", "Technology"], lead: "The festival of" },
  },
  {
    wide: [[{ p: 7, w: 1.25 }, { v: VID.crowd, w: 0.9, grow: true }, { p: 3, w: 1.45 }]],
    tall: [[{ p: 3, w: 1 }], [{ v: VID.crowd, w: 1, grow: true }, { p: 7, w: 1 }]],
    text: { wide: ["February 05 2027"], tall: ["February 05", "2027"], sub: "This is ASTRA" },
  },
];
// Which cell of letters.mp4 plays in which letter of ASTRA2027 (the T, -1, has the trophy to itself).
const CELLS = [0, 1, -1, 2, 3, 6, 4, 5, 7];
const INKS = { green: "#2fd173", steel: "#aeb8bc", gold: "#d4a94a", ink: "#06100b" };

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
// A photo print: the picture with a paper border. vAt: the point on the print, 0,0 = its middle.
const PRINT_VERT = /* glsl */ `
uniform vec2 uSize; uniform float uBorder; varying vec2 vAt;
void main(){
  vAt = position.xy * (uSize + 2.0 * uBorder);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(vAt, 0.0, 1.0);
}`;
const PRINT_FRAG = /* glsl */ `
uniform sampler2D map; uniform vec2 uCover, uSize; uniform float uZoom, uDim, uGrade; varying vec2 vAt;
void main(){
  vec2 uv = vAt / uSize * uCover / uZoom + 0.5;
  vec3 c = texture2D(map, uv).rgb;
  float l = dot(c, vec3(0.299, 0.587, 0.114));
  // The site's grade: the shadows lean green, the highlights stay true.
  c = mix(c, c * mix(vec3(0.82, 1.06, 0.9), vec3(1.0), l), uGrade);
  vec2 d = abs(vAt) - uSize * 0.5;
  float e = max(d.x, d.y);
  float w = max(fwidth(e), 0.00001);
  c = mix(c, vec3(0.957, 0.941, 0.91), smoothstep(-w, w, e));
  gl_FragColor = vec4(c * (1.0 - uDim), 1.0);
}`;
// Its soft shadow on whatever lies under it.
const SHADOW_FRAG = /* glsl */ `
uniform vec2 uSize; uniform float uBorder, uSoft, uOpacity; varying vec2 vAt;
void main(){
  vec2 d = abs(vAt) - (uSize * 0.5 + uBorder - uSoft);
  float a = 1.0 - smoothstep(0.0, uSoft, length(max(d, 0.0)));
  gl_FragColor = vec4(0.0, 0.0, 0.0, a * a * uOpacity);
}`;
// A panel or a full-screen picture, in screen px, with slanted sides (the picture stays upright).
const FLAT_VERT = /* glsl */ `
uniform vec4 uBox; uniform float uSkew; varying vec2 vUv;
void main(){
  float y = position.y * uBox.w;
  float x = position.x * uBox.z + uSkew * y;
  vUv = vec2(x / (uBox.z + abs(uSkew) * uBox.w), position.y);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(x + uBox.x, y + uBox.y, 0.0, 1.0);
}`;
const FLAT_FRAG = /* glsl */ `
uniform sampler2D map; uniform vec2 uCover, uFocus; uniform float uZoom, uDim, uGrade; varying vec2 vUv;
void main(){
  vec3 c = texture2D(map, vUv * uCover / uZoom + uFocus).rgb;
  float l = dot(c, vec3(0.299, 0.587, 0.114));
  c = mix(c, c * mix(vec3(0.82, 1.06, 0.9), vec3(1.0), l), uGrade);
  gl_FragColor = vec4(c * (1.0 - uDim), 1.0);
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
// The hero title's own gradient (fresh.css .fxw-title: linear-gradient(176deg, ...)), which the
// letters turn into as they land. uRect: the h1's box in world px; w: a point on the title plane.
const GRAD = /* glsl */ `
uniform vec4 uRect; uniform float uLit;
vec3 hex(float r, float g, float b){ return vec3(r, g, b) / 255.0; }
vec3 titleGrad(vec2 w){
  vec2 p = vec2(w.x - uRect.x, uRect.y - w.y);
  vec2 dir = vec2(0.069756, 0.997564); // 176deg
  float len = abs(uRect.z * dir.x) + abs(uRect.w * dir.y);
  float g = dot(p - uRect.zw * 0.5, dir) / len + 0.5;
  vec3 c = hex(250.,250.,250.);
  c = mix(c, hex(246.,251.,247.), smoothstep(0.16, 0.44, g));
  c = mix(c, hex(233.,246.,237.), smoothstep(0.44, 0.65, g));
  c = mix(c, hex(201.,231.,211.), smoothstep(0.65, 0.88, g));
  return mix(c, hex(185.,217.,196.), smoothstep(0.88, 1.0, g));
}`;
// The letters' faces: each letter is a window with its own clip. uWin 0: the clip is fixed to the
// screen, exactly as the last print showed it; 1: it fits the letter.
const FACE_VERT = /* glsl */ `
uniform vec4 uBounds; varying vec2 vBox; varying vec2 vWorld;
void main(){
  vBox = (position.xy - uBounds.xy) / uBounds.zw;
  vec4 w = modelMatrix * vec4(position, 1.0);
  vWorld = w.xy;
  gl_Position = projectionMatrix * viewMatrix * w;
}`;
const FACE_FRAG = /* glsl */ `
uniform sampler2D uVideo; uniform vec2 uCover, uScreen, uRes; uniform vec4 uCell; uniform float uWin, uZoom;
varying vec2 vBox; varying vec2 vWorld;
${GRAD}
void main(){
  vec2 fixedUv = (gl_FragCoord.xy / uRes - 0.5) * uScreen + 0.5;
  vec2 ownUv = (vBox - 0.5) * uCover / uZoom + 0.5;
  vec2 uv = clamp(mix(fixedUv, ownUv, uWin), 0.004, 0.996);
  vec3 c = texture2D(uVideo, uCell.xy + uv * uCell.zw).rgb;
  float l = dot(c, vec3(0.299, 0.587, 0.114));
  c = mix(c, c * mix(vec3(0.82, 1.06, 0.9), vec3(1.0), l), 0.55);
  // As a letter it is graded to steel, with a little of its own colour left, so nine clips read as one title.
  vec3 steel = pow(vec3(l), vec3(0.85)) * vec3(0.93, 1.06, 0.99) * 1.12;
  c = mix(c, mix(steel, c * 1.06, 0.4), uWin);
  gl_FragColor = vec4(mix(c, titleGrad(vWorld), uLit), 1.0);
}`;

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
      antialias: true,
      preserveDrawingBuffer: process.env.NODE_ENV === "development",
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
  renderer.setClearColor(INKS.ink, 1);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  let W = root.clientWidth || innerWidth;
  let H = innerHeight;

  // ---- DOM layers over the canvas: the briefing words, the HUD frame
  const words = document.createElement("div");
  words.className = "astra-film-words";
  words.setAttribute("aria-hidden", "true");
  const tall = () => W < H;
  const wordEls = PAGES.map(({ text }) => {
    const el = document.createElement("div");
    el.className = "astra-film-word";
    const build = () => {
      const span = (cls, str) => `<span class="${cls}"><b>${str}</b></span>`;
      el.innerHTML =
        (text.lead ? span("astra-film-sub", text.lead) : "") +
        text[tall() ? "tall" : "wide"].map((l) => span("astra-film-line", l)).join("") +
        (text.sub ? span("astra-film-sub", text.sub) : "");
      return [...el.querySelectorAll("b")];
    };
    words.append(el);
    return { el, build, rows: [] };
  });
  // Each line is set as large as its width (or its share of the band under the panels) allows.
  function layoutWords() {
    const lines = tall() ? 2 : 1;
    const maxH = (H * (1 - ART) * (tall() ? 0.68 : 0.7)) / lines;
    for (const w of wordEls) {
      w.rows = w.build();
      const max = w.el.clientWidth;
      const big = w.rows.filter((b) => b.parentElement.classList.contains("astra-film-line"));
      big.forEach((b) => (b.style.fontSize = "100px"));
      const size = Math.min(maxH / 0.86, ...big.map((b) => (100 * max) / Math.max(1, b.offsetWidth)));
      big.forEach((b) => (b.style.fontSize = `${size.toFixed(1)}px`));
    }
  }
  const hud = document.createElement("div");
  hud.className = "astra-film-hud";
  hud.setAttribute("aria-hidden", "true");
  hud.innerHTML = '<i></i><i></i><i></i><i></i><p>ASTRA 2027 <span>· Mission briefing</span></p>';
  root.insertBefore(words, loader || null);
  root.insertBefore(hud, loader || null);

  // ---- media
  // Photos decode off the main thread (img.decode), then go to the GPU one per frame (uploads), so
  // no 1600px decode or upload lands in the middle of a shot.
  const textures = [];
  const uploads = [];
  const photoReady = [];
  const photoTex = assets.photos.map((src) => {
    const tex = new THREE.Texture();
    tex.colorSpace = THREE.NoColorSpace;
    tex.anisotropy = Math.min(4, renderer.capabilities.getMaxAnisotropy());
    tex.userData.aspect = 1.5;
    textures.push(tex);
    const img = new Image();
    img.decoding = "async";
    img.src = src;
    photoReady.push(img
      .decode()
      .then(() => {
        if (!active) return;
        tex.image = img;
        tex.userData.aspect = img.naturalWidth / img.naturalHeight;
        tex.needsUpdate = true;
        coverAll();
        uploads.push(tex);
      })
      .catch(() => {}));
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
  const videoTex = films.map((v, i) => {
    const tex = new THREE.VideoTexture(v);
    tex.colorSpace = THREE.NoColorSpace;
    tex.generateMipmaps = false;
    tex.minFilter = THREE.LinearFilter;
    tex.userData.aspect = VIDEO_ASPECT[i];
    textures.push(tex);
    return tex;
  });
  // Which clips play when (only what is on screen decodes, which phones need).
  const filmWindows = [
    [T.pages + 2 * T.page - 0.5, T.prints + 2.4],
    [0, T.pages + T.page + 0.2],
    [T.pages + T.page - 0.5, T.pages + 2 * T.page + 0.2],
    [T.prints + 3.4, T.end],
    [T.letters - 0.6, T.end],
  ];

  // "cover" crop, like CSS object-fit: cover.
  const cover = (planeAspect, imageAspect) =>
    planeAspect > imageAspect ? new THREE.Vector2(1, imageAspect / planeAspect) : new THREE.Vector2(planeAspect / imageAspect, 1);
  function coverAll() {
    for (const q of prints) q.u.uCover.value.copy(cover(q.u.uSize.value.x / q.u.uSize.value.y, q.tex.userData.aspect));
  }

  // ---- stars (the sky behind the letters)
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
  const palette = [new THREE.Color(INKS.green), new THREE.Color(INKS.steel), new THREE.Color(INKS.gold), new THREE.Color("#ffffff")];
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
  // ======== SCENE 1: the comic PAGES, flat, in screen px
  const flat = { scene: new THREE.Scene(), camera: new THREE.OrthographicCamera(-1, 1, 1, -1, -10, 10) };
  const flatGeo = keep(new THREE.PlaneGeometry(1, 1));
  const flatMesh = (tex) => {
    const mat = keep(
      new THREE.ShaderMaterial({
        vertexShader: FLAT_VERT,
        fragmentShader: FLAT_FRAG,
        depthTest: false,
        depthWrite: false,
        uniforms: {
          map: { value: tex },
          uBox: { value: new THREE.Vector4(0, 0, 1, 1) },
          uSkew: { value: 0 },
          uCover: { value: new THREE.Vector2(1, 1) },
          uFocus: { value: new THREE.Vector2(0.5, 0.5) },
          uZoom: { value: 1 },
          uDim: { value: 0 },
          uGrade: { value: 0.55 },
        },
      }),
    );
    const mesh = new THREE.Mesh(flatGeo, mat);
    mesh.frustumCulled = false;
    flat.scene.add(mesh);
    return { mesh, tex, u: mat.uniforms };
  };
  const setBox = (m, x, y, w, h, skew) => {
    m.u.uBox.value.set(x, y, w, h);
    m.u.uSkew.value = skew;
    m.u.uCover.value.copy(cover((w + Math.abs(skew) * h) / h, m.tex.userData.aspect));
  };
  let panels = [];
  const panelPool = new Map(); // one mesh per picture and page, reused when the phone is turned
  function layoutPages() {
    const isTall = tall();
    const skew = isTall ? 0.07 : 0.17;
    const gap = Math.max(6, Math.min(W, H) * 0.012);
    const artH = H * ART;
    panels.forEach((q) => (q.mesh.visible = false));
    panels = [];
    PAGES.forEach((page, i) => {
      const rows = page[isTall ? "tall" : "wide"];
      const rowH = (artH - gap * (rows.length - 1)) / rows.length;
      rows.forEach((row, r) => {
        const cy = H / 2 - rowH / 2 - r * (rowH + gap);
        const total = row.reduce((a, c) => a + c.w, 0);
        const over = (skew * rowH) / 2 + 2; // the outer panels run past the screen's edge
        const inner = W - gap * (row.length - 1);
        let x = -W / 2;
        row.forEach((c, k) => {
          const key = `${i}:${c.p ?? "v" + c.v}`;
          if (!panelPool.has(key)) panelPool.set(key, flatMesh(c.p ? photoTex[c.p - 1] : videoTex[c.v]));
          const m = panelPool.get(key);
          let left = x;
          let right = x + (inner * c.w) / total;
          x = right + gap;
          if (k === 0) left -= over;
          if (k === row.length - 1) right += over;
          panels.push({ ...m, page: i, k, r, isTall, grow: !!c.grow, skew, cx: (left + right) / 2, cy, w: right - left, h: rowH });
        });
      });
    });
    panels.forEach((q) => (q.mesh.renderOrder = q.grow ? 5 : 1));
  }

  // ======== SCENE 2: PRINTS (photo prints thrown onto a pile, one at a time)
  const table = { scene: new THREE.Scene(), camera: new THREE.PerspectiveCamera(50, W / H, 0.05, 100) };
  const TILE = { w: 0.75, h: 1 }; // a clip's print, and every print on a phone
  const TILE_ZOOM = 1.04;
  const BORDER = 0.028;
  // The camera's distance from a print when its picture fills the screen...
  const tileDistance = () => {
    const tanV = Math.tan(THREE.MathUtils.degToRad(table.camera.fov / 2));
    return Math.min(0.5 / tanV, TILE.w / 2 / (tanV * (W / H))) * 0.97;
  };
  // ...and how much of a 9:16 clip the screen shows then. The page before the prints and the letter
  // after them use the same framing, so both hand-overs are invisible.
  const screenWindow = () => {
    const h = 2 * tileDistance() * Math.tan(THREE.MathUtils.degToRad(table.camera.fov / 2));
    const c = cover(TILE.w / TILE.h, 9 / 16);
    return new THREE.Vector2(((h * W) / H / TILE.w) * (c.x / TILE_ZOOM), (h / TILE.h) * (c.y / TILE_ZOOM));
  };
  // Prints and shadows are drawn strictly in order (no depth test), so a new print always lands on top.
  const printMesh = (fragmentShader, uniforms, order, transparent) => {
    const mesh = new THREE.Mesh(
      flatGeo,
      keep(new THREE.ShaderMaterial({ vertexShader: PRINT_VERT, fragmentShader, uniforms, transparent, depthTest: false, depthWrite: false })),
    );
    mesh.renderOrder = order;
    mesh.frustumCulled = false;
    table.scene.add(mesh);
    return mesh;
  };
  const prints = [{ v: VID.crowd }, ...PRINTS].map((c, i, all) => {
    const tex = c.p ? photoTex[c.p - 1] : videoTex[c.v];
    const size = { value: new THREE.Vector2(TILE.w, TILE.h) };
    const u = {
      map: { value: tex },
      uCover: { value: new THREE.Vector2(1, 1) },
      uSize: size,
      uBorder: { value: BORDER },
      uZoom: { value: TILE_ZOOM },
      uDim: { value: 0 },
      uGrade: { value: 0.55 },
    };
    const su = { uSize: size, uBorder: { value: BORDER + 0.06 }, uSoft: { value: 0.12 }, uOpacity: { value: 0 } };
    const straight = i === 0 || i === all.length - 1; // the camera is, or ends up, square in front of these
    const side = i % 2 ? 1 : -1;
    return {
      tex,
      u,
      su,
      photo: !!c.p,
      shadow: printMesh(SHADOW_FRAG, su, i * 2, true),
      // Opaque, but in the transparent list: that list alone keeps the order of prints and shadows.
      mesh: printMesh(PRINT_FRAG, u, i * 2 + 1, true),
      at: i * THROW.every + THROW.first - THROW.every, // seconds after T.prints
      // Where it comes to rest, and where it is thrown from (just behind the viewer's shoulders).
      rest: straight ? { x: 0, y: 0, r: 0 } : { x: side * (0.03 + rand() * 0.07), y: (rand() - 0.5) * 0.12, r: side * (0.05 + rand() * 0.07) },
      from: { x: side * (1.5 + rand() * 0.4), y: i % 3 === 0 ? 0.7 : -0.8, z: 0.75, r: side * (0.7 + rand() * 0.35), tilt: side * 0.6 },
    };
  });
  // Photos lie flat (3:2) on a wide screen and stand up on a phone.
  function layoutPrints() {
    for (const q of prints) if (q.photo) q.u.uSize.value.set(...(tall() ? [TILE.w, TILE.h] : [1.38, 0.92]));
  }
  // ======== SCENE 4: ASSEMBLE (the letters), in CSS pixels: 1 unit = 1 px on the landing frame
  const letters = { scene: new THREE.Scene(), camera: new THREE.PerspectiveCamera(30, W / H, 1, 60000), list: [] };
  const LAND_FOV = 30;
  const font = new Font(fontData);
  const GLYPH = 100; // geometry is built at 100 px, then scaled to the title's font size
  const DEPTH = 24;
  const BEVEL = { z: 2.6, size: 1.9 };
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
          bevelSegments: phone ? 2 : 3,
        }),
        0.6,
      ),
    ));
  const shared = {
    uRect: { value: new THREE.Vector4(0, 0, 1, 1) },
    uLit: { value: 0 },
    uWin: { value: 0 },
    uZoom: { value: 1 },
    uScreen: { value: new THREE.Vector2(1, 1) },
    uRes: { value: new THREE.Vector2(1, 1) },
  };
  // Chrome sides and bevels: they mirror a small studio (dark, with a few light strips), which turns
  // slowly, so highlights run along the edges. On landing they become the title's gradient too.
  const sideMat = keep(new THREE.MeshStandardMaterial({ color: "#dfe9e4", metalness: 1, roughness: 0.2 }));
  sideMat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, { uRect: shared.uRect, uLit: shared.uLit });
    sh.vertexShader = sh.vertexShader
      .replace("#include <common>", "#include <common>\nvarying vec2 vTitle;")
      .replace("#include <project_vertex>", "#include <project_vertex>\nvTitle = (modelMatrix * vec4(transformed, 1.0)).xy;");
    sh.fragmentShader = sh.fragmentShader
      .replace("#include <common>", `#include <common>\nvarying vec2 vTitle;\n${GRAD}`)
      .replace("#include <dithering_fragment>", "#include <dithering_fragment>\ngl_FragColor.rgb = mix(gl_FragColor.rgb, titleGrad(vTitle), uLit);");
  };
  {
    const studio = new THREE.Scene();
    studio.background = new THREE.Color("#020604");
    const box = new THREE.BoxGeometry(1, 1, 1);
    const strip = (color, power, pos, size) => {
      const m = new THREE.Mesh(box, new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(power) }));
      m.position.set(...pos);
      m.scale.set(...size);
      studio.add(m);
    };
    strip("#ffffff", 8, [0, 6, 2], [9, 0.3, 2.2]);
    strip("#ffffff", 6, [-4, 1, 6], [0.7, 6, 0.3]);
    strip("#dbe7e1", 5, [-7, 0, 0], [0.3, 7, 3]);
    strip("#9fc9b2", 2.5, [3, -6, 2], [7, 0.3, 2]);
    strip("#eef3f0", 5, [7, 1, 1], [0.3, 5, 1.6]);
    strip("#cfe0d7", 4, [4, 3, -6], [2, 5, 0.3]);
    const pmrem = new THREE.PMREMGenerator(renderer);
    const env = keep(pmrem.fromScene(studio, 0.03));
    letters.scene.environment = env.texture;
    pmrem.dispose();
    studio.traverse((o) => o.material?.dispose());
    box.dispose();
  }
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
        const geo = geoFor(g.ch);
        geo.computeBoundingBox();
        const b = geo.boundingBox;
        const cell = CELLS[i] ?? i % 10;
        const solo = cell < 0;
        const face = keep(
          new THREE.ShaderMaterial({
            vertexShader: FACE_VERT,
            fragmentShader: FACE_FRAG,
            uniforms: {
              ...shared,
              uVideo: { value: videoTex[solo ? VID.trophy : VID.letters] },
              // Cells are counted from the top left; textures from the bottom left.
              uCell: { value: solo ? new THREE.Vector4(0, 0, 1, 1) : new THREE.Vector4((cell % 5) / 5, cell < 5 ? 0.5 : 0, 0.2, 0.5) },
              uBounds: { value: new THREE.Vector4(b.min.x, b.min.y, b.max.x - b.min.x, b.max.y - b.min.y) },
              uCover: { value: cover((b.max.x - b.min.x) / (b.max.y - b.min.y), solo ? 9 / 16 : 384 / 540) },
            },
          }),
        );
        const mesh = new THREE.Mesh(geo, [face, sideMat]);
        letters.scene.add(mesh);
        const side = i < 2 ? -1 : i > 2 ? 1 : 0;
        const far = Math.min(Math.abs(i - 2), 4);
        return { mesh, seed: { x: side * (0.8 + far * 0.35), y: (rand() - 0.5) * 0.7, z: -(1 + far * 0.7), ry: side * 2.2, still: i === 2, d: far * 0.1 } };
      });
    }
    letters.list.forEach((l, i) => {
      const g = m.glyphs[i];
      l.home = new THREE.Vector3(wx(g.x), wy(g.base), -(DEPTH + BEVEL.z) * s);
      l.mesh.scale.setScalar(s);
    });
    const r = m.rect;
    shared.uRect.value.set(wx(r.left), wy(r.top), r.width, r.height);
    shared.uScreen.value.copy(screenWindow());
    const C = new THREE.Vector3(wx(r.left + r.width / 2), wy(r.top + r.height / 2), 0);
    layout.C = C;
    const u = m.fs;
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
    // The camera starts inside the T (its bar on a wide screen, its stem on a tall one), so close that
    // the screen sees only the clip, and ends straight on where 1 unit is 1 CSS px.
    const tan = Math.tan(THREE.MathUtils.degToRad(LAND_FOV / 2));
    const g = m.glyphs[2];
    // astraFont.json has 2000 units per em. T: the bar is 11.7-784.5 x 1357.7-1600, the stem 260.7-535.5.
    const em = (v) => (v / 2000) * u;
    const inset = (4 * BEVEL.size * u) / 100;
    const wide = W >= H;
    const roomW = (wide ? em(772.8) : em(274.8)) - inset;
    const roomH = (wide ? em(242.3) : em(1600)) - inset;
    layout.J = new THREE.Vector3(wx(g.x) + em(398), wy(g.base) + em(wide ? 1478.8 : 800), 0);
    layout.D = H / 2 / tan;
    layout.d0 = (Math.min(roomH, roomW / (W / H)) * 0.92) / 2 / tan;
    // The show distance: the title nearly fills the screen.
    layout.D1 = layout.D * Math.max(r.width / (W * 0.9), r.height / (H * 0.72));
    return true;
  }

  // ---- sizes
  function resize() {
    W = root.clientWidth || innerWidth;
    H = innerHeight;
    renderer.setSize(W, H, false);
    for (const c of [table.camera, letters.camera]) {
      c.aspect = W / H;
      c.updateProjectionMatrix();
    }
    Object.assign(flat.camera, { left: -W / 2, right: W / 2, top: H / 2, bottom: -H / 2 });
    flat.camera.updateProjectionMatrix();
    words.style.setProperty("--art", `${ART * 100}%`);
    layoutWords();
    table.camera.fov = W < H ? 62 : 46;
    table.camera.updateProjectionMatrix();
    layoutPages();
    layoutPrints();
    coverAll();
    if (layout || clock() > T.letters - 1) layoutLetters();
  }

  // ======== the frame: everything as a function of t
  const camTarget = new THREE.Vector3();
  function wordsAt(t) {
    wordEls.forEach(({ el, rows }, i) => {
      const s = T.pages + i * T.page;
      const e = i === PAGES.length - 1 ? T.prints - 0.35 : s + T.page + 0.06;
      const visible = t >= s && t < e;
      el.style.visibility = visible ? "visible" : "hidden";
      if (!visible) return;
      const out = easeIn(ramp(t, e - 0.28, e));
      rows.forEach((row, r) => {
        const a = easeExpo(ramp(t, s + 0.08 + r * 0.07, s + 0.7 + r * 0.07));
        row.style.transform = `translate3d(0,${((1 - a) * 108 - out * 108).toFixed(2)}%,0)`;
      });
    });
    words.style.opacity = t > T.pages - 0.1 && t < T.prints ? "1" : "0";
  }
  function hudAt(t) {
    hud.style.opacity = (ramp(t, T.prints + 0.6, T.prints + 1.4) * (1 - ramp(t, T.letters - 1.2, T.letters - 0.5))).toFixed(3);
  }
  function filmsAt(t) {
    films.forEach((v, i) => {
      const [a, b] = filmWindows[i];
      const on = t >= a && t < b && !stopped;
      if (on && v.paused) v.play().catch(() => {});
      else if (!on && !v.paused) v.pause();
    });
  }

  function drawPages(t) {
    const seen = screenWindow();
    panels.forEach((q) => {
      const s = T.pages + q.page * T.page;
      const e = q.page === PAGES.length - 1 ? T.prints - 0.05 : s + T.page + 0.08;
      q.mesh.visible = t >= s && t < e + (q.grow ? 1 : 0);
      if (!q.mesh.visible) return;
      const d = q.isTall ? q.r * 0.09 + q.k * 0.06 : q.k * 0.075;
      const a = 1 - easeExpo(ramp(t, s + d, s + d + 0.62));
      const out = q.grow ? 0 : easeIn(ramp(t, e - 0.34, e));
      // Wide: panels slam in from above and below in turn. Tall: from the left and right.
      const dir = (q.isTall ? q.r + q.k : q.k) % 2 ? -1 : 1;
      const slide = (a - out) * dir;
      let x = q.cx + (q.isTall ? slide * W * 1.25 : slide * q.skew * H);
      let y = q.cy + (q.isTall ? 0 : slide * H * 1.05);
      let { w, h, skew } = q;
      let zoom = 1.06 + 0.3 * a + 0.07 * ramp(t, s, s + 1.6);
      if (q.grow) {
        const g = easeInOut(ramp(t, T.prints - 0.75, T.prints - 0.03));
        x = mix(x, 0, g);
        y = mix(y, 0, g);
        w = mix(w, W, g);
        h = mix(h, H, g);
        skew = mix(skew, 0, g);
        zoom = mix(zoom, cover(W / H, q.tex.userData.aspect).x / seen.x, g);
      }
      setBox(q, x, y, w, h, skew);
      q.u.uZoom.value = zoom;
    });
    return flat;
  }
  function drawPrints(t) {
    const cam = table.camera;
    const s = t - T.prints;
    const tan = Math.tan(THREE.MathUtils.degToRad(cam.fov / 2));
    const d0 = tileDistance();
    // The show distance: a print nearly fills the screen, with the pile's edges around it.
    const far = Math.max(1 / 0.76, (TILE.w + 2 * BORDER) / (0.8 * (W / H))) / 2 / tan;
    const len = T.letters - T.prints;
    const out = easeInOut(ramp(s, 0, 0.95)) * (1 - easeInOut(ramp(s, len - 1.1, len)));
    cam.position.set(0.05 * Math.sin(s * 0.9) * out, 0.035 * Math.sin(s * 1.3) * out, mix(d0, far, out));
    cam.rotation.set(0, 0, 0.02 * Math.sin(s * 0.7) * out);
    // A phone has no room at the sides: the pile stays tighter there.
    const spread = tall() ? 0.4 : 1;
    cam.position.x *= spread;
    prints.forEach((q, i) => {
      const a = i === 0 ? 1 : easeOut(ramp(s, q.at, q.at + THROW.flight));
      const on = i === 0 || s >= q.at;
      q.mesh.visible = q.shadow.visible = on;
      if (!on) return;
      const up = 1 - a;
      const x = mix(q.from.x, q.rest.x * spread, a);
      const y = mix(q.from.y, q.rest.y, a);
      const r = mix(q.from.r, q.rest.r * (tall() ? 0.7 : 1), a);
      q.mesh.position.set(x, y, q.from.z * up);
      q.mesh.rotation.set(-q.from.tilt * 0.5 * up, q.from.tilt * up, r);
      // The shadow stays on the table: far and faint while the print is in the air, tight once it lies.
      q.shadow.position.set(x + 0.012 + 0.16 * up, y - 0.016 - 0.2 * up, 0);
      q.shadow.rotation.z = r;
      q.su.uOpacity.value = 0.62 * a * a;
      // Each new print takes the light from the ones under it.
      const next = prints[i + 1];
      const after = prints[i + 2];
      q.u.uDim.value = 0.42 * (next ? ramp(s, next.at, next.at + 0.45) : 0) + 0.28 * (after ? ramp(s, after.at, after.at + 0.45) : 0);
    });
    return table;
  }
  function drawLetters(t) {
    if (!layout && !layoutLetters()) return null;
    const cam = letters.camera;
    const { C, J, D, d0, D1, fs: u } = layout;
    const L = T.letters;
    const pull = easeInOut(ramp(t, L, L + 2.5));
    const settle = easeInOut(ramp(t, T.land - 2.1, T.land));
    const shown = d0 * Math.pow(D1 / d0, pull);
    const dist = mix(shown, D, settle);
    const q = ramp(t, L + 1.5, T.land);
    const bell = Math.pow(Math.sin(Math.PI * q), 2);
    const yaw = 0.62 * bell * Math.cos(Math.PI * q);
    const pitch = -0.16 * bell;
    // From the T to the middle of the title as it opens, then to the page's own centre.
    camTarget.copy(J).lerp(C, clamp01((shown - d0) / (D1 - d0))).multiplyScalar(1 - settle);
    cam.position.set(
      camTarget.x + Math.sin(yaw) * Math.cos(pitch) * dist,
      camTarget.y + Math.sin(pitch) * dist,
      Math.cos(yaw) * Math.cos(pitch) * dist,
    );
    cam.up.set(0, 1, 0);
    cam.lookAt(camTarget);
    // On landing the letters press flat onto the page: the hero's title has no depth.
    const flatten = 1 - 0.985 * easeInOut(ramp(t, T.land - 1.2, T.land - 0.15));
    letters.list.forEach(({ mesh, home, seed }) => {
      const b = seed.still ? 0 : 1 - easeOut(ramp(t, L + 0.75 + seed.d, L + 2.1 + seed.d));
      mesh.position.set(home.x + seed.x * u * b, home.y + seed.y * u * b, home.z * flatten + seed.z * u * b);
      mesh.scale.z = mesh.scale.x * flatten;
      mesh.rotation.set(0, seed.ry * b, 0);
    });
    renderer.getDrawingBufferSize(shared.uRes.value);
    shared.uWin.value = easeInOut(ramp(t, L + 0.3, L + 1.9));
    shared.uZoom.value = 1.16 - 0.12 * ramp(t, L + 1, T.land);
    shared.uLit.value = easeInOut(ramp(t, T.land - 1.0, T.land - 0.1));
    letters.scene.environmentRotation.set(0.25 * Math.sin(t * 0.6), t * 0.85, 0);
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
    hudAt(t);
    let shot;
    if (t < T.prints) shot = drawPages(t);
    else if (t < T.letters) shot = drawPrints(t);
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
      // One decoded photo onto the GPU per frame, early in the film (the first page has its own already).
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
    // The first page's photos are decoded and on the GPU before the clock starts.
    const first = PAGES[0][tall() ? "tall" : "wide"].flat().filter((c) => c.p);
    await within(Promise.all(first.map((c) => photoReady[c.p - 1])), 2500);
    if (!active) return;
    while (uploads.length) renderer.initTexture(uploads.shift());
    paint(0);
    // One letter shape per frame: built together they would freeze the loader for over half a second.
    for (const ch of new Set("ASTRA2027")) {
      await nextFrame();
      if (!active) return;
      geoFor(ch);
    }
    layoutLetters();
    await nextFrame();
    for (const shot of [flat, table, letters]) {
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
  if (process.env.NODE_ENV === "development") {
    window.__astraFilm = async (t) => {
      stopped = true;
      held = t;
      cancelAnimationFrame(raf);
      while (uploads.length) renderer.initTexture(uploads.shift());
      for (const [i, v] of films.entries()) {
        const [a, b] = filmWindows[i];
        if (t < a || t >= b || !v.duration) continue;
        v.pause();
        v.currentTime = (t - a) % v.duration;
        await new Promise((r) => (v.addEventListener("seeked", r, { once: true }), setTimeout(r, 700)));
        await within(new Promise((r) => v.requestVideoFrameCallback?.(r)), 80);
        videoTex[i].needsUpdate = true;
      }
      paint(t);
    };
  }
  prepare().catch((e) => {
    console.warn("Intro skipped because it could not start.", e);
    finish({});
  });
  return dispose;
}
