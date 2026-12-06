/**
 * Scroll lock for the intro (plan V2: no scrolling until the hero is settled).
 *
 * Blocks every way of scrolling WITHOUT touching overflow or stopping Lenis, so the
 * scrollbar never disappears and comes back (no flash, no layout shift):
 *  - wheel / trackpad and touch swipes: cancelled in the capture phase on window, before
 *    Lenis or the browser sees them (so nothing is queued to fire afterwards);
 *  - keys: Space, Page Up/Down, Home/End, arrows (not while typing, and Space still
 *    presses a focused button);
 *  - anything else (dragging the scrollbar, the browser restoring a position): the page
 *    is put straight back where the lock started.
 * Menus and sheets that scroll on their own mark themselves with [data-scroll-lock-allow].
 * A gesture still running when the lock lifts (a finger still down, trackpad momentum) stays
 * swallowed until it ends (finger up / TAIL_GAP ms without wheel events, at most TAIL_MAX ms), so
 * nothing started during the lock scrolls the page afterwards. A new gesture scrolls normally.
 * Several owners can hold the lock at once ("reasons"); it lifts when the last one lets go.
 */
import { getLenis, tripActive } from "./scrollStore";

const reasons = new Set();
let lockedY = 0;

const TAIL_GAP = 200; // ms without wheel events: the wheel / trackpad gesture has ended
const TAIL_MAX = 2000; // ms: the tail never outlasts this
let lastWheel = -1e9;
let touching = false;
let tail = false; // unlocked, but the gesture that was running is still swallowed
let tailUntil = 0;
let tailTimer = 0;

const SCROLL_KEYS = new Set(["ArrowUp", "ArrowDown", "PageUp", "PageDown", "Home", "End", " ", "Spacebar"]);

const allowed = (target) => target instanceof Element && !!target.closest("[data-scroll-lock-allow], .menu-overlay");

function blockPointer(e) {
  if (allowed(e.target)) return;
  const now = performance.now();
  if (tail) {
    const fresh = e.type === "wheel" ? now - lastWheel > TAIL_GAP : !touching;
    if (fresh || now > tailUntil) return endTail(); // a new gesture: it scrolls
  }
  if (e.type === "wheel") lastWheel = now;
  if (e.cancelable) e.preventDefault();
  e.stopPropagation(); // Lenis listens on window too: it must never see a locked gesture
}

function blockKeys(e) {
  if (!SCROLL_KEYS.has(e.key) || e.ctrlKey || e.metaKey || e.altKey) return;
  const t = e.target;
  if (t instanceof Element) {
    if (allowed(t) || t.closest("input, textarea, select, [contenteditable]")) return;
    // Space presses a focused button or link: let it (it never scrolls there).
    if ((e.key === " " || e.key === "Spacebar") && t.closest("button, a, [role='button']")) return;
  }
  e.preventDefault();
}

function holdPosition() {
  // A menu jump / trip is a deliberate move (it also ends the intro): never pull it back.
  if (tripActive()) {
    lockedY = window.scrollY;
    return;
  }
  if (Math.abs(window.scrollY - lockedY) < 1) return;
  const lenis = getLenis();
  if (lenis) lenis.scrollTo(lockedY, { immediate: true, force: true });
  else window.scrollTo(0, lockedY);
}

function onTouch(e) {
  touching = e.touches.length > 0;
  if (tail && e.type === "touchstart" && e.touches.length === 1) endTail(); // a new finger: a new gesture
}

const CAPTURE = { capture: true, passive: false };
const WATCH = { capture: true, passive: true };

function attach() {
  lockedY = window.scrollY;
  window.addEventListener("wheel", blockPointer, CAPTURE);
  window.addEventListener("touchmove", blockPointer, CAPTURE);
  for (const t of ["touchstart", "touchend", "touchcancel"]) window.addEventListener(t, onTouch, WATCH);
  window.addEventListener("keydown", blockKeys, CAPTURE);
  window.addEventListener("scroll", holdPosition, { passive: true });
}

function detachPointer() {
  window.removeEventListener("wheel", blockPointer, CAPTURE);
  window.removeEventListener("touchmove", blockPointer, CAPTURE);
  for (const t of ["touchstart", "touchend", "touchcancel"]) window.removeEventListener(t, onTouch, WATCH);
}

function endTail() {
  tail = false;
  clearTimeout(tailTimer);
  detachPointer();
}

function checkTail() {
  const now = performance.now();
  if (now > tailUntil || (!touching && now - lastWheel > TAIL_GAP)) endTail();
  else tailTimer = window.setTimeout(checkTail, TAIL_GAP);
}

function detach() {
  window.removeEventListener("keydown", blockKeys, CAPTURE);
  window.removeEventListener("scroll", holdPosition);
  const now = performance.now();
  if (touching || now - lastWheel < TAIL_GAP) {
    tail = true; // a gesture is still running: swallow it to its end (blockPointer, onTouch, checkTail)
    tailUntil = now + TAIL_MAX;
    tailTimer = window.setTimeout(checkTail, TAIL_GAP);
  } else detachPointer();
}

/** Hold the lock for `reason` (a short string). Safe to call twice. */
export function lockScroll(reason) {
  if (typeof window === "undefined" || reasons.has(reason)) return;
  if (tail) endTail();
  if (!reasons.size) attach();
  reasons.add(reason);
  document.documentElement.dataset.scrollLock = "on";
}

/** Let go of the lock for `reason`; scrolling returns once no reason is left. */
export function unlockScroll(reason) {
  if (!reasons.delete(reason) || reasons.size) return;
  detach();
  delete document.documentElement.dataset.scrollLock;
}

export const scrollLocked = () => reasons.size > 0;

/** True while a gesture that started under the lock is still being swallowed (after it lifted). */
export const scrollTail = () => tail;
