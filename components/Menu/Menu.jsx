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
 * PANEL: off-white with black text and the one red. Opens as a circle growing
 * out of the button (clip-path), then the big items rise out of their masks
 * line by line, then the squad chips and the bottom row fade in. Close is the
 * reverse: items slide out, the circle shrinks back into the button.
 * The circle is one tweened radius, so reversing mid-way never jumps or flashes.
 *
 * - Items are real links (#top, #programs/rails, #finale-title), so they work
 *   without JavaScript. Home and the squad chips JUMP behind the (opaque)
 *   panel, then the circle shrinks to reveal the new place; Finale travels
 *   there through the story after closing; Programs opens the cards overlay.
 * - While open: Lenis stopped, page scroll locked (no layout shift: the html has
 *   scrollbar-gutter: stable), the page behind is `inert`, Tab stays inside,
 *   Escape or the button closes it, focus returns to the button.
 * - Reduced motion: a plain fade, instant trips.
 * Transform, opacity and clip-path only.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import gsap from "gsap";
import { menu as copy } from "@/data/story";
import { site, menuCopy, filled, registrationLive } from "@/data/site";
import { SQUADS, programsBySquad } from "@/data/programs";
import { ease, menuMotion as M, tripDuration, prefersReducedMotion } from "@/lib/motion";
import { scrollState, getLenis, startTrip } from "@/lib/scrollStore";
import { storyStatus } from "@/lib/storyStatus";
import { toVh, toProgress, partAt, scrollAtStory, HERO_END } from "@/lib/journey";
import { finale as FIN } from "@/lib/motion";
import { overlayUi, setCards, CARDS_HASH, indexState } from "@/lib/missionIndex";
import { chromeTone, jumpTo, endIntro, footerUi } from "@/lib/siteUi";
import RegisterPill from "@/components/Nav/RegisterPill";

const pad = (n) => String(n).padStart(2, "0");
const isLive = () => document.documentElement.dataset.world === "live";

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
 * html background: off-white while the panel fully covers the screen, so no black strip at the edge.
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
  if (!lenis || prefersReducedMotion()) {
    window.scrollTo(0, y); // reduced motion: instant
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

/** Home: page and scene jump to the top behind the panel; the stars form ASTRA 2027 again. */
function jumpHome() {
  jumpTo(0, 0);
  storyStatus.replayHero = true;
}

/** A squad chip: behind the panel, jump to that squad's first row in the mission index. */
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

export default function Menu() {
  const [open, setOpen] = useState(false);
  const [current, setCurrent] = useState("home");
  const button = useRef(null);
  const pill = useRef(null);
  const overlay = useRef(null);
  const anim = useRef(null);
  const circ = useRef({ r: 0 }); // the circle's radius (px), tweened both ways
  const pending = useRef(null); // { item } or { squad id } chosen in the panel

  // Button + pill tone follow the background (black page / white flash / white footer).
  useEffect(() => {
    let last = "";
    const tick = () => {
      const tone = chromeTone();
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

  // Open / close animation.
  useEffect(() => {
    const el = overlay.current;
    const btn = button.current;
    if (!el || !btn) return;
    const items = el.querySelectorAll(".menu-item-in");
    const details = el.querySelectorAll(".menu-detail");
    const reduced = prefersReducedMotion();
    // Circle geometry from the button's CURRENT position (the screen may have resized).
    const r = btn.getBoundingClientRect();
    const cx = r.left + r.width / 2;
    const cy = r.top + r.height / 2;
    const R = Math.hypot(Math.max(cx, window.innerWidth - cx), Math.max(cy, window.innerHeight - cy)) + 2;
    const c = circ.current;
    const draw = () => (el.style.clipPath = `circle(${c.r.toFixed(1)}px at ${cx}px ${cy}px)`);
    const wasHidden = el.style.visibility !== "visible";
    anim.current?.kill();

    if (open) {
      lock(true);
      el.style.visibility = "visible";
      const tl = gsap.timeline();
      if (reduced) {
        el.style.clipPath = "none";
        gutter(true);
        gsap.set([...items, ...details], { clearProps: "transform,opacity" });
        tl.fromTo(el, { opacity: wasHidden ? 0 : gsap.getProperty(el, "opacity") }, { opacity: 1, duration: M.fade, ease: ease.out });
      } else {
        gsap.set(el, { opacity: 1 });
        if (wasHidden) {
          c.r = 0;
          gsap.set(items, { yPercent: 110 });
          gsap.set(details, { opacity: 0, y: 12 });
        } else if (!el.style.clipPath || el.style.clipPath === "none") c.r = R;
        draw();
        const left = 1 - c.r / R; // re-opening mid-close: only the rest of the way
        tl.to(c, { r: R, duration: Math.max(0.15, M.open * left), ease: ease.out, onUpdate: draw });
        // Fully open: drop the circle, so a screen that grows later (phone address bar) never shows the page.
        tl.call(() => {
          el.style.clipPath = "none";
          gutter(true);
        });
        tl.to(items, { yPercent: 0, duration: M.itemIn, ease: ease.expo, stagger: M.itemStagger, overwrite: true }, M.itemsAt * left);
        tl.to(details, { opacity: 1, y: 0, duration: M.detailsIn, ease: ease.out, stagger: 0.05, overwrite: true }, M.detailsAt * left);
      }
      // Focus the current item (or the first) once the panel is on screen.
      tl.call(() => (el.querySelector('.menu-item[aria-current="true"]') ?? el.querySelector(".menu-item"))?.focus({ preventScroll: true }), [], 0.05);
      anim.current = tl;
      return;
    }
    if (wasHidden) return;
    gutter(false);

    const choice = pending.current;
    pending.current = null;
    const item = choice?.item;
    const jump = !!(item?.jump || choice?.squad);
    const doJump = () => {
      if (overlayUi.open) setCards(false);
      lock(false);
      if (choice.squad) jumpToSquad(choice.squad);
      else jumpHome();
    };
    const tl = gsap.timeline({
      onComplete: () => {
        el.style.visibility = "hidden";
        el.style.clipPath = "";
        c.r = 0;
        if (jump) return; // already done behind the panel
        if (item?.cards) {
          lock(false);
          setCards(true);
          return;
        }
        if (item && overlayUi.open) setCards(false); // leaving the cards for a place in the story
        lock(false);
        if (item) travelTo(item);
      },
    });
    if (reduced) {
      if (jump) tl.call(doJump);
      tl.to(el, { opacity: 0, duration: M.fade, ease: ease.out });
    } else {
      if (!el.style.clipPath || el.style.clipPath === "none") c.r = R;
      draw();
      tl.to(items, { yPercent: -110, duration: M.itemsOut, ease: ease.inOut, stagger: 0.02, overwrite: true }, 0);
      tl.to(details, { opacity: 0, duration: M.itemsOut, ease: ease.out, overwrite: true }, 0);
      // A jump happens while the panel still covers the whole screen.
      if (jump) tl.call(doJump, [], M.itemsOut);
      tl.to(c, { r: 0, duration: M.close * (c.r / R), ease: ease.inOut, onUpdate: draw }, jump ? M.itemsOut + 0.06 : M.closeAt);
    }
    btn.focus({ preventScroll: true }); // focus goes back to the button
    anim.current = tl;
  }, [open, lock]);

  // Escape closes; Tab stays inside (the button + everything focusable in the panel).
  useEffect(() => {
    if (!open) return;
    const onKey = (e) => {
      if (e.key === "Escape") {
        e.preventDefault();
        setOpen(false);
        return;
      }
      if (e.key !== "Tab") return;
      const focusables = [button.current, ...overlay.current.querySelectorAll("a[href], button:not([disabled])")];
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
      <div ref={overlay} id="site-menu" className="menu-overlay" role="dialog" aria-modal="true" aria-label={copy.title}>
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
