"use client";

/**
 * ASTRA 2026 PHOTOS, 2026-12-21: the new site's flight through last year in depth
 * (components/Fresh/PhotoTunnel.jsx on design-a), in the old comic look. Inside a sticky stage the
 * ten photos hang at different depths (CSS 3D) and the scroll moves the camera forward through
 * them: each comes out of the dark, grows and passes beside you; the last one, dead centre, opens
 * up to fill the screen (and "About ASTRA" slides up over it). The big "ASTRA 2026" title waits at
 * the start and is flown through first. It replaced the photo ring (CircularCarousel) on home.
 *
 * Only the photos near the camera are drawn (the rest are hidden), transform + opacity only.
 * Reduced motion / no JavaScript: a plain grid of the photos (CSS).
 */
import { useEffect, useRef } from "react";
import { memoryPosters, memoriesCopy as COPY } from "@/data/memories";
import { REDUCED_MOTION_QUERY } from "@/lib/motion";
import { addScene } from "@/lib/scenes";
import { useSceneCover } from "./Memories";
import "./PhotoFlight.css";

// The ten 2026 photos, exported from the full-size originals at 1200 and 2200 px (the 1600 px set
// under /memories is too soft once a photo fills the screen).
const photoSrc = (i, w) => `/home/photos/astra-2026-${String(i + 1).padStart(2, "0")}-${w}.webp`;

const clamp01 = (t) => (t < 0 ? 0 : t > 1 ? 1 : t);
const span = (p, a, b) => clamp01((p - a) / (b - a));
const easeInOut = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

// Where each photo hangs: x, y as shares of the screen from its centre (phones use px / py).
const SPOTS = [
  { x: -0.26, y: -0.12, px: -0.3, py: -0.24 },
  { x: 0.27, y: 0.14, px: 0.3, py: 0.2 },
  { x: -0.2, y: 0.2, px: -0.28, py: 0.27 },
  { x: 0.3, y: -0.18, px: 0.3, py: -0.27 },
  { x: -0.31, y: 0.02, px: -0.32, py: 0.02 },
  { x: 0.22, y: 0.22, px: 0.26, py: 0.3 },
  { x: -0.14, y: -0.24, px: -0.18, py: -0.32 },
  { x: 0.28, y: -0.02, px: 0.32, py: 0.0 },
  { x: -0.24, y: 0.18, px: -0.28, py: 0.24 },
  { x: 0, y: 0, px: 0, py: 0 }, // the last: centred, it opens to the full screen
];

