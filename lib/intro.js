/**
 * The emblem intro's shared state and its ONE timeline (plan V2, phase A).
 *
 * introStatus is a plain mutable object (like lib/storyStatus.js): written and read
 * inside gsap.ticker / useFrame callbacks, never a React re-render. No three.js here,
 * so DOM components (poster, skip button, transmission) can import it.
 *
 * introFrame(t, variant) turns the intro time (seconds) into every value the layers
 * draw: a pure function, so the intro is deterministic, seekable and replayable
 * (?debug=1: window.__astraIntro.seek(t)).
 */
import { emblemIntro as E } from "./motion";
import meta from "./emblem-meta.json";

export const emblemMeta = meta;

/**
 * variant   "full" | "short" | "none" (settled hero, no intro) | "stars" (the old star
 *           assemble: points file failed) | "static" (no canvas: reduced motion, no WebGL, low tier)
 * state     "pending"  waiting for the canvas (the CSS poster shows the emblem)
 *           "running"  the canvas plays the timeline
 *           "done"     the timeline ended: the hero is settled
 *           "skipped"  Skip, a menu jump, a stall or a reload mid-page ended it early
 * t         intro time in seconds (advanced by HeroParticles, capped per frame, paused when hidden)
 */
export const introStatus = {
  variant: "full",
  state: "pending",
  t: 0,
  drawn: false, // the canvas has drawn at least one intro frame (the poster may fade)
  texReady: false, // the emblem image is decoded and uploaded (IntroLayer)
  glReady: false, // every shader of the scene is compiled (IntroLayer)
  lock: null, // phase B: { ms, why } once the intro scroll lock has lifted (IntroPoster), for tests and the cue
  paused: false, // debug: hold the clock
  frozen: false, // debug: simulate a stalled canvas (the clock stops WITHOUT counting as a pause)
  seek: null, // debug: jump the clock to this time on the next frame
  restart: null, // debug: replay this variant from t = 0
  // ENTER (motion.js enterGate): "closed" holds the clock at the timeline's gateAt until the press.
  // OFF since 2026-12-17: the button is gone (components/Route/HomeChrome.jsx) and the intro runs
  // straight into the hero, so the gate starts "open". To bring it back: "closed" here and mount
  // <EnterGate /> in HomeChrome again.
  gate: "open",
  gateOpenedAt: 0, // performance.now() of the press (the lock's safety cap counts from here; 0 = page start)
};

const VARIANTS = ["full", "short", "none", "stars"];

/** Read the variant the pre-paint script chose (html[data-intro]); "full" when missing. */
export function readVariant() {
  if (typeof document === "undefined") return "full";
  const v = document.documentElement.dataset.intro;
  return VARIANTS.includes(v) ? v : "full";
}

/** The timeline config for a playing variant. */
export const timelineFor = (variant) => (variant === "short" ? E.short : E.full);

/** True while the intro still owns the screen (poster or canvas timeline). */
export const introActive = () =>
  (introStatus.state === "pending" || introStatus.state === "running") &&
  (introStatus.variant === "full" || introStatus.variant === "short");

/** True while the intro holds on the formed emblem, waiting for "Enter ASTRA". */
export const atGate = () =>
  introStatus.state === "running" &&
  introStatus.gate === "closed" &&
  (introStatus.variant === "full" || introStatus.variant === "short") &&
  introStatus.t >= timelineFor(introStatus.variant).gateAt - 1e-3;

/** The ENTER press: the intro clock runs on (the emblem's dots stream into ASTRA 2027). */
export function openGate() {
  if (introStatus.gate === "open") return;
  introStatus.gate = "open";
  introStatus.gateOpenedAt = performance.now();
}

/** The intro clock may not pass the ENTER hold until the gate is open. */
export function gateClamp(t) {
  if (introStatus.gate === "open" || !(introStatus.variant === "full" || introStatus.variant === "short")) return t;
  return Math.min(t, timelineFor(introStatus.variant).gateAt);
}

/** True once nothing of the intro is left to play (the hero may continue: transmission, scroll). */
export const introSettled = () => !introActive();

/** True once the dots have formed "ASTRA 2027" (the settle beat may still run): the logo arrival may start. */
export const introFormed = () =>
  !introActive() || (introStatus.state === "running" && introStatus.t >= timelineFor(introStatus.variant).form[1]);

/** End the intro now: the hero shows settled (HeroParticles), the poster goes, scroll unlocks. */
export function skipEmblemIntro() {
  if (introActive()) introStatus.state = "skipped";
}

