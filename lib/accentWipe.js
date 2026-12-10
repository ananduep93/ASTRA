/**
 * THE ACCENT WIPE: the one page-change signature of the site. A full-screen accent panel sweeps
 * across the screen just ahead of a page's own cover (lib/pageTransition.js: home <-> /programs;
 * lib/registerRoute.js: opening and closing /register), then slides off the far side, leaving the
 * cover in place. Clip-path only (no layout), timings from lib/motion.js accentWipe.
 * Reduced motion: nothing (the covers already just fade there).
 *
 *   accentWipe({ z, dir })   z: the stacking level of the cover it leads (the panel sits just on
 *                            top of it); dir: "right" (sweeps left -> right) or "left".
 */
import gsap from "gsap";
import { ease, accentWipe as AW, prefersReducedMotion } from "./motion";

let el = null;
let tl = null;
let clock = null;

/*
 * Its own clock: the site runs GSAP with lag smoothing off (Lenis, components/Providers.jsx), so
 * after a long frame (opening a mission file builds a lot at once) a normal timeline would jump to
 * its end and the sweep would never be seen. This one advances at most `maxStep` per frame: during
 * a hiccup the panel simply holds over the screen (hiding it), then carries on.
 */
function drive(timeline) {
  if (clock) gsap.ticker.remove(clock);
  clock = (_time, deltaMs) => {
    timeline.time(timeline.time() + Math.min(deltaMs / 1000, AW.maxStep));
    if (timeline.progress() >= 1) {
      if (el) el.style.visibility = "hidden";
      gsap.ticker.remove(clock);
      clock = null;
    }
  };
  gsap.ticker.add(clock);
}

function panel() {
  if (el?.isConnected) return el;
  el = document.createElement("div");
  el.className = "accent-wipe";
  el.setAttribute("aria-hidden", "true");
  return el;
}

export function accentWipe({ z = 53, dir = "right" } = {}) {
  if (typeof document === "undefined" || prefersReducedMotion()) return;
  const p = panel();
  // Last child of <body>: at the same z-index it paints over the cover it leads.
  document.body.appendChild(p);
  p.style.zIndex = String(z);
  const fromR = dir === "right";
  const hidden = fromR ? "inset(0% 100% 0% 0%)" : "inset(0% 0% 0% 100%)";
  const gone = fromR ? "inset(0% 0% 0% 100%)" : "inset(0% 100% 0% 0%)";
  tl?.kill();
  p.style.visibility = "visible";
  tl = gsap
    .timeline({ paused: true, onComplete: () => (p.style.visibility = "hidden") })
    .fromTo(p, { clipPath: hidden }, { clipPath: "inset(0% 0% 0% 0%)", duration: AW.cover, ease: ease.sheet })
    .to(p, { clipPath: gone, duration: AW.clear, ease: ease.sheet }, AW.cover + AW.hold);
  tl.time(0); // the first pose now (hidden edge), then the capped clock moves it
  drive(tl);
}
