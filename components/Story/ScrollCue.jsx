"use client";

/**
 * The scroll cue (plan V2 phase B): once the intro scroll lock lifts (components/Story/IntroPoster.jsx
 * writes introStatus.lock), a quiet word "Scroll" over a thin line with a light running down it
 * appears above the Skip button. The first scroll fades it out for good (once per page load).
 * Never shown when the page loaded scrolled down (no lock then). No bounce: opacity in/out, and the
 * light inside the line is a transform loop (none with reduced motion, lib CSS).
 * Decorative (aria-hidden): the page is a normal scrollable document for assistive tech.
 */
import { useEffect, useRef } from "react";
import gsap from "gsap";
import { scrollCueCopy } from "@/data/site";
import { scrollCue as C, ease } from "@/lib/motion";
import { introStatus } from "@/lib/intro";
import { overlayUi } from "@/lib/missionIndex";

export default function ScrollCue() {
  const root = useRef(null);

  useEffect(() => {
    const el = root.current;
    let shown = false;
    let covered = false;
    const stop = () => gsap.ticker.remove(tick);
    function tick() {
      // The cards view is on top: the cue belongs to the home page, so it hides under it.
      if (covered !== overlayUi.open) {
        covered = overlayUi.open;
        el.style.visibility = covered ? "hidden" : "";
      }
      if (!shown) {
        if (!introStatus.lock) return; // still locked (or this load never locked)
        if (window.scrollY > C.goneAfter) return stop(); // already moving: no cue needed
        shown = true;
        el.hidden = false;
        gsap.to(el, { opacity: 1, duration: C.fadeIn, delay: C.delay, ease: ease.out });
        return;
      }
      if (window.scrollY > C.goneAfter) {
        stop();
        gsap.killTweensOf(el);
        gsap.to(el, { opacity: 0, duration: C.fadeOut, ease: ease.out, onComplete: () => (el.hidden = true) });
      }
    }
    gsap.ticker.add(tick);
    return () => {
      stop();
      gsap.killTweensOf(el);
    };
  }, []);

  return (
    <div ref={root} className="scroll-cue" aria-hidden="true" hidden style={{ "--cue-travel": `${C.travel}s` }}>
      <span className="scroll-cue-label">{scrollCueCopy.label}</span>
      <span className="scroll-cue-line">
        <i />
      </span>
    </div>
  );
}
