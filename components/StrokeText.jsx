"use client";

/**
 * STROKE TEXT: a title's outline draws on letter by letter, then its fill wipes in.
 * Adapted from React Bits <StrokeText /> (JavaScript + CSS variant, GSAP): same idea and the same
 * GSAP technique (stroke-dashoffset per character tspan, then a clip-path rect wipe), reworked for
 * this site:
 *
 *  - The real HTML title stays in the page (children) and keeps the layout: the SVG is an overlay
 *    on top of it, so there is no layout shift, the text is in the HTML for SEO and assistive tech,
 *    and long names wrap exactly as before (the overlay copies the title's own line breaks, read
 *    from the rendered text, so "E-SPORTS (BGMI, E-FOOTBALL)" fits at 360px like the HTML does).
 *  - Plays ONCE per page load per title (`drawKey`), when it first enters: half of it on screen
 *    (lib/motion.js strokeText). Entry is read with an IntersectionObserver: the mission list moves its rows with
 *    transforms inside a sticky deck, which ScrollTrigger (layout positions) cannot see. Optional
 *    `gate()` must also be true (the list's own rise-in has finished), so it never draws unseen.
 *  - When the fill has landed the outline fades and the HTML title takes over; the overlay is
 *    removed. Nothing redraws afterwards (remounts, the /programs filter, the list <-> detail swap).
 *  - Solid outline only: no dashed / dotted masks, morphology filters, drop shadows or marching
 *    dashes (too heavy on phones). Timings and widths come from lib/motion.js strokeText.
 *  - Phones (under 640px): an outline copy of the title (HTML, text-stroke) wipes on from the
 *    left, then the real title itself wipes in under it: both revealed by transforms alone, so
 *    they are painted once, and the hand-over is seamless (the fill IS the title, with its live
 *    letter spacing). Measured
 *    at 390px with a 4x slower CPU, the per-letter SVG draw repainted every frame (frames of
 *    35-60 ms around each title).
 *  - Reduced motion (or no JS): the title is simply shown, final state.
 */
import { useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import gsap from "gsap";
import { ease as EASE, prefersReducedMotion, strokeText as ST } from "@/lib/motion";
import { colors } from "@/lib/theme";
import "./StrokeText.css";

const drawn = new Set(); // titles already drawn this page load: never again
const PHONE = "(max-width: 639px)";
/** ?stroke=off: plain titles (for measuring frame times with and without the draw). */
const off = () => new URLSearchParams(window.location.search).get("stroke") === "off";

/** The rendered lines of `el` (text, left, baseline), in its own unscaled CSS px. */
function readLines(el) {
  const box = el.getBoundingClientRect();
  const scale = el.offsetWidth ? box.width / el.offsetWidth : 1;
  // The first line's baseline: a zero-size inline-block sits on it.
  const probe = document.createElement("span");
  probe.style.cssText = "display:inline-block;width:0;height:0;vertical-align:baseline";
  el.prepend(probe);
  const base = probe.getBoundingClientRect().top;
  probe.remove();

  const lines = [];
  const range = document.createRange();
  const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
  let cur = null;
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    for (let i = 0; i < n.length; i++) {
      range.setStart(n, i);
      range.setEnd(n, i + 1);
      const r = range.getClientRects()[0];
      const ch = n.data[i];
      if (!r || (!r.width && /\s/.test(ch))) {
        if (cur) cur.text += ch;
        continue;
      }
      if (!cur || Math.abs(r.top - cur.top) > r.height * 0.5) {
        cur = { top: r.top, left: r.left, text: "" };
        lines.push(cur);
      }
      cur.left = Math.min(cur.left, r.left);
      cur.text += ch;
    }
  }
  if (!lines.length) return null;
  const offset = base - lines[0].top; // glyph box top -> baseline
  const upper = getComputedStyle(el).textTransform === "uppercase";
  return {
    w: el.offsetWidth,
    h: el.offsetHeight,
    lines: lines.map((l) => {
      const t = l.text.trim();
      return { x: (l.left - box.left) / scale, y: (l.top + offset - box.top) / scale, text: upper ? t.toUpperCase() : t };
    }),
  };
}

