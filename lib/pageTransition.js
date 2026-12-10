/**
 * PAGE TRANSITION between the two pages that share the one canvas (home <-> /programs).
 *
 *  leaveTo(href, { firstId, label })   a link on this page (home's "All N missions", /programs' Home): the page's own DOM
 *     (.route-layer) is held as one screen-sized sheet and tilts back about its bottom-left corner,
 *     fading (lib/heroExit.js sheetPose: the hero sheet / menu language), while the dots morph into
 *     `firstId`'s shape (the canvas is not part of the sheet: it never moves or remounts). The new
 *     page is asked for part-way through (it is prefetched), then:
 *  arrive({ pop })   called by components/Route/RouteSync.jsx once the new page has mounted:
 *     a link: the new page fades in (its rows rise on their own reveal); Back / Forward: the page
 *     tilts back IN from the same pose (the reverse of leaving).
 * Reduced motion: a plain cross-fade both ways (no tilt). Transform + opacity only.
 *
 * The sheet: html.route-held makes .route-layer a fixed, screen-sized box and .route-scroll a
 * scroller inside it holding the page's scroll position (sticky parts still stick; fixed parts
 * are placed against the sheet, which covers exactly the screen), while .page-spacer keeps the
 * page height, so the window never scrolls under it.
 */
import gsap from "gsap";
import { routeState, SETTLED_EVENT } from "./route";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { sheetPose } from "./heroExit";
import { ease, pageTransition as PT, prefersReducedMotion } from "./motion";
import { getLenis } from "./scrollStore";
import { accentWipe } from "./accentWipe";
import { accentWipe as AW } from "./motion";
import { indexState, setIndexActive } from "./missionIndex";

const parts = () => ({
  layer: document.querySelector(".route-layer"),
  scroller: document.querySelector(".route-scroll"),
  spacer: document.querySelector(".page-spacer"),
});
const clamp01 = (t) => Math.min(1, Math.max(0, t));
const lin = (v, [a, b]) => clamp01((v - a) / (b - a));
const smooth = (t) => t * t * (3 - 2 * t);

let tl = null;
let coverTl = null;

/*
 * THE COVER (added 2026-12-08): a full-screen dark panel that wipes UP over the leaving page while
 * it tilts away, carrying a big label (where you are going: "All 19 missions", "Home"). The new
 * page mounts under it; then the cover lifts off upward and the new page's [data-arrive] parts rise
 * in, staggered. Clip-path + transform + opacity only. Made once, kept in <body> (outside React).
 */
function coverEl() {
  let el = document.querySelector(".route-cover");
  if (el) return el;
  el = document.createElement("div");
  el.className = "route-cover";
  el.setAttribute("aria-hidden", "true");
  el.innerHTML = '<span class="route-cover-edge"></span><span class="route-cover-label"><span></span></span>';
  document.body.appendChild(el);
  return el;
}
const coverState = { up: false };

function coverIn(label) {
  const el = coverEl();
  const text = el.querySelector(".route-cover-label > span");
  text.textContent = label;
  coverTl?.kill();
  coverState.up = true;
  el.style.visibility = "visible";
  // The accent sweep leads (lib/accentWipe.js); the cover is put in place under it once the sweep
  // fills the screen, so the sweep slides off onto the cover, and its label rises.
  gsap.set(el, { clipPath: "inset(100% 0% 0% 0%)" });
  accentWipe({ z: 53, dir: "right" });
  coverTl = gsap
    .timeline()
    .set(el, { clipPath: "inset(0% 0% 0% 0%)" }, AW.cover)
    .fromTo(text, { yPercent: 110 }, { yPercent: 0, duration: PT.coverIn * 0.8, ease: ease.out }, AW.cover + AW.hold);
}

function coverOut() {
  const el = document.querySelector(".route-cover");
  if (!el || !coverState.up) return false;
  coverState.up = false;
  const text = el.querySelector(".route-cover-label > span");
  coverTl?.kill();
  coverTl = gsap
    .timeline({ delay: PT.coverHold, onComplete: () => (el.style.visibility = "hidden") })
    .to(text, { yPercent: -110, duration: PT.coverOut * 0.6, ease: ease.inOut })
    .to(el, { clipPath: "inset(0% 0% 100% 0%)", duration: PT.coverOut, ease: ease.sheet }, PT.coverOut * 0.15);
  // The new page's marked parts rise in as the cover clears them.
  const parts = [...document.querySelectorAll("[data-arrive]")];
  if (parts.length)
    gsap.fromTo(
      parts,
      { y: 36, opacity: 0 },
      { y: 0, opacity: 1, duration: PT.in, ease: ease.out, stagger: PT.stagger, delay: PT.coverHold + PT.coverOut * 0.45, clearProps: "transform,opacity" }
    );
  return true;
}

