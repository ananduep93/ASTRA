"use client";

/**
 * ASTRA 2026 PHOTOS (2026-12-21 redesign): a flight through last year in depth. A dark sheet
 * slides over the programs; inside its sticky stage the ten photos hang at different depths
 * (CSS 3D, perspective on the stage) and the scroll moves the camera forward through them:
 * each comes out of the dark, grows and passes beside you; the last one, dead centre, opens up to
 * fill the screen. The big "ASTRA 2026" title waits at the start and is flown through first.
 *
 * Only the photos near the camera are drawn (the rest are hidden), transform + opacity only.
 * Reduced motion / no JavaScript: a plain grid of the photos (CSS).
 */
import { useEffect, useRef } from "react";
import { memoryPosters } from "@/data/memories";
import { REDUCED_MOTION_QUERY } from "@/lib/motion";
import { addScene } from "./engine";
import { COPY } from "./copy";

// The ten 2026 photos, exported again from the full-size originals in "program images/gallery"
// (gal001, gal003..gal011) at 1200 and 2200 px: the 1600 px set under /memories was too soft
// once a photo fills the screen. Only the last one does: the others never show wider than about half
// the screen, so sharp desktop screens get a 1600 px size of them (the big one made each photo stutter in).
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

export default function PhotoTunnel() {
  const section = useRef(null);
  const stage = useRef(null);
  const title = useRef(null);
  const items = useRef(null);
  const caption = useRef(null);

  useEffect(() => {
    if (window.matchMedia(REDUCED_MOTION_QUERY).matches) return undefined;
    const els = [...items.current.querySelectorAll(".fxt-photo")];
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
      if (!title.current) return; // the page is being left (a last frame can still arrive)
      // The camera travels from in front of the title (z 0) to the last photo's resting place.
      // The reels slide over this stage's last screen: everything finishes before that (pc).
      const pc = Math.max(0.5, (S.h - 2 * S.vh) / Math.max(1, S.h - S.vh));
      const fly = easeInOut(span(S.p, 0.0, pc * 0.84));
      const lead = g.persp * 0.3; // the photos hang a little deeper than the title
      const travel = lead + N * g.gap - g.persp * 0.25; // the last photo stops a little in front of the screen plane
      const cam = fly * travel;
      // The title sits at depth 0: it rushes past first.
      const tz = cam;
      const ta = 1 - clamp01((tz - g.persp * 0.35) / (g.persp * 0.45));
      const reveal = clamp01((tz - g.persp * 0.5) / (g.persp * 0.4)); // the photos come up as the title goes
      // Keep the title off the perspective near plane. A hidden 10x layer
      // can retain clipped raster tiles when scrolling back from the footer.
      const scale = 1 + 0.65 * easeInOut(clamp01(tz / (g.persp * 0.8)));
      title.current.style.visibility = ta > 0 ? "visible" : "hidden";
      title.current.style.transform = ta === 0 || tz === 0
        ? "translate(-50%, -50%)"
        : `translate(-50%, -50%) scale(${scale.toFixed(4)})`;
      title.current.style.opacity = ta.toFixed(3);
      let cap = -1;
      // The first photos all come up together. Each big picture costs the graphics card a moment the first time
      // it is drawn, so while this sheet slides in they are drawn one after another, too faint to see.
      const warm = 1 + Math.floor(S.e * 5);
      els.forEach((el, i) => {
        const spot = SPOTS[i % SPOTS.length];
        const z = -lead - (i + 1) * g.gap + cam; // < 0: ahead of the camera
        const last = i === N - 1;
        const far = -4.2 * g.gap;
        if (z < far || (!last && z > g.persp * 0.92)) {
          if (el.style.visibility !== "hidden") el.style.visibility = "hidden";
          return;
        }
        if (el.style.visibility !== "visible") el.style.visibility = "visible"; // the CSS starts them hidden
        const fadeIn = clamp01((z - far) / (1.8 * g.gap));
        const fadeOut = last ? 1 : 1 - clamp01((z - g.persp * 0.45) / (g.persp * 0.4));
        const sx = (g.phone ? spot.px : spot.x) * g.vw;
        const sy = (g.phone ? spot.py : spot.y) * g.vh;
        let scale = 1;
        if (last) {
          // Open up: at the end the centred photo grows to cover the screen.
          const open = easeInOut(span(S.p, pc * 0.82, pc * 0.99));
          const w = el.offsetWidth || 1;
          const h = el.offsetHeight || 1;
          const cover = Math.max(g.vw / w, g.vh / h) * 1.02;
          // At its resting depth it is drawn persp / (persp - z) times its size.
          const k = g.persp / Math.max(1, g.persp - z);
          scale = 1 + (cover / k - 1) * open;
        }
        el.style.opacity = Math.max(fadeIn * fadeOut * reveal, i < warm ? 0.004 : 0).toFixed(3);
        el.style.transform = `translate3d(calc(-50% + ${sx.toFixed(1)}px), calc(-50% + ${sy.toFixed(1)}px), ${z.toFixed(1)}px) scale(${scale.toFixed(4)})`;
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
    return addScene(section.current, draw, { onMeasure });
  }, []);

  return (
    <section id="memories" ref={section} className="fxt" data-tone="dark" aria-labelledby="fxt-title">
      <div ref={stage} className="fxt-stage">
        <div ref={title} className="fxt-title-wrap">
          <p className="fx-eyebrow">
            {COPY.tunnel.sub}
          </p>
          <h2 id="fxt-title" className="fxt-title">
            {COPY.tunnel.title.map((l) => (
              <span key={l}>{l}</span>
            ))}
          </h2>
        </div>
        <ul ref={items} className="fxt-photos">
          {memoryPosters.map((m, i) => (
            <li key={m.src} className={`fxt-photo${i === memoryPosters.length - 1 ? " fxt-photo--last" : ""}`}>
              {/* eslint-disable-next-line @next/next/no-img-element -- sharp re-exports from the originals, sized by CSS */}
              <img
                src={photoSrc(i, 1200)}
                srcSet={`${photoSrc(i, 1200)} 1200w, ${i === memoryPosters.length - 1 ? "" : `${photoSrc(i, 1600)} 1600w, `}${photoSrc(i, 2200)} 2200w`}
                sizes={i === memoryPosters.length - 1 ? "100vw" : "(max-width: 700px) 92vw, 54vw"}
                alt={m.alt}
                loading="lazy"
                decoding="async"
                draggable={false}
              />
              <span className="fxt-photo-cap">{m.title}</span>
            </li>
          ))}
        </ul>
        <p ref={caption} className="fxt-caption" data-on="false" aria-hidden="true">
          <b>01</b> <span /> <em>/ {String(memoryPosters.length).padStart(2, "0")}</em>
        </p>
      </div>
    </section>
  );
}
