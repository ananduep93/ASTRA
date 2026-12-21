"use client";

/**
 * HERO (2026-12-21 redesign, v2: phone first). A tall section with a sticky stage over the
 * 2026 stage photo.
 *
 *  - Entrance (after the loader): two blue stage beams swing in from the top corners, the letters
 *    of ASTRA rise one by one, then 2027, the date line and the two buttons.
 *  - The word is plain HTML text, FITTED to the screen width by measuring it after the display font
 *    has loaded (and again on every resize), so no letter can ever sit outside the screen. Until it
 *    is fitted it stays hidden.
 *  - Scrolling: the word and the buttons drift up and fade, the photo eases in and darkens, and
 *    four short lines rise in; then the programs slide over while the stage sinks back.
 *
 * Everything after the entrance is scrubbed by the scroll (components/Fresh/engine.js).
 * Reduced motion: no beams, no scrub; the photo, the word and the buttons simply show.
 */
import { useEffect, useRef } from "react";
import gsap from "gsap";
import { addScene } from "./engine";
import { COPY } from "./copy";
import { site } from "@/data/site";
import { goTo } from "@/lib/curtain";
import { getLenis } from "@/lib/scrollStore";
import { REDUCED_MOTION_QUERY } from "@/lib/motion";

const clamp01 = (t) => (t < 0 ? 0 : t > 1 ? 1 : t);
const easeOut3 = (t) => 1 - Math.pow(1 - t, 3);
const easeOut4 = (t) => 1 - Math.pow(1 - t, 4);
const span = (p, a, b) => clamp01((p - a) / (b - a));

// Shares of the hero's scrub (its sticky stretch).
const T = {
  out: [0.0, 0.3], // the word, 2027 and the buttons drift up and fade
  photo: [0.0, 0.45], // the photo eases from 1.18 to 1
  dim: [0.18, 0.38], // the photo darkens for the lines
  lines: 0.3, // first line starts here...
  lineGap: 0.06, // ...each next one this much later...
  lineLen: 0.1, // ...and takes this long
  push: [0.66, 1.0], // the programs slide over: the stage sinks back
};
const WORD = "ASTRA";
// 2026-12-21: no entrance animation (beams, letters rising) for now: Anandu has a separate intro
// to add here. true brings it back.
const ENTRANCE = false;

