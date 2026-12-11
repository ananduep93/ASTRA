"use client";

/**
 * A web overlay drawn over a program's poster (Photography uses it). Pure SVG: radial strands
 * from the top corner and concentric rings, in white at low opacity, so the emerald accent stays
 * the only accent. Decorative only (aria-hidden, no pointer events).
 * Fades in with opacity only (see .motif-web in globals.css). Reduced motion: no animation.
 */
const RINGS = [14, 28, 42, 56, 70, 84];
const STRANDS = 12;

export default function MotifWeb() {
  const cx = 100;
  const cy = 0;
  const strands = Array.from({ length: STRANDS }, (_, i) => {
    const a = (Math.PI / 2) * (i / (STRANDS - 1)); // a quarter fan from the top-left corner
    return { x: cx + 140 * Math.cos(a) * -1, y: cy + 140 * Math.sin(a) };
  });
  return (
    <svg className="motif-web" viewBox="0 0 100 100" preserveAspectRatio="xMidYMid slice" aria-hidden="true" focusable="false">
      <g fill="none" stroke="currentColor" strokeWidth="0.25">
        {RINGS.map((r) => (
          <path key={r} d={`M ${cx - r} ${cy} A ${r} ${r} 0 0 0 ${cx + r} ${cy}`} />
        ))}
        {strands.map((s, i) => (
          <line key={i} x1={cx} y1={cy} x2={s.x} y2={s.y} />
        ))}
      </g>
    </svg>
  );
}
