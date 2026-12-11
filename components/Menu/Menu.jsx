"use client";

/**
 * The menu.
 *
 * BUTTON (fixed, top right): an off-white pill with a black two-line icon that
 * morphs into a cross, plus the word "Menu" on wider screens (icon only on
 * phones); a small red dot on hover and while open. On a white background (the
 * star-iris flash, the footer) it switches to a black pill (data-tone).
 * Next to it: the Register pill (components/Nav/RegisterPill.jsx).
 *
 * "PAGE TILT-AWAY" (lib/motion.js menuMotion): the menu layer (off-white, black
 * type, the one red) sits BEHIND the page. Opening, the whole page (#page-wrapper:
 * the canvas and all content) tilts from its bottom-left corner and slides down
 * and left like a sheet lifted away, dimming, until only a thin sliver is left at
 * the bottom-left (tiltFor: measured, so the same on every screen size); the items
 * rise out of their masks line by line; the squad index and small text fade in.
 * Closing: items drop out, the page swings back.
 *
 * SMOOTHNESS (measured with ?perf=1, lib/menuPerf.js):
 *  - all the work that changes the page (scroll lock, Lenis stop, holding the page
 *    as a sheet) happens at the click, and the animation starts TWO FRAMES LATER from
 *    t=0, so that one layout lands before the first animated frame instead of making
 *    the motion skip ahead;
 *  - `inert` (expensive on a page this size) is set when the open has finished and
 *    removed when the close has finished, never during an animation;
 *  - the timelines are built once and replayed (invalidate + restart re-reads where
 *    things are), the page's offset is measured before playing;
 *  - the canvas pauses once the open has finished and resumes once the close has
 *    finished (a jump resumes it at the start of the close, while the page is still
 *    parked, so the scene is already at the new place as it swings back);
 *  - clicks during an animation are queued, never overlapping timelines.
 *
 * HOLDING THE PAGE (engage / release): a transformed parent turns every
 * `position: fixed` child into one positioned against that parent. So before the
 * tilt the wrapper becomes a screen-sized fixed box and its inner .page-scroller
 * is scrolled to the current position (sticky parts still stick inside it), with
 * .page-spacer keeping the page height, so the window never scrolls and nothing
 * moves. Afterwards all of it is undone in one frame and the transform is `none`.
 *
 * - Items are real links (#top, #programs/rails), so they work
 *   without JavaScript. Home and the squad index JUMP at the start of the close,
 *   while the page is still mostly off screen; Programs opens the cards view after the close.
 * - Tab stays inside (button, Register pill, menu), Escape / the button / a tap
 *   on the tilted page close it, focus returns to the button.
 * - Static page (low tier, reduced motion): a plain fade of the menu over the page.
 * Transform and opacity only.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import gsap from "gsap";
import { menu as copy } from "@/data/story";
import { menuCopy, site, orTBA, filled } from "@/data/site";
import { catSlug } from "@/lib/category";
import { ease, menuMotion as M, tripDuration } from "@/lib/motion";
import { scrollState, getLenis, startTrip } from "@/lib/scrollStore";
import { storyStatus } from "@/lib/storyStatus";
import { toVh, toProgress, HERO_END } from "@/lib/journey";
import { snapHero, snapIndex } from "@/lib/heroExit";
import { overlayUi, setCards, CARDS_HASH, indexState } from "@/lib/missionIndex";
import { chromeTone, jumpTo, endIntro, menuUi } from "@/lib/siteUi";
import RegisterPill from "@/components/Nav/RegisterPill";
import { perfBegin, perfEnd, perfStep, perfPlay } from "@/lib/menuPerf";
import { routeState, onHome, ROUTE_EVENT, CAT_EVENT, shown } from "@/lib/route";

/** A category row: /programs filtered to it (on /programs itself the filter just changes). */
function goToCategory(squad) {
  const href = `/programs?cat=${catSlug(squad)}`;
  if (!onHome()) window.dispatchEvent(new CustomEvent(CAT_EVENT, { detail: { cat: squad } }));
  else routeState.navigate?.(href);
}

