"use client";

/**
 * The home page's PROGRAMS (2026-12-17; replaces the sticky mission index on home, which showed six
 * featured missions and moved one row per screen of scroll). Every mission's card in one sideways
 * row, in the site order (lib/programOrder.js ORDERED):
 *  - touch: a native sideways swipe (CSS scroll-snap), the page's up / down scroll is never held;
 *  - mouse: drag the row, or the arrow buttons; a vertical wheel scrolls the page on;
 *  - a card press opens that mission's registration panel (as the index rows did);
 *  - the last card is "All N missions" (/programs, with the page transition).
 * It also publishes the story's scroll map (lib/journey.js): the 3D scene holds black behind this
 * section and the old index's leash / finale gate stay off.
 * DOM only: no canvas, no pinning. Transform / opacity for the progress bar.
 */
import { useEffect, useRef, useState } from "react";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import Link from "next/link";
import { programs, TBA } from "@/data/programs";
import { ORDERED, TOTAL, numberOf, listName } from "@/lib/programOrder";
import { programsCopy as COPY, indexCopy as ICOPY } from "@/data/story";
import { missionRow as MR, prefersReducedMotion } from "@/lib/motion";
import { setLayout, setIndexStart, finaleGate, indexLeash } from "@/lib/journey";
import { routeHeld } from "@/lib/route";
import { openRegisterPage } from "@/lib/registerRoute";
import { leaveTo } from "@/lib/pageTransition";
import { prizeRows } from "@/lib/prizes";
import { catVar } from "@/lib/category";
import { motifOf, MOTIF_WEB } from "@/lib/programMotif";
import ProgramPoster from "./ProgramPoster";
import MotifWeb from "./MotifWeb";
import "./MissionRow.css";

const pad = (n) => String(n).padStart(2, "0");
const FINE_POINTER = "(hover: hover) and (pointer: fine)";

/** "Entry ₹100 · 1st ₹2,000": data/programs.js only; unknown values read TBA. */
const factsLine = (p) => {
  const prize = prizeRows(p)[0];
  return `${COPY.entry} ${p.fee && p.fee !== TBA ? p.fee : TBA} · ${prize ? `${prize.place} ${prize.amount}` : COPY.prizeTba}`;
};

/** "All 19 missions": a plain click plays the page transition; a new-tab click stays a normal link. */
function onAllClick(e) {
  if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
  e.preventDefault();
  leaveTo(e.currentTarget.getAttribute("href"), { firstId: ORDERED[0]?.id, label: ICOPY.all(TOTAL) });
}

