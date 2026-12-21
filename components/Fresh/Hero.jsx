"use client";

/**
 * HERO (2026-12-21 redesign). A tall section with a sticky stage:
 *
 *  - The word ASTRA is CUT OUT of the dark (an SVG mask): through its letters you see the 2026 stage.
 *  - Scrolling flies the camera INTO the letter T: the cut-out grows until the photo fills the screen
 *    (the photo eases back at the same time, so it feels like moving through a window).
 *  - Over the photo, four short lines rise in one after the other.
 *  - Then the programs (paper) slide up over it while it sinks back and darkens.
 *
 * Everything is scrubbed by the scroll (components/Fresh/engine.js): reversible, no timers. The mask
 * is redrawn only while the zoom runs; past it the SVG is hidden. Reduced motion: no zoom, the
 * photo and the lines simply show (CSS).
 */
import { useEffect, useRef } from "react";
import gsap from "gsap";
import { addScene } from "./engine";
import { COPY } from "./copy";
import { site } from "@/data/site";
import { REDUCED_MOTION_QUERY } from "@/lib/motion";

const clamp01 = (t) => (t < 0 ? 0 : t > 1 ? 1 : t);
const easeIn3 = (t) => t * t * t;
const easeOut3 = (t) => 1 - Math.pow(1 - t, 3);
const easeOut4 = (t) => 1 - Math.pow(1 - t, 4);
const span = (p, a, b) => clamp01((p - a) / (b - a));

// Shares of the hero's scrub (its sticky stretch).
const T = {
  metaOut: [0.0, 0.07],
  zoom: [0.02, 0.3], // through the T
  photoIn: [0.0, 0.34],
  lines: 0.32, // first line starts here...
  lineGap: 0.055, // ...each next one this much later...
  lineLen: 0.09, // ...and takes this long
  push: [0.64, 1.0], // the programs slide over: the stage sinks back
};
const ZOOM_MAX = 90;

