"use client";

/**
 * The footer's "ASTRA 2027" wordmark with pressure: the letters thin out under the mouse and a
 * click sends a ripple through them. Adapted from React Bits' TextPressure (MIT, ported from
 * Juan Fuentes' "Compressa" pen), rewritten for this site:
 *  - our display font (Big Shoulders, a weight axis only) instead of a third, downloaded font;
 *  - values from lib/motion.js footerPressure; the reveal (Footer.jsx) still moves .footer-word-in;
 *  - each letter's cell is fixed to its resting width, so a thinner letter never moves its
 *    neighbours (no reflow, only the changed letters repaint);
 *  - mouse only, runs only while the wordmark is on screen and something is moving;
 *    touch and reduced motion keep the still wordmark.
 */
import { useEffect, useRef } from "react";
import { footerPressure as P, REDUCED_MOTION_QUERY } from "@/lib/motion";

const FINE_POINTER = "(hover: hover) and (pointer: fine)";
const WORDS = ["ASTRA", "2027"];
const clamp01 = (v) => Math.min(1, Math.max(0, v));

export default function FooterWordmark({ id }) {
  const title = useRef(null);

  useEffect(() => {
    const h = title.current;
    if (!h) return undefined;
    if (!window.matchMedia(FINE_POINTER).matches || window.matchMedia(REDUCED_MOTION_QUERY).matches) return undefined;
    const cells = [...h.querySelectorAll(".pw-ch")];
    const applied = cells.map(() => P.restWeight);
    const centers = cells.map(() => ({ x: 0, y: 0 }));
    const pointer = { x: 0, y: 0, in: false };
    const point = { x: 0, y: 0 };
    const ripples = [];
    let width = 1;
    let visible = false;
    let raf = 0;
    let last = 0;

    // Fix each cell to its resting width (a lighter letter then never moves its neighbours).
    const measure = () => {
      cells.forEach((c, i) => {
        c.style.width = "";
        c.style.fontVariationSettings = "";
        applied[i] = P.restWeight;
      });
      const widths = cells.map((c) => c.getBoundingClientRect().width);
      cells.forEach((c, i) => (c.style.width = `${widths[i]}px`));
    };

    const tick = (now) => {
      raf = 0;
      const dt = last ? Math.min(0.064, (now - last) / 1000) : 1 / 60;
      last = now;
      const follow = 1 - Math.exp(-dt / P.smoothing);
      point.x += (pointer.x - point.x) * follow;
      point.y += (pointer.y - point.y) * follow;
      while (ripples.length && (now - ripples[0].t) / 1000 > P.rippleLife) ripples.shift();

      // Reads first (the footer moves as it rises, so read where the letters are now), then writes.
      width = Math.max(1, h.getBoundingClientRect().width);
      cells.forEach((c, i) => {
        const r = c.getBoundingClientRect();
        centers[i].x = r.left + r.width / 2;
        centers[i].y = r.top + r.height / 2;
      });
      const reach = width * P.radius;
      const band = Math.max(width * 0.14, 32);
      let busy = false;
      cells.forEach((c, i) => {
        const cx = centers[i].x;
        const cy = centers[i].y;
        let p = pointer.in ? clamp01(1 - Math.hypot(point.x - cx, point.y - cy) / reach) : 0;
        for (const r of ripples) {
          const age = (now - r.t) / 1000;
          const off = (Math.hypot(r.x - cx, r.y - cy) - age * width * P.rippleSpeed) / band;
          if (off <= -1 || off >= 1) continue;
          const fade = 1 - age / P.rippleLife;
          const swell = (1 - off * off) ** 2 * fade * fade * Math.min(1, age / 0.06);
          p = 1 - (1 - p) * (1 - swell);
        }
        const w = Math.round(P.restWeight - (P.restWeight - P.pressedWeight) * p);
        if (w !== applied[i]) {
          applied[i] = w;
          c.style.fontVariationSettings = w === P.restWeight ? "" : `"wght" ${w}`;
          busy = true;
        }
      });
      const moving = Math.abs(pointer.x - point.x) > 0.2 || Math.abs(pointer.y - point.y) > 0.2;
      if (visible && (moving || ripples.length || busy)) raf = requestAnimationFrame(tick);
      else last = 0;
    };
    const wake = () => {
      if (!raf && visible) raf = requestAnimationFrame(tick);
    };

    const onMove = (e) => {
      if (e.pointerType !== "mouse") return;
      if (!pointer.in) {
        point.x = e.clientX; // the pressure starts where the mouse enters, not from the last spot
        point.y = e.clientY;
      }
      pointer.x = e.clientX;
      pointer.y = e.clientY;
      pointer.in = true;
      wake();
    };
    const onLeave = () => {
      pointer.in = false;
      wake();
    };
    const onDown = (e) => {
      if (!P.ripple || e.pointerType !== "mouse") return;
      ripples.push({ x: e.clientX, y: e.clientY, t: performance.now() });
      if (ripples.length > P.maxRipples) ripples.shift();
      wake();
    };

    const io = new IntersectionObserver(([e]) => {
      visible = e.isIntersecting;
      if (visible) {
        measure();
        window.addEventListener("pointermove", onMove, { passive: true });
        wake();
      } else {
        window.removeEventListener("pointermove", onMove);
        pointer.in = false;
      }
    });
    io.observe(h);
    const ro = new ResizeObserver(() => visible && measure());
    ro.observe(h);
    document.fonts?.ready.then(() => visible && measure());
    document.documentElement.addEventListener("mouseleave", onLeave);
    h.addEventListener("pointerdown", onDown);

    return () => {
      cancelAnimationFrame(raf);
      io.disconnect();
      ro.disconnect();
      window.removeEventListener("pointermove", onMove);
      document.documentElement.removeEventListener("mouseleave", onLeave);
      h.removeEventListener("pointerdown", onDown);
      cells.forEach((c) => {
        c.style.width = "";
        c.style.fontVariationSettings = "";
      });
    };
  }, []);

  return (
    <h2 ref={title} id={id} className="footer-word" aria-label={WORDS.join(" ")}>
      {WORDS.map((word) => (
        <span key={word} className="footer-word-mask" aria-hidden="true">
          <span className="footer-word-in">
            {Array.from(word).map((ch, i) => (
              <span key={i} className="pw-ch">
                {ch}
              </span>
            ))}
          </span>
        </span>
      ))}
    </h2>
  );
}
