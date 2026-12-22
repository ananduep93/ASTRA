"use client";

/**
 * REGISTRATION as its own full-screen page (/register?program=<slug>), with a cover transition.
 * Timings: lib/motion.js registerRoute. The cover element: components/Register/RegisterCover.jsx
 * (in the world layout, so it stays on screen while the page underneath changes).
 *
 *  openRegisterPage(slug, button)   the pressed button's box grows into a full-screen cover naming
 *     the mission; under it the page changes to /register; RouteSync then calls coverArrive, and the
 *     cover slides up off the form, which rises in.
 *  closeRegisterPage()   the cover rises from the bottom; under it the browser goes Back (to the
 *     page and scroll position the visitor came from; the program detail is still open there), or to
 *     home when /register was opened directly; then the cover slides up off that page.
 *  coverArrive({ to, from, pop })   RouteSync, once a page change to or from /register has mounted.
 *     Browser Back / Forward (no cover yet): the cover is put up at once and slides off.
 *
 * The page underneath never moves while covered (no scroll jumps show). Transform, opacity and
 * clip-path only. Reduced motion: the cover fades in and out.
 */
import gsap from "gsap";
import { programs } from "@/data/programs";
import { routeState } from "./route";
import { preloadLivePrograms } from "./livePrograms";
import { accentWipe } from "./accentWipe";
import { ease, registerRoute as RR, prefersReducedMotion, TOUCH_QUERY } from "./motion";

export const REGISTER_PATH = "/register";
const valid = (slug) => programs.some((p) => p.id === slug);
export const registerHref = (slug) => (valid(slug) ? `${REGISTER_PATH}?program=${encodeURIComponent(slug)}` : REGISTER_PATH);

let parts = null; // { root, inner, name } from RegisterCover
// The register cover's stacking level (components/Register/register.css .reg-cover).
const REG_Z = 210;
let tl = null;
let failsafe = 0;
let state = "off"; // "off" | "in" (covering) | "on" (fully covered, waiting) | "lifting"
let pendingLift = false; // the new page arrived while the cover was still growing
let cameBySite = false; // /register was opened from a page of this site (close = Back)
let queued = null; // a Register press made while the cover was busy: replayed once it has gone

/**
 * RegisterCover registers its element (null when it goes away).
 * The cover always starts and ends clean. Next (cacheComponents) keeps the /register layout mounted
 * but hidden when you leave it, so closing to /programs or home hid the cover while it was still up:
 * nothing lifted it, and the next program opened under it (a blank cream screen until a refresh).
 */
export function bindCover(p) {
  resetCover();
  parts = p;
}

function resetCover() {
  clearTimers();
  state = "off";
  pendingLift = false;
  queued = null;
  if (!parts) return;
  delete parts.root.dataset.on;
  gsap.set([parts.root, parts.inner], { clearProps: "all" });
}

const reduced = () => prefersReducedMotion();
const phone = () => typeof window !== "undefined" && window.matchMedia(TOUCH_QUERY).matches;

function setName(slug) {
  if (!parts?.name) return;
  parts.name.textContent = programs.find((p) => p.id === slug)?.name ?? "";
}

function show() {
  const { root } = parts;
  root.dataset.on = "";
  gsap.set(root, { visibility: "visible", yPercent: 0, opacity: 1 });
}

function hide() {
  if (!parts) return;
  const { root, inner } = parts;
  delete root.dataset.on;
  gsap.set(root, { clearProps: "all" });
  gsap.set(inner, { clearProps: "all" });
  state = "off";
  if (queued) {
    const q = queued;
    queued = null;
    openRegisterPage(q.slug, q.from);
  }
}

function clearTimers() {
  tl?.kill();
  tl = null;
  clearTimeout(failsafe);
}