/* --------------------------------------------------------------- timeline */
const clamp01 = (x) => Math.min(1, Math.max(0, x));
const lin = (t, r) => (r ? clamp01((t - r[0]) / Math.max(1e-6, r[1] - r[0])) : 0);
const smooth = (t, r) => {
  const x = lin(t, r);
  return x * x * (3 - 2 * x);
};

/**
 * Every drawn value at intro time `t` (seconds) of `variant`.
 *   fog, embers     0..1 strength of the dark-green fog and the ember specks
 *   emerge          0..1 the emblem's reveal out of the fog (noise threshold; never below emblemIntro.faint)
 *   image           0..1 opacity of the crisp emblem plane (fades out UNDER the dots: imageOut)
 *   keep            0..1 the crisp plane's hand-over factor alone (image = emerge * keep)
 *   dots            0..1 opacity of the dots (fade in over the image, on the same pixels: dotsIn)
 *   scale           push-in scale of the emblem (image and dots alike)
 *   sweep           position of the light band across the emblem (-0.2..1.2), or -9 when off
 *   glow            0..1 glow behind the emblem
 *   dissolve        0..1 the dots breaking away
 *   form            0..1 the dots' travel into "ASTRA 2027" (uForm of the hero shader)
 *   done            the timeline has ended
 * The iris portal (after ENTER; all 0 when the variant has no `portal`):
 *   ring, ringE     0..1 brightness of the ring of light, and how far it has opened (eased 0..1)
 *   warp, warpT     0..1 strength of the light streaks, and their travel (0..1, deterministic)
 *   spin            blade turn (radians)     flash   0..1 the wash as the ring passes the edges
 *   mesh            0..1 the 3D emblem (flat image -> 3D -> flat image, same pixels at both ends)
 *   yaw, pitch, roll, pop   the 3D emblem's pose (all 0 at both ends)    spec  0..1 highlight strength
 *   lightX          where the highlight sits (-1..1)
 * Writes into `out` (default: one shared object) so the render loop allocates nothing per frame.
 */
const shared = {};
export function introFrame(t, variant, out = shared) {
  const T = timelineFor(variant);
  const emerge = Math.max(E.faint, smooth(t, T.emerge));
  const sweepX = T.sweep ? lin(t, T.sweep) : -1;
  const fog = smooth(t, T.fogIn) * (1 - smooth(t, T.fogOut));
  out.fog = fog;
  out.embers = fog;
  out.emerge = emerge;
  out.keep = 1 - smooth(t, T.imageOut);
  out.image = emerge * out.keep;
  out.dots = smooth(t, T.dotsIn);
  out.scale = 1 + (T.pushScale - 1) * lin(t, T.push);
  out.sweep = sweepX > 0 && sweepX < 1 ? -0.25 + 1.5 * (sweepX * sweepX * (3 - 2 * sweepX)) : -9;
  out.glow = Math.sin(Math.PI * lin(t, T.glow)) * emerge;
  const el = T.electric;
  out.electric = el ? smooth(t, [el[0], el[0] + E.electric.fadeIn]) * (1 - smooth(t, [el[1] - E.electric.fadeOut, el[1]])) : 0;
  // The charge in the dots: strong as the emblem breaks up, thinner in flight, gone as the text forms.
  const sp = T.spark;
  if (sp) {
    const env = smooth(t, [sp[0], sp[0] + 0.2]) * (1 - smooth(t, [sp[1] - 0.5, sp[1]]));
    out.spark = env * (E.electric.sparkBreak + (E.electric.sparkFlight - E.electric.sparkBreak) * smooth(t, [T.dissolve[1], T.form[1] - 0.4]));
  } else out.spark = 0;
  // The surge: a band sweeping left -> right across the screen (-0.3 .. 1.3 of the width), -9 = off.
  out.surge = T.surge && t >= T.surge[0] && t <= T.surge[1] ? -0.3 + 1.6 * lin(t, T.surge) : -9;
  out.dissolve = smooth(t, T.dissolve);
  out.form = lin(t, T.form);
  out.done = t >= T.duration;

  // The iris portal.
  const pr = T.portal;
  const P = E.portal;
  const pp = pr ? lin(t, pr) : 0; // 0..1 across the portal beat
  const easeOut = 1 - Math.pow(1 - pp, 3);
  out.ring = pr ? smooth(t, [pr[0], pr[0] + 0.2]) * (1 - smooth(t, [pr[0] + (pr[1] - pr[0]) * 0.55, pr[1]])) : 0;
  out.ringE = easeOut; // 0 = the ring hugs the emblem, 1 = it is past the screen corners (the layer maps it to a radius)
  out.warp = pr ? Math.sin(Math.PI * clamp01((pp - 0.12) / 0.88)) : 0;
  out.warpT = pp;
  out.spin = P.spin * easeOut;
  out.flash = pr ? Math.exp(-Math.pow((pp - 0.62) / 0.12, 2)) : 0;
  // The 3D emblem leaves the flat image, swings, and is back on it before the dots appear.
  const qEnd = pr ? pr[1] - P.fadeOut : 0;
  const q = pr ? lin(t, [pr[0], qEnd]) : 0;
  const qs = q * q * (3 - 2 * q);
  out.mesh = pr ? smooth(t, [pr[0], pr[0] + P.fadeIn]) * (1 - smooth(t, [qEnd, pr[1]])) : 0;
  out.yaw = P.yaw * Math.sin(2 * Math.PI * qs);
  out.pitch = P.pitch * Math.sin(Math.PI * qs) * Math.cos(Math.PI * qs * 1.5);
  out.roll = P.roll * Math.sin(2 * Math.PI * qs + 0.8) * Math.sin(Math.PI * qs);
  out.pop = P.pop * Math.sin(Math.PI * qs);
  out.spec = Math.sin(Math.PI * qs);
  out.lightX = Math.sin(2 * Math.PI * qs + 0.4);
  return out;
}