export default function Hero() {
  const section = useRef(null);
  const stage = useRef(null);
  const photo = useRef(null);
  const shade = useRef(null);
  const beams = useRef(null);
  const head = useRef(null);
  const word = useRef(null);
  const lines = useRef(null);

  useEffect(() => {
    const reduced = window.matchMedia(REDUCED_MOTION_QUERY).matches;
    const w = word.current;
    const letters = [...w.querySelectorAll(".fxh-letter-in")];
    const lineEls = [...lines.current.querySelectorAll(".fxh-line-in")];
    const later = [...head.current.querySelectorAll(".fxh-later")];
    const beamEls = [...beams.current.children];
    let lastP = -1;
    let played = false;
    let alive = true;

    // Fit the word: measure it at 100px and scale it to the width of its box (and a share of the
    // screen height, so it never crowds the buttons on a short screen).
    const fit = () => {
      const avail = w.parentElement.clientWidth;
      if (!avail) return;
      w.style.fontSize = "100px";
      // The h1 is inline-flex, so its own width is the width of the letters.
      const natural = w.getBoundingClientRect().width || 1;
      const maxH = window.innerHeight * (window.innerWidth < 700 ? 0.3 : 0.4);
      const size = Math.min((100 * avail) / natural, maxH / 0.8);
      w.style.fontSize = `${Math.floor(size * 0.99)}px`;
      w.dataset.fitted = "true";
    };

    const draw = (S) => {
      const p = S.p;
      if (p === lastP) return;
      lastP = p;
      if (!reduced) {
        const o = easeOut3(span(p, ...T.out));
        head.current.style.transform = `translate3d(0, ${(-o * 18).toFixed(2)}vh, 0)`;
        head.current.style.opacity = (1 - o).toFixed(3);
        head.current.style.visibility = o >= 1 ? "hidden" : "";
        beams.current.style.opacity = (1 - span(p, 0, 0.16)).toFixed(3);
        const ph = easeOut3(span(p, ...T.photo));
        photo.current.style.transform = `scale(${(1.18 - 0.18 * ph).toFixed(4)})`;
        lineEls.forEach((el, i) => {
          const a = T.lines + i * T.lineGap;
          const t = easeOut4(span(p, a, a + T.lineLen));
          el.style.transform = `translateY(${((1 - t) * 110).toFixed(2)}%)`;
          el.style.opacity = t > 0 ? "1" : "0";
        });
      }
      const push = span(p, ...T.push);
      stage.current.style.transform = push > 0 && !reduced ? `scale(${(1 - 0.1 * easeOut3(push)).toFixed(4)})` : "";
      const dim = reduced ? 0.75 : 0.62 + 0.28 * easeOut3(span(p, ...T.dim)) + 0.1 * push;
      shade.current.style.opacity = Math.min(1, dim).toFixed(3);
    };

    // The entrance, once the loader has gone and the word is fitted.
    const play = () => {
      if (played || !alive) return;
      played = true;
      if (reduced || !ENTRANCE) return;
      const [bl, br] = beamEls;
      gsap
        .timeline()
        .fromTo(bl, { rotate: -48, opacity: 0 }, { rotate: -16, opacity: 1, duration: 1.1, ease: "power3.out" }, 0)
        .fromTo(br, { rotate: 48, opacity: 0 }, { rotate: 16, opacity: 1, duration: 1.1, ease: "power3.out" }, 0.08)
        .fromTo(letters, { yPercent: 105 }, { yPercent: 0, duration: 1.0, ease: "expo.out", stagger: 0.07 }, 0.2)
        .fromTo(later, { y: 24, opacity: 0 }, { y: 0, opacity: 1, duration: 0.9, ease: "power3.out", stagger: 0.08 }, 0.7)
        .to([bl, br], { opacity: 0.4, duration: 1.2, ease: "power2.inOut" }, 1.3);
    };

    if (!reduced && ENTRANCE) {
      gsap.set(letters, { yPercent: 105 });
      gsap.set(later, { opacity: 0 });
    }
    // Fit only with the real display font: before it loads, the fallback face is much wider.
    const fontsReady = document.fonts?.ready ?? Promise.resolve();
    fontsReady.then(() => {
      if (!alive) return;
      fit();
      if (window.__fxRevealed) play();
      else window.addEventListener("fx:revealed", play, { once: true });
    });

    const off = addScene(section.current, draw, { onMeasure: fit });
    window.addEventListener("resize", fit);
    return () => {
      alive = false;
      off();
      window.removeEventListener("resize", fit);
      window.removeEventListener("fx:revealed", play);
      gsap.killTweensOf([...letters, ...later, ...beamEls]);
    };
  }, []);

  const date = site.facts.find((f) => f.label === "Date")?.value || "";
  const toPrograms = (e) => {
    e.preventDefault();
    const el = document.getElementById("programs");
    const lenis = getLenis();
    if (el && lenis) lenis.scrollTo(el, { duration: 1.4 });
    else el?.scrollIntoView({ behavior: "smooth" });
  };
  const toRegister = (e) => {
    e.preventDefault();
    goTo("/register", COPY.nav.register);
  };

  return (
    <section id="top" ref={section} className="fxh" data-tone="dark" aria-labelledby="fxh-title">
      <div ref={stage} className="fxh-stage">
        <div className="fxh-photo-wrap" aria-hidden="true">
          {/* eslint-disable-next-line @next/next/no-img-element -- a 2560 px WebP, scaled by the scroll */}
          <img
            ref={photo}
            className="fxh-photo"
            src={COPY.hero.image}
            srcSet={`${COPY.hero.imageSmall} 1400w, ${COPY.hero.image} 2560w`}
            sizes="100vw"
            alt=""
            fetchPriority="high"
            decoding="async"
          />
        </div>
        <div ref={shade} className="fxh-shade" aria-hidden="true" />
        <div ref={beams} className="fxh-beams" aria-hidden="true" style={ENTRANCE ? undefined : { display: "none" }}>
          <span className="fxh-beam fxh-beam--l" />
          <span className="fxh-beam fxh-beam--r" />
        </div>

        <div ref={head} className="fxh-head">
          <p className="fxh-eyebrow fxh-later">
            <i className="fx-dot" /> {COPY.hero.eyebrow}
          </p>
          <div className="fxh-word-box">
            <h1 id="fxh-title" className="fxh-word" ref={word} aria-label={`${WORD} ${COPY.hero.year}`}>
              {WORD.split("").map((c, i) => (
                <span key={i} className="fxh-letter" aria-hidden="true">
                  <span className="fxh-letter-in">{c}</span>
                </span>
              ))}
            </h1>
          </div>
          <div className="fxh-sub fxh-later">
            <span className="fxh-year">{COPY.hero.year}</span>
            <span className="fxh-when">
              {date} · {site.college}
            </span>
          </div>
          <div className="fxh-actions fxh-later">
            <a href="/register" className="fx-btn" onClick={toRegister}>
              {COPY.nav.register} <i>→</i>
            </a>
            <a href="#programs" className="fx-btn fx-btn--ghost" onClick={toPrograms}>
              {COPY.hero.browse}
            </a>
          </div>
        </div>

        <div ref={lines} className="fxh-lines" aria-hidden="true">
          {COPY.hero.lines.map((l, i) => (
            <span key={l} className={`fxh-line${i % 2 ? " fxh-line--alt" : ""}`}>
              <span className="fxh-line-in">{l}</span>
            </span>
          ))}
        </div>
      </div>
    </section>
  );
}
