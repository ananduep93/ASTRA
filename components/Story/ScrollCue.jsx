"use client";

/**
 * The scroll cue: a quiet word "Scroll" over a thin line with a light running down it, above the
 * browse link. It shows whenever the hero (ASTRA 2027) is on screen at rest: after the intro's
 * scroll lock lifts, and again every time the visitor comes back to the hero (scrolling up from the
 * missions, or back from another page). It fades out as soon as the hero starts to leave.
 * No bounce: opacity in/out, and the light inside the line is a transform loop (none with reduced
 * motion, lib CSS). Decorative (aria-hidden): the page is a normal scrollable document for assistive tech.
 */
import { useEffect, useRef } from "react";
import gsap from "gsap";
import { scrollCueCopy } from "@/data/site";
import { scrollCue as C, ease } from "@/lib/motion";
import { introStatus } from "@/lib/intro";
import { exitState } from "@/lib/heroExit";
import { overlayUi } from "@/lib/missionIndex";
import { onHome } from "@/lib/route";
import Countdown from "@/components/Briefing/Countdown";

/** The hero is on screen at rest (lib/heroExit.js writes html[data-hero]; without it: the page top). */
const heroAtRest = () => {
  const hero = document.documentElement.dataset.hero;
  // Mode "scroll" (2026-12-17): the hero stays "hero" while it scrolls away, so also ask how far it went.
  return hero ? hero === "hero" && exitState.p * exitState.room <= C.goneAfter : window.scrollY <= C.goneAfter;
};
/** The headline is there to read: the intro has finished (its scroll lock lifted) or was skipped. */
const introOver = () => !!introStatus.lock || introStatus.state === "done" || introStatus.state === "skipped";

export default function ScrollCue() {
  const root = useRef(null);

  useEffect(() => {
    const el = root.current;
    let on = false;
    let covered = false;
    const show = (v) => {
      if (v === on) return;
      on = v;
      gsap.killTweensOf(el);
      if (v) {
        el.hidden = false;
        gsap.to(el, { opacity: 1, duration: C.fadeIn, delay: C.delay, ease: ease.out });
      } else {
        gsap.to(el, { opacity: 0, duration: C.fadeOut, ease: ease.out, onComplete: () => (el.hidden = true) });
      }
    };
    function tick() {
      // The cards view is on top: the cue belongs to the home page, so it hides under it.
      if (covered !== overlayUi.open) {
        covered = overlayUi.open;
        el.style.visibility = covered ? "hidden" : "";
      }
      // Off the home page there is no hero: hide without reading the scroll (window.scrollY forced a
      // layout inside every frame of the page transition to /programs, measured 2026-12-14).
      if (!onHome()) return show(false);
      show(introOver() && heroAtRest());
    }
    gsap.ticker.add(tick);
    return () => {
      gsap.ticker.remove(tick);
      gsap.killTweensOf(el);
    };
  }, []);

  return (
    <div ref={root} className="scroll-cue" aria-hidden="true" hidden style={{ "--cue-travel": `${C.travel}s` }}>
      {/* The days left to the event day (data/site.js eventStart), above the cue. */}
      <Countdown variant="line" />
      <span className="scroll-cue-label">{scrollCueCopy.label}</span>
      <span className="scroll-cue-line">
        <i />
      </span>
    </div>
  );
}