/** Emblem box height in screen px for a W x H screen (lib/motion.js emblemIntro.box). */
export const emblemHeightPx = (W, H) => Math.min(E.box.height * H, (E.box.width * W) / meta.aspect);

/* ------------------------------------------------------------ points file */
/**
 * Decode public/intro/emblem-points.bin (format: scripts/build-emblem-points.mjs).
 * Returns { count, aspect, u, v, bright, edge } (Float32Arrays; u, v in 0..1, v down).
 */
export function decodePoints(buffer) {
  const view = new DataView(buffer);
  const magic = String.fromCharCode(view.getUint8(0), view.getUint8(1), view.getUint8(2), view.getUint8(3));
  if (magic !== "AEP1") throw new Error("emblem points: bad file");
  const count = view.getUint32(4, true);
  const aspect = view.getFloat32(8, true);
  const u = new Float32Array(count);
  const v = new Float32Array(count);
  const bright = new Float32Array(count);
  const edge = new Float32Array(count);
  for (let k = 0; k < count; k++) {
    const p = view.getUint32(16 + k * 4, true);
    u[k] = ((p & 4095) + 0.5) / 4096;
    v[k] = (((p >>> 12) & 4095) + 0.5) / 4096;
    bright[k] = ((p >>> 24) & 15) / 15;
    edge[k] = ((p >>> 28) & 15) / 15;
  }
  return { count, aspect, u, v, bright, edge };
}

let pointsPromise = null;
/** Fetch + decode the points once per page load (shared by every caller). */
export function loadEmblemPoints() {
  if (!pointsPromise) {
    pointsPromise = fetch(meta.points.src)
      .then((r) => {
        if (!r.ok) throw new Error(`emblem points: HTTP ${r.status}`);
        return r.arrayBuffer();
      })
      .then(decodePoints);
  }
  return pointsPromise;
}

/* ----------------------------------------------------------------- poster */
/** Seconds the CSS poster's emblem animation has played (null when there is no poster animation). */
export function posterTime() {
  const img = typeof document !== "undefined" && document.querySelector(".intro-poster-emblem");
  const anim = img?.getAnimations?.()[0];
  const ms = anim?.currentTime;
  return typeof ms === "number" ? ms / 1000 : null;
}

/** Install the ?debug=1 test hooks (window.__astraIntro). */
export function installIntroDebug() {
  if (typeof window === "undefined") return;
  window.__astraIntro = {
    status: () => ({ ...introStatus, settled: introSettled() }),
    frame: (t, variant = introStatus.variant) => introFrame(t, variant, {}),
    seek: (t) => {
      introStatus.seek = t;
    },
    pause: () => {
      introStatus.paused = true;
    },
    play: () => {
      introStatus.paused = false;
    },
    stall: () => {
      introStatus.frozen = true;
    },
    replay: (variant = "full") => {
      introStatus.restart = variant;
    },
    // Tests only: shorten the scroll lock's safety timeout (seconds) to see it fire.
    lockTimeout: (s) => {
      E.lockTimeout = s;
    },
  };
}