const pad = (n) => String(n).padStart(2, "0");
const isLive = () => document.documentElement.dataset.world === "live";

/** Menu entries. `go`: where it travels in the live story ({ y: page px, scene: progress }). */
const ITEMS = [
  { id: "home", label: copy.home, href: "#top", jump: true },
  // Programs: the cards overlay (the rails view), not a place in the scroll.
  { id: "programs", label: copy.programs, href: CARDS_HASH, cards: true },
];


/**
 * Where the page goes: rotate about its bottom-left corner, scale, then offset (px) so its
 * top-right corner (the highest visible point once tilted) lands at cornerX of the width and
 * `sliver` of the height above the bottom edge. W, H: the held page's size.
 */
function tiltFor(W, H) {
  const T = W < 640 ? M.tilt.phone : M.tilt.desktop;
  const a = (T.rotation * Math.PI) / 180;
  const c = Math.cos(a);
  const s = Math.sin(a);
  const k = T.scale;
  // The top-right corner, relative to the bottom-left origin, after rotate + scale.
  const cx = k * (W * c + H * s);
  const cy = k * (W * s - H * c);
  return { rotation: T.rotation, scale: k, x: T.cornerX * W - cx, y: -M.sliver * H - cy };
}

/**
 * The scrollbar gutter (html scrollbar-gutter: stable keeps it while scroll is locked) shows the
 * html background: the menu panel colour while the menu is up, so no black strip at the edge.
 */
function gutter(on) {
  document.documentElement.style.backgroundColor = on ? "var(--astra-bone)" : "";
}

/** Which item is "where you are" right now. */
function currentItem() {
  if (overlayUi.open || !onHome()) return "programs";
  return "home";
}

/** Scroll to an item through the story (live) or to its section (static). */
function travelTo(item) {
  // From /programs: back to the story first, then the trip (the menu's ROUTE_EVENT listener).
  if (!onHome()) {
    routeState.after = item.id;
    routeState.navigate?.("/");
    return;
  }
  const live = isLive();
  const el = item.el();
  const goal = live ? item.go() : null;
  const y = goal ? goal.y : el ? el.getBoundingClientRect().top + window.scrollY : 0;
  // Leaving the hero for somewhere down the page: the hero -> index transition is done at once
  // (behind the menu), so the trip starts from the index and never replays the hero's old flight.
  if (y > 2) snapIndex();
  const lenis = getLenis();
  if (!lenis || !live) {
    window.scrollTo(0, y); // static page / reduced motion: instant
    return;
  }
  const toScene = goal ? goal.scene : scrollState.smooth;
  // Trip length from the story distance, plus the programs section when the trip crosses it.
  const crosses = (scrollState.smooth <= toProgress(HERO_END)) !== (toScene <= toProgress(HERO_END));
  const distanceVh = toVh(toScene) - toVh(scrollState.smooth);
  const duration = tripDuration(Math.abs(distanceVh) + (crosses ? 100 : 0));
  const easing = gsap.parseEase(ease.inOut);
  startTrip(toScene, duration, easing);
  lenis.scrollTo(y, { duration, easing, force: true });
}

/** Home: page and scene jump to the top; the stars form ASTRA 2027 again. */
function jumpHome() {
  snapHero(); // the hero sheet back in place (lib/heroExit.js), page at the top
  jumpTo(0, 0);
  storyStatus.replayHero = true;
}

/* ------------------------------------------------------------ the sheet */
const parts = () => ({
  wrapper: document.getElementById("page-wrapper"),
  scroller: document.querySelector(".page-scroller"),
  spacer: document.querySelector(".page-spacer"),
  dim: document.querySelector(".page-dim"),
});

/** Hold the page as one screen-sized sheet (same look, same scroll), ready to be transformed. */
function engage() {
  const html = document.documentElement;
  if (html.classList.contains("menu-engaged")) return;
  const { wrapper, scroller, spacer } = parts();
  if (!wrapper || !scroller || !spacer) return;
  const y = window.scrollY;
  spacer.style.height = `${wrapper.offsetHeight}px`; // the page keeps its height: the window does not scroll
  menuUi.frozen = true;
  html.classList.add("menu-engaged");
  scroller.scrollTop = y;
}

