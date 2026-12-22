"use client";

/**
 * HERO (2026-12-21, v3): the intro's last frame, kept as the top of the page.
 *
 * The cinematic intro (components/Story/CinematicIntro.jsx) ends on the ASTRA 2027 title card. This
 * section draws that same card with the same classes (astra-cinematic-*, CinematicIntro.css), so
 * when the intro fades away the page underneath looks exactly the same: no jump. Scrolling back to
 * the top later shows it again.
 *
 *  - The section is two screens tall with a sticky stage. The programs (ProgramRun) slide up over
 *    its second screen; while they do, the date and the cue fade, the title lifts and scales back,
 *    and the stage dims (scrubbed by the scroll, components/Fresh/engine.js).
 *  - At rest: a light sweep crosses the title every few seconds and a spark runs down the cue
 *    line (fresh.css .fxw). Both wait until the intro has gone.
 *  - Upright screens (phones) get a poster: the title as wide as the screen, everything centred,
 *    the date and venue under it, and the intro's crowd along the bottom.
 * Reduced motion: no scrub, no sweep; the card simply shows.
 */
import { useEffect, useRef } from "react";
import { addScene } from "./engine";
import { REDUCED_MOTION_QUERY } from "@/lib/motion";
import { EVENT_VENUE } from "@/data/programs";

const clamp01 = (t) => (t < 0 ? 0 : t > 1 ? 1 : t);
const span = (p, a, b) => clamp01((p - a) / (b - a));
const easeOut3 = (t) => 1 - Math.pow(1 - t, 3);
const easeIn2 = (t) => t * t;

export default function TitleHero() {
  const section = useRef(null);
  const stage = useRef(null);
  const mark = useRef(null);
  const title = useRef(null);
  const foot = useRef(null);
  const shade = useRef(null);

  useEffect(() => {
    const reduced = window.matchMedia(REDUCED_MOTION_QUERY);
    const upright = window.matchMedia("(orientation: portrait)");
    let last = -1;
    const draw = (S) => {
      if (reduced.matches || !foot.current) return; // the page is being left (a last frame can still arrive)
      const p = S.p;
      if (p === last) return;
      last = p;
      // p runs 0 -> 1 while the programs slide over (the section's second screen).
      const f = easeOut3(span(p, 0, 0.35));
      foot.current.style.opacity = (1 - f).toFixed(3);
      foot.current.style.transform = `translate3d(0, ${(f * 4).toFixed(2)}svh, 0)`;
      // Upright the title starts right under the navbar: it only settles back, it does not climb into it.
      const t = easeOut3(span(p, 0, 0.9));
      title.current.style.transform = `translate3d(0, ${(-t * (upright.matches ? 1 : 14)).toFixed(2)}svh, 0) scale(${(1 - 0.1 * t).toFixed(4)})`;
      mark.current.style.transform = `translate3d(0, ${(-t * 20).toFixed(2)}svh, 0)`;
      mark.current.style.opacity = (1 - span(p, 0, 0.3)).toFixed(3);
      stage.current.style.transform = p > 0 ? `scale(${(1 - 0.06 * easeIn2(p)).toFixed(4)})` : "";
      shade.current.style.opacity = (0.75 * easeIn2(p)).toFixed(3);
    };
    const off = addScene(section.current, draw);
    return off;
  }, []);

  return (
    <section id="top" ref={section} className="fxw" data-tone="dark" aria-labelledby="fxw-title" tabIndex={-1}>
      <div ref={stage} className="fxw-stage">
        <div className="fxw-glow" aria-hidden="true" />
        {/* Upright screens only (fresh.css): the intro's spotlights and its crowd stay on the page. */}
        <div className="fxw-house" aria-hidden="true">
          <i />
          <i />
          <i />
          <span className="fxw-crowd" />
          <span className="fxw-crowd is-lights" />
        </div>
        <div className="astra-cinematic-stack fxw-stack">
          {/* The emblem in a briefing frame: corner brackets, ruled ticks and one scan line (fresh.css .fxw-hud). */}
          <div ref={mark} className="fxw-mark">
            <span className="fxw-hud" aria-hidden="true">
              <i />
              <i />
              <i />
              <i />
            </span>
            {/* eslint-disable-next-line @next/next/no-img-element -- the same mark the intro ends on */}
            <img className="astra-cinematic-mark" src="/brand/astra-mark.webp" alt="" width="140" height="140" loading="eager" />
          </div>
          <h1 id="fxw-title" ref={title} className="astra-cinematic-title fxw-title" aria-label="ASTRA 2027">
            <span className="line" aria-hidden="true">ASTRA</span>{" "}
            <span className="line" aria-hidden="true">2027</span>
          </h1>
          <div ref={foot} className="fxw-foot">
            <p className="astra-cinematic-date">February 5</p>
            <p className="fxw-venue">{EVENT_VENUE}</p>
            <p className="astra-cinematic-cue fxw-cue" aria-hidden="true">
              Scroll
            </p>
          </div>
        </div>
        <div ref={shade} className="fxw-shade" aria-hidden="true" />
      </div>
    </section>
  );
}
