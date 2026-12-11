"use client";

/**
 * A particle figure for a program's detail view: a generic pose with a web thread, drawn as
 * dots. It is its own layer over the poster (the poster's own dot effect is unchanged).
 *
 * How it works: the outline paths below are sampled with getPointAtLength into dots once on
 * mount. The dots fade in with a short stagger (CSS opacity + transform only, see .motif-figure
 * in globals.css). Fewer dots on phones. Reduced motion: the dots simply show.
 *
 * The figure is an original generic pose (no character, logo or likeness).
 * Coordinates are on a 100 x 100 grid.
 */
import { useLayoutEffect, useRef, useState } from "react";

const LINES = [
  "M42 22 a8 8 0 1 0 16 0 a8 8 0 1 0 -16 0 Z", // head
  "M40 32 L60 32 L62 62 L38 62 Z", // torso
  "M40 60 L49 60 L46 92 L39 92 Z", // left leg
  "M51 60 L60 60 L61 92 L54 92 Z", // right leg
  "M58 36 L84 14 L86 18 L61 42 Z", // arm reaching up-right
  "M85 15 L99 1", // web thread
];

/** Dots spread along every path in proportion to its length (`count` in total). */
function sampleDots(paths, count) {
  const lens = paths.map((p) => p.getTotalLength());
  const total = lens.reduce((a, b) => a + b, 0);
  const out = [];
  paths.forEach((p, i) => {
    const n = Math.max(2, Math.round((count * lens[i]) / total));
    for (let k = 0; k < n; k++) {
      const pt = p.getPointAtLength((lens[i] * k) / n);
      out.push([pt.x, pt.y]);
    }
  });
  return out;
}

export default function MotifFigure() {
  const refs = useRef([]);
  const [dots, setDots] = useState(null);

  useLayoutEffect(() => {
    const phone = window.matchMedia("(max-width: 600px)").matches;
    setDots(sampleDots(refs.current.filter(Boolean), phone ? 80 : 120));
  }, []);

  return (
    <svg className="motif-figure" viewBox="0 0 100 100" aria-hidden="true" focusable="false">
      {LINES.map((d, i) => (
        <path key={i} ref={(el) => (refs.current[i] = el)} d={d} fill="none" stroke="none" />
      ))}
      {dots?.map(([x, y], i) => (
        <circle key={i} cx={x} cy={y} r={1.1} style={{ animationDelay: `${(i % 40) * 14}ms` }} />
      ))}
    </svg>
  );
}
