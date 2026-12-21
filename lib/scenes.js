/**
 * (2026-12-21: brought over from the new "Stage Lights" home, components/Fresh/engine.js, so the
 * old comic design gets the same scroll-linked scenes.)
 * The new home's scroll engine (2026-12-21 redesign). ONE gsap.ticker callback drives every
 * scroll-linked scene on the page, so all of them read the same scroll value in the same frame
 * (Lenis writes it first: components/Providers.jsx -> lib/scrollStore.js).
 *
 * A scene is an element (usually a tall section with a sticky stage) and a function:
 *   addScene(el, fn)  fn(S) runs on every frame where the scroll moved, with
 *     S.p    0..1 across the section's SCRUB (from its top at the screen's top to its bottom at the
 *            screen's bottom: the stretch where a sticky stage inside it stays stuck)
 *     S.e    0..1 the section ENTERING (its top from the screen's bottom edge to the top edge)
 *     S.raw  unclamped p, S.y scroll px, S.vh / S.vw the screen, S.v smoothed velocity (px/frame)
 *     S.visible  the section overlaps the screen (scenes may skip their work when false)
 * Measurements are cached (taken on resize and whenever the page height changes), never in the frame.
 * Only transform / opacity / clip-path are written by the scenes.
 */
import gsap from "gsap";
import { scrollState } from "@/lib/scrollStore";

const scenes = new Set();
const view = { vh: 1, vw: 1 };
let lastY = -1;
let velocity = 0;
let started = false;
let dirty = true;
let forceNext = true;

const clamp01 = (t) => (t < 0 ? 0 : t > 1 ? 1 : t);
export const readY = () => (typeof scrollState.scroll === "number" ? scrollState.scroll : window.scrollY);

function measure() {
  view.vh = window.innerHeight;
  view.vw = document.documentElement.clientWidth;
  const y = window.scrollY;
  for (const s of scenes) {
    const r = s.el.getBoundingClientRect();
    s.top = r.top + y;
    s.h = r.height;
    s.len = Math.max(1, s.h - view.vh);
    s.onMeasure?.(view);
  }
  dirty = false;
  forceNext = true;
}

function tick() {
  if (!scenes.size) return;
  if (dirty) measure();
  const y = readY();
  const dy = lastY < 0 ? 0 : y - lastY;
  velocity += (dy - velocity) * 0.2;
  const moving = Math.abs(velocity) > 0.02;
  if (!forceNext && y === lastY && !moving) return;
  forceNext = false;
  lastY = y;
  const { vh, vw } = view;
  for (const s of scenes) {
    const raw = (y - s.top) / s.len;
    const visible = y + vh > s.top - 2 && y < s.top + s.h + 2;
    if (!visible && s.wasHidden && !s.always) continue;
    s.wasHidden = !visible;
    s.fn({ p: clamp01(raw), raw, e: clamp01((y - s.top + vh) / vh), y, vh, vw, v: velocity, visible, top: s.top, h: s.h });
  }
}

let ro = null;
let lastW = 0;
let lastH = 0;
function start() {
  if (started) return;
  started = true;
  gsap.ticker.add(tick);
  lastW = window.innerWidth;
  lastH = window.innerHeight;
  const onResize = () => {
    // Phones show / hide the address bar while scrolling (height changes of ~60-120px): heights are
    // in svh, so only a width change or a big height change needs new measurements.
    if (window.innerWidth !== lastW || Math.abs(window.innerHeight - lastH) > 140) {
      lastW = window.innerWidth;
      lastH = window.innerHeight;
      dirty = true;
    }
  };
  window.addEventListener("resize", onResize);
  ro = new ResizeObserver(() => (dirty = true));
  ro.observe(document.body);
  document.fonts?.ready?.then(() => (dirty = true));
}

export function addScene(el, fn, opts = {}) {
  if (!el) return () => {};
  start();
  const s = { el, fn, top: 0, h: 1, len: 1, always: !!opts.always, onMeasure: opts.onMeasure, wasHidden: false };
  scenes.add(s);
  dirty = true;
  return () => scenes.delete(s);
}

/** Ask for new measurements (a scene changed its own height). */
export const remeasure = () => {
  dirty = true;
};

/** The scroll y (px) where `el`'s scrub reaches progress p (0..1): for jumps to a card / section. */
export function scrollYFor(el, p = 0) {
  for (const s of scenes) if (s.el === el) return s.top + s.len * p;
  const r = el.getBoundingClientRect();
  return r.top + window.scrollY;
}

export const viewSize = view;
