/**
 * HERO -> INDEX (plan V2 phase C): a TIME-BASED transition, not a scroll scrub.
 *
 * The hero takes no scroll distance: it is a fixed sheet (#top + the transmission line + the
 * letter dots) over the mission index, which starts at the top of the page. While the hero
 * shows, the page sits at y = 0 and scrolling is held here; the first scroll gesture (wheel,
 * swipe, key) PLAYS the transition, and a scroll up at the very top of the index plays it back.
 *
 * ONE progress value, exitState.p (0 = the hero, 1 = the index), drives every part (ranges in
 * lib/motion.js heroExit), so it is deterministic, reversible and seekable (?debug=1:
 * window.__astraExit.seek(p)):
 *   sheet       the hero page's pose (the menu's page-sheet language: rotate about the
 *               bottom-left corner, scale, drop away) and its opacity: components/Story/HeroExit.jsx
 *               writes it to the DOM, components/World/HeroParticles.jsx applies the same pose
 *               to the letter dots
 *   p           the dots' flight from the letters into the first program's shape (HeroParticles)
 *   fieldAlpha  the index's own dots (ProgramField) cross-fading in on the same points
 *   rowsP       the index rows rising out of their masks (MissionIndex)
 * Modes: "scroll" (the default since 2026-12-17: NO transition, the hero simply scrolls away with
 * the page, p = scroll / the hero's room, see followScroll), "flow" (the old time-based one),
 * "tilt" (old, tilt + fade, no dot flow), "fade" (old, prefers-reduced-motion: a plain
 * cross-fade). ?transition=gate brings the old time-based gate back (components/Story/HeroExit.jsx).
 *
 * States: "hero" | "out" (playing forward) | "in" (playing back) | "index".
 * Plain mutable objects read inside gsap.ticker / useFrame (no React state). No three.js here.
 */
import gsap from "gsap";
import { heroExit as X, menuMotion } from "./motion";
import { getLenis, snapSmooth, scrollState } from "./scrollStore";
import { lockScroll, unlockScroll, scrollLocked, scrollTail } from "./scrollLock";
import { programsScrollY, toProgress, HERO_END } from "./journey";
import { menuUi } from "./siteUi";
import { overlayUi } from "./missionIndex";
import { detailUi } from "./detail";
import { ORDERED } from "./programOrder";
import { skipEmblemIntro } from "./intro";

const LOCK = "heroExit";
const clamp01 = (t) => Math.min(1, Math.max(0, t));
const lin = (v, [a, b]) => clamp01((v - a) / (b - a));
const smooth = (t) => t * t * (3 - 2 * t);
let sheetEase = (t) => t;
let riseEase = (t) => t;

export const exitState = {
  enabled: false, // the gate is mounted (components/Story/HeroExit.jsx)
  state: "hero",
  p: 0,
  dir: 0,
  mode: "flow",
  live: false, // the 3D canvas draws the dots (html[data-world="live"])
  firstId: ORDERED[0]?.id ?? null, // the program whose shape the dots flow into
  // Derived each tick from p:
  sheet: { rotation: 0, scale: 1, x: 0, y: 0, opacity: 1, frame: 0 },
  fieldAlpha: 0,
  rowsP: 0,
  rise: 0, // the Mission Files deck rising over the hero: 0 = under the screen's bottom edge, 1 = in place
  flow: 1, // 1 = the dots fly to the shape (mode "flow"), 0 = they ride the sheet and fade with it
  burst: 0, // mode "scroll": 0..1 the hero dots breaking apart as the hero scrolls away
  room: 1, // mode "scroll": px of page the hero takes (its spacer, .hero-room)
  startedAt: 0, // performance.now() of the last start (tests: first-reaction timing)
  plays: 0,
};

/** True while the hero (or the transition) owns the screen: the scene holds at the start. */
export const heroShown = () => exitState.enabled && exitState.state !== "index";