export default function MissionRow() {
  const root = useRef(null);
  const track = useRef(null);
  const bar = useRef(null);
  const draggedAt = useRef(0);
  const [mouse, setMouse] = useState(false);
  const [edge, setEdge] = useState({ start: true, end: false });
  const list = ORDERED.filter((p) => programs.some((q) => q.id === p.id));

  useEffect(() => {
    const mq = window.matchMedia(FINE_POINTER);
    const on = () => setMouse(mq.matches);
    on();
    mq.addEventListener("change", on);
    return () => mq.removeEventListener("change", on);
  }, []);

  // The story's scroll map: this section holds the scene (lib/journey.js), from its top to its bottom.
  useEffect(() => {
    const el = root.current;
    indexLeash.on = false;
    finaleGate.hold = false;
    const publish = (self) => {
      if (!el.getClientRects().length || routeHeld()) return; // home kept hidden while /programs shows
      setIndexStart(el.getBoundingClientRect().top + window.scrollY);
      setLayout({ a: self.start, b: self.end, limit: Math.max(1, ScrollTrigger.maxScroll(window)), vh: window.innerHeight });
    };
    const st = ScrollTrigger.create({ trigger: el, start: "top bottom", end: "bottom bottom", onRefresh: publish });
    publish(st);
    return () => st.kill();
  }, []);

  // The progress bar and the arrows' ends follow the row's own sideways scroll.
  useEffect(() => {
    const t = track.current;
    let raf = 0;
    const read = () => {
      raf = 0;
      const max = t.scrollWidth - t.clientWidth;
      const f = max > 0 ? t.scrollLeft / max : 0;
      if (bar.current) bar.current.style.transform = `scaleX(${Math.max(0.04, f).toFixed(4)})`;
      const start = t.scrollLeft < 4;
      const end = t.scrollLeft > max - 4;
      setEdge((e) => (e.start === start && e.end === end ? e : { start, end }));
    };
    const onScroll = () => {
      if (!raf) raf = requestAnimationFrame(read);
    };
    read();
    t.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);
    return () => {
      cancelAnimationFrame(raf);
      t.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
    };
  }, []);

  // Mouse: drag the row sideways (touch already swipes natively). Snap is off while dragging.
  useEffect(() => {
    const t = track.current;
    let press = null;
    const down = (e) => {
      if (e.pointerType !== "mouse" || e.button !== 0) return;
      press = { x: e.clientX, left: t.scrollLeft, moved: false, id: e.pointerId };
    };
    const move = (e) => {
      if (!press || e.pointerId !== press.id) return;
      const dx = e.clientX - press.x;
      if (!press.moved) {
        if (Math.abs(dx) < MR.dragPx) return;
        press.moved = true;
        t.dataset.dragging = "";
        try {
          t.setPointerCapture(e.pointerId);
        } catch {
          /* already released */
        }
      }
      t.scrollLeft = press.left - dx;
    };
    const up = (e) => {
      if (!press || e.pointerId !== press.id) return;
      if (press.moved) draggedAt.current = performance.now();
      press = null;
      delete t.dataset.dragging; // snap comes back: the row settles on the nearest card
    };
    t.addEventListener("pointerdown", down);
    t.addEventListener("pointermove", move);
    t.addEventListener("pointerup", up);
    t.addEventListener("pointercancel", up);
    return () => {
      t.removeEventListener("pointerdown", down);
      t.removeEventListener("pointermove", move);
      t.removeEventListener("pointerup", up);
      t.removeEventListener("pointercancel", up);
    };
  }, []);

  const step = (dir) => {
    const t = track.current;
    const card = t.querySelector(".mrow-item");
    const gap = parseFloat(getComputedStyle(t).columnGap) || 0;
    const w = card ? card.offsetWidth + gap : t.clientWidth * 0.8;
    t.scrollBy({ left: dir * w * MR.arrowCards, behavior: prefersReducedMotion() ? "auto" : "smooth" });
  };

  const open = (e, id) => {
    if (e.timeStamp - draggedAt.current < MR.dragClickMs) return; // that press dragged the row (same clock as performance.now)
    openRegisterPage(id, e.currentTarget);
  };

  return (
    <section id="programs" ref={root} className="mrow" aria-labelledby="mrow-title">
      <header className="mrow-head">
        <p className="mrow-label">
          <span className="programs-dot" aria-hidden="true" />
          {ICOPY.label}
        </p>
        <h2 id="mrow-title" className="mrow-title" tabIndex={-1}>
          {COPY.headline(TOTAL).map((line) => (
            <span key={line} className="mrow-line">
              {line}
            </span>
          ))}
        </h2>
        <p className="mrow-sub">{mouse ? ICOPY.sublineMouse : ICOPY.subline}</p>
      </header>

      <div className="mrow-rail">
        <ol ref={track} className="mrow-track" aria-label={ICOPY.rowLabel}>
          {list.map((p) => (
            <li key={p.id} className="mrow-item" style={{ "--squad": catVar(p.squad) }}>
              <button
                type="button"
                className="mrow-card"
                data-id={p.id}
                aria-label={`${p.name}, ${p.squad}, mission ${numberOf(p.id)} of ${TOTAL}. ${factsLine(p)}. ${COPY.open}`}
                onClick={(e) => open(e, p.id)}
              >
                <span className="mrow-poster" aria-hidden="true">
                  {p.poster ? (
                    <span className="pposter pposter--image">
                      {/* eslint-disable-next-line @next/next/no-img-element -- a fixed 3:4 poster, served as WebP already */}
                      <img className="card-poster" src={p.poster} alt="" draggable={false} loading="lazy" decoding="async" width={810} height={1080} />
                      {motifOf(p) === MOTIF_WEB && <MotifWeb />}
                    </span>
                  ) : (
                    <ProgramPoster p={p} />
                  )}
                </span>
                <span className="mrow-meta" aria-hidden="true">
                  <span className="mrow-num">
                    {pad(numberOf(p.id))} / {pad(TOTAL)}
                  </span>
                  <span className="mrow-tag">
                    <span className="mrow-tag-dot" />
                    {p.squad}
                  </span>
                </span>
                <span className="mrow-name" aria-hidden="true">
                  {listName(p)}
                </span>
                <span className="mrow-facts" aria-hidden="true">
                  {factsLine(p)}
                </span>
              </button>
            </li>
          ))}
          <li className="mrow-item mrow-item--all">
            <Link href="/programs" className="mrow-all" onClick={onAllClick}>
              <span>{ICOPY.all(TOTAL)}</span>
              <span aria-hidden="true">→</span>
            </Link>
          </li>
        </ol>
      </div>

      <div className="mrow-foot">
        <div className="mrow-progress" aria-hidden="true">
          <span ref={bar} className="mrow-progress-bar" />
        </div>
        {mouse && (
          <div className="mrow-arrows">
            <button type="button" className="mrow-arrow" aria-label={ICOPY.prev} disabled={edge.start} onClick={() => step(-1)}>
              ←
            </button>
            <button type="button" className="mrow-arrow" aria-label={ICOPY.next} disabled={edge.end} onClick={() => step(1)}>
              →
            </button>
          </div>
        )}
      </div>
    </section>
  );
}
