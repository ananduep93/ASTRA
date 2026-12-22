"use client";

/**
 * REELS (2026-12-21 redesign): the three 2026 reels. A sticky stage: the title sits big behind,
 * the middle reel rises and grows from the centre while the two others swing in from the sides,
 * then all three hold in a row, playing muted. Browsers only allow sound after a press, so
 * each reel has one sound button that covers the whole video; only one plays with sound at a time. Videos load nothing heavy before they come near (preload="none" + poster)
 * and pause off screen. Reduced motion: no autoplay, the browser's own controls.
 */
import { useEffect, useRef } from "react";
import { reels } from "@/data/memories";
import { REDUCED_MOTION_QUERY } from "@/lib/motion";
import { addScene } from "./engine";
import { COPY } from "./copy";

const clamp01 = (t) => (t < 0 ? 0 : t > 1 ? 1 : t);
const easeInOut = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
const span = (p, a, b) => clamp01((p - a) / (b - a));
const easeOut = (t) => 1 - Math.pow(1 - t, 4);

/** A small speaker: crossed out while muted, with waves while the reel plays aloud. */
function Speaker({ on }) {
  return (
    <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M4 9.5v5h3.5L12 18.5v-13L7.5 9.5z" fill="currentColor" />
      <path d={on ? "M15.5 9a4.2 4.2 0 0 1 0 6M18.3 6.5a8 8 0 0 1 0 11" : "m16 9.5 5 5m0-5-5 5"} />
    </svg>
  );
}

export default function ReelStage() {
  const section = useRef(null);
  const cards = useRef(null);
  const title = useRef(null);

  useEffect(() => {
    const reduced = window.matchMedia(REDUCED_MOTION_QUERY).matches;
    const els = [...cards.current.querySelectorAll(".fxr-reel")];
    const vids = els.map((e) => e.querySelector("video"));
    if (reduced) {
      vids.forEach((v) => (v.controls = true));
      return undefined;
    }
    // Play muted while on screen; pause when off.
    const io = new IntersectionObserver(
      (entries) => {
        for (const e of entries) {
          const v = e.target.querySelector("video");
          if (e.isIntersecting) {
            v.preload = "auto";
            v.play().catch(() => {});
          } else {
            v.pause();
            v.muted = true;
            e.target.dataset.sound = "false";
          }
        }
      },
      { threshold: 0.35 }
    );
    els.forEach((e) => io.observe(e));

    const draw = (S) => {
      const phone = S.vw < 700;
      if (phone) {
        // Phones: the reels are big (60vw wide) and stand in a row; the scroll pans along it,
        // first reel to last, the one in the middle full size and the others a little smaller.
        // Each reel is placed from its own measured spot (homes, px from the screen centre), so
        // the row is right whatever the layout does: reel c sits in the centre, the others a step
        // to each side. c runs from the first reel (0) to the last (2) over the scroll.
        const step = S.vw * 0.65;
        const c = 2 * easeInOut(span(S.p, 0.08, 0.92));
        const rise = easeOut(span(S.p, 0, 0.12));
        els.forEach((el, i) => {
          const pos = i - c;
          const s = 1 - 0.12 * Math.min(1, Math.abs(pos));
          const x = pos * step - (homes[i] || 0);
          el.style.transform = `translate3d(${x.toFixed(1)}px, ${((1 - rise) * 18).toFixed(2)}vh, 0) scale(${s.toFixed(4)})`;
        });
        title.current.style.transform = `translate3d(${(4 - span(S.p, 0, 0.9) * 10).toFixed(2)}vw,0,0)`;
        return;
      }
      const t = easeOut(span(S.p, 0.0, 0.55));
      els.forEach((el, i) => {
        const side = i - 1; // -1, 0, 1
        let x;
        let y;
        let r;
        let s;
        if (side === 0) {
          x = 0;
          y = (1 - t) * 40;
          r = 0;
          s = 0.55 + 0.45 * t;
        } else {
          x = side * (1 - t) * (phone ? 70 : 60); // vw, from off to the side
          y = (1 - t) * 30;
          r = side * (1 - t) * 18;
          s = 0.8 + 0.2 * t;
        }
        el.style.transform = `translate3d(${x.toFixed(2)}vw, ${y.toFixed(2)}vh, 0) rotate(${r.toFixed(2)}deg) scale(${s.toFixed(4)})`;
      });
      const tt = span(S.p, 0.0, 0.7);
      title.current.style.transform = `translate3d(${(6 - tt * 8).toFixed(2)}vw,0,0)`;
    };
    // Where each reel sits with no transform, as px from the screen centre (phones only).
    const homes = [];
    const measure = () => {
      els.forEach((el, i) => {
        const prev = el.style.transform;
        el.style.transform = "none";
        const r = el.getBoundingClientRect();
        homes[i] = r.left + r.width / 2 - window.innerWidth / 2;
        el.style.transform = prev;
      });
    };
    const off = addScene(section.current, draw, { onMeasure: measure });
    return () => {
      off();
      io.disconnect();
    };
  }, []);

  const toggleSound = (e) => {
    const reel = e.currentTarget.closest(".fxr-reel");
    const v = reel.querySelector("video");
    const on = v.muted;
    for (const other of cards.current.querySelectorAll(".fxr-reel")) {
      const ov = other.querySelector("video");
      ov.muted = true;
      other.dataset.sound = "false";
    }
    v.muted = !on;
    reel.dataset.sound = on ? "true" : "false";
    if (on) v.play().catch(() => {});
  };

  return (
    <section ref={section} className="fxr" data-tone="dark" aria-labelledby="fxr-title">
      <div className="fxr-stage">
        <h2 id="fxr-title" ref={title} className="fxr-title">
          {COPY.reels.title.map((l) => (
            <span key={l}>{l}</span>
          ))}
        </h2>
        <ul ref={cards} className="fxr-reels">
          {reels.map((r) => (
            <li key={r.src} className="fxr-reel" data-sound="false">
              <video src={r.src} poster={r.poster} muted loop playsInline preload="none" aria-label={r.label} />
              <button type="button" className="fxr-sound" onClick={toggleSound}>
                <span className="fxr-sound-on"><Speaker />{COPY.reels.sound}</span>
                <span className="fxr-sound-off"><Speaker on />{COPY.reels.mute}</span>
              </button>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