/** The sheet's pose at sheet progress s (0..1), in screen px about the bottom-left corner. */
export function sheetPose(s, W, H) {
  const T = W < 640 ? X.tilt.phone : X.tilt.desktop;
  const a = (T.rotation * Math.PI) / 180;
  const c = Math.cos(a);
  const sn = Math.sin(a);
  const k = T.scale;
  // The top-right corner relative to the bottom-left origin (0, -H), after rotate + scale.
  const vx = k * (c * W + sn * H);
  const vy = k * (sn * W - c * H);
  const tx = T.cornerX * W - vx;
  const ty = T.drop * H - H - vy;
  return { rotation: T.rotation * s, scale: 1 + (k - 1) * s, x: tx * s, y: ty * s };
}

/**
 * The hero's pose while the deck rises over it (s 0..1): scaled back about the screen's centre and
 * lifted a little, written in the same terms as sheetPose (about the bottom-left corner, no turn),
 * so the DOM sheet and the letter dots (HeroParticles) take it unchanged.
 */
export function recedePose(s, W, H) {
  const T = W < 640 ? X.recede.phone : X.recede.desktop;
  const k = 1 + (T.scale - 1) * s;
  // Scaling about the bottom-left corner moves the centre to (kW/2, H - kH/2): put it back, then lift.
  return { rotation: 0, scale: k, x: (W / 2) * (1 - k), y: -(1 - k) * (H / 2) - T.lift * H * s };
}

function derive() {
  const { p, mode } = exitState;
  const sh = exitState.sheet;
  if (mode === "scroll") {
    // The hero rides the page: moved up by exactly the scroll, nothing turns, scales or fades.
    Object.assign(sh, { rotation: 0, scale: 1, x: 0, y: -p * exitState.room, opacity: 1, frame: 0 });
    exitState.rise = 1;
    exitState.fieldAlpha = 0;
    exitState.rowsP = 1;
    exitState.flow = 0;
    exitState.burst = smooth(lin(p, X.burst.range));
    return;
  }
  exitState.burst = 0;
  if (mode === "fade") {
    Object.assign(sh, { rotation: 0, scale: 1, x: 0, y: 0, opacity: 1 - p, frame: 0 });
    exitState.rise = 1; // reduced motion: no rise, a plain cross-fade
    exitState.fieldAlpha = p;
    exitState.rowsP = p;
    exitState.flow = 0;
    return;
  }
  const s = sheetEase(lin(p, X.sheet));
  Object.assign(sh, recedePose(s, window.innerWidth, window.innerHeight));
  exitState.rise = riseEase(lin(p, X.rise));
  sh.opacity = 1 - smooth(lin(p, X.sheetFade));
  sh.frame = smooth(lin(p, X.frameIn)) * sh.opacity;
  exitState.flow = mode === "flow" ? 1 : 0;
  exitState.fieldAlpha = smooth(lin(p, mode === "flow" ? X.handoff : X.tiltHandoff));
  exitState.rowsP = lin(p, X.rows);
}

const durationOf = () => (exitState.mode === "fade" ? X.fade : X.duration);

/* ------------------------------------------------------------ transitions */

function jumpPage(y) {
  const lenis = getLenis();
  if (lenis) lenis.scrollTo(y, { immediate: true, force: true });
  else window.scrollTo(0, y);
}

/** Play forward: the first scroll gesture on the hero. */
export function playOut() {
  if (exitState.state !== "hero") return false;
  // Leaving the hero ends the emblem intro for good: its poster / Enter button never sit over the list.
  skipEmblemIntro();
  // The index is already in place under the sheet (hidden: its rows sit in their masks), so the
  // page moves there now, invisibly, and nothing scrolls while the transition plays.
  jumpPage(Math.max(0, programsScrollY()));
  lockScroll(LOCK);
  exitState.state = "out";
  exitState.dir = 1;
  exitState.startedAt = performance.now();
  exitState.plays += 1;
  return true;
}

/** Play back: a scroll up at the very top of the index. */
export function playIn() {
  if (exitState.state !== "index") return false;
  jumpPage(0);
  lockScroll(LOCK);
  snapSmooth(); // the scene is back at the hero's start at once (camera, tone): never a flight
  scrollState.smooth = 0;
  exitState.state = "in";
  exitState.dir = -1;
  exitState.startedAt = performance.now();
  exitState.plays += 1;
  return true;
}

