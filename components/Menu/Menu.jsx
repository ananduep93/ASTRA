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
 * and left like a sheet lifted away, dimming; a black ASTRA card tilts in and
 * settles upright; the items rise out of their masks line by line; the chips and
 * small text fade in. Closing: items drop out, the card tilts away, the page
 * swings back. Every tween goes to its target from wherever things are, so a
 * close in the middle of an open (or the reverse) never jumps.
 *
 * HOLDING THE PAGE (engage / release): a transformed parent turns every
 * `position: fixed` child into one positioned against that parent. So before the
 * tilt the wrapper becomes a screen-sized fixed box and its inner .page-scroller
 * is scrolled to the current position (sticky parts still stick inside it), with
 * .page-spacer keeping the page height, so the window never scrolls and nothing
 * moves. Afterwards all of it is undone in one frame and the transform is `none`.
 * While held: the canvas does not render, rect-reading tickers stand still
 * (lib/siteUi.js menuUi), Lenis is stopped, the page is `inert`.
 *
 * - Items are real links (#top, #programs/rails, #finale-title), so they work
 *   without JavaScript. Home and the squad chips JUMP while the page is still
 *   mostly off screen, so it swings back already there; Finale travels through
 *   the story after the close; Programs opens the cards view after the close.
 * - Tab stays inside (button, Register pill, menu), Escape / the button / a tap
 *   on the tilted page close it, focus returns to the button.
 * - Static page (low tier, reduced motion): a plain fade of the menu over the page.
 * Transform and opacity only.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import Image from "next/image";
import gsap from "gsap";
import { menu as copy } from "@/data/story";
import { site, menuCopy, filled, registrationLive } from "@/data/site";
import { SQUADS, programsBySquad } from "@/data/programs";
import { brand } from "@/lib/theme";
import { ease, menuMotion as M, tripDuration } from "@/lib/motion";
import { scrollState, getLenis, startTrip } from "@/lib/scrollStore";
import { storyStatus } from "@/lib/storyStatus";
import { toVh, toProgress, partAt, scrollAtStory, HERO_END } from "@/lib/journey";
import { finale as FIN } from "@/lib/motion";
import { overlayUi, setCards, CARDS_HASH, indexState } from "@/lib/missionIndex";
import { chromeTone, jumpTo, endIntro, footerUi, menuUi } from "@/lib/siteUi";
import RegisterPill from "@/components/Nav/RegisterPill";

const pad = (n) => String(n).padStart(2, "0");
const isLive = () => document.documentElement.dataset.world === "live";
const isPhone = () => window.matchMedia("(max-width: 639px)").matches;

/** Menu entries. `go`: where it travels in the live story ({ y: page px, scene: progress }). */
const FINALE_AT = HERO_END + 0.9 * FIN.vh; // the logo formed, the call to action up
const ITEMS = [
  { id: "home", label: copy.home, href: "#top", jump: true },
  // Programs: the cards overlay (the rails view), not a place in the scroll.
  { id: "programs", label: copy.programs, href: CARDS_HASH, cards: true },
  {
    id: "finale",
    label: copy.finale,
    href: "#finale-title",
    go: () => ({ y: scrollAtStory(FINALE_AT), scene: toProgress(FINALE_AT) }),
    el: () => document.querySelector(".finale"),
  },
];

/** The five squad chips: each jumps to its squad's first program in the mission index. */
const CHIPS = SQUADS.map((squad) => ({ squad, first: programsBySquad(squad)[0]?.id }));
const SOCIALS = filled(site.socials);

/**
 * The scrollbar gutter (html scrollbar-gutter: stable keeps it while scroll is locked) shows the
 * html background: off-white while the menu is up, so no black strip at the edge.
 */
function gutter(on) {
  document.documentElement.style.backgroundColor = on ? "var(--astra-white)" : "";
}

/** Which item is "where you are" right now. */
function currentItem() {
  if (overlayUi.open) return "programs";
  if (footerUi.top < window.innerHeight) return "finale";
  return partAt(toVh(scrollState.smooth)) === "finale" ? "finale" : "home";
}

/** Scroll to an item through the story (live) or to its section (static). */
function travelTo(item) {
  const live = isLive();
  const el = item.el();
  const goal = live ? item.go() : null;
  const y = goal ? goal.y : el ? el.getBoundingClientRect().top + window.scrollY : 0;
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
  jumpTo(0, 0);
  storyStatus.replayHero = true;
}

/** A squad chip: jump to that squad's first row in the mission index. */
function jumpToSquad(id) {
  const y = indexState.scrollFor?.(id);
  if (y == null || !isLive()) {
    // Static page: the row is a plain list item.
    const row = document.querySelector(`.index-row[data-id="${id}"]`);
    if (row) window.scrollTo(0, row.getBoundingClientRect().top + window.scrollY - window.innerHeight * 0.3);
    return;
  }
  endIntro(); // the opening never plays on behind the index
  jumpTo(y, toProgress(HERO_END));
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

/** After a jump while held: show the new place in the sheet too. */
function syncSheet() {
  const { scroller } = parts();
  if (scroller && document.documentElement.classList.contains("menu-engaged")) scroller.scrollTop = window.scrollY;
}

export default function Menu() {
  const [open, setOpen] = useState(false);
  const [current, setCurrent] = useState("home");
  const button = useRef(null);
  const pill = useRef(null);
  const layer = useRef(null);
  const anim = useRef(null);
  const pending = useRef(null); // { item } or { squad id } chosen in the menu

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

  const lock = useCallback((on) => {
    const html = document.documentElement;
    const main = document.querySelector("main");
    const lenis = getLenis();
    const keep = overlayUi.open; // the cards overlay keeps the page locked under it
    if (main) main.inert = on || keep; // page behind: not clickable, not focusable
    html.style.overflow = on || (keep && !lenis) ? "hidden" : "";
    if (lenis) on || keep ? lenis.stop() : lenis.start();
  }, []);

  // A tap on the tilted page closes the menu.
  useEffect(() => {
    const { dim } = parts();
    if (!dim) return;
    const onTap = () => setOpen(false);
    dim.addEventListener("click", onTap);
    return () => dim.removeEventListener("click", onTap);
  }, []);

  // Open / close.
  useEffect(() => {
    const el = layer.current;
    const btn = button.current;
    if (!el || !btn) return;
    const items = el.querySelectorAll(".menu-item-in");
    const details = el.querySelectorAll(".menu-detail");
    const card = el.querySelector(".menu-card");
    const { wrapper, dim } = parts();
    // Static page (low tier, reduced motion, no WebGL): a plain fade, no tilt.
    const fade = !isLive() || !wrapper;
    const wasHidden = el.style.visibility !== "visible";
    anim.current?.kill();

    if (open) {
      lock(true);
      gutter(true);
      menuUi.paused = true; // the canvas holds its last frame while the page is away
      el.dataset.mode = fade ? "fade" : "tilt";
      el.style.visibility = "visible";
      const tl = gsap.timeline();
      if (fade) {
        gsap.set([...items, ...details, card], { clearProps: "transform,opacity" });
        tl.fromTo(el, { opacity: wasHidden ? 0 : gsap.getProperty(el, "opacity") }, { opacity: 1, duration: M.fade, ease: ease.out });
      } else {
        gsap.set(el, { opacity: 1 });
        if (wasHidden) {
          gsap.set(items, { yPercent: 110 });
          gsap.set(details, { opacity: 0, y: 12 });
          gsap.set(card, { ...M.cardFrom, opacity: 0 });
        }
        engage();
        const T = isPhone() ? M.tilt.phone : M.tilt.desktop;
        gsap.set(wrapper, { transformOrigin: "0% 100%", willChange: "transform" });
        tl.to(wrapper, { ...T, duration: M.page, ease: ease.sheet }, 0);
        tl.to(dim, { opacity: M.dim, duration: M.page, ease: ease.sheet }, 0);
        tl.to(card, { rotation: 0, xPercent: 0, yPercent: 0, opacity: 1, duration: M.cardIn, ease: ease.expo, overwrite: true }, M.cardAt);
        tl.to(items, { yPercent: 0, duration: M.itemIn, ease: ease.expo, stagger: M.itemStagger, overwrite: true }, M.itemsAt);
        tl.to(details, { opacity: 1, y: 0, duration: M.detailsIn, ease: ease.out, stagger: 0.05, overwrite: true }, M.detailsAt);
        tl.set(wrapper, { willChange: "auto" });
      }
      // Focus the current item (or the first) once the menu is on screen.
      tl.call(() => (el.querySelector('.menu-item[aria-current="true"]') ?? el.querySelector(".menu-item"))?.focus({ preventScroll: true }), [], 0.05);
      anim.current = tl;
      return;
    }
    if (wasHidden) return;

    const choice = pending.current;
    pending.current = null;
    const item = choice?.item;
    const jump = !!(item?.jump || choice?.squad);
    const doJump = () => {
      const run = () => {
        if (choice.squad) jumpToSquad(choice.squad);
        else jumpHome();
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
    };
    const tl = gsap.timeline({
      onComplete: () => {
        release();
        el.style.visibility = "hidden";
        gsap.set(el, { clearProps: "opacity" });
        gutter(false);
        menuUi.paused = false;
        if (item?.cards) {
          lock(false);
          setCards(true);
          return;
        }
        if (item && !jump && overlayUi.open) setCards(false); // leaving the cards for a place in the story
        lock(false);
        if (item && !jump) travelTo(item);
      },
    });
    if (fade) {
      if (jump) tl.call(doJump);
      tl.call(() => (menuUi.paused = false));
      tl.to(el, { opacity: 0, duration: M.fade, ease: ease.out });
    } else {
      // A jump happens while the page is still mostly off screen: it swings back already there.
      if (jump) tl.call(doJump, [], 0);
      gsap.set(wrapper, { willChange: "transform" });
      tl.to(items, { yPercent: 110, duration: M.itemsOut, ease: ease.inOut, stagger: 0.02, overwrite: true }, 0);
      tl.to(details, { opacity: 0, duration: M.itemsOut, ease: ease.out, overwrite: true }, 0);
      tl.to(card, { ...M.cardTo, opacity: 0, duration: M.cardOut, ease: ease.inOut, overwrite: true }, 0.05);
      tl.call(() => (menuUi.paused = false), [], M.backAt); // the scene is live again as it swings back
      tl.to(wrapper, { rotation: 0, xPercent: 0, yPercent: 0, scale: 1, duration: M.back, ease: ease.sheet }, M.backAt);
      tl.to(dim, { opacity: 0, duration: M.back, ease: ease.sheet }, M.backAt);
    }
    btn.focus({ preventScroll: true }); // focus goes back to the button
    anim.current = tl;
  }, [open, lock]);

  // Escape closes; Tab stays inside (the button, the Register pill, everything focusable in the menu).
  useEffect(() => {
    if (!open) return;
    const onKey = (e) => {
      if (e.key === "Escape") {
        e.preventDefault();
        setOpen(false);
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
  }, [open]);

  const toggle = () => {
    if (!open) setCurrent(currentItem());
    setOpen((v) => !v);
  };

  const choose = (e, item) => {
    e.preventDefault(); // we travel through the story instead of jumping to the anchor
    pending.current = { item };
    setOpen(false);
  };

  const chooseSquad = (id) => {
    pending.current = { squad: id };
    setOpen(false);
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
        onClick={toggle}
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
        {/* The card that tilts in and settles: the ASTRA star on black. */}
        <div className="menu-card" aria-hidden="true">
          <Image className="menu-card-mark" src={brand.mark} width={brand.markSize[0]} height={brand.markSize[1]} alt="" unoptimized />
        </div>
        <div className="menu-inner">
          <nav aria-label={copy.title}>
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

          <div className="menu-squads menu-detail">
            <p className="menu-kicker">{menuCopy.squads}</p>
            <ul className="menu-chips">
              {CHIPS.map(({ squad, first }) => (
                <li key={squad}>
                  <button
                    type="button"
                    className="menu-chip"
                    style={{ "--chip": `var(--squad-${squad})` }}
                    aria-label={menuCopy.squadJump(squad)}
                    tabIndex={open ? 0 : -1}
                    onClick={() => chooseSquad(first)}
                  >
                    <span className="menu-chip-dot" aria-hidden="true" />
                    {squad}
                  </button>
                </li>
              ))}
            </ul>
          </div>

          <div className="menu-foot menu-detail">
            <p>{site.college}</p>
            {!registrationLive() && (
              <p className="menu-status">
                <span className="menu-status-dot" aria-hidden="true" />
                {site.status}
              </p>
            )}
            {SOCIALS.length > 0 && (
              <ul className="menu-socials">
                {SOCIALS.map((s) => (
                  <li key={s.label}>
                    <a href={s.href} target="_blank" rel="noopener noreferrer" tabIndex={open ? 0 : -1}>
                      {s.label}
                    </a>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      </div>
    </>
  );
}
