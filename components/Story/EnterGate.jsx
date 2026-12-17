"use client";

/**
 * ENTER ASTRA (replaces the old Skip button). The emblem intro holds on the fully revealed emblem
 * (lib/intro.js atGate, emblemIntro.*.gateAt) and this pill rises in under it. Pressing it (or the
 * Enter / Space key anywhere) opens the gate: the press squeezes the pill, it drops away, and the
 * emblem's dots stream into ASTRA 2027; the logo then arrives in the HUD (Transmission.jsx) and
 * scrolling unlocks (IntroPoster.jsx).
 *
 * Text: the letters rise out of a mask one after another (SplitText chars). A white pill with a
 * round arrow badge; hover: the accent fill wipes in from the left (clip-path) and the arrow nudges.
 * A soft ring pulses out from it while it waits (CSS, transform + opacity). Reduced motion never gets here (no gated intro then).
 * Live story only; a real <button>, focused when it appears (it is the only thing to do).
 */
import { useEffect, useRef } from "react";
import gsap from "gsap";
import { SplitText } from "gsap/SplitText";
import { enterCopy } from "@/data/site";
import { ease, enterGate as G } from "@/lib/motion";
import { atGate, openGate, introStatus } from "@/lib/intro";

export default function EnterGate() {
  const btn = useRef(null);

  useEffect(() => {
    const el = btn.current;
    const label = el.querySelector(".enter-gate-text");
    const split = SplitText.create(label, { type: "words,chars", mask: "chars", wordsClass: "enter-gate-word" });
    // The letters' start (yPercent 110) is set in show(), not here (speed, 2026-12-17): the pill is
    // [hidden] now, and GSAP reading a transform on a hidden element forces a layout (and moves the
    // element into <html> and back) per letter, ~22 forced layouts while the page was starting.
    // Nothing shows the letters before show() (the pill stays hidden), so the look is unchanged.
    let state = "hidden"; // hidden -> shown -> gone
    let since = 0;
    let tl = null;

    const show = () => {
      state = "shown";
      el.hidden = false;
      tl = gsap
        .timeline()
        .fromTo(el, { opacity: 0, y: 18 }, { opacity: 1, y: 0, duration: G.rise, ease: ease.expo })
        // fromTo renders its start at once (immediateRender), so the letters sit in their mask before the first frame.
        .fromTo(split.chars, { yPercent: 110 }, { yPercent: 0, duration: G.rise, ease: ease.expo, stagger: 0.03 }, 0.08);
      // Focused (it is the only thing to do) without the keyboard ring: the ring is for keyboard users.
      el.focus({ preventScroll: true, focusVisible: false });
    };
    const go = () => {
      if (state === "gone") return;
      const wasShown = state === "shown";
      state = "gone";
      openGate();
      tl?.kill();
      if (!wasShown) {
        el.hidden = true;
        return;
      }
      el.dataset.pressed = "";
      gsap
        .timeline({ onComplete: () => (el.hidden = true) })
        .to(el, { scale: 0.92, duration: G.press, ease: ease.out })
        .to(el, { scale: 1.04, y: 10, opacity: 0, duration: G.out, ease: ease.inOut });
    };
    el.addEventListener("click", go);

    const onKey = (e) => {
      if (state !== "shown" || e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.key !== "Enter" && e.key !== " " && e.key !== "Spacebar") return;
      if (e.target instanceof Element && e.target !== el && e.target.closest("button, a, input, textarea, select")) return;
      e.preventDefault();
      go();
    };
    window.addEventListener("keydown", onKey);

    // A visitor who scrolls or swipes at the gate means "go on": same as pressing the pill.
    // (Without this the page looked broken: the scroll did nothing until the button was pressed.)
    const onScrollIntent = () => {
      if (state === "shown") go();
    };
    window.addEventListener("wheel", onScrollIntent, { passive: true });
    window.addEventListener("touchstart", onScrollIntent, { passive: true });

    const tick = () => {
      if (state === "hidden") {
        if (!atGate()) {
          since = 0;
          // The intro ended some other way (a menu jump, the canvas never started): nothing to enter.
          if (introStatus.state === "done" || introStatus.state === "skipped") state = "gone";
          return;
        }
        since ||= performance.now();
        if ((performance.now() - since) / 1000 >= G.showAt) show();
      } else if (state === "shown" && !atGate() && introStatus.gate !== "open") {
        go(); // the intro was ended elsewhere while the button showed
      }
    };
    gsap.ticker.add(tick);
    return () => {
      gsap.ticker.remove(tick);
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("wheel", onScrollIntent);
      window.removeEventListener("touchstart", onScrollIntent);
      el.removeEventListener("click", go);
      tl?.kill();
      split.revert();
    };
  }, []);

  return (
    <button ref={btn} type="button" className="enter-gate" hidden aria-label={enterCopy.sr}>
      <span className="enter-gate-fill" aria-hidden="true" />
      <span className="enter-gate-text" aria-hidden="true">
        {enterCopy.label}
      </span>
      <span className="enter-gate-arrow" aria-hidden="true">
        →
      </span>
    </button>
  );
}
