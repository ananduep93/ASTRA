"use client";

/**
 * The finale, after the programs section (a fixed overlay, not pinned, driven
 * by the shared scroll value; the programs section scrolls away above it).
 *
 * Live: the dots already on screen (the last mission's shape, ProgramField behind)
 * dissolve and gather into the "ASTRA 2027" wordmark: the same words, font and
 * two-line stack as the footer's wordmark, which rises right after (sampled from
 * the transparent text below, so it fits every screen). Then the disabled
 * "Registration opens soon" button fades up beneath it, and the footer comes up.
 * The button's reveal is state-based (lib/reveal.js). Transform and opacity only.
 *
 * Static (low tier, reduced motion, no JS): the wordmark is plain text that fades in,
 * then the button, as a plain black section (lib/staticCss.js).
 */
import { useRef } from "react";
import gsap from "gsap";
import { useGSAP } from "@gsap/react";
import { finale as copy } from "@/data/story";
import { ease, duration } from "@/lib/motion";
import { scrollState } from "@/lib/scrollStore";
import { toVh, finaleTextAt } from "@/lib/journey";
import { stateReveal, isJump } from "@/lib/reveal";

const isStatic = () => document.documentElement.dataset.world === "static";

export default function Finale() {
  const root = useRef(null);

  useGSAP(
    () => {
      const el = root.current;
      const cta = el.querySelector(".finale-cta");

      const ctaTl = gsap.timeline({ paused: true }).from(cta, { opacity: 0, yPercent: 40, duration: duration.base, ease: ease.out });
      const ctaR = stateReveal(() => ctaTl);

      // Static mode: the wordmark text simply fades in (then the button) as it comes on screen.
      const word = el.querySelector(".finale-word");
      const wordTl = gsap.timeline({ paused: true }).from(word, { opacity: 0, duration: duration.slow, ease: ease.out });
      const wordR = stateReveal(() => wordTl);

      let last = {};
      let prevS = 0;
      const tick = () => {
        const live = !isStatic();
        const s = toVh(scrollState.smooth);
        const jumped = isJump(prevS, s);
        prevS = s;
        const t = live ? finaleTextAt(s) : { visible: true, cta: 1 };
        if (t.visible !== last.visible) el.style.visibility = t.visible ? "visible" : "hidden";
        // Text: shown / hidden by state (never rests half-clipped).
        if (live) {
          wordR.set(true, true); // live: the dots draw the wordmark (its text is transparent)
          ctaR.set(t.cta > 0.5, jumped);
        } else {
          const shown = word.getBoundingClientRect().top < window.innerHeight * 0.85;
          wordR.set(shown);
          ctaR.set(shown);
        }
        last = t;
      };
      gsap.ticker.add(tick);
      return () => {
        gsap.ticker.remove(tick);
      };
    },
    { scope: root }
  );

  return (
    <section ref={root} className="finale" data-tone="dark" aria-labelledby="finale-title">
      {/* The wordmark: plain text in the static page; in the live world its text is transparent
          and the dots draw it (ProgramField samples these inline boxes). */}
      <h2 id="finale-title" className="finale-word">
        <span className="finale-word-line">
          <span className="finale-word-in">ASTRA</span>
        </span>
        <span className="finale-word-line">
          <span className="finale-word-in">2027</span>
        </span>
      </h2>
      <div className="finale-copy">
        <button type="button" className="finale-cta" disabled aria-disabled="true">
          {copy.cta}
        </button>
      </div>
    </section>
  );
}