function finish(state) {
  exitState.state = state;
  exitState.dir = 0;
  exitState.p = state === "index" ? 1 : 0;
  derive();
  unlockScroll(LOCK);
  // The scene jumps to where it belongs (the hold, or the hero's start), this very frame: no flight.
  snapSmooth();
  scrollState.smooth = state === "index" ? Math.max(scrollState.smooth, toProgress(HERO_END)) : 0;
}

/** Somewhere else moved the page into the index (menu, hash link, reload, Tab): show it as it is. */
export function snapIndex() {
  if (!exitState.enabled || exitState.state === "index") return;
  skipEmblemIntro();
  finish("index");
}

/** Menu Home: back to the hero at once (behind the menu). */
export function snapHero() {
  if (!exitState.enabled) return;
  if (exitState.state !== "hero") finish("hero");
  jumpPage(0);
}

/**
 * Mode "scroll": the hero follows the page (y = scroll px, room = the hero's spacer height). Called
 * every frame AFTER Lenis has written this frame's scroll (components/Story/HeroExit.jsx). Leaving
 * the hero's room is "index": the scene jumps to the hold there, hidden under the programs section,
 * which then covers the whole screen.
 */
export function followScroll(y, room) {
  exitState.room = Math.max(1, room);
  const p = clamp01(y / exitState.room);
  const next = p >= 0.999 ? "index" : "hero";
  if (p > 0.001) skipEmblemIntro(); // scrolled away: the emblem intro is over for good
  if (next !== exitState.state) {
    exitState.state = next;
    snapSmooth();
    scrollState.smooth = next === "index" ? Math.max(scrollState.smooth, toProgress(HERO_END)) : 0;
  }
  exitState.p = p;
  derive();
}

/** Advance the timeline (gsap.ticker, seconds). Returns true while it plays. */
export function stepExit(dt) {
  if (!exitState.enabled || exitState.mode === "scroll") return false;
  if (exitState.dir) {
    exitState.p = clamp01(exitState.p + (exitState.dir * dt) / durationOf());
    derive();
    if (exitState.dir > 0 && exitState.p >= 1) finish("index");
    else if (exitState.dir < 0 && exitState.p <= 0) finish("hero");
    return true;
  }
  // The page left y = 0 some other way while the hero showed (scrollbar, Tab onto a row,
  // browser restore, a menu jump): the index it is.
  if (exitState.state === "hero" && window.scrollY > 2 && !scrollLocked()) snapIndex();
  return false;
}

/* ------------------------------------------------------------------ input */

const FORWARD_KEYS = new Set(["ArrowDown", "PageDown", "End", " ", "Spacebar"]);
const BACK_KEYS = new Set(["ArrowUp", "PageUp", "Home"]);

/** Input this gate must leave alone: menus, sheets, dialogs, the cards overlay, the detail, a lock. */
function busy(target) {
  if (menuUi.frozen || overlayUi.open || detailUi.open) return true;
  if (target instanceof Element && target.closest("[data-scroll-lock-allow], .menu-overlay, [role='dialog']")) return true;
  // The intro lock (phase B) or a gesture it still swallows. Our own lock is handled by state.
  if (exitState.state === "hero" || exitState.state === "index") return scrollLocked() || scrollTail();
  return false;
}

/** At the very top of the index and not moving (a flick that just arrived does not count). */
function atTop() {
  if (window.scrollY > 1) return false;
  const lenis = getLenis();
  return !lenis || (lenis.animatedScroll <= 1 && Math.abs(lenis.velocity) < 0.5);
}

let lastWheel = -1e9;
let topSince = 0;
let touchY = null;
let touchFromTop = false;

function onWheel(e) {
  const now = performance.now();
  const gap = now - lastWheel;
  lastWheel = now;
  if (busy(e.target) || e.ctrlKey) return;
  const st = exitState.state;
  if (st === "out" || st === "in") return; // the lock swallows it
  if (st === "hero") {
    e.preventDefault();
    if (e.deltaY > 0) playOut();
    return;
  }
  if (e.deltaY < 0 && atTop() && (gap > X.gestureGap || now - topSince > X.topRest)) {
    e.preventDefault();
    playIn();
  }
}

