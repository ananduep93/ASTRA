"use client";

/**
 * Image trail: moving the mouse over the area leaves a trail of photos that pop in and fade.
 * Adapted from React Bits' ImageTrail (MIT): rewritten on our motion config (lib/motion.js
 * `memories.trail`, ease / duration), transform + opacity only (no filter), mouse only.
 * Touch screens and reduced motion never run it (the parent shows a static row instead).
 */
import { useEffect, useRef } from "react";
import gsap from "gsap";
import { ease, memories as MEM, REDUCED_MOTION_QUERY } from "@/lib/motion";

const T = MEM.trail;

function createTrail(box) {
  const images = Array.from(box.querySelectorAll("[data-trail]")).map((el) => ({ el, inner: el.firstElementChild }));
  if (!images.length) return () => {};
  const mouse = { x: 0, y: 0 };
  const last = { x: 0, y: 0 };
  const cache = { x: 0, y: 0 };
  let started = false;
  let raf = 0;
  let index = -1;
  let z = 1;

  const spawn = () => {
    index = (index + 1) % images.length;
    const { el, inner } = images[index];
    const w = el.offsetWidth;
    const h = el.offsetHeight;
    const tilt = gsap.utils.random(-T.rotation, T.rotation);
    gsap.killTweensOf([el, inner]);
    gsap
      .timeline()
      .fromTo(
        el,
        { opacity: 1, scale: T.appearScale, zIndex: ++z, x: cache.x - w / 2, y: cache.y - h / 2, rotation: tilt },
        { scale: 1, x: mouse.x - w / 2, y: mouse.y - h / 2, rotation: tilt * 0.4, duration: T.enter, ease: ease.out },
        0
      )
      .fromTo(inner, { scale: T.zoom }, { scale: 1, duration: T.enter, ease: ease.out }, 0)
      .to(el, { opacity: 0, scale: T.exitScale, duration: T.exit, ease: ease.out }, T.lifetime);
  };

  const loop = () => {
    raf = 0;
    cache.x += (mouse.x - cache.x) * T.lerp;
    cache.y += (mouse.y - cache.y) * T.lerp;
    if (Math.hypot(mouse.x - last.x, mouse.y - last.y) > T.threshold) {
      spawn();
      last.x = mouse.x;
      last.y = mouse.y;
    }
    if (Math.abs(cache.x - mouse.x) > 0.5 || Math.abs(cache.y - mouse.y) > 0.5) raf = requestAnimationFrame(loop);
  };

  const onMove = (e) => {
    if (e.pointerType !== "mouse") return;
    const r = box.getBoundingClientRect();
    mouse.x = e.clientX - r.left;
    mouse.y = e.clientY - r.top;
    if (!started) {
      started = true;
      cache.x = last.x = mouse.x;
      cache.y = last.y = mouse.y;
    }
    if (!raf) raf = requestAnimationFrame(loop);
  };

  // Listen on the parent: the reels sit above the trail, and moving over them still counts.
  const area = box.parentElement ?? box;
  area.addEventListener("pointermove", onMove);
  return () => {
    cancelAnimationFrame(raf);
    area.removeEventListener("pointermove", onMove);
    images.forEach(({ el, inner }) => gsap.killTweensOf([el, inner]));
  };
}

export default function ImageTrail({ items, className = "" }) {
  const box = useRef(null);
  useEffect(() => {
    if (!box.current || window.matchMedia(REDUCED_MOTION_QUERY).matches) return undefined;
    return createTrail(box.current);
  }, [items]);

  return (
    <div ref={box} className={`trail ${className}`.trim()} aria-hidden="true">
      {items.map((src) => (
        <div className="trail-img" data-trail="" key={src}>
          <div className="trail-img-in" style={{ backgroundImage: `url(${src})` }} />
        </div>
      ))}
    </div>
  );
}
