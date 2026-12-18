"use client";

/**
 * A paragraph whose words brighten one after another as you scroll through it.
 * Adapted from React Bits' ScrollReveal (2026-12-18) to the ASTRA rules:
 *  - Opacity only (no blur, tilt or colour change: they repaint every frame); timing from
 *    lib/motion.js (scrollReveal). Scrubbed by the scroll, so scrolling back dims the words again.
 *  - Reduced motion: no effect, the text is simply there.
 *  - The server HTML shows the text fully (no JS = still readable); words dim only once the page
 *    is interactive, by which time this paragraph is far below the first screen.
 *  - It stays real text (words in spans, spaces between them), so screen readers and search read
 *    it normally.
 * `parts`: the text in pieces, each with its own class (e.g. a brighter lead, a softer rest).
 */
import { useEffect, useLayoutEffect, useMemo, useRef } from "react";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { scrollReveal as SR, REDUCED_MOTION_QUERY } from "@/lib/motion";

const useIsoLayout = typeof window !== "undefined" ? useLayoutEffect : useEffect;
const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);

export default function ScrollReveal({ parts, as: Tag = "p", className = "" }) {
  const root = useRef(null);

  // [{ word, className }] with the spaces kept between them.
  const words = useMemo(
    () =>
      parts.flatMap((p) =>
        String(p.text)
          .split(/\s+/)
          .filter(Boolean)
          .map((word) => ({ word, className: p.className || "" }))
      ),
    [parts]
  );

  useIsoLayout(() => {
    const el = root.current;
    if (!el) return undefined;
    gsap.registerPlugin(ScrollTrigger);
    const pieces = [...el.querySelectorAll(".scroll-reveal-word")];
    const mm = gsap.matchMedia();
    mm.add("(prefers-reduced-motion: no-preference)", () => {
      const last = pieces.map(() => -1);
      const total = SR.span + Math.max(0, pieces.length - 1) * SR.gap;
      const render = (p) => {
        const at = p * total;
        pieces.forEach((piece, i) => {
          const t = clamp01((at - i * SR.gap) / SR.span);
          const o = +(SR.baseOpacity + (1 - SR.baseOpacity) * t).toFixed(3);
          if (o === last[i]) return;
          last[i] = o;
          piece.style.opacity = o >= 1 ? "" : String(o);
        });
      };
      render(0);
      const st = ScrollTrigger.create({
        trigger: el,
        start: SR.start,
        end: SR.end,
        onUpdate: (self) => render(self.progress),
        onRefresh: (self) => render(self.progress),
      });
      return () => {
        st.kill();
        pieces.forEach((piece) => {
          piece.style.opacity = "";
        });
      };
    });
    return () => mm.revert();
  }, [words]);

  // Real text: each word a span, a plain space between words (not inside the spans).
  const out = [];
  words.forEach((w, i) => {
    if (i) out.push(" ");
    out.push(
      <span key={i} className={`scroll-reveal-word ${w.className}`.trim()}>
        {w.word}
      </span>
    );
  });
  return (
    <Tag ref={root} className={`scroll-reveal ${className}`.trim()}>
      {out}
    </Tag>
  );
}
