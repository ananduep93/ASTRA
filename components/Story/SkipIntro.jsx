"use client";

/**
 * "Skip intro": a small round sign (skip-forward icon, 44px tap target) at the bottom centre of the opening. It fades in
 * about 1s after load and stays while the visitor is still in the hero (before
 * the star-iris). Keyboard: a real <button> (Tab, Enter / Space).
 * Pressed DURING the emblem intro (lib/intro.js introActive, plan V2 phase A): a short
 * black veil, the settled hero behind it (ASTRA 2027 formed, line and HUD mark shown,
 * scrolling unlocked), then the veil lifts. Pressed during the logo arrival that follows (the
 * page is still locked, plan V2 phase B): no veil, the arrival plays out quickly
 * (transmission.quickFinish) and scrolling unlocks when the comet lands. Pressed after that: as before, the page
 * and the scene jump to the start of the mission index behind the veil.
 * Live story only (the static page has no intro). Opacity only.
 */
import { useEffect, useRef } from "react";
import gsap from "gsap";
import { skipCopy } from "@/data/site";
import { ease, skipIntro as S, hero, prefersReducedMotion } from "@/lib/motion";
import { scrollState } from "@/lib/scrollStore";
import { toVh, heroProgress } from "@/lib/journey";
import { jumpTo, endIntro, indexStart } from "@/lib/siteUi";
import { overlayUi } from "@/lib/missionIndex";
import { introActive } from "@/lib/intro";
import { scrollLocked } from "@/lib/scrollLock";
import { shown } from "@/lib/route";

export default function SkipIntro() {
  const btn = useRef(null);
  const veil = useRef(null);
  const busy = useRef(false);

  useEffect(() => {
    const el = btn.current;
    const start = performance.now();
    let shown = false;
    let tw = null;
    const tick = () => {
      const live = document.documentElement.dataset.world === "live";
      const intro = introActive(); // the emblem intro (also before the canvas exists: the poster)
      const p = heroProgress(toVh(scrollState.smooth));
      // Hidden while the menu is up AND while it closes (the page is still swinging back).
      const menuOpen = document.querySelector(".menu-overlay")?.style.visibility === "visible";
      const want =
        live && !busy.current && !overlayUi.open && !menuOpen &&
        (performance.now() - start) / 1000 >= S.showAfter &&
        (intro || (live && p < hero.timeline.invert[0] * 0.9)); // gone before the star-iris
      if (want === shown) return;
      shown = want;
      tw?.kill();
      if (want) el.hidden = false;
      tw = gsap.to(el, {
        opacity: want ? 1 : 0,
        duration: want ? S.fadeIn : S.veilIn,
        ease: ease.out,
        onComplete: () => {
          if (!want) el.hidden = true; // out of the tab order when gone
        },
      });
    };
    gsap.ticker.add(tick);
    return () => {
      gsap.ticker.remove(tick);
      tw?.kill();
    };
  }, []);

  const skip = () => {
    if (busy.current) return;
    busy.current = true;
    const v = veil.current;
    const toHero = introActive(); // during the intro: skip to the settled hero, not the index
    if (!toHero && scrollLocked()) {
      // The logo arrival is playing (the intro lock is still on): let it land quickly, stay on the hero.
      endIntro({ finish: true });
      busy.current = false;
      return;
    }
    const go = () => {
      if (toHero) {
        endIntro(); // lib/intro.js ends the emblem intro on this event; the line and the HUD mark show
        document.getElementById("top")?.focus({ preventScroll: true }); // the button is gone: focus the hero
        return;
      }
      const { y, scene } = indexStart();
      endIntro();
      jumpTo(y, scene);
      // Focus moves to the mission index heading (the button is gone).
      shown("#mindex-title")?.focus({ preventScroll: true });
    };
    if (prefersReducedMotion()) {
      go();
      busy.current = false;
      return;
    }
    gsap
      .timeline({ onComplete: () => (busy.current = false) })
      .set(v, { visibility: "visible" })
      .fromTo(v, { opacity: 0 }, { opacity: 1, duration: S.veilIn, ease: ease.out })
      .call(go)
      // Two frames for the scene to land at the index before lifting the veil.
      .to(v, { opacity: 0, duration: S.veilOut, ease: ease.out }, "+=0.05")
      .set(v, { visibility: "hidden" });
  };

  return (
    <>
      {/* A small round sign (skip forward); the name is for screen readers, the title a hover tooltip. */}
      <button ref={btn} type="button" className="skip-intro" hidden aria-label={skipCopy.sr} title={skipCopy.label} onClick={skip}>
        <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true" focusable="false">
          <path d="M3 3.5 8.5 8 3 12.5Z M8 3.5 13.5 8 8 12.5Z" fill="currentColor" />
          <path d="M14 3.5v9" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
        </svg>
      </button>
      <div ref={veil} className="skip-veil" aria-hidden="true" />
    </>
  );
}
