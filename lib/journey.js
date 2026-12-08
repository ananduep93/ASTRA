/**
 * The scroll map for the whole page, shared by the DOM and the 3D scene.
 *
 * `s` below is the position in "story vh". The STORY is only what the canvas
 * plays: the hero (stars, flight, star-iris flash and its fade to black) and
 * the finale. Most of the programs section takes NO story time: while it is
 * read, the scene holds black and still. No three.js here.
 *
 * Page (plan V2 phase C): the hero is NOT part of the scroll. It is a fixed sheet over the
 * page, left and re-entered by a time-based transition (lib/heroExit.js); the scene holds at
 * story 0 while it shows. The page itself:
 *   1. programs (the mission index, from y 0)  scroll y 0 .. b       story HERO_END (hold, black)
 *   2. finale                                 scroll y b .. c       story HERO_END .. STORY_VH
 *   3. footer (off-white, normal page)        scroll y c .. limit   story STORY_VH (the wordmark stays formed under it)
 * b = the finale start (components/Programs/MissionIndex.jsx), c = the footer's top reaching the
 * bottom of the screen (components/Footer/Footer.jsx; the limit without a footer).
 *
 * scrollState.smooth is the scene progress (0..1 of the story). It follows the
 * real scroll through sceneGoal(): capped speed in the transition and finale,
 * and a quick catch-up whenever the page is already on the other side of the
 * hold, so the order on screen is always hero -> programs -> finale.
 */
import { hero, journey as J, finale as FIN, pacing, handoff, touchScroll, TOUCH_QUERY } from "./motion";
import { scrollState } from "./scrollStore";
import { heroShown } from "./heroExit";
import { routeState } from "./route";

const H = J.heroVh;

/** Story vh of the white flash peak (the fade to black starts here). */
const PEAK = hero.timeline.fade[0] * H;
/** Story vh where the flash has faded to black: the programs header is in place, the scene holds. */
export const HERO_END = hero.timeline.fade[1] * H;
/**
 * Plan V2 phase C: the hero takes NO scroll distance any more. It is a fixed sheet over the
 * mission index, left by a time-based transition (lib/heroExit.js); the index starts at the top
 * of the page. The scene holds at story 0 while the hero shows and at HERO_END (the hold) in
 * the index: the old scroll flight through the letters and the star-iris flash never play.
 * (PROGRAMS_AT, the old hero spacer, is 0.)
 */
export const PROGRAMS_AT = 0;
/** Total story length: hero (with the fade) + finale. */
export const STORY_VH = HERO_END + FIN.vh;
/** Story vh where the finale begins (right where the hold ends). */
export const finaleStartVh = () => HERO_END;
/** Total story length (kept as a function for existing callers). */
export const totalVh = () => STORY_VH;

const clampP = (v) => Math.min(1, Math.max(0, v));
/** 1 on desktop, the touch length multiplier on touch screens (same query as the CSS). */
const touchScale = () =>
  typeof window !== "undefined" && window.matchMedia(TOUCH_QUERY).matches ? touchScroll.lengthMultiplier : 1;
/** Scene progress (0..1) -> story vh. */
export const toVh = (progress) => progress * STORY_VH;
/** Story vh -> scene progress (0..1). */
export const toProgress = (s) => clampP(s / STORY_VH);

const HOLD_P = HERO_END / STORY_VH;
const EPS = 0.5 / STORY_VH; // half a story vh: "at the hold"

/* ---------------------------------------------------------------- layout */

/**
 * Section boundaries in px, from the programs section's ScrollTrigger:
 *  a      scroll y where its top reaches the bottom of the screen (the flash peak)
 *  b      scroll y where its bottom reaches the bottom of the screen (finale begins)
 *  limit  max scroll y
 *  vh     the screen height
 */
const layout = { ready: false, a: 1, b: 1, limit: 1, vh: 1, end: null, start: 0 };
const listeners = new Set();

/** Scroll y where the index "starts" (live: its deck stuck, row 1 on the focus line; static: 0). */
export function setIndexStart(y) {
  layout.start = Math.max(0, y || 0);
}

