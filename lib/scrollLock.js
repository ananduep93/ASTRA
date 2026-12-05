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
 * Several owners can hold the lock at once ("reasons"); it lifts when the last one lets go.
 */
import { getLenis, tripActive } from "./scrollStore";

const reasons = new Set();
let lockedY = 0;

const SCROLL_KEYS = new Set(["ArrowUp", "ArrowDown", "PageUp", "PageDown", "Home", "End", " ", "Spacebar"]);

const allowed = (target) => target instanceof Element && !!target.closest("[data-scroll-lock-allow], .menu-overlay");

function blockPointer(e) {
  if (allowed(e.target)) return;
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

const CAPTURE = { capture: true, passive: false };

function attach() {
  lockedY = window.scrollY;
  window.addEventListener("wheel", blockPointer, CAPTURE);
  window.addEventListener("touchmove", blockPointer, CAPTURE);
  window.addEventListener("keydown", blockKeys, CAPTURE);
  window.addEventListener("scroll", holdPosition, { passive: true });
}

function detach() {
  window.removeEventListener("wheel", blockPointer, CAPTURE);
  window.removeEventListener("touchmove", blockPointer, CAPTURE);
  window.removeEventListener("keydown", blockKeys, CAPTURE);
  window.removeEventListener("scroll", holdPosition);
}

/** Hold the lock for `reason` (a short string). Safe to call twice. */
export function lockScroll(reason) {
  if (typeof window === "undefined" || reasons.has(reason)) return;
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
