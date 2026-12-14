"use client";

/**
 * The countdown to the event day (data/site.js `eventStart`: the start of February 5 in India time).
 *
 *  - variant "full": days / hrs / min / sec tiles (the Mission briefing section).
 *  - variant "line": one short line, "52 days to go" (the hero, above the scroll cue).
 *
 * The server (and the first client render) shows dashes, so the markup always matches and there is
 * no hydration warning; the real numbers arrive right after mount and update every second
 * (lib/motion.js briefing.tick). Only text changes: no layout animation.
 */
import { useEffect, useState } from "react";
import { site } from "@/data/site";
import { briefingCopy } from "@/data/briefing";
import { EVENT_DATE } from "@/data/programs";
import { briefing as B } from "@/lib/motion";

const C = briefingCopy.countdown;
const TARGET = Date.parse(site.eventStart);
const DAY_MS = 86400000;

/** The time left, split into parts (null: not known yet, on the server). */
function left(now) {
  const ms = TARGET - now;
  if (ms <= 0) return { done: true, live: ms > -DAY_MS, parts: [0, 0, 0, 0], days: 0 };
  const s = Math.floor(ms / 1000);
  const days = Math.floor(s / 86400);
  return { done: false, live: false, days, parts: [days, Math.floor(s / 3600) % 24, Math.floor(s / 60) % 60, s % 60] };
}

const pad = (n) => String(n).padStart(2, "0");

export default function Countdown({ variant = "full", className = "" }) {
  const [t, setT] = useState(null);

  useEffect(() => {
    const update = () => setT(left(Date.now()));
    update();
    const id = setInterval(update, B.tick * 1000);
    return () => clearInterval(id);
  }, []);

  if (variant === "line") {
    const text = !t ? "\u00a0" : t.done ? (t.live ? C.live : "") : `${EVENT_DATE} · ${C.short(t.days)}`;
    return (
      <span className={`countdown-line ${className}`} data-ready={t ? "true" : undefined}>
        {text}
      </span>
    );
  }

  return (
    <div className={`countdown ${className}`}>
      <p className="countdown-label">{C.label}</p>
      {t?.done ? (
        <p className="countdown-done">{t.live ? C.live : C.over}</p>
      ) : (
        // A timer that ticks every second: screen readers get the days only (role="timer" stays quiet).
        <div className="countdown-tiles" role="timer" aria-label={t ? C.short(t.days) : C.label}>
          {C.units.map((unit, k) => (
            <div key={unit} className="countdown-tile" aria-hidden="true">
              <span className="countdown-num">{t ? (k === 0 ? t.parts[0] : pad(t.parts[k])) : "--"}</span>
              <span className="countdown-unit">{unit}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