/** Open /register for `slug` (null: the program picker first). `from`: the pressed button (its box grows). */
export function openRegisterPage(slug = null, from = null) {
  const href = registerHref(slug);
  preloadLivePrograms(); // usually already loaded at idle; otherwise it runs under the cover
  const nav = routeState.navigate;
  if (!nav || !parts) {
    markFromSite();
    window.location.assign(href);
    return;
  }
  if (routeState.page === "register" && state === "off") {
    // Already on /register: just switch the program (no cover over the same page).
    nav(href, { replace: true });
    return;
  }
  if (state === "in" || state === "on") {
    // The cover is busy (a close still on its way): do this press once it has gone, never drop it.
    queued = { slug, from: null };
    return;
  }
  clearTimers();
  cameBySite = true;
  pendingLift = false;
  setName(slug);
  const go = () => {
    state = "on";
    nav(href);
    // The page change can be slow (a weak phone or network). If /register still has not arrived,
    // do a full page load under the cover instead of lifting it off the old page (which looked
    // like "Register did nothing").
    failsafe = setTimeout(() => {
      if (routeState.page === "register") lift();
      else {
        markFromSite();
        window.location.assign(href);
      }
    }, RR.failsafe * 1000);
  };
  state = "in";
  const { root, inner } = parts;
  show();
  if (reduced()) {
    gsap.set(inner, { opacity: 1 });
    tl = gsap.timeline().fromTo(root, { opacity: 0 }, { opacity: 1, duration: RR.fade, ease: ease.out }).call(go).call(afterCover);
    return;
  }
  const w = window.innerWidth;
  const h = window.innerHeight;
  const r = from?.getBoundingClientRect?.();
  const start =
    r && r.width
      ? `inset(${r.top}px ${w - r.right}px ${h - r.bottom}px ${r.left}px round 2px)`
      : `inset(${h}px 0px 0px 0px round 0px)`;
  accentWipe({ z: REG_Z, dir: "right" }); // the green sweep leads; the cover grows full under it
  tl = gsap
    .timeline()
    .fromTo(root, { clipPath: start }, { clipPath: "inset(0px 0px 0px 0px round 0px)", duration: RR.grow, ease: ease.sheet })
    .fromTo(inner, { opacity: 0, y: 18 }, { opacity: 1, y: 0, duration: RR.label, ease: ease.expo }, RR.grow * RR.labelAt)
    .set(root, { clearProps: "clipPath" }, RR.grow)
    .call(go, null, RR.grow + RR.hold)
    .call(afterCover, null, RR.grow + RR.hold);
}

/** The cover is full: if the new page already mounted meanwhile, lift now. */
function afterCover() {
  if (pendingLift) lift();
}

/*
 * "Is there a page of this site behind /register?" Close then means Back (to that page: the mission
 * file, the list, wherever you were), never a jump home. Known for a link inside the site
 * (cameBySite); across a full page load (a press before the site was ready, a reload) a session
 * flag says it, or the browser's referrer from this same site.
 */
const FROM_KEY = "astra:register-from-site";
export function markFromSite() {
  try {
    sessionStorage.setItem(FROM_KEY, "1");
  } catch {
    /* private mode: the referrer still tells */
  }
}
function siteBehind() {
  if (cameBySite) return true;
  let flagged = false;
  try {
    flagged = sessionStorage.getItem(FROM_KEY) === "1";
  } catch {
    /* ignore */
  }
  let sameSite = false;
  try {
    sameSite = !!document.referrer && new URL(document.referrer).origin === window.location.origin;
  } catch {
    /* ignore */
  }
  return (flagged || sameSite) && window.history.length > 1;
}
function clearFromSite() {
  try {
    sessionStorage.removeItem(FROM_KEY);
  } catch {
    /* ignore */
  }
}

/**
 * history.back() until the address is no longer /register (2026-12-18). Something can leave extra
 * /register entries behind (the payment window catches the phone's Back with one): a single Back
 * then landed on /register again and the button seemed dead under the cover. After a few tries, or
 * when the browser has nothing behind, it goes home instead.
 */