export function setLayout(next) {
  Object.assign(layout, next, { ready: true });
  listeners.forEach((fn) => fn());
}

/** The footer's top edge (scroll y c): the finale ends there. Does not mark the layout ready. */
export function setFinaleEnd(end) {
  if (layout.end === end) return;
  layout.end = end;
  listeners.forEach((fn) => fn());
}

/** Scroll y where the finale ends (c): the footer's top at the bottom of the screen, else the page end. */
const finaleEndPx = () => Math.max(layout.b + 1, Math.min(layout.limit, layout.end ?? layout.limit));

/** Call `fn` whenever the layout changes; returns an unsubscribe function. */
export function onLayout(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

/** Real scroll y (px) -> the story vh the scene belongs at: the hold through the index, then the finale. */
export function storyAtScroll(y) {
  const { b } = layout;
  if (y <= b) return HERO_END;
  const c = finaleEndPx();
  if (y >= c) return STORY_VH; // the footer: the wordmark stays formed
  return HERO_END + ((y - b) / Math.max(1, c - b)) * FIN.vh;
}

/** Story vh -> real scroll y (px) where the scene is there (menu, tests). The hero / hold -> the index start. */
export function scrollAtStory(s) {
  const { b } = layout;
  if (s < HERO_END - 0.5) return 0;
  if (s <= HERO_END) return layout.start;
  return b + ((s - HERO_END) / FIN.vh) * (finaleEndPx() - b);
}

/** Scroll y (px) of the index start (menu, hash links, the hero exit). */
export const programsScrollY = () => Math.min(layout.b, layout.start);

/** Where each section starts as a share of the page (0..1): HUD ticks. */
export const pageStarts = () => ({ programs: layout.start / layout.limit, finale: layout.b / layout.limit });

/**
 * Where the scene should go this frame and how fast (progress per second).
 * null until the section boundaries are known (nothing moves before that).
 *  - normal: toward the real position, at most pacing.maxVhPerSecond story vh/s
 *  - the page is already past the transition but the scene is not: the stars
 *    before the star-iris go by at pacing.catchUpVhPerSecond, the flash itself
 *    at the normal pace; back in the programs from the finale: a quick return.
 */
export function sceneGoal() {
  // /programs (lib/route.js): no hero and no finale there, the scene simply holds (the shapes show).
  if (routeState.page !== "home") return { target: HOLD_P, cap: Infinity, linear: true };
  if (!layout.ready) return null;
  // The hero (and the hero -> index transition) holds the scene at its start: nothing scroll-driven.
  if (heroShown()) return { target: 0, cap: Infinity, linear: true };
  const target = toProgress(storyAtScroll(scrollState.scroll));
  const s = scrollState.smooth;
  const cap = pacing.maxVhPerSecond / STORY_VH;
  const fast = pacing.catchUpVhPerSecond / STORY_VH;
  // Anywhere before the hold (a trip that started on the hero): straight to the hold, never
  // through the old flight / star-iris.
  if (s < HOLD_P - EPS) return { target: HOLD_P, cap: Infinity, linear: true };
  // Back in the programs while the scene is still in the finale: return to the hold quickly.
  if (target <= HOLD_P + EPS && s > HOLD_P + EPS) return { target: HOLD_P, cap: fast };
  // Into the finale only once the mission index rows are fully faded out (finaleGate).
  if (finaleGate.hold && target > HOLD_P && s <= HOLD_P + EPS) return { target: HOLD_P, cap };
  return { target, cap };
}

/**
 * The mission index keeps this current (components/Programs/MissionIndex.jsx): `hold` is
 * true while any of its rows is still visible. The scene then waits at the hold, so the
 * finale (wordmark dots, "All missions: inbound") never starts with row text on screen.
 */
export const finaleGate = { hold: false };

/**
 * The LEASH: the furthest the real page may be scrolled right now (px). At most
 * handoff.leashVh ahead of where the paced scene is; while the scene holds in the
 * programs, the whole section (plus the allowance) is free. Infinity before layout.
 */
export function maxScrollNow() {
  if (routeState.page !== "home") return indexLeash.on ? indexLeash.max : Infinity; // /programs: only its index leash
  if (!layout.ready) return Infinity;
  if (heroShown()) return Infinity; // the hero gate holds the page itself (lib/heroExit.js)
  // No finale screen (removed 2026-12-08): nothing past the list waits for the scene, so the page is
  // never held there. The old cap below stopped a phone flick (and its momentum) a third of a
  // screen past the "All missions" stop until the scene had paced into the empty finale.
  if (!FINALE_DOTS) return indexLeash.on ? indexLeash.max : Infinity;
  const s = toVh(scrollState.smooth);
  const allowance = (handoff.leashVh / 100) * layout.vh * touchScale();
  // Into the finale and the footer the page is never held: the old finale leash snapped a fling
  // into the footer back up (the forward jump). The scene simply catches up at its paced speed
  // (the footer's recede shows it as a card), and the mission index's own leash still holds the
  // list and its "All 15 missions" stop (components/Programs/MissionIndex.jsx).
  if (s > HERO_END + 0.5) return indexLeash.on ? indexLeash.max : Infinity;
  const own = layout.b + allowance;
  return indexLeash.on ? Math.min(own, indexLeash.max) : own;
}

/**
 * The mission index's own leash (components/Programs/MissionIndex.jsx keeps it current):
 * while its list is on screen, the page may run at most missionIndex.leashRows rows
 * ahead of or behind the row the shape shows, in both directions. Off elsewhere.
 */
export const indexLeash = { on: false, min: -Infinity, max: Infinity };

/** The least the real page may be scrolled right now (px): only the index sets a floor. */
export const minScrollNow = () => (indexLeash.on ? indexLeash.min : -Infinity);

/** True once the flash has fully faded to black (the scene is at the hold or in the finale). */
export const transitionDone = () => scrollState.smooth >= HOLD_P - EPS;

/** True once the fade is far enough (handoff.revealAt) for the white programs header to read on it. */
export const programsRevealed = () => toVh(scrollState.smooth) >= PEAK + handoff.revealAt * (HERO_END - PEAK) - 0.5;

/** Which part of the page the scene is in: "hero" | "programs" | "finale". */
export function partAt(s) {
  if (s < PEAK - 0.5) return "hero";
  if (s > HERO_END + 0.5) return "finale";
  return "programs";
}

/* ----------------------------------------------------------------- hero */

const clamp01 = (t) => Math.min(1, Math.max(0, t));
const smooth = (t) => t * t * (3 - 2 * t);
export const easeInOutCubic = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
const lin = (s, [a, b]) => clamp01((s - a) / (b - a));
const sm = (s, ab) => smooth(lin(s, ab));

/** Hero progress (0..1): reaches 1 at the end of the flight, as the star-iris white settles. */
export const heroProgress = (s) => clamp01(s / H);

/* ---------------------------------------------------------- background */

/** Background tone windows: whiteness goes from `from` to `to` across [s0, s1]. */
function toneWindows() {
  const f0 = finaleStartVh();
  const glide = FIN.cameraArrives * FIN.vh;
  const wins = [
    // The star-iris flash: white opens through the logo...
    { s0: hero.timeline.invert[0] * H, s1: hero.timeline.invert[1] * H, from: 0, to: 1, iris: true },
    // ...then fades evenly into the programs' tone, done exactly where the programs start.
    { s0: hero.timeline.fade[0] * H, s1: hero.timeline.fade[1] * H, from: 1, to: J.programsTone, fade: true },
  ];
  // Into the finale (only if its tone differs from the programs'), opening from the centre.
  if (FIN.tone !== J.programsTone)
    wins.push({ s0: f0 + J.toneSwap[0] * glide, s1: f0 + J.toneSwap[1] * glide, from: J.programsTone, to: FIN.tone });
  return wins;
}

/**
 * Background at s: { fromW, toW, mix, iris, fade }. Whiteness 0 = black, 1 = white;
 * `mix` opens `toW` from the centre of the screen outward (through the logo
 * silhouette when `iris` is true, otherwise a circle), or blends the whole
 * screen evenly when `fade` is true.
 */
export function toneAt(s) {
  let w = 0;
  for (const win of toneWindows()) {
    if (s < win.s0) break;
    if (s <= win.s1) {
      // The star-iris eases through its own growth curve (motion.js iris.growPower), so its
      // window is linear; a plain extra smoothstep would make the middle 1.5x steeper.
      const t = lin(s, [win.s0, win.s1]);
      return { fromW: win.from, toW: win.to, mix: win.iris ? t : smooth(t), iris: !!win.iris, fade: !!win.fade };
    }
    w = win.to;
  }
  return { fromW: w, toW: w, mix: 0, iris: false, fade: false };
}

/** Whiteness of the background right now as one number (for DOM decisions). */
export function whitenessAt(s) {
  const t = toneAt(s);
  return t.fromW + (t.toW - t.fromW) * t.mix;
}

/* ---------------------------------------------------------------- camera */

const D = J.viewDistance;
const HOLD = J.holdCenter; // where the hero flight ends; the camera rests here through the programs
const views = [
  [HOLD[0], HOLD[1], HOLD[2] + D],
  [FIN.center[0], FIN.center[1], FIN.center[2] + D],
];

/** Control points for the camera spline: start, the hold view, a lifted midpoint, the finale view. */
export const CAMERA_POINTS = [
  [0, 0, hero.camera.startZ],
  views[0],
  [(views[0][0] + views[1][0]) / 2, (views[0][1] + views[1][1]) / 2 + J.arcLift, (views[0][2] + views[1][2]) / 2],
  views[1],
];
const T_HOLD = 1 / 3; // spline parameter of the hold view (by control point index)

/**
 * Camera at s:
 *  t      spline parameter (getPoint, by control point index)
 *  look   [x, y, z] to look at
 *  aim    0..1: how much to look at `look` (0 = straight ahead, -z; the hero flight)
 */
export function cameraAt(s) {
  if (s < HERO_END) {
    const e = easeInOutCubic(lin(s, hero.timeline.camera.map((x) => x * H)));
    return { t: e * T_HOLD, look: HOLD, aim: sm(heroProgress(s), [0.75, 1]) };
  }
  const f0 = finaleStartVh();
  if (s < f0) return { t: T_HOLD, look: HOLD, aim: 1 };
  const e = easeInOutCubic(lin(s, [f0, f0 + FIN.cameraArrives * FIN.vh]));
  const look = HOLD.map((v, k) => v + (FIN.center[k] - v) * e);
  return { t: T_HOLD + (1 - T_HOLD) * e, look, aim: 1 };
}

/* ---------------------------------------------------------------- finale */

/** Finale progress at s: 0 at its start, 1 where the footer begins (negative before). */
export const finaleProgress = (s) => (s - finaleStartVh()) / FIN.vh;

/** Scene progress (0..1) for a finale progress f (menu). */
export const finaleSharedProgress = (f) => toProgress(finaleStartVh() + f * FIN.vh);

/**
 * The finale's dots at s, or null before they appear: presence 0..1 and the
 * morph progress t (0..1) from the last shape into the wordmark.
 */
export function finaleAt(s) {
  // The finale screen (dots gathering into ASTRA 2027) was removed on 2026-12-08: the footer has the
  // wordmark. Past the missions the last shape simply fades out with the list (ProgramField).
  if (!FINALE_DOTS) return null;
  const f = finaleProgress(s);
  if (f <= 0) return null;
  return { f, presence: lin(f, FIN.field), t: lin(f, FIN.merge) };
}
const FINALE_DOTS = false;

/** Finale text at s: { visible, cta, formed }. */
export function finaleTextAt(s) {
  const f = finaleProgress(s);
  return {
    visible: f >= FIN.field[0],
    cta: lin(f, FIN.cta),
    formed: f >= FIN.merge[1],
  };
}

/**
 * Screen pixel -> offset (world units) from the centre of a plane D in front of
 * the camera and facing it square-on (finale, program detail).
 */
export function screenToLocal(px, py, fovDeg) {
  const wpp = (2 * D * Math.tan(((fovDeg / 2) * Math.PI) / 180)) / window.innerHeight;
  return [(px - window.innerWidth / 2) * wpp, -(py - window.innerHeight / 2) * wpp];
}