/** Undo engage in one frame: the page is a normal page again, its transform `none`. */
function release() {
  const html = document.documentElement;
  if (!html.classList.contains("menu-engaged")) return;
  const { wrapper, scroller, spacer, dim } = parts();
  gsap.set(wrapper, { clearProps: "transform,transformOrigin,willChange" });
  gsap.set(dim, { clearProps: "opacity" });
  html.classList.remove("menu-engaged");
  scroller.scrollTop = 0;
  spacer.style.height = "";
  menuUi.frozen = false;
}

/** After a jump or a page change while held: show the new place (and the new page's height) in the sheet too. */
function syncSheet() {
  const { wrapper, scroller, spacer } = parts();
  if (!scroller || !document.documentElement.classList.contains("menu-engaged")) return;
  if (wrapper && spacer) spacer.style.height = `${wrapper.offsetHeight}px`;
  scroller.scrollTop = window.scrollY;
}

/** Scroll lock: html overflow + Lenis (the cards view keeps the page locked under it). */
function lockScroll(on) {
  const lenis = getLenis();
  const keep = overlayUi.open;
  document.documentElement.style.overflow = on || (keep && !lenis) ? "hidden" : "";
  if (lenis) on || keep ? lenis.stop() : lenis.start();
}

/** The page behind: not clickable, not focusable (kept while the cards view is open). */
function setInert(on) {
  const main = shown("main");
  if (main) main.inert = on || overlayUi.open;
}

/** Jump for a menu choice (Home or a squad row). With the cards view open, after its history step. */
function jumpFor(choice) {
  const run = () => {
    if (choice.squad) goToCategory(choice.squad);
    else if (!onHome()) {
      // From /programs: the story from its start (the hero forms again).
      routeState.navigate?.("/");
      storyStatus.replayHero = true;
    } else jumpHome();
    syncSheet();
  };
  if (!overlayUi.open) return run();
  // Leaving the cards view goes back one history step, and the browser then restores THAT
  // entry's scroll position (after any jump made now). So jump once the step has landed.
  let ran = false;
  const once = () => {
    if (ran) return;
    ran = true;
    run();
  };
  window.addEventListener("popstate", () => requestAnimationFrame(once), { once: true });
  setCards(false);
  setTimeout(once, 400); // no history step (the cards view was opened by a link): jump anyway
}

