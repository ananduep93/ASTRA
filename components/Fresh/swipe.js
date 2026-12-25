/**
 * Sideways swipes on the sticky, scroll-linked stages (program cards, phone reels).
 *
 * The cards' place comes from the page's scroll and nothing else. So a swipe does not move the cards
 * itself: it moves the SCROLL to where the cards should be. Scrolling and swiping can then be mixed
 * freely and never disagree. Up / down is still the browser's own scroll (touch-action: pan-y on the
 * stage, fresh.css): it cancels the pointer, and nothing here runs. Touch only.
 *
 *   addSwipe(stage, () => null | { pos, stops, gain, toY })   asked at the start of each swipe
 *     pos    where the row is now, in any unit      stops  resting places, ascending, same unit
 *     gain   units per px of finger                 toY    unit -> page scroll (px)
 *   Return null when the row does not run (reduced motion, wide screens).
 */
import gsap from "gsap";
import { getLenis } from "@/lib/scrollStore";
import { duration, ease, swipe as FEEL } from "@/lib/motion";
import { readY, viewSize } from "./engine";

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

function scrollToY(y) {
  const lenis = getLenis();
  if (lenis) lenis.scrollTo(y, { immediate: true, force: true });
  else window.scrollTo(0, y);
}

export function addSwipe(el, getRow) {
  let g = null; // the finger that is down
  let tween = null; // the glide to the next card
  let endedAt = -Infinity;

  const stopGlide = () => {
    tween?.kill();
    tween = null;
  };

  const down = (e) => {
    g = null;
    if (e.pointerType !== "touch" || !e.isPrimary) return;
    g = { id: e.pointerId, x: e.clientX, y: e.clientY, row: null, trail: [] };
  };

  const begin = (e) => {
    const row = getRow();
    // Stage not (nearly) in place yet: leave the page alone.
    const off = row ? readY() - row.toY(row.pos) : Infinity;
    if (Math.abs(off) > viewSize.vh * FEEL.reach) return false;
    g.row = row;
    g.off = off; // the last bit of up / down offset melts away with the swipe
    g.x0 = e.clientX;
    g.pos = row.pos;
    return true;
  };

  const move = (e) => {
    if (!g || e.pointerId !== g.id) return;
    if (!g.row) {
      const dx = Math.abs(e.clientX - g.x);
      const dy = Math.abs(e.clientY - g.y);
      if (Math.max(dx, dy) < FEEL.slop) return;
      if (dy >= dx || !begin(e)) {
        g = null;
        return;
      }
    }
    const { row } = g;
    const dx = e.clientX - g.x0;
    g.pos = clamp(row.pos - dx * row.gain, row.stops[0], row.stops[row.stops.length - 1]);
    g.left = g.off * Math.max(0, 1 - Math.abs(dx) / (viewSize.vw * 0.4));
    g.trail.push([e.timeStamp, e.clientX]);
    while (g.trail.length > 2 && e.timeStamp - g.trail[0][0] > 90) g.trail.shift();
    scrollToY(row.toY(g.pos) + g.left);
  };

  const up = (e) => {
    if (!g || e.pointerId !== g.id) return;
    const { row, trail, pos, x0 } = g;
    const left = g.left ?? 0;
    g = null;
    if (!row) return;
    endedAt = performance.now();
    const [t0, from] = trail[0];
    const [t1, to] = trail[trail.length - 1];
    // A finger that rested before lifting has no speed left.
    const speed = e.timeStamp - t1 > 80 ? 0 : (to - from) / Math.max(1, t1 - t0);
    const moved = to - x0;
    // A flick, or a slow drag of some length, goes on to the next card that way; anything less settles on the nearest.
    const way =
      Math.abs(speed) > FEEL.flick ? -Math.sign(speed) : Math.abs(moved) > viewSize.vw * FEEL.commit ? -Math.sign(moved) : 0;
    const { stops, gain } = row;
    const eps = 2 * gain;
    const next =
      way > 0 ? stops.find((s) => s > pos + eps) : way < 0 ? stops.findLast((s) => s < pos - eps) : undefined;
    const target = next ?? stops.reduce((a, b) => (Math.abs(b - pos) < Math.abs(a - pos) ? b : a));
    const at = { pos, left };
    tween = gsap.to(at, {
      pos: target,
      left: 0,
      duration: duration.base,
      ease: ease.out,
      onUpdate: () => scrollToY(row.toY(at.pos) + at.left),
      onComplete: () => (tween = null),
    });
  };

  // The tap at the end of a swipe must not open a card or switch the sound.
  const click = (e) => {
    if (performance.now() - endedAt > 300) return;
    e.preventDefault();
    e.stopPropagation();
  };

  const own = { pointerdown: down, pointermove: move, pointerup: up, pointercancel: up };
  for (const [type, fn] of Object.entries(own)) el.addEventListener(type, fn);
  el.addEventListener("click", click, true);
  // Any new input takes over from the glide at once.
  const takeOver = ["pointerdown", "wheel", "keydown"];
  for (const type of takeOver) window.addEventListener(type, stopGlide, { capture: true, passive: true });
  return () => {
    stopGlide();
    for (const [type, fn] of Object.entries(own)) el.removeEventListener(type, fn);
    el.removeEventListener("click", click, true);
    for (const type of takeOver) window.removeEventListener(type, stopGlide, { capture: true });
  };
}
