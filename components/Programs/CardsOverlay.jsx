"use client";

/**
 * CARDS OVERLAY: the old rails view (components/Programs/Programs.jsx: squad
 * rows, poster cards, the detail) as a full-screen layer over the page.
 * Opened from Menu > Programs or "Browse as cards" at the end of the mission index.
 *
 *  - Its own hash: #programs/rails (also on reload); browser Back, the Back button
 *    or Escape closes it. A card still opens the detail on top (#programs/<id>);
 *    closing the detail returns here.
 *  - While open: Lenis stopped (the page cannot move), the page behind is inert,
 *    Tab stays inside. It scrolls on its own (native, data-lenis-prevent).
 *  - Opens with a clip-path wipe up from the bottom (shared eases and durations);
 *    reduced motion: a fade.
 *  - Mounted on the first open only (the 15 printed cards cost nothing before that).
 */
import { useCallback, useEffect, useRef, useState } from "react";
import gsap from "gsap";
import { cardsCopy as COPY } from "@/data/story";
import { ease, duration, prefersReducedMotion } from "@/lib/motion";
import { getLenis } from "@/lib/scrollStore";
import { endIntro } from "@/lib/siteUi";
import { detailUi } from "@/lib/detail";
import { overlayUi, CARDS_EVENT, CARDS_HASH } from "@/lib/missionIndex";
import { programs } from "@/data/programs";
import Programs from "./Programs";
import { shown } from "@/lib/route";

const IDS = programs.map((p) => p.id);
const programHash = () => {
  const m = window.location.hash.match(/^#programs\/([\w-]+)$/);
  return !!m && IDS.includes(m[1]);
};

/** Page behind: inert + Lenis stopped (native scroll locked when there is no Lenis). */
function lockPage(on) {
  const main = shown("main");
  if (main) {
    main.inert = on;
    if (on) main.setAttribute("aria-hidden", "true");
    else main.removeAttribute("aria-hidden");
  }
  const lenis = getLenis();
  if (lenis) on ? lenis.stop() : lenis.start();
  else document.documentElement.style.overflow = on ? "hidden" : "";
}

export default function CardsOverlay() {
  const [mounted, setMounted] = useState(false);
  const root = useRef(null);
  const anim = useRef(null);
  const pushed = useRef(false);
  const opener = useRef(null);

  const show = useCallback(() => {
    if (overlayUi.open) return;
    opener.current = document.activeElement;
    overlayUi.open = true;
    endIntro(); // the cards cover the hero: an intro still waiting at its Enter gate ends now
    lockPage(true);
    setMounted(true);
    // The element exists after this commit (first open) or already (later opens).
    let tries = 0;
    const start = () => {
      const el = root.current;
      if (!overlayUi.open) return;
      if (!el) {
        if (tries++ < 10) requestAnimationFrame(start);
        return;
      }
      el.hidden = false;
      el.scrollTop = 0;
      anim.current?.kill();
      const tl = gsap.timeline();
      if (prefersReducedMotion()) tl.fromTo(el, { opacity: 0, clipPath: "none" }, { opacity: 1, duration: duration.base, ease: ease.out });
      else
        tl.fromTo(
          el,
          { opacity: 1, clipPath: "inset(100% 0% 0% 0%)" },
          { clipPath: "inset(0% 0% 0% 0%)", duration: duration.base, ease: ease.inOut }
        ).set(el, { clipPath: "none" });
      tl.call(() => el.querySelector(".cards-back")?.focus({ preventScroll: true }), null, 0.05);
      anim.current = tl;
    };
    requestAnimationFrame(start);
  }, []);

  const hide = useCallback(() => {
    if (!overlayUi.open) return;
    overlayUi.open = false;
    lockPage(false);
    const el = root.current;
    if (!el) return;
    anim.current?.kill();
    const done = () => {
      el.hidden = true;
      el.removeAttribute("style");
    };
    anim.current = prefersReducedMotion()
      ? gsap.to(el, { opacity: 0, duration: duration.fast, ease: ease.out, onComplete: done })
      : gsap.fromTo(
          el,
          { clipPath: "inset(0% 0% 0% 0%)" },
          { clipPath: "inset(100% 0% 0% 0%)", duration: duration.fast * 1.4, ease: ease.inOut, onComplete: done }
        );
    const back = opener.current;
    opener.current = null;
    if (back && document.contains(back) && !back.closest(".cards-overlay")) back.focus({ preventScroll: true });
  }, []);

  /** Close from the UI: Back if we added the history entry (popstate closes), else close here. */
  const requestClose = useCallback(() => {
    if (!overlayUi.open) return;
    if (pushed.current) {
      pushed.current = false;
      history.back();
    } else {
      history.replaceState(null, "", window.location.pathname + window.location.search);
      hide();
    }
  }, [hide]);

  useEffect(() => {
    const onEvent = (e) => {
      if (e.detail.open) {
        if (overlayUi.open) return;
        if (window.location.hash !== CARDS_HASH) {
          history.pushState(null, "", CARDS_HASH);
          pushed.current = true;
        }
        show();
      } else requestClose();
    };
    const onPop = () => {
      const h = window.location.hash;
      if (h === CARDS_HASH && !overlayUi.open) {
        pushed.current = false;
        show();
      } else if (h !== CARDS_HASH && overlayUi.open && !programHash()) {
        pushed.current = false;
        hide();
      }
    };
    window.addEventListener(CARDS_EVENT, onEvent);
    window.addEventListener("popstate", onPop);
    // Reload / shared link straight to the cards.
    const timer = window.location.hash === CARDS_HASH ? setTimeout(show, 300) : 0;
    return () => {
      clearTimeout(timer);
      window.removeEventListener(CARDS_EVENT, onEvent);
      window.removeEventListener("popstate", onPop);
    };
  }, [show, hide, requestClose]);

  // Escape closes (unless a detail is on top: it closes first); Tab stays inside.
  useEffect(() => {
    if (!mounted) return;
    const onKey = (e) => {
      if (!overlayUi.open || detailUi.open) return;
      if (document.querySelector(".menu-button[aria-expanded='true']")) return; // the menu is on top
      if (e.key === "Escape") {
        e.preventDefault();
        requestClose();
      } else if (e.key === "Tab") {
        const f = [...root.current.querySelectorAll("button:not([disabled]), a[href]")].filter((n) => n.offsetParent);
        if (!f.length) return;
        const first = f[0];
        const last = f[f.length - 1];
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        } else if (!root.current.contains(document.activeElement)) {
          e.preventDefault();
          first.focus();
        }
      }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [mounted, requestClose]);

  if (!mounted) return null;
  return (
    <div
      ref={root}
      className="cards-overlay"
      role="dialog"
      aria-modal="true"
      aria-label={COPY.label}
      data-lenis-prevent=""
      hidden
    >
      <div className="cards-bar">
        <button type="button" className="cards-back" aria-label={COPY.close} onClick={requestClose}>
          <span aria-hidden="true">←</span> {COPY.back}
        </button>
      </div>
      <Programs />
    </div>
  );
}
