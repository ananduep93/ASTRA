"use client";

/**
 * REELS (2026-12-21 redesign): the three 2026 reels. A sticky stage: the title sits big behind,
 * the middle reel rises and grows from the centre while the two others swing in from the sides,
 * then all three hold in a row, playing muted. Browsers only allow sound after a press, so
 * each reel has one sound button that covers the whole video; only one plays with sound at a time. Videos load nothing heavy before they come near (preload="none" + poster)
 * and pause off screen. Reduced motion: no autoplay, the browser's own controls.
 * Phones: the reels stand in a row; scrolling pans along it, and so does a sideways swipe (swipe.js).
 * On the way out Spider-Man climbs up at the right edge, webs the three reels and pulls them away
 * (scroll-linked, so it reverses). The title is drawn as neon lettering (NeonLogo.jsx). Both from PR 14.
 */
import { useEffect, useRef } from "react";
import { reels } from "@/data/memories";
import { REDUCED_MOTION_QUERY } from "@/lib/motion";
import { addScene, readY, scrollYFor, viewSize } from "./engine";
import { addSwipe } from "./swipe";
import NeonLogo from "./NeonLogo";
import { COPY } from "./copy";

const clamp01 = (t) => (t < 0 ? 0 : t > 1 ? 1 : t);
const easeInOut = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
const easeInOutBack = (v) => (v < 0.5 ? Math.cbrt(v / 4) : 1 - Math.cbrt(2 * (1 - v)) / 2); // easeInOut, read backwards
const span = (p, a, b) => clamp01((p - a) / (b - a));
const easeOut = (t) => 1 - Math.pow(1 - t, 4);
// Extra scroll (in screens) at the end of the section, where the stage stays put until Spider-Man has
// taken every reel. The section heights in fresh.css (.fxr: 380svh / 440svh) include it.
const HOLD = 1.2;
// Phones: the stretch of the scrub (0..1) that pans from the first reel to the last, and the step
// between two reels (share of the screen's width).
const PAN = [0.08, 0.92];
const STEP = 0.65;
// How slowly he pulls the reels in, once the webs are on: 1 = PR 14's speed, higher = more scroll for
// the same movement. His climb and the web shots keep their speed. HOLD >= 0.128 + 0.352 * PULL_SLOW.
const PULL_SLOW = 3;
const WEBS_ON = 0.45; // the point of the exit (0..1) where the webs are on and the pull starts
const easeSoft = (t) => (1 - Math.cos(Math.PI * t)) / 2; // an even pull, no rush in the middle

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
  const climber = useRef(null);
  const ledge = useRef(null);
  const webs = useRef(null);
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

    const strands = [...webs.current.querySelectorAll(".fxr-strand")];
    // The whole pull plays while the stage is stuck (HOLD); then the stage scrolls away with him on it.
    const drawPerch = (S, distance, progress) => {
      const climb = span(distance / height, -0.54, -0.16);
      const step = Math.sin(climb * Math.PI * 3);
      const rise = easeInOut(climb) - step * step * 0.035;
      const settle = easeInOut(span(climb, 0.64, 1));
      const brace = easeInOut(span(progress, 0.46, 0.8));
      const unit = Math.min(1.65, S.vw / 426, height / 510);
      const edgeX = S.vw - 8;
      const edgeY = height * 0.29;
      const ledgeIn = easeOut(span(climb, 0.48, 1));
      ledge.current.setAttribute("transform",
        `translate(${edgeX + 70 * unit * (1 - ledgeIn)} ${edgeY}) scale(${unit})`
      );
      // Mirror the supplied right-facing pose about the planted hand.
      const pose = new DOMMatrix()
        .translate(edgeX, edgeY + height * 0.66 * (1 - rise))
        .scale(unit)
        .translate(-34 + (1 - settle) * (5 + 4 * step), 0)
        .rotate((1 - settle) * (-32 + 9 * step) + 10 * brace)
        .scale(-1, 1)
        .translate(-34, -77);
      climber.current.setAttribute("transform", pose.toString());
      webs.current.style.opacity = span(climb, 0, 0.12);
      return pose.transformPoint({ x: 86, y: 25 });
    };

    const drawExit = (S, progress, wrist) => {
      const phone = S.vw < 700;
      const gather = phone ? easeInOut(span(progress, 0, 0.28)) : 0;
      const pull = easeSoft(span(progress, WEBS_ON, 0.96));
      const anchorX = wrist.x;
      const anchorY = wrist.y;
      const fade = span(progress, 0.83, 0.96);
      title.current.style.opacity = 1 - span(progress, 0.25, 0.95);

      els.forEach((el, i) => {
        const side = i - 1;
        // Fan the phone row back into view before the threads tighten.
        const start = phone ? (i - 2) * S.vw * 0.65 : homes[i];
        const home = start + (side * S.vw * 0.29 - start) * gather;
        const x = home + (anchorX - S.vw / 2 - home) * pull;
        const y = centerY + (anchorY - centerY) * pull;
        const size = phone ? (i === 2 ? 1 : 0.88) * (1 - gather) + 0.44 * gather : 1;
        const scale = size * (1 - 0.94 * pull);
        el.style.opacity = 1 - fade;
        el.style.transform = `translate3d(${x - homes[i]}px,${y - centerY}px,0) rotate(${side * (6 * gather + 32 * pull)}deg) scale(${scale})`;

        const shot = easeOut(span(progress, 0.12 + i * 0.035, 0.34 + i * 0.035));
        const group = strands[i];
        group.style.visibility = shot > 0 && fade < 1 ? "visible" : "hidden";
        group.style.opacity = 1 - fade;
        const dx = S.vw / 2 + x - anchorX;
        const dy = y - anchorY;
        group.setAttribute("transform", `translate(${anchorX} ${anchorY})`);
        // Two loose filaments straighten as the main strand takes the load.
        const tipX = dx * shot;
        const tipY = dy * shot;
        const bow = 18 * shot * (1 - pull);
        group.firstElementChild.setAttribute("d", `M0 0 L${tipX} ${tipY}`);
        group.children[1].setAttribute("d",
          `M0 0 Q${tipX / 2 - bow} ${tipY / 2} ${tipX} ${tipY} Q${tipX / 2 + bow} ${tipY / 2} 0 0`
        );
        const spread = easeOut(span(progress, 0.29 + i * 0.035, 0.45)) * scale;
        group.lastElementChild.setAttribute("transform", `translate(${dx} ${dy}) scale(${spread})`);
      });
    };

    const draw = (S) => {
      if (!title.current) return; // the page is being left (a last frame can still arrive)
      const hold = HOLD * height;
      const distance = S.y - S.top - S.h + height + hold;
      const p = clamp01((S.y - S.top) / (S.h - S.vh - hold)); // the reels' own scrub, before the hold
      const q = (distance / height + 0.16) / 0.64;
      const progress = clamp01(q < WEBS_ON ? q : WEBS_ON + (q - WEBS_ON) / PULL_SLOW);
      const wrist = distance > -0.54 * height ? drawPerch(S, distance, progress) : null;
      if (progress > 0) {
        drawExit(S, progress, wrist);
        return;
      }
      if (!wrist) webs.current.style.opacity = 0;
      for (const strand of strands) strand.style.visibility = "hidden";
      els.forEach((el) => { el.style.opacity = ""; });
      title.current.style.opacity = 1;
      const phone = S.vw < 700;
      if (phone) {
        // Phones: the reels are big (60vw wide) and stand in a row; the scroll pans along it,
        // first reel to last, the one in the middle full size and the others a little smaller.
        // Each reel is placed from its own measured spot (homes, px from the screen centre), so
        // the row is right whatever the layout does: reel c sits in the centre, the others a step
        // to each side. c runs from the first reel (0) to the last (2) over the scroll.
        const step = S.vw * STEP;
        const c = 2 * easeInOut(span(p, ...PAN));
        const rise = easeOut(span(p, 0, 0.12));
        els.forEach((el, i) => {
          const pos = i - c;
          const s = 1 - 0.12 * Math.min(1, Math.abs(pos));
          const x = pos * step - (homes[i] || 0);
          el.style.transform = `translate3d(${x.toFixed(1)}px, ${((1 - rise) * 18).toFixed(2)}vh, 0) scale(${s.toFixed(4)})`;
        });
        title.current.style.transform = `translate3d(${(4 - span(p, 0, 0.9) * 10).toFixed(2)}vw,0,0)`;
        return;
      }
      const t = easeOut(span(p, 0.0, 0.55));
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
      const tt = span(p, 0.0, 0.7);
      title.current.style.transform = `translate3d(${(6 - tt * 8).toFixed(2)}vw,0,0)`;
    };
    // Cache untransformed card centres so the web tips stay attached at every size.
    const homes = [];
    let centerY, height;
    const measure = ({ vw }) => {
      const stage = webs.current.getBoundingClientRect();
      height = stage.height;
      centerY = cards.current.getBoundingClientRect().top - stage.top + cards.current.offsetHeight / 2;
      els.forEach((el, i) => {
        const prev = el.style.transform;
        el.style.transform = "none";
        const r = el.getBoundingClientRect();
        homes[i] = r.left + r.width / 2 - vw / 2;
        el.style.transform = prev;
      });
    };
    const off = addScene(section.current, draw, { onMeasure: measure });
    const el = section.current;
    const offSwipe = addSwipe(webs.current.parentElement, () => {
      if (viewSize.vw >= 700) return null; // wider screens show all three at once
      const top = scrollYFor(el);
      const scrub = el.offsetHeight - viewSize.vh - HOLD * height; // the same p as in draw()
      const toY = (c) => top + scrub * (PAN[0] + (PAN[1] - PAN[0]) * easeInOutBack(c / 2));
      const pos = 2 * easeInOut(span((readY() - top) / scrub, ...PAN));
      return { pos, stops: els.map((_, i) => i), gain: 1 / (viewSize.vw * STEP), toY };
    });
    return () => {
      off();
      offSwipe();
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
          <NeonLogo />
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
        <svg ref={webs} className="fxr-webs" aria-hidden="true">
          {reels.map((r) => (
            <g key={r.src} className="fxr-strand">
              <path strokeWidth="2.5" />
              <path strokeWidth="1" />
              <g>
                {[0, 60, 120, 180, 240, 300].map((angle) => (
                  <path key={angle} transform={`rotate(${angle})`}
                    d="M0 0 L0 -51 M0 -35 Q12 -20 30.31 -17.5 M0 -18 Q6 -10 15.59 -9" />
                ))}
              </g>
            </g>
          ))}
          <g ref={ledge} stroke="none" fill="var(--ink)">
            <path d="M-40 0H0V90L-9 78V28L-40 8Z" />
            <path d="M-54 -4H0V5H-54Z" />
            <path fill="var(--accent)" d="M-52 -2H-4V0H-52Z" />
          </g>
          {/* Pose from Vivek's PR 14. Marvel artwork, source:
              https://wallpapers.com/png/spider-man-crouching-web-shooting-pose-h23lplat9natrgd9.html */}
          <image ref={climber} href="/reels/perch.webp" width="100" height="101" />
        </svg>
      </div>
    </section>
  );
}