function backOutOfRegister(nav, tries = 3) {
  const from = window.location.pathname;
  let done = false;
  const settle = () => {
    if (done) return;
    done = true;
    window.removeEventListener("popstate", onPop);
    clearTimeout(none);
    if (window.location.pathname !== from) return; // left: the page swap lifts the cover
    if (tries > 0) backOutOfRegister(nav, tries - 1);
    else nav("/");
  };
  const onPop = () => setTimeout(settle, 0);
  window.addEventListener("popstate", onPop);
  const none = setTimeout(settle, RR.backWait * 1000); // no popstate at all: nothing behind
  history.back();
}

/** Leave /register: cover in from the bottom, then Back (or home when there is no page of ours behind). */
export function closeRegisterPage() {
  const nav = routeState.navigate;
  const behind = siteBehind();
  clearFromSite();
  if (!parts || !nav) {
    if (behind) history.back();
    else window.location.assign("/");
    return;
  }
  if (state === "in" || state === "on") return;
  clearTimers();
  pendingLift = false;
  setName(null);
  const back = behind;
  const go = () => {
    state = "on";
    cameBySite = false;
    if (back) backOutOfRegister(nav);
    else nav("/");
    failsafe = setTimeout(() => lift(), RR.failsafe * 1000);
  };
  state = "in";
  const { root, inner } = parts;
  show();
  gsap.set(inner, { opacity: 0 });
  if (reduced()) {
    tl = gsap.timeline().fromTo(root, { opacity: 0 }, { opacity: 1, duration: RR.fade, ease: ease.out }).call(go).call(afterCover);
    return;
  }
  accentWipe({ z: REG_Z, dir: "left" }); // closing sweeps the other way
  tl = gsap
    .timeline()
    .fromTo(root, { yPercent: 100 }, { yPercent: 0, duration: RR.closeIn, ease: ease.sheet })
    .call(go, null, RR.closeIn + RR.hold * 0.5)
    .call(afterCover, null, RR.closeIn + RR.hold * 0.5);
}

/** The cover slides up off whatever page is underneath now. */
function lift() {
  clearTimeout(failsafe);
  if (!parts || state === "off" || state === "lifting") return;
  tl?.kill();
  state = "lifting";
  pendingLift = false;
  const { root } = parts;
  const content = routeState.page === "register" ? document.querySelector(".reg-screen-in") : null;
  if (reduced()) {
    tl = gsap.timeline({ onComplete: hide }).to(root, { opacity: 0, duration: RR.fade, ease: ease.out });
    return;
  }
  tl = gsap.timeline({ onComplete: hide }).to(root, { yPercent: -100, duration: RR.lift, ease: ease.sheet }, 0);
  if (content) {
    tl.fromTo(
      content,
      { y: phone() ? RR.riseYPhone : RR.riseY, opacity: 0 },
      { y: 0, opacity: 1, duration: RR.rise, ease: ease.expo, clearProps: "transform,opacity" },
      RR.riseAt
    );
  }
}

/** RouteSync: a page change to or from /register has mounted (before its first paint). */
export function coverArrive({ to, pop }) {
  if (!parts) return;
  if (to === "register" && pop) cameBySite = true; // Back / Forward into it: there is a page behind
  if (state === "in") {
    pendingLift = true; // still growing: lift once it is full
    return;
  }
  if (state === "off") {
    // Back / Forward (or a link elsewhere): no cover yet. Put it up at once, then slide it off.
    if (!pop) return;
    clearTimers();
    gsap.set(parts.inner, { opacity: 0 });
    show();
    state = "on";
  }
  // Two frames: the new page lays out (fonts, the form) under the cover before it lifts.
  requestAnimationFrame(() => requestAnimationFrame(lift));
}

/** True while the cover is up or moving (the register page holds its focus until it is gone). */
export const coverBusy = () => state !== "off";

/** The register screen's top Back button: a step back inside the form (set by RegisterForm), else it closes the page. */
export const registerBack = { handler: null };
export function backFromRegister() {
  if (registerBack.handler) registerBack.handler();
  else closeRegisterPage();
}