export default function PhotoFlight() {
  const section = useRef(null);
  const stage = useRef(null);
  const title = useRef(null);
  const items = useRef(null);
  const caption = useRef(null);
  useSceneCover(section);

  useEffect(() => {
    if (window.matchMedia(REDUCED_MOTION_QUERY).matches) return undefined;
    const el = section.current;
    el.dataset.fly = "on";
    const els = [...items.current.querySelectorAll(".pflight-photo")];
    const N = els.length;
    const g = { gap: 900, vw: 1, vh: 1, phone: false, persp: 900 };
    let shownCap = -1;

    const onMeasure = ({ vw, vh }) => {
      g.vw = vw;
      g.vh = vh;
      g.phone = vw < 700;
      g.gap = g.phone ? 760 : 1000;
      g.persp = g.phone ? 700 : 900;
      stage.current.style.perspective = `${g.persp}px`;
    };

    const draw = (S) => {
      // The camera travels from in front of the title (z 0) to the last photo's resting place.
      // The next part slides over this stage's last screen: everything finishes before that (pc).
      const pc = Math.max(0.5, (S.h - 2 * S.vh) / Math.max(1, S.h - S.vh));
      const fly = easeInOut(span(S.p, 0.0, pc * 0.84));
      const travel = N * g.gap - g.persp * 0.25;
      const cam = fly * travel;
      const tz = cam;
      const ta = 1 - clamp01((tz - g.persp * 0.35) / (g.persp * 0.45));
      title.current.style.transform = `translate3d(-50%,-50%,${Math.min(tz, g.persp * 0.9).toFixed(1)}px)`;
      title.current.style.opacity = ta.toFixed(3);
      let cap = -1;
      els.forEach((ph, i) => {
        const spot = SPOTS[i % SPOTS.length];
        const z = -(i + 1) * g.gap + cam;
        const last = i === N - 1;
        const far = -4.2 * g.gap;
        if (z < far || (!last && z > g.persp * 0.92)) {
          if (ph.style.visibility !== "hidden") ph.style.visibility = "hidden";
          return;
        }
        if (ph.style.visibility === "hidden" || !ph.style.visibility) ph.style.visibility = "visible";
        const fadeIn = clamp01((z - far) / (1.8 * g.gap));
        const fadeOut = last ? 1 : 1 - clamp01((z - g.persp * 0.45) / (g.persp * 0.4));
        const sx = (g.phone ? spot.px : spot.x) * g.vw;
        const sy = (g.phone ? spot.py : spot.y) * g.vh;
        let scale = 1;
        if (last) {
          const open = easeInOut(span(S.p, pc * 0.82, pc * 0.99));
          const w = ph.offsetWidth || 1;
          const h = ph.offsetHeight || 1;
          const cover = Math.max(g.vw / w, g.vh / h) * 1.02;
          const k = g.persp / Math.max(1, g.persp - z);
          scale = 1 + (cover / k - 1) * open;
          ph.dataset.open = open > 0.6 ? "true" : "false";
        }
        ph.style.opacity = (fadeIn * fadeOut).toFixed(3);
        ph.style.transform = `translate3d(calc(-50% + ${sx.toFixed(1)}px), calc(-50% + ${sy.toFixed(1)}px), ${z.toFixed(1)}px) scale(${scale.toFixed(4)})`;
        if (z > -g.gap * 0.9 && z < g.persp * 0.6) cap = i;
      });
      if (cap !== shownCap) {
        shownCap = cap;
        const c = caption.current;
        if (cap < 0) c.dataset.on = "false";
        else {
          c.dataset.on = "true";
          c.querySelector("b").textContent = String(cap + 1).padStart(2, "0");
          c.querySelector("span").textContent = memoryPosters[cap].title;
        }
      }
    };
    const off = addScene(el, draw, { onMeasure });
    return () => {
      off();
      delete el.dataset.fly;
    };
  }, []);

  return (
    <section id="memories" ref={section} className="pflight" aria-labelledby="pflight-title">
      <div ref={stage} className="pflight-stage">
        <div ref={title} className="pflight-title-wrap">
          <p className="pflight-eyebrow">
            <span className="programs-dot" aria-hidden="true" /> {COPY.title}
          </p>
          <h2 id="pflight-title" className="pflight-title">
            <span>ASTRA</span>
            <span className="pflight-year">2026</span>
          </h2>
        </div>
        <ul ref={items} className="pflight-photos" aria-label={COPY.carousel}>
          {memoryPosters.map((m, i) => (
            <li key={m.src} className={`pflight-photo${i === memoryPosters.length - 1 ? " pflight-photo--last" : ""}`}>
              {/* eslint-disable-next-line @next/next/no-img-element -- sharp re-exports from the originals, sized by CSS */}
              <img
                src={photoSrc(i, 1200)}
                srcSet={`${photoSrc(i, 1200)} 1200w, ${photoSrc(i, 2200)} 2200w`}
                sizes={i === memoryPosters.length - 1 ? "100vw" : "(max-width: 700px) 92vw, 62vw"}
                alt={m.alt}
                loading="lazy"
                decoding="async"
                draggable={false}
              />
              <span className="pflight-photo-cap">{m.title}</span>
            </li>
          ))}
        </ul>
        <p ref={caption} className="pflight-caption" data-on="false" aria-hidden="true">
          <b>01</b> <span /> <em>/ {String(memoryPosters.length).padStart(2, "0")}</em>
        </p>
      </div>
    </section>
  );
}