export default function StrokeText({
  text,
  drawKey = text,
  as: Tag = "span",
  className = "",
  children,
  trigger = "scroll", // "scroll": on first entry; "mount": at once
  gate = null, // (root) => boolean: also required before the draw starts
  strokeColor = colors.accent,
  fillColor = "currentColor",
  strokeWidth = ST.strokeWidth,
  strokeWidthPhone = ST.strokeWidthPhone,
  drawDuration = ST.drawDuration,
  fillDelay = ST.fillDelay,
  stagger = ST.stagger,
  ease = EASE.out,
  wipeFrom = "left", // "left" | "right"
  ...rest
}) {
  const root = useRef(null);
  const body = useRef(null); // wraps the real title (children); on phones it IS the fill that wipes in
  const svg = useRef(null);
  const wipe = useRef(null);
  const [geo, setGeo] = useState(null); // the overlay while it draws; null otherwise
  const clipId = `stroke-text-wipe-${useId().replace(/[^a-zA-Z0-9_-]/g, "")}`;

  // Before the first paint: hide the HTML glyphs until this title has drawn (no flash of the
  // finished title, then a redraw). Server HTML and reduced motion keep the plain title.
  useLayoutEffect(() => {
    const el = root.current;
    if (!el || prefersReducedMotion() || drawn.has(drawKey) || off()) return;
    el.dataset.stroke = "pending";
    return () => {
      delete el.dataset.stroke;
    };
  }, [drawKey]);

  // Wait for the entry (and the gate), then measure and draw.
  useEffect(() => {
    const el = root.current;
    if (!el || el.dataset.stroke !== "pending") return;
    let seen = trigger === "mount";
    let started = false;
    // Safety net: GSAP's ticker follows requestAnimationFrame, which a background or throttled tab
    // pauses. A plain timer keeps trying to start the draw so the title never stays hidden.
    let poll = 0;
    const stopPoll = () => {
      clearInterval(poll);
      poll = 0;
    };
    const start = () => {
      if (started || !seen || (gate && !gate(el))) return;
      stopPoll();
      const title = body.current?.firstElementChild?.firstElementChild ?? el;
      if (window.matchMedia(PHONE).matches) {
        // Phones: the real title wipes in, under an outline copy of it (same class: same font and
        // line breaks). No measuring.
        started = true;
        gsap.ticker.remove(start);
        io?.disconnect();
        setGeo({ mode: "wipe", cls: title === el ? "" : title.className, sw: strokeWidthPhone });
        return;
      }
      const g = readLines(title);
      if (!g) {
        if (!poll) poll = setInterval(start, 500); // not measurable yet: try again
        return;
      }
      started = true;
      gsap.ticker.remove(start);
      io?.disconnect();
      const font = getComputedStyle(title);
      setGeo({
        ...g,
        font: {
          fontFamily: font.fontFamily,
          fontSize: font.fontSize,
          fontWeight: font.fontWeight,
          letterSpacing: font.letterSpacing,
        },
        size: parseFloat(font.fontSize) || 64,
        sw: strokeWidth,
        mode: "letters",
      });
    };
    const io =
      trigger === "scroll" && typeof IntersectionObserver !== "undefined"
        ? new IntersectionObserver(
            ([e]) => {
              seen = e.isIntersecting;
              if (seen) {
                gsap.ticker.add(start);
                if (!poll) poll = setInterval(start, 500);
              } else {
                gsap.ticker.remove(start);
                stopPoll();
              }
            },
            { rootMargin: ST.enterMargin, threshold: ST.enterShare }
          )
        : null;
    if (io) io.observe(el);
    else {
      seen = true;
      gsap.ticker.add(start);
      poll = setInterval(start, 500);
    }
    return () => {
      io?.disconnect();
      gsap.ticker.remove(start);
      stopPoll();
    };
  }, [trigger, gate, strokeWidth, strokeWidthPhone]);

  // The draw itself, then the HTML title takes over and the overlay goes.
  //  - "letters" (desktop): an SVG outline drawn letter by letter (stroke-dashoffset, staggered),
  //    then the fill wipes in through a clip rect. GSAP only moves numbers; `paint` writes them in a
  //    ticker callback added after the page's own (the mission list reads its layout each frame
  //    first), so a write never forces style and layout in the middle of a frame.
  //  - "wipe" (phones): an outline copy, then a fill copy, each revealed by two opposite transforms
  //    (the box slides in, its content slides back): painted once, then only moved by the GPU.
  useLayoutEffect(() => {
    const el = root.current;
    if (!geo || !el) return;
    el.dataset.stroke = "drawing";
    const fromRight = wipeFrom === "right";
    const done = () => {
      drawn.add(drawKey);
      delete el.dataset.stroke; // the HTML title shows; the overlay goes
      setGeo(null);
    };
    // Safety net: if the draw has not finished well after it should have (paused ticker, throttled
    // tab), drop the overlay and show the plain title. A timer, not the ticker, so it still fires.
    const nChars = geo.lines ? geo.lines.reduce((a, l) => a + l.text.length, 0) : 0;
    const limit = (drawDuration + stagger * nChars + fillDelay + ST.fill + ST.outlineFade + 2.5) * 1000;
    const failsafe = setTimeout(done, limit);

    if (geo.mode === "wipe") {
      const outBox = el.querySelector(":scope > .stroke-text__wipe");
      const fillBox = body.current;
      if (!outBox || !fillBox) return () => clearTimeout(failsafe);
      el.dataset.strokeMode = "wipe";
      const from = fromRight ? 100 : -100;
      const inner = [outBox.firstElementChild, fillBox.firstElementChild];
      const tl = gsap.timeline({
        onComplete: () => {
          gsap.set([fillBox, ...inner], { clearProps: "transform" });
          delete el.dataset.strokeMode;
          done();
        },
      });
      const reveal = (box, at, dur, how) => {
        tl.fromTo(box, { xPercent: from }, { xPercent: 0, duration: dur, ease: how }, at);
        tl.fromTo(box.firstElementChild, { xPercent: -from }, { xPercent: 0, duration: dur, ease: how }, at);
      };
      reveal(outBox, 0, drawDuration, ease);
      reveal(fillBox, drawDuration + fillDelay, ST.fill, EASE.inOut);
      tl.to(outBox, { opacity: 0, duration: ST.outlineFade, ease: EASE.out }, `>-${ST.outlineFade * 0.5}`);
      return () => {
        clearTimeout(failsafe);
        tl.kill();
        gsap.set([fillBox, ...inner], { clearProps: "transform" });
        delete el.dataset.strokeMode;
      };
    }

    const s = svg.current;
    if (!s) return () => clearTimeout(failsafe);
    const strokes = [...s.querySelectorAll("[data-stroke-char]")];
    const outline = s.querySelector(".stroke-text__stroke");
    const fillRect = wipe.current;
    const dash = Math.max(geo.size * 7, 200);
    const pad = geo.size * 0.2;
    const full = geo.w + pad * 2;
    const n = strokes.length;
    for (const c of strokes) {
      c.style.strokeDasharray = `${dash}`;
      c.style.strokeDashoffset = `${dash}`;
    }
    const shape = gsap.parseEase(ease);
    const span = drawDuration + stagger * Math.max(0, n - 1);
    const v = { t: 0, fill: 0, fade: 1 };
    const last = new Float32Array(n).fill(-1);
    let lastFill = 0;
    let lastFade = 1;
    const paint = () => {
      for (let i = 0; i < n; i++) {
        const p = shape(Math.min(1, Math.max(0, (v.t - i * stagger) / drawDuration)));
        if (p === last[i]) continue; // not started yet, or finished: no write
        last[i] = p;
        strokes[i].style.strokeDashoffset = (dash * (1 - p)).toFixed(1);
      }
      if (v.fill !== lastFill) {
        const w = full * (lastFill = v.fill);
        fillRect.setAttribute("width", w.toFixed(1));
        fillRect.setAttribute("x", (fromRight ? geo.w + pad - w : -pad).toFixed(1));
      }
      if (v.fade !== lastFade) outline.style.opacity = String((lastFade = v.fade));
    };
    gsap.ticker.add(paint);
    const tl = gsap.timeline({ onComplete: done });
    tl.to(v, { t: span, duration: span, ease: "none" }, 0);
    tl.to(v, { fill: 1, duration: ST.fill, ease: EASE.inOut }, drawDuration + fillDelay);
    tl.to(v, { fade: 0, duration: ST.outlineFade, ease: EASE.out }, `>-${ST.outlineFade * 0.5}`);
    return () => {
      clearTimeout(failsafe);
      tl.kill();
      gsap.ticker.remove(paint);
    };
  }, [geo, drawKey, drawDuration, fillDelay, stagger, ease, wipeFrom]);

  const lineSpans = (mark) =>
    geo.lines.map((l, i) => (
      <tspan key={i} x={l.x} y={l.y}>
        {mark
          ? Array.from(l.text).map((c, k) => (
              <tspan key={k} data-stroke-char="">
                {c}
              </tspan>
            ))
          : l.text}
      </tspan>
    ));


  return (
    <Tag ref={root} className={`stroke-text ${className}`.trim()} {...rest}>
      <span ref={body} className="stroke-text__body">
        <span className="stroke-text__body-in">{children}</span>
      </span>
      {geo?.mode === "wipe" && (
        // Phones: an outline copy of the title (same class) in a sliding box, over the real title.
        <span className="stroke-text__wipe" aria-hidden="true">
          <span className="stroke-text__wipe-in">
            <span className={geo.cls} style={{ color: "transparent", WebkitTextStroke: `${geo.sw}px ${strokeColor}` }}>
              {text}
            </span>
          </span>
        </span>
      )}
      {geo?.mode === "letters" && (
        <svg
          ref={svg}
          className="stroke-text__svg"
          width={geo.w}
          height={geo.h}
          viewBox={`0 0 ${geo.w} ${geo.h}`}
          aria-hidden="true"
          focusable="false"
        >
          <defs>
            <clipPath id={clipId} clipPathUnits="userSpaceOnUse">
              <rect ref={wipe} x={0} y={-geo.size} width={0} height={geo.h + geo.size * 2} />
            </clipPath>
          </defs>
          <text
            className="stroke-text__stroke"
            fill="none"
            stroke={strokeColor}
            strokeWidth={geo.sw}
            strokeLinejoin="round"
            strokeLinecap="round"
            style={geo.font}
          >
            {lineSpans(true)}
          </text>
          <text className="stroke-text__fill" fill={fillColor} stroke="none" style={geo.font} clipPath={`url(#${clipId})`}>
            {lineSpans(false)}
          </text>
        </svg>
      )}
    </Tag>
  );
}
