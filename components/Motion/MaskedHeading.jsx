"use client";

/**
 * A big heading whose letters are windows onto a photo or a looping (muted) video.
 * Adapted from React Bits' MaskedHeading (2026-12-18) to the ASTRA rules:
 *  - Timing, easing and distances come from lib/motion.js (maskedHeading).
 *  - Transform only: the letters rise (or grow) into place ONCE when the heading reaches the
 *    screen; on a mouse, the picture slides a little under the letters. No idle drift, no
 *    spotlight mask and no blur (they repaint every frame): the loop runs only while something
 *    is still moving, then stops.
 *  - A video plays only while the heading is on screen and loads nothing before that.
 *  - Reduced motion: no rise, no parallax, the video stays on its poster.
 *  - Before the page is interactive (server HTML) the heading is plain white text, so it is never
 *    invisible; the windowed letters take over once they are measured.
 *  - Screen readers get the heading text once (the drawn letters are hidden from them).
 * Font, size and case come from the caller's CSS class (the display font, uppercase text).
 */
import { useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from "react";
import gsap from "gsap";
import { maskedHeading as MH, ease as EASE, REDUCED_MOTION_QUERY } from "@/lib/motion";
import "./MaskedHeading.css";

const useIsoLayout = typeof window !== "undefined" ? useLayoutEffect : useEffect;
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const FINE_POINTER = "(hover: hover) and (pointer: fine)";

export default function MaskedHeading({
  text,
  tag: Tag = "h2",
  mediaType = "image",
  src,
  poster,
  reveal = "rise", // "rise" (words come up from below their line) or "scale" (letters grow in)
  outline = true,
  className = "",
  ...rest
}) {
  const rootRef = useRef(null);
  const measureRef = useRef(null);
  const mediaRef = useRef(null);
  const videoRef = useRef(null);
  const wordRefs = useRef([]);
  const baseRefs = useRef([]);
  const glyphRefs = useRef([]);
  const lineRefs = useRef([]);
  const boxesRef = useRef([]);
  const statesRef = useRef([]);
  const lastTransform = useRef("");
  // The photo loads once the heading is within a screen of view. (Not loading="lazy": inside the
  // letters' clip-path Chrome's lazy loader can miss that it is on screen and never fetch it.)
  const [near, setNear] = useState(false);

  const clipId = `mh-${useId().replace(/[^a-zA-Z0-9_-]/g, "")}`;
  // The text exactly as drawn (the caller's CSS may uppercase the measure span; SVG text does not
  // follow text-transform reliably, so the letters are uppercased here when the class asks for it).
  const shown = String(text).toUpperCase();
  const words = useMemo(() => shown.split(/\s+/).filter(Boolean), [shown]);
  const glyphs = useMemo(() => words.flatMap((word, w) => Array.from(word).map((char) => ({ char, w }))), [words]);

  // The picture's offset under the letters (px), and where it is heading.
  const off = useRef({ x: 0, y: 0, tx: 0, ty: 0 });

  const place = useCallback(() => {
    const root = rootRef.current;
    const media = mediaRef.current;
    if (!root || !media) return;
    const o = off.current;
    const maxX = ((MH.fillScale - 1) / 2) * root.clientWidth;
    const maxY = ((MH.fillScale - 1) / 2) * root.clientHeight;
    const t = `translate3d(${clamp(o.x, -maxX, maxX).toFixed(1)}px, ${clamp(o.y, -maxY, maxY).toFixed(1)}px, 0) scale(${MH.fillScale})`;
    if (t !== lastTransform.current) {
      lastTransform.current = t;
      media.style.transform = t;
    }
  }, []);

  // Each letter of the clip path: its rise / growth from statesRef (identity once settled).
  const renderGlyphs = useCallback(() => {
    const boxes = boxesRef.current;
    const states = statesRef.current;
    for (let i = 0; i < glyphRefs.current.length; i += 1) {
      const glyph = glyphRefs.current[i];
      if (!glyph) continue;
      const box = boxes[i];
      const st = states[i];
      if (!box || !st || (st.y === 0 && st.s === 1)) {
        if (glyph.hasAttribute("transform")) glyph.removeAttribute("transform");
        continue;
      }
      const s = Math.max(st.s, 0.0001);
      const tx = box.cx * (1 - s);
      const ty = box.cy * (1 - s) + st.y;
      glyph.setAttribute("transform", `translate(${tx.toFixed(2)} ${ty.toFixed(2)}) scale(${s.toFixed(4)})`);
    }
  }, []);

  // Measure where every letter sits in the real (invisible) text and place the SVG letters there.
  const sync = useCallback(() => {
    const root = rootRef.current;
    const measure = measureRef.current;
    if (!root || !measure) return;
    const cs = window.getComputedStyle(measure);
    const fontPx = parseFloat(cs.fontSize) || 48;
    const range = document.createRange();
    const boxes = [];
    let index = 0;
    for (let w = 0; w < wordRefs.current.length; w += 1) {
      const box = wordRefs.current[w];
      const base = baseRefs.current[w];
      const node = box?.firstChild;
      if (!box || !base || !node || node.nodeType !== 3) {
        index += Array.from(box?.textContent ?? "").length;
        continue;
      }
      const boxRect = box.getBoundingClientRect();
      const baseline = base.offsetTop;
      let offset = 0;
      for (const char of Array.from(node.data)) {
        range.setStart(node, offset);
        range.setEnd(node, offset + char.length);
        offset += char.length;
        const r = range.getBoundingClientRect();
        const x = box.offsetLeft + (r.left - boxRect.left);
        boxes[index] = { x, y: baseline, cx: x + r.width / 2, cy: baseline - fontPx * 0.36 };
        index += 1;
      }
    }
    boxesRef.current = boxes;
    for (let i = 0; i < boxes.length; i += 1) {
      const box = boxes[i];
      for (const el of [glyphRefs.current[i], lineRefs.current[i]]) {
        if (!el || !box) continue;
        el.setAttribute("x", box.x.toFixed(2));
        el.setAttribute("y", `${box.y}`);
        el.style.fontFamily = cs.fontFamily;
        el.style.fontSize = cs.fontSize;
        el.style.fontWeight = cs.fontWeight;
      }
    }
    root.dataset.ready = "true"; // CSS: the plain text hides, the windowed letters show
    renderGlyphs();
    place();
  }, [place, renderGlyphs]);

  // Size changes and late fonts re-measure; the video plays only on screen; mouse parallax.
  useEffect(() => {
    const root = rootRef.current;
    if (!root) return undefined;
    let alive = true;
    const reduced = window.matchMedia(REDUCED_MOTION_QUERY).matches;
    const fine = window.matchMedia(FINE_POINTER).matches;

    const ro = new ResizeObserver(() => sync());
    ro.observe(root);
    document.fonts?.ready.then(() => alive && sync()).catch(() => {});

    const video = videoRef.current;
    const io = new IntersectionObserver(([e]) => {
      if (!video || reduced) return;
      if (e.isIntersecting) video.play().catch(() => {});
      else video.pause();
    });
    io.observe(root);

    // The picture eases toward the mouse; the loop stops once it has arrived.
    let raf = 0;
    let last = 0;
    const o = off.current;
    const frame = (now) => {
      raf = 0;
      const dt = last ? Math.min(0.05, (now - last) / 1000) : 1 / 60;
      last = now;
      const k = 1 - Math.exp(-dt / MH.follow);
      o.x += (o.tx - o.x) * k;
      o.y += (o.ty - o.y) * k;
      place();
      if (Math.abs(o.tx - o.x) > 0.1 || Math.abs(o.ty - o.y) > 0.1) raf = requestAnimationFrame(frame);
      else last = 0;
    };
    const wake = () => {
      if (!raf && alive) raf = requestAnimationFrame(frame);
    };
    const onMove = (e) => {
      const r = root.getBoundingClientRect();
      const nx = clamp(((e.clientX - r.left) / (r.width || 1)) * 2 - 1, -1, 1);
      const ny = clamp(((e.clientY - r.top) / (r.height || 1)) * 2 - 1, -1, 1);
      o.tx = -nx * MH.parallax;
      o.ty = -ny * MH.parallax;
      wake();
    };
    const onLeave = () => {
      o.tx = 0;
      o.ty = 0;
      wake();
    };
    const parallax = fine && !reduced;
    if (parallax) {
      root.addEventListener("pointermove", onMove);
      root.addEventListener("pointerleave", onLeave);
    }
    return () => {
      alive = false;
      cancelAnimationFrame(raf);
      ro.disconnect();
      io.disconnect();
      if (parallax) {
        root.removeEventListener("pointermove", onMove);
        root.removeEventListener("pointerleave", onLeave);
      }
    };
  }, [place, sync]);

  useIsoLayout(() => {
    sync();
  }, [sync, words]);

  useEffect(() => {
    const root = rootRef.current;
    if (!root || mediaType === "video") return undefined;
    const io = new IntersectionObserver(
      (entries) => {
        if (!entries.some((e) => e.isIntersecting)) return;
        io.disconnect();
        setNear(true);
      },
      { rootMargin: "100% 0px 100% 0px" }
    );
    io.observe(root);
    return () => io.disconnect();
  }, [mediaType]);

  // The entrance: letters wait below their line (or at zero size) until the heading is on screen.
  useIsoLayout(() => {
    const root = rootRef.current;
    if (!root) return undefined;
    const states = glyphs.map(() => ({ y: 0, s: 1 }));
    statesRef.current = states;
    if (!states.length || window.matchMedia(REDUCED_MOTION_QUERY).matches) {
      renderGlyphs();
      return undefined;
    }
    const em = () => parseFloat(window.getComputedStyle(root).fontSize) || 48;
    const from = () => (reveal === "scale" ? { y: em() * 0.1, s: 0 } : { y: em() * 1.15, s: 1 });
    states.forEach((st) => Object.assign(st, from()));
    renderGlyphs();
    let tween = null;
    const io = new IntersectionObserver(
      (entries) => {
        if (!entries.some((e) => e.isIntersecting)) return;
        io.disconnect();
        tween = gsap.fromTo(states, from(), {
          y: 0,
          s: 1,
          duration: MH.duration,
          ease: EASE[MH.ease],
          stagger: reveal === "scale" ? (i) => i * MH.stagger * 0.35 : (i) => glyphs[i].w * MH.stagger,
          onUpdate: renderGlyphs,
        });
      },
      { threshold: MH.revealAt }
    );
    io.observe(root);
    return () => {
      io.disconnect();
      tween?.kill();
    };
  }, [reveal, glyphs, renderGlyphs]);

  return (
    <Tag ref={rootRef} className={`masked-heading ${className}`.trim()} {...rest}>
      <span className="masked-heading__sr">{text}</span>
      <span ref={measureRef} className="masked-heading__measure" aria-hidden="true">
        {words.map((word, i) => (
          <span
            key={`${word}-${i}`}
            ref={(el) => {
              wordRefs.current[i] = el;
            }}
            className="masked-heading__word"
          >
            {word}
            <i
              ref={(el) => {
                baseRefs.current[i] = el;
              }}
              className="masked-heading__baseline"
            />
          </span>
        ))}
      </span>

      <svg className="masked-heading__defs" aria-hidden="true" focusable="false">
        <defs>
          <clipPath id={clipId} clipPathUnits="userSpaceOnUse">
            {glyphs.map((glyph, i) => (
              <text
                key={i}
                ref={(el) => {
                  glyphRefs.current[i] = el;
                }}
              >
                {glyph.char}
              </text>
            ))}
          </clipPath>
        </defs>
      </svg>

      <span className="masked-heading__clip" aria-hidden="true" style={{ clipPath: `url(#${clipId})` }}>
        <span
          ref={mediaRef}
          className="masked-heading__media"
          style={{ filter: `brightness(${MH.brightness})`, transform: `scale(${MH.fillScale})` }}
        >
          {mediaType === "video" ? (
            <video
              ref={videoRef}
              className="masked-heading__source"
              src={src}
              poster={poster}
              muted
              loop
              playsInline
              preload="none"
              tabIndex={-1}
            />
          ) : (
            // eslint-disable-next-line @next/next/no-img-element -- decorative fill inside the letters
            <img className="masked-heading__source" src={near ? src : undefined} alt="" decoding="async" draggable={false} />
          )}
        </span>
      </span>

      {outline ? (
        <svg
          className="masked-heading__outline"
          aria-hidden="true"
          focusable="false"
          style={{ stroke: `color-mix(in srgb, currentColor ${MH.outlineAlpha * 100}%, transparent)` }}
        >
          {glyphs.map((glyph, i) => (
            <text
              key={i}
              ref={(el) => {
                lineRefs.current[i] = el;
              }}
            >
              {glyph.char}
            </text>
          ))}
        </svg>
      ) : null}
    </Tag>
  );
}