function onTouchStart(e) {
  if (e.touches.length !== 1) {
    touchY = null;
    return;
  }
  touchY = e.touches[0].clientY;
  touchFromTop = exitState.state === "index" && atTop();
}

function onTouchMove(e) {
  if (touchY == null || busy(e.target)) return;
  const st = exitState.state;
  const dy = e.touches[0].clientY - touchY; // > 0: the finger moves down (scrolling up)
  if (st === "hero") {
    if (e.cancelable) e.preventDefault(); // the hero never scrolls (and no pull-to-refresh)
    if (-dy > X.touchSlop) {
      touchY = null;
      playOut();
    }
    return;
  }
  if (st === "index" && touchFromTop && dy > 0) {
    if (e.cancelable) e.preventDefault(); // no pull-to-refresh at the top of the index
    if (dy > X.touchSlop) {
      touchY = null;
      playIn();
    }
  }
}

function onKey(e) {
  if (e.ctrlKey || e.metaKey || e.altKey || busy(e.target)) return;
  const t = e.target;
  if (t instanceof Element) {
    if (t.closest("input, textarea, select, [contenteditable]")) return;
    if ((e.key === " " || e.key === "Spacebar") && t.closest("button, a, [role='button']")) return;
  }
  const st = exitState.state;
  if (st === "hero") {
    if (FORWARD_KEYS.has(e.key)) {
      e.preventDefault();
      playOut();
    } else if (BACK_KEYS.has(e.key)) e.preventDefault();
    return;
  }
  if (st === "index" && BACK_KEYS.has(e.key) && atTop()) {
    e.preventDefault();
    playIn();
  }
}

function onScroll() {
  if (window.scrollY > 1) topSince = Infinity;
  else if (topSince === Infinity) topSince = performance.now();
}

const ACTIVE = { capture: true, passive: false };
const PASSIVE = { capture: true, passive: true };

/**
 * Mount the gate (components/Story/HeroExit.jsx). mode: "flow" | "tilt" | "fade".
 * Returns the teardown.
 */
export function startGate({ mode, live }) {
  sheetEase = gsap.parseEase("power3.inOut"); // = ease.sheet (lib/theme.js): the menu's page sheet
  riseEase = gsap.parseEase(X.riseEase); // the deck starts moving on the first frame (the gesture's answer)
  Object.assign(exitState, { enabled: true, mode, live });
  // Loaded (or restored) scrolled down: the index, no hero to leave.
  exitState.state = window.scrollY > 2 ? "index" : "hero";
  exitState.p = exitState.state === "index" ? 1 : 0;
  exitState.dir = 0;
  topSince = window.scrollY > 1 ? Infinity : performance.now();
  derive();
  // Mode "scroll": no gate at all, the page scrolls freely (followScroll does the rest).
  if (mode === "scroll") {
    return () => {
      exitState.enabled = false;
    };
  }
  window.addEventListener("wheel", onWheel, ACTIVE);
  window.addEventListener("touchstart", onTouchStart, PASSIVE);
  window.addEventListener("touchmove", onTouchMove, ACTIVE);
  window.addEventListener("keydown", onKey, ACTIVE);
  window.addEventListener("scroll", onScroll, { passive: true });
  return () => {
    window.removeEventListener("wheel", onWheel, ACTIVE);
    window.removeEventListener("touchstart", onTouchStart, PASSIVE);
    window.removeEventListener("touchmove", onTouchMove, ACTIVE);
    window.removeEventListener("keydown", onKey, ACTIVE);
    window.removeEventListener("scroll", onScroll);
    unlockScroll(LOCK);
    exitState.enabled = false;
  };
}

/** Debug / tests (?debug=1): drive the timeline by hand. */
export function seekExit(p) {
  exitState.p = clamp01(p);
  exitState.dir = 0;
  derive();
}

/** The menu's dim value, shared look for the riding dots. */
export const SHEET_DIM = X.dim ?? menuMotion.dim;