function hold() {
  const html = document.documentElement;
  const { layer, scroller, spacer } = parts();
  if (!layer || !scroller || !spacer) return false;
  if (html.classList.contains("route-held")) return true;
  const y = window.scrollY;
  spacer.style.height = `${document.documentElement.scrollHeight}px`;
  html.classList.add("route-held");
  scroller.scrollTop = y;
  gsap.set(layer, { transformOrigin: "0% 100%", willChange: "transform, opacity" });
  return true;
}

function release() {
  const html = document.documentElement;
  const { layer, scroller, spacer } = parts();
  if (layer) gsap.set(layer, { clearProps: "transform,transformOrigin,opacity,willChange" });
  if (!html.classList.contains("route-held")) return;
  html.classList.remove("route-held");
  if (scroller) scroller.scrollTop = 0;
  if (spacer) spacer.style.height = "";
  // The page's real layout is back: let its sections measure (they skip it while held).
  window.dispatchEvent(new Event(SETTLED_EVENT));
  ScrollTrigger.refresh();
}

/** Write the sheet's pose for progress s (0 = in place, 1 = tilted away) and opacity o. */
function pose(layer, s, o) {
  const p = sheetPose(smooth(s), window.innerWidth, window.innerHeight);
  gsap.set(layer, { x: p.x, y: p.y, rotation: p.rotation, scale: p.scale, opacity: o });
}

function lock(on) {
  const lenis = getLenis();
  if (lenis) on ? lenis.stop() : lenis.start();
}

/** Leave this page for `href` (a page of this layout), with the transition. */
export function leaveTo(href, { firstId = null, label = null } = {}) {
  if (routeState.leaving) return;
  const nav = routeState.navigate;
  if (!nav) {
    window.location.assign(href);
    return;
  }
  const { layer } = parts();
  routeState.leaving = true; // MissionIndex freezes (it no longer picks rows or rects)
  tl?.kill();
  const go = () => nav(href);
  if (!layer) return go();
  lock(true);
  // The dots flow into the new page's first shape now, while the sheet goes (same place, new shape).
  if (firstId && indexState.on) setIndexActive(firstId);
  if (prefersReducedMotion()) {
    tl = gsap.timeline().to(layer, { opacity: 0, duration: PT.fade, ease: ease.out }).call(go);
    return;
  }
  hold();
  const st = { p: 0 };
  let asked = false;
  if (label) coverIn(label);
  // With a cover the new page is asked for once the cover has closed over the screen.
  const navAt = label ? Math.max(PT.navAt, Math.min(1, PT.coverIn / PT.out)) : PT.navAt;
  tl = gsap.timeline().to(st, {
    p: 1,
    duration: PT.out,
    ease: "none",
    onUpdate: () => {
      pose(layer, lin(st.p, [0, 1]), 1 - smooth(lin(st.p, PT.fadeAt)));
      if (!asked && st.p >= navAt) {
        asked = true;
        go();
      }
    },
  });
}

/** The new page has mounted (RouteSync, before its first paint). */
export function arrive({ pop }) {
  const { layer } = parts();
  const was = routeState.leaving;
  routeState.leaving = false;
  tl?.kill();
  release();
  if (was) lock(false); // only what leaveTo locked (the menu keeps its own lock while it closes)
  if (!layer) return;
  if (prefersReducedMotion()) {
    tl = gsap.fromTo(layer, { opacity: 0 }, { opacity: 1, duration: PT.fade, ease: ease.out, clearProps: "opacity" });
    return;
  }
  if (pop && coverState.up) coverOut();
  if (pop) {
    // Back / Forward: the reverse of leaving, the page tilts back in from where it went. It stays
    // hidden (not held) for two frames first, so its sections measure their REAL layout as they
    // mount (nothing measures while the sheet is held), then it is held and tilts in.
    gsap.set(layer, { opacity: 0 });
    let raf = requestAnimationFrame(() => {
      raf = requestAnimationFrame(() => {
        hold();
        const st = { p: 1 };
        pose(layer, 1, 0);
        tl = gsap.timeline({ onComplete: release }).to(st, {
          p: 0,
          duration: PT.out,
          ease: "none",
          onUpdate: () => pose(layer, st.p, 1 - smooth(lin(st.p, PT.fadeAt))),
        });
      });
    });
    tl = { kill: () => cancelAnimationFrame(raf) };
    return;
  }
  // A link with the cover: the page is already in place under it; the cover lifts off.
  if (was && coverOut()) return;
  // A link: the new page simply comes up (its own rows rise out of their masks).
  if (was) tl = gsap.fromTo(layer, { opacity: 0 }, { opacity: 1, duration: PT.in, ease: ease.out, clearProps: "opacity" });
}
