"use client";

/**
 * SlideCommit: slide the handle to the end of the track to confirm (here: to pay).
 *
 * Adapted from React Bits' SlideCommit, which uses the `motion` library and Hugeicons. Rebuilt for
 * ASTRA with pointer events + GSAP (our only animation library) and an inline SVG arrow:
 * - colours come from the theme's CSS variables (SlideCommit.css), times from lib/motion.js slideCommit;
 * - only transform and opacity move;
 * - reduced motion: no glide, the handle jumps.
 *
 * Keyboard and screen readers: the handle is a real <button>. Enter / Space (or Arrow Right) slide
 * it to the end for you, so nobody has to drag.
 *
 * Words you may not know:
 * - Pointer capture: keeps a finger's / mouse's moves coming to the handle even when it slides off it.
 * - Threshold: how far (share of the track) you must slide before letting go counts as "yes".
 */
import { useEffect, useRef, useState } from "react";
import gsap from "gsap";
import { slideCommit as SC, ease, prefersReducedMotion } from "@/lib/motion";
import "./SlideCommit.css";

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

export default function SlideCommit({ label, busyLabel, busy = false, disabled = false, onCommit, hint }) {
  const track = useRef(null);
  const handle = useRef(null);
  const fill = useRef(null);
  const text = useRef(null);
  const pos = useRef({ x: 0 }); // the handle's offset in px (GSAP tweens this object)
  const drag = useRef(null);
  const tween = useRef(null);
  const [committed, setCommittedState] = useState(false);
  const committedRef = useRef(false); // the same, readable inside GSAP's per-frame callback
  const setCommitted = (v) => {
    committedRef.current = v;
    setCommittedState(v);
  };
  const onCommitRef = useRef(onCommit);
  useEffect(() => {
    onCommitRef.current = onCommit;
  });

  // The farthest the handle can go (px).
  const reach = () => {
    const t = track.current;
    const h = handle.current;
    return t && h ? Math.max(1, t.clientWidth - h.offsetWidth - SC.pad * 2) : 1;
  };

  // Draw the current position: handle moved, the fill grows behind it, the words fade as it passes.
  const apply = () => {
    const max = reach();
    const x = clamp(pos.current.x, 0, max);
    const t = track.current;
    if (!t) return;
    handle.current.style.transform = `translate3d(${x}px, 0, 0)`;
    const share = (x + handle.current.offsetWidth + SC.pad * 2) / t.clientWidth;
    fill.current.style.transform = `scaleX(${share})`;
    text.current.style.opacity = committedRef.current ? "" : String(clamp(1 - (x / max) * 1.6, 0, 1));
  };

  const glide = (to, seconds, easing, done) => {
    tween.current?.kill();
    const reduce = prefersReducedMotion();
    tween.current = gsap.to(pos.current, {
      x: to,
      duration: reduce ? 0 : seconds,
      ease: easing,
      onUpdate: apply,
      onComplete: done,
    });
  };

  const commit = () => {
    if (committedRef.current || busy || disabled) return;
    setCommitted(true);
    glide(reach(), SC.finish, ease.out, () => onCommitRef.current?.());
  };

  const reset = () => glide(0, SC.back, ease.expo);

  // A cancelled / failed payment: busy goes back to false, the handle slides home.
  useEffect(() => {
    if (committed && !busy) {
      const id = setTimeout(() => {
        setCommitted(false);
        reset();
      }, 0);
      return () => clearTimeout(id);
    }
    return undefined;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [busy]);

  // Keep the drawing right when the track changes size (phone rotation).
  useEffect(() => {
    const t = track.current;
    if (!t) return undefined;
    const ro = new ResizeObserver(() => {
      if (committedRef.current) pos.current.x = reach();
      apply();
    });
    ro.observe(t);
    return () => ro.disconnect();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [committed]);

  useEffect(() => () => tween.current?.kill(), []);

  const locked = committed || busy || disabled;

  const onPointerDown = (e) => {
    if (locked || e.button > 0) return;
    tween.current?.kill();
    drag.current = { id: e.pointerId, startX: e.clientX, from: pos.current.x, moved: false };
    try {
      handle.current.setPointerCapture(e.pointerId);
    } catch {
      /* a pointer the browser no longer knows: the drag still works while over the handle */
    }
  };
  const onPointerMove = (e) => {
    const d = drag.current;
    if (!d || d.id !== e.pointerId) return;
    const dx = e.clientX - d.startX;
    if (Math.abs(dx) > 4) d.moved = true;
    pos.current.x = clamp(d.from + dx, 0, reach());
    apply();
  };
  const onPointerUp = (e) => {
    const d = drag.current;
    if (!d || d.id !== e.pointerId) return;
    drag.current = null;
    if (!d.moved) {
      // A plain tap: show which way it goes (the click handler below must not commit it).
      handle.current.dataset.tapped = "true";
      glide(reach() * SC.nudge, SC.nudgeTime, ease.out, () => glide(0, SC.nudgeTime, ease.inOut));
      return;
    }
    if (pos.current.x / reach() >= SC.threshold) commit();
    else reset();
  };

  // Keyboard (or a screen reader's activate): slide it for them. A pointer tap is handled above.
  const onClick = (e) => {
    if (handle.current.dataset.tapped) {
      delete handle.current.dataset.tapped;
      return;
    }
    if (e.detail === 0) commit();
  };
  const onKeyDown = (e) => {
    if (e.key === "ArrowRight") {
      e.preventDefault();
      commit();
    }
  };

  return (
    <div ref={track} className="slide-commit" data-state={committed || busy ? "busy" : "idle"} data-disabled={disabled ? "true" : undefined}>
      <span ref={fill} className="slide-commit-fill" aria-hidden="true" />
      <span ref={text} className="slide-commit-label" aria-hidden="true">
        <span className="slide-commit-text">{committed || busy ? busyLabel : label}</span>
        {!(committed || busy) && (
          <span className="slide-commit-chevrons">
            <i />
            <i />
            <i />
          </span>
        )}
      </span>
      <button
        ref={handle}
        type="button"
        className="slide-commit-handle"
        disabled={disabled}
        aria-label={committed || busy ? busyLabel : label}
        aria-busy={committed || busy}
        title={hint}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        onClick={onClick}
        onKeyDown={onKeyDown}
      >
        {committed || busy ? (
          <span className="slide-commit-spin" aria-hidden="true" />
        ) : (
          <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true">
            <path d="M5 12h13M13 6l6 6-6 6" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        )}
      </button>
    </div>
  );
}
