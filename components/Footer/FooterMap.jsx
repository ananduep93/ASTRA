"use client";

/**
 * The footer's Google map, loaded only when it is wanted. Google's embed is heavy: starting it costs
 * a 100-180 ms frame (measured while scrolling), and once running it keeps using CPU even off
 * screen. So the iframe is mounted only when the map is on screen AND the page has stopped moving
 * for footerMotion.mapIdleMs, and removed again once it is far away (footerMotion.mapKeepPx).
 * Until then (and with no JavaScript) a quiet placeholder holds its place.
 */
import { useEffect, useRef, useState } from "react";
import { footerMotion as FM } from "@/lib/motion";

export default function FooterMap({ src, title }) {
  const box = useRef(null);
  const [on, setOn] = useState(false);

  useEffect(() => {
    const el = box.current;
    if (!el) return;
    let near = false;
    let idle = 0;
    const arm = () => {
      clearTimeout(idle);
      if (near) idle = setTimeout(() => setOn(true), FM.mapIdleMs);
    };
    // Each scroll restarts the wait: the map starts only once the page is still.
    const onScroll = () => near && arm();
    const seen = new IntersectionObserver(([e]) => {
      near = e.isIntersecting;
      if (near) arm();
      else clearTimeout(idle);
    });
    // Far away (this many px off screen): drop the iframe, it stops using the CPU.
    const far = new IntersectionObserver(([e]) => !e.isIntersecting && setOn(false), {
      rootMargin: `${FM.mapKeepPx}px 0px`,
    });
    seen.observe(el);
    far.observe(el);
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      clearTimeout(idle);
      seen.disconnect();
      far.disconnect();
      window.removeEventListener("scroll", onScroll);
    };
  }, []);

  return (
    <div ref={box} className="footer-map" data-on={on ? "true" : "false"}>
      {on && <iframe src={src} title={title} referrerPolicy="no-referrer-when-downgrade" />}
    </div>
  );
}
