"use client";

/**
 * "Skip intro": a quiet button at the bottom centre of the opening. It fades in
 * about 1s after load and stays while the visitor is still in the hero (before
 * the star-iris). Pressed: a short black veil, the page and the scene jump to
 * the start of the mission index behind it, the opening ends (HUD mark shown),
 * then the veil lifts. Keyboard: a real <button> (Tab, Enter / Space).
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
      const p = heroProgress(toVh(scrollState.smooth));
      // Hidden while the menu is up AND while it closes (the page is still swinging back).
      const menuOpen = document.querySelector(".menu-overlay")?.style.visibility === "visible";
      const want =
        live && !busy.current && !overlayUi.open && !menuOpen &&
        (performance.now() - start) / 1000 >= S.showAfter &&
        p < hero.timeline.invert[0] * 0.9; // gone before the star-iris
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
    const go = () => {
      const { y, scene } = indexStart();
      endIntro();
      jumpTo(y, scene);
      // Focus moves to the mission index heading (the button is gone).
      document.getElementById("mindex-title")?.focus({ preventScroll: true });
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
      <button ref={btn} type="button" className="skip-intro" hidden aria-label={skipCopy.sr} onClick={skip}>
        {skipCopy.label}
      </button>
      <div ref={veil} className="skip-veil" aria-hidden="true" />
    </>
  );
}