export default function Hero() {
  const section = useRef(null);
  const stage = useRef(null);
  const svg = useRef(null);
  const zoomG = useRef(null);
  const text = useRef(null);
  const photo = useRef(null);
  const meta = useRef(null);
  const lines = useRef(null);
  const shade = useRef(null);

  useEffect(() => {
    const reduced = window.matchMedia(REDUCED_MOTION_QUERY).matches;
    // sy: phones stretch the word upward (tall, condensed letters) so it still fills the screen.
    const geo = { W: 1, H: 1, fx: 0, fy: 0, y0: 0, sy: 1 };
    const entry = { a: reduced ? 1 : 0, y: 0.06, s: 0.9 };
    let lastP = -1;
    const lineEls = [...lines.current.querySelectorAll(".fxh-line-in")];

    const writeText = () => {
      const t = text.current;
      const { W, H } = geo;
      t.setAttribute("fill-opacity", entry.a.toFixed(3));
      const { y0, sy } = geo;
      const ty = entry.y * H;
      t.setAttribute("transform", `translate(${W / 2} ${y0 + ty}) scale(${entry.s} ${entry.s * sy}) translate(${-W / 2} ${-y0})`);
    };

    const layout = () => {
      const st = stage.current;
      const W = st.clientWidth;
      const H = st.clientHeight;
      geo.W = W;
      geo.H = H;
      const phone = W < 700;
      svg.current.setAttribute("viewBox", `0 0 ${W} ${H}`);
      const t = text.current;
      t.removeAttribute("transform");
      t.setAttribute("font-size", "100");
      t.setAttribute("x", String(W / 2));
      geo.y0 = H * (phone ? 0.47 : 0.5);
      geo.sy = phone ? Math.min(2.2, Math.max(1, H / W) * 1.25) : 1;
      t.setAttribute("y", String(geo.y0));
      t.style.fontVariationSettings = phone ? '"wdth" 75, "opsz" 96' : '"wdth" 88, "opsz" 96';
      const b = t.getBBox();
      let fs = (100 * W * (phone ? 0.94 : 0.92)) / Math.max(1, b.width);
      fs = Math.min(fs, (100 * H * (phone ? 0.42 / geo.sy : 0.62)) / Math.max(1, b.height));
      t.setAttribute("font-size", fs.toFixed(2));
      // The camera flies into the stem of the T (the 3rd letter), a little below its bar.
      try {
        const e = t.getExtentOfChar(2);
        geo.fx = e.x + e.width / 2;
        geo.fy = geo.y0 + (e.y + e.height * 0.64 - geo.y0) * geo.sy;
      } catch {
        geo.fx = W / 2;
        geo.fy = H / 2;
      }
      writeText();
      lastP = -1;
    };

    const draw = (S) => {
      const p = S.p;
      if (p === lastP) return;
      lastP = p;
      const { fx, fy } = geo;
      if (!reduced) {
        const z = easeIn3(span(p, ...T.zoom));
        const s = 1 + (ZOOM_MAX - 1) * z;
        zoomG.current.setAttribute("transform", `translate(${fx} ${fy}) scale(${s.toFixed(4)}) translate(${-fx} ${-fy})`);
        svg.current.style.visibility = z >= 0.995 ? "hidden" : "visible";
        const ph = easeOut3(span(p, ...T.photoIn));
        photo.current.style.transform = `scale(${(1.35 - 0.35 * ph).toFixed(4)})`;
        const m = span(p, ...T.metaOut);
        meta.current.style.opacity = String(1 - m);
        meta.current.style.transform = `translateY(${(-m * 30).toFixed(1)}px)`;
        lineEls.forEach((el, i) => {
          const a = T.lines + i * T.lineGap;
          const t = easeOut4(span(p, a, a + T.lineLen));
          el.style.transform = `translateY(${((1 - t) * 110).toFixed(2)}%)`;
        });
      }
      const push = span(p, ...T.push);
      stage.current.style.transform = push > 0 && !reduced ? `scale(${(1 - 0.1 * easeOut3(push)).toFixed(4)})` : "";
      // Dark enough for the lines once you are through the letters; darker still as it sinks back.
      const dim = reduced ? 0.7 : 0.1 + 0.62 * easeOut3(span(p, 0.24, 0.34)) + 0.28 * push;
      shade.current.style.opacity = Math.min(1, dim).toFixed(3);
    };

    document.fonts?.ready?.then(layout);
    layout();
    const off = addScene(section.current, draw, { onMeasure: layout });

    // The entrance, once the loader has gone: the cut-out letters fade in and settle.
    const play = () => {
      if (reduced) return;
      gsap.to(entry, { a: 1, y: 0, s: 1, duration: 1.4, ease: "expo.out", onUpdate: writeText });
    };
    if (window.__fxRevealed) play();
    else window.addEventListener("fx:revealed", play, { once: true });
    return () => {
      off();
      window.removeEventListener("fx:revealed", play);
      gsap.killTweensOf(entry);
    };
  }, []);

  const date = site.facts.find((f) => f.label === "Date")?.value || "";
  return (
    <section id="top" ref={section} className="fxh" data-tone="dark" aria-labelledby="fxh-title">
      <div ref={stage} className="fxh-stage">
        <div className="fxh-photo-wrap" aria-hidden="true">
          {/* eslint-disable-next-line @next/next/no-img-element -- a 2400 px WebP, scaled by the scroll */}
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
        <svg ref={svg} className="fxh-mask" viewBox="0 0 1000 600" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
          <defs>
            <mask id="fxh-cut" maskUnits="userSpaceOnUse" x="-50000" y="-50000" width="100000" height="100000">
              <rect x="-50000" y="-50000" width="100000" height="100000" fill="#fff" />
              <g ref={zoomG}>
                <text ref={text} className="fxh-word" x="500" y="300" fontSize="230" textAnchor="middle" dominantBaseline="central" fill="#000">
                  ASTRA
                </text>
              </g>
            </mask>
          </defs>
          <rect className="fxh-ink" x="-50000" y="-50000" width="100000" height="100000" mask="url(#fxh-cut)" />
        </svg>

        <h1 id="fxh-title" className="sr-only">
          ASTRA 2027, {COPY.hero.eyebrow.toLowerCase()}, {date}, {site.college}
        </h1>

        <div ref={meta} className="fxh-meta" aria-hidden="true">
          <p className="fxh-eyebrow fx-in" style={{ "--i": 0 }}>
            <i className="fx-dot" /> {COPY.hero.eyebrow}
          </p>
          <p className="fxh-year fx-in" style={{ "--i": 1 }}>
            {COPY.hero.year}
          </p>
          <div className="fxh-bottom">
            <span className="fx-in" style={{ "--i": 2 }}>
              {date}
            </span>
            <span className="fxh-scroll fx-in" style={{ "--i": 3 }}>
              <i />
              {COPY.hero.scroll}
            </span>
            <span className="fx-in" style={{ "--i": 4 }}>
              {site.college}
            </span>
          </div>
        </div>

        <div ref={lines} className="fxh-lines">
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