export default function Menu() {
  const [open, setOpen] = useState(false);
  const [current, setCurrent] = useState("home");
  const button = useRef(null);
  const pill = useRef(null);
  const layer = useRef(null);
  const pending = useRef(null); // { item } or { squad id } chosen in the menu
  const ctl = useRef(null); // the controller (timelines + state), built once on mount

  // Arrived on home from /programs with a place to go (a menu item): travel once it has laid out.
  useEffect(() => {
    let timer = 0;
    const onRoute = (e) => {
      // RouteSync has just put the new page at its y: the held sheet must show that too, not the
      // old page's y (from /programs that landed home on its footer for a moment).
      syncSheet();
      if (e.detail?.page !== "home" || !routeState.after) return;
      const item = ITEMS.find((it) => it.id === routeState.after);
      routeState.after = null;
      if (item) timer = setTimeout(() => travelTo(item), 450);
    };
    window.addEventListener(ROUTE_EVENT, onRoute);
    return () => {
      window.removeEventListener(ROUTE_EVENT, onRoute);
      clearTimeout(timer);
    };
  }, []);

  // Button + pill tone follow the background (black page / white flash / white footer).
  useEffect(() => {
    let last = "";
    const tick = () => {
      // While the menu is up the pill sits on the off-white layer: dark ink.
      const tone = layer.current?.style.visibility === "visible" ? "light" : chromeTone();
      if (tone === last) return;
      last = tone;
      if (button.current) button.current.dataset.tone = tone;
      if (pill.current) pill.current.dataset.tone = tone;
    };
    gsap.ticker.add(tick);
    return () => gsap.ticker.remove(tick);
  }, []);

  // The controller: timelines built ONCE, replayed on every open / close.
  useEffect(() => {
    const el = layer.current;
    const btn = button.current;
    const { wrapper, dim } = parts();
    if (!el || !btn || !wrapper || !dim) return;
    const items = el.querySelectorAll(".menu-item-in");
    const brief = el.querySelectorAll(".menu-brief-in"); // the briefing panel: rises in after the items
    const tilt = { rotation: 0, scale: 1, x: 0, y: 0 };

    const c = {
      isOpen: false, // where the menu is (or is going)
      busy: false, // an animation is playing
      queued: null, // true / false: open / close once the current animation ends
      mode: "tilt",
      choice: null,
      raf: 0,
    };
    ctl.current = c;

    /**
     * Start a timeline two frames from now (after the layout the click caused), from t=0.
     * `prep` runs right before it starts (in the frame after the click work landed).
     */
    const playSoon = (tl, then, prep) => {
      cancelAnimationFrame(c.raf);
      c.raf = requestAnimationFrame(() => {
        c.raf = requestAnimationFrame(() => {
          c.raf = 0;
          prep?.();
          perfPlay();
          tl.invalidate().restart();
          then?.();
        });
      });
    };

    const settle = () => {
      c.busy = false;
      if (c.queued !== null && c.queued !== c.isOpen) {
        const want = c.queued;
        c.queued = null;
        run(want);
      } else c.queued = null;
    };

    const opened = () => {
      menuUi.paused = true; // the canvas holds its last frame while the page is away
      setInert(true);
      if (c.mode === "tilt") gsap.set([wrapper, ...items], { willChange: "auto" });
      perfEnd();
      settle();
    };

    const closed = () => {
      gsap.set(items, { willChange: "auto" });
      release();
      el.style.visibility = "hidden";
      gsap.set(el, { clearProps: "opacity" });
      gutter(false);
      setInert(false);
      menuUi.paused = false;
      const choice = c.choice;
      c.choice = null;
      const item = choice?.item;
      const jumped = !!(item?.jump || choice?.squad);
      if (item?.cards) {
        lockScroll(false);
        if (onHome()) setCards(true); // on /programs, "Programs" is where you already are
      } else {
        if (item && !jumped && overlayUi.open) setCards(false); // leaving the cards for a place in the story
        lockScroll(false);
        if (item && !jumped) travelTo(item);
      }
      perfEnd();
      settle();
    };

    const T = {
      openTilt: gsap
        .timeline({ paused: true, onComplete: opened })
        .to(wrapper, { rotation: () => tilt.rotation, x: () => tilt.x, y: () => tilt.y, scale: () => tilt.scale, duration: M.page, ease: ease.sheet }, 0)
        .to(dim, { opacity: M.dim, duration: M.page, ease: ease.sheet }, 0)
        .to(items, { yPercent: 0, duration: M.itemIn, ease: ease.expo, stagger: M.itemStagger }, M.itemsAt)
        .fromTo(brief, { opacity: 0, y: 14 }, { opacity: 1, y: 0, duration: M.itemIn, ease: ease.expo, stagger: M.itemStagger, clearProps: "transform" }, M.itemsAt + M.itemStagger * 2),
      closeTilt: gsap
        .timeline({ paused: true, onComplete: closed })
        .to(items, { yPercent: 110, duration: M.itemsOut, ease: ease.inOut, stagger: 0.02 }, 0)
        .to(brief, { opacity: 0, duration: M.itemsOut, ease: ease.out }, 0)
        .to(wrapper, { rotation: 0, x: 0, y: 0, scale: 1, duration: M.back, ease: ease.sheet }, M.backAt)
        .to(dim, { opacity: 0, duration: M.back, ease: ease.sheet }, M.backAt),
      openFade: gsap.timeline({ paused: true, onComplete: opened }).fromTo(el, { opacity: 0 }, { opacity: 1, duration: M.fade, ease: ease.out }),
      closeFade: gsap.timeline({ paused: true, onComplete: closed }).to(el, { opacity: 0, duration: M.fade, ease: ease.out }),
    };

    const startOpen = () => {
      perfBegin("open");
      // Static page (low tier, reduced motion, no WebGL): a plain fade, no tilt.
      c.mode = isLive() ? "tilt" : "fade";
      el.dataset.mode = c.mode;
      gutter(true);
      perfStep("lock", () => lockScroll(true));
      if (c.mode === "tilt") {
        // Prep frames: the items sit in their final place (hidden behind the held page), so their
        // big glyphs are drawn once before anything moves; they drop into their masks as it starts.
        gsap.set(items, { yPercent: 0, willChange: "transform" });
        gsap.set(el, { opacity: 1 });
        perfStep("engage", engage);
        // Measure the held page BEFORE playing (the timeline reads these through functions).
        Object.assign(tilt, tiltFor(wrapper.clientWidth, wrapper.clientHeight));
        gsap.set(wrapper, { transformOrigin: "0% 100%", willChange: "transform" });
      } else {
        gsap.set(items, { clearProps: "transform,opacity" });
      }
      el.style.visibility = "visible";
      playSoon(
        c.mode === "tilt" ? T.openTilt : T.openFade,
        () => (el.querySelector('.menu-item[aria-current="true"]') ?? el.querySelector(".menu-item"))?.focus({ preventScroll: true }),
        () => c.mode === "tilt" && gsap.set(items, { yPercent: 110 })
      );
    };

    const startClose = () => {
      perfBegin("close");
      const choice = pending.current;
      pending.current = null;
      c.choice = choice;
      btn.focus({ preventScroll: true }); // focus goes back to the button
      if (c.mode === "tilt") gsap.set([wrapper, ...items], { willChange: "transform" });
      // A jump happens now, while the page is still parked off screen: it swings back already there,
      // with the scene live again (it must show the new place, not the old frame).
      if (choice?.item?.jump || choice?.squad) {
        menuUi.paused = false;
        jumpFor(choice);
      }
      playSoon(c.mode === "tilt" ? T.closeTilt : T.closeFade);
    };

    /** Go to open (true) or closed (false). During an animation the request waits its turn. */
    const run = (want) => {
      if (c.busy) {
        c.queued = want;
        return;
      }
      if (want === c.isOpen) return;
      c.isOpen = want;
      c.busy = true;
      if (want) {
        setCurrent(currentItem());
        setOpen(true);
        startOpen();
      } else {
        setOpen(false);
        startClose();
      }
    };
    c.run = run;

    // A tap on the tilted page closes the menu.
    const onTap = () => run(false);
    dim.addEventListener("click", onTap);

    return () => {
      dim.removeEventListener("click", onTap);
      cancelAnimationFrame(c.raf);
      Object.values(T).forEach((tl) => tl.kill());
      ctl.current = null;
    };
  }, []);

  const request = useCallback((want) => {
    const c = ctl.current;
    if (!c) return;
    window.__menuClickAt = performance.now(); // ?perf=1: click -> animation start
    c.run(want ?? (c.busy && c.queued !== null ? !c.queued : !c.isOpen));
  }, []);

  // Escape closes; Tab stays inside (the button, the Register pill, everything focusable in the menu).
  useEffect(() => {
    if (!open) return;
    const onKey = (e) => {
      if (e.key === "Escape") {
        e.preventDefault();
        request(false);
        return;
      }
      if (e.key !== "Tab") return;
      const focusables = [
        button.current,
        pill.current?.querySelector(".reg-pill"),
        ...layer.current.querySelectorAll("a[href], button:not([disabled])"),
      ].filter(Boolean);
      const first = focusables[0];
      const last = focusables[focusables.length - 1];
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      } else if (!focusables.includes(document.activeElement)) {
        e.preventDefault();
        first.focus();
      }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open, request]);

  const choose = (e, item) => {
    e.preventDefault(); // we travel through the story instead of jumping to the anchor
    pending.current = { item };
    request(false);
  };

  return (
    <>
      <div ref={pill} className="nav-register" data-tone="dark">
        <RegisterPill variant="nav" />
      </div>
      <button
        ref={button}
        type="button"
        className="menu-button"
        data-tone="dark"
        aria-expanded={open}
        aria-controls="site-menu"
        aria-label={open ? copy.close : copy.open}
        onClick={() => request()}
      >
        <span className="menu-dot" aria-hidden="true" />
        <span className="menu-word" aria-hidden="true">
          {open ? menuCopy.closeLabel : menuCopy.label}
        </span>
        <span className="menu-icon" aria-hidden="true">
          <span className="menu-line" />
          <span className="menu-line" />
        </span>
      </button>
      <div ref={layer} id="site-menu" className="menu-overlay" role="dialog" aria-modal="true" aria-label={copy.title}>
        <div className="menu-inner">
          <nav className="menu-nav" aria-label={copy.title}>
            <ol className="menu-list">
              {ITEMS.map((item, k) => (
                <li key={item.id}>
                  <a
                    className="menu-item"
                    href={item.href}
                    aria-current={current === item.id ? "true" : undefined}
                    tabIndex={open ? 0 : -1}
                    onClick={(e) => choose(e, item)}
                  >
                    <span className="menu-mask">
                      <span className="menu-item-in">
                        <span className="menu-num" aria-hidden="true">
                          {pad(k + 1)}
                        </span>
                        <span className="menu-label">{item.label}</span>
                      </span>
                    </span>
                  </a>
                </li>
              ))}
            </ol>
          </nav>
          {/* The briefing: when, where, who to ask. Only facts from data/site.js (TBA while unconfirmed). */}
          <aside className="menu-brief" aria-label={menuCopy.briefing}>
            <p className="menu-kicker menu-brief-in">{menuCopy.briefing}</p>
            <dl className="menu-brief-facts menu-brief-in">
              <div>
                <dt>{menuCopy.when}</dt>
                <dd>{orTBA(site.facts.find((f) => f.label === "Date")?.value)}</dd>
              </div>
              <div>
                <dt>{menuCopy.where}</dt>
                <dd>{orTBA(site.facts.find((f) => f.label === "Venue")?.value)}</dd>
              </div>
            </dl>
            <a className="menu-brief-link menu-brief-in" href={site.location.mapsHref} target="_blank" rel="noopener noreferrer" tabIndex={open ? 0 : -1}>
              <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true">
                <path d="M12 2a7 7 0 0 0-7 7c0 5.2 7 13 7 13s7-7.8 7-13a7 7 0 0 0-7-7Zm0 9.5A2.5 2.5 0 1 1 12 6.5a2.5 2.5 0 0 1 0 5Z" fill="currentColor" />
              </svg>
              {menuCopy.maps}
              <span aria-hidden="true">↗</span>
            </a>
            <div className="menu-brief-in">
              <p className="menu-brief-h">{menuCopy.coordinators}</p>
              <ul className="menu-brief-people">
                {site.coordinators.map((name) => (
                  <li key={name}>{name}</li>
                ))}
              </ul>
            </div>
            <div className="menu-brief-in">
              <p className="menu-brief-h">{menuCopy.contact}</p>
              <ul className="menu-brief-people">
                {site.contacts.map((c) => (
                  <li key={c.label}>
                    <span className="menu-brief-k">{c.label}</span>{" "}
                    {c.href && c.value ? (
                      <a href={c.href} tabIndex={open ? 0 : -1}>
                        {c.value}
                      </a>
                    ) : (
                      orTBA(c.value)
                    )}
                  </li>
                ))}
              </ul>
            </div>
            {filled(site.socials).length > 0 && (
              <div className="menu-brief-in">
                <p className="menu-brief-h">{menuCopy.follow}</p>
                <ul className="menu-brief-people">
                  {filled(site.socials).map((x) => (
                    <li key={x.label}>
                      <a href={x.href} target="_blank" rel="noopener noreferrer" tabIndex={open ? 0 : -1}>
                        {x.label}
                      </a>
                    </li>
                  ))}
                </ul>
              </div>
            )}
            <a className="menu-brief-status menu-brief-in" href="/status" tabIndex={open ? 0 : -1}>
              <span>{menuCopy.status}</span>
              <span className="menu-brief-k">{menuCopy.statusHint}</span>
            </a>
          </aside>
        </div>
      </div>
    </>
  );
}
