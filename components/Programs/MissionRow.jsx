"use client";

/**
 * The home page's PROGRAMS (2026-12-17; replaces the sticky mission index on home, which showed six
 * featured missions and moved one row per screen of scroll). Every mission, in the site order
 * (lib/programOrder.js ORDERED). The page's up / down scroll is NEVER held here.
 *
 *  - Live 3D page (WebGL2, no reduced motion): the curved MISSION GALLERY as before
 *    (components/Programs/MissionGallery.jsx: the cards on an arc, gliding, rippling, light rays;
 *    they glide in the first time the section shows). It follows THIS row's position, not the page
 *    scroll: a sideways swipe (touch), a mouse drag, the arrows or the arrow keys step one mission.
 *    The centre mission's number, squad, name (rising in) and facts sit under the centre card.
 *  - Otherwise (static page, reduced motion, no WebGL2): a native sideways row of the cards
 *    (CSS scroll-snap: swipe on touch, drag or arrows with a mouse).
 *  The row of buttons is always in the page: in gallery mode it is visually hidden but keeps
 *  screen readers and Tab working (focusing a mission brings its card to the centre).
 *  DRIFT (gallery mode, 2026-12-18): while the section is on screen the cards glide through the
 *  missions by themselves (missionRow.drift.speed, back and forth); a finger or mouse on the stage,
 *  a mouse hovering it, keyboard focus in the section, or any step pauses it (drift.resume seconds
 *  after the last one). The page scroll never moves it: scrolling simply goes on to the next part.
 *  A card press opens that mission's registration panel (as the index rows did). No "All N
 *  missions" button here (2026-12-17): every mission is in the gallery; /programs stays in the menu.
 * It also publishes the story's scroll map (lib/journey.js): the 3D scene holds black behind this
 * section, and the old index's leash / finale gate stay off.
 */
import { useEffect, useRef, useState } from "react";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { programs, TBA } from "@/data/programs";
import { ORDERED, TOTAL, numberOf, listName } from "@/lib/programOrder";
import { programsCopy as COPY, indexCopy as ICOPY, detailCopy as DCOPY } from "@/data/story";
import { missionRow as MR, missionIndex as MI, prefersReducedMotion } from "@/lib/motion";
import { setLayout, setIndexStart, finaleGate, indexLeash } from "@/lib/journey";
import { routeHeld } from "@/lib/route";
import { openRegisterPage } from "@/lib/registerRoute";
import { prizeRows } from "@/lib/prizes";
import { catVar } from "@/lib/category";
import { motifOf, MOTIF_WEB } from "@/lib/programMotif";
import ProgramPoster from "./ProgramPoster";
import MotifWeb from "./MotifWeb";
import MissionGallery from "./MissionGallery";
import StrokeText from "@/components/StrokeText";
import "./MissionRow.css";

const pad = (n) => String(n).padStart(2, "0");
const FINE_POINTER = "(hover: hover) and (pointer: fine)";
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
let webgl2 = null; // asked once (each ask makes a GPU context)
const hasWebGL2 = () => {
  if (webgl2 === null) {
    try {
      const gl = document.createElement("canvas").getContext("webgl2");
      webgl2 = !!gl;
      gl?.getExtension("WEBGL_lose_context")?.loseContext();
    } catch {
      webgl2 = false;
    }
  }
  return webgl2;
};

/** "Entry ₹100 · 1st ₹2,000": data/programs.js only; unknown values read TBA. */
const factsLine = (p) => {
  const prize = prizeRows(p)[0];
  return `${COPY.entry} ${p.fee && p.fee !== TBA ? p.fee : TBA} · ${prize ? `${prize.place} ${prize.amount}` : COPY.prizeTba}`;
};

/** StrokeText gate: the name has risen out of its mask and the cards are in, so the outline never draws unseen. */
const nameRisen = (el) => {
  if (el.closest(".mrow")?.querySelector(".mgallery")?.dataset.ready !== "true") return false;
  const name = el.querySelector(".index-name-in");
  if (!name) return true;
  const a = name.getBoundingClientRect();
  return a.height > 0 && Math.abs(a.top - el.getBoundingClientRect().top) < a.height * 0.05;
};

const LIST = ORDERED.filter((p) => programs.some((q) => q.id === p.id));
const IDS = LIST.map((p) => p.id);
const N = LIST.length;

export default function MissionRow() {
  const root = useRef(null);
  const track = useRef(null);
  const stage = useRef(null);
  const bar = useRef(null);
  const draggedAt = useRef(0);
  // What the gallery reads every frame (MissionGallery `track`): position in cards, finger pull, shown.
  const follow = useRef({ pos: 0, drag: 0, on: false });
  const [mouse, setMouse] = useState(false);
  const [gallery, setGallery] = useState(false);
  const [failed, setFailed] = useState(false);
  const [active, setActive] = useState(0);
  const [edge, setEdge] = useState({ start: true, end: false });
  const curved = gallery && !failed;
  const activeRef = useRef(0); // the shown mission, for the drift loop
  const fromDrift = useRef(false); // this active change came from the drift (the position is already set)
  const lastInput = useRef(0); // performance.now() of the visitor's last step / press

  useEffect(() => {
    const mq = window.matchMedia(FINE_POINTER);
    const html = document.documentElement;
    const check = () => {
      setMouse(mq.matches);
      // The curved gallery only where the live 3D page runs (as the old index decided it).
      setGallery(html.dataset.world === "live" && !prefersReducedMotion() && MI.gallery.on && hasWebGL2());
    };
    check();
    mq.addEventListener("change", check);
    const mo = new MutationObserver(check);
    mo.observe(html, { attributes: true, attributeFilter: ["data-world"] });
    return () => {
      mq.removeEventListener("change", check);
      mo.disconnect();
    };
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

  /* ------------------------------------------------------------ gallery mode */

  // The gallery follows the active mission; the progress bar too.
  useEffect(() => {
    activeRef.current = active;
    if (fromDrift.current) fromDrift.current = false; // the drift moved the cards smoothly: keep its position
    else {
      follow.current.pos = active;
      lastInput.current = performance.now();
    }
    if (curved && bar.current) bar.current.style.transform = `scaleX(${((active + 1) / N).toFixed(4)})`;
  }, [active, curved]);

  // The cards glide in the first time the section is well on screen.
  useEffect(() => {
    if (!curved) return undefined;
    const el = stage.current;
    const io = new IntersectionObserver(([e]) => {
      if (e.isIntersecting) follow.current.on = true;
    }, { threshold: 0.25 });
    io.observe(el);
    return () => io.disconnect();
  }, [curved]);

  const stepBy = (dir) => {
    lastInput.current = performance.now();
    setActive((k) => clamp(Math.round(follow.current.pos) + dir, 0, N - 1)); // from where the drift has got to
  };

  // The drift: the cards glide through the missions by themselves (see the header).
  useEffect(() => {
    if (!curved) return undefined;
    const el = stage.current;
    const sec = root.current;
    let raf = 0;
    let last = 0;
    let dir = 1;
    let visible = false;
    let hover = false;
    let down = false;
    const tick = (now) => {
      raf = 0;
      if (!visible || document.hidden) {
        last = 0;
        return; // asleep until it is back on screen / the tab is back
      }
      raf = requestAnimationFrame(tick);
      const dt = last ? Math.min(0.05, (now - last) / 1000) : 0;
      last = now;
      const f = follow.current;
      const focused = sec.contains(document.activeElement) && document.activeElement !== sec;
      if (!f.on || hover || down || f.drag || focused || now - lastInput.current < MR.drift.resume * 1000) return;
      let p = f.pos + dir * MR.drift.speed * dt;
      if (p >= N - 1) {
        p = N - 1;
        dir = -1;
      } else if (p <= 0) {
        p = 0;
        dir = 1;
      }
      f.pos = p;
      const k = Math.round(p);
      if (k !== activeRef.current) {
        activeRef.current = k;
        fromDrift.current = true;
        setActive(k);
      }
    };
    const wake = () => {
      if (!raf && visible && !document.hidden) raf = requestAnimationFrame(tick);
    };
    const io = new IntersectionObserver(([e]) => {
      visible = e.isIntersecting;
      wake();
    }, { threshold: 0.2 });
    io.observe(el);
    const input = () => (lastInput.current = performance.now());
    const onDown = () => {
      down = true;
      input();
    };
    const onUp = () => {
      down = false;
      input();
    };
    const onEnter = (e) => e.pointerType === "mouse" && (hover = true);
    const onLeave = (e) => {
      if (e.pointerType !== "mouse") return;
      hover = false;
      input();
    };
    el.addEventListener("pointerdown", onDown);
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", onUp);
    el.addEventListener("pointerenter", onEnter);
    el.addEventListener("pointerleave", onLeave);
    document.addEventListener("visibilitychange", wake);
    return () => {
      cancelAnimationFrame(raf);
      io.disconnect();
      el.removeEventListener("pointerdown", onDown);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onUp);
      el.removeEventListener("pointerenter", onEnter);
      el.removeEventListener("pointerleave", onLeave);
      document.removeEventListener("visibilitychange", wake);
    };
  }, [curved]);

  // Touch: a sideways swipe on the stage steps one mission (the cards follow the finger, at most one
  // card); an up / down swipe is the page's (touch-action: pan-y), the browser then cancels this.
  useEffect(() => {
    if (!curved) return undefined;
    const el = stage.current;
    let press = null;
    const down = (e) => {
      if (e.pointerType === "mouse") return; // the gallery handles the mouse (tap / drag)
      press = { x: e.clientX, y: e.clientY, id: e.pointerId };
    };
    const move = (e) => {
      if (!press || e.pointerId !== press.id) return;
      const dx = e.clientX - press.x;
      const dy = e.clientY - press.y;
      if (Math.abs(dx) > Math.abs(dy)) follow.current.drag = dx;
    };
    const end = (e) => {
      if (!press || e.pointerId !== press.id) return;
      const dx = e.clientX - press.x;
      const dy = e.clientY - press.y;
      press = null;
      follow.current.drag = 0;
      if (e.type === "pointerup" && Math.abs(dx) >= MI.swipe && Math.abs(dx) > Math.abs(dy) * MI.swipeRatio) stepBy(dx < 0 ? 1 : -1);
    };
    el.addEventListener("pointerdown", down);
    el.addEventListener("pointermove", move);
    el.addEventListener("pointerup", end);
    el.addEventListener("pointercancel", end);
    return () => {
      el.removeEventListener("pointerdown", down);
      el.removeEventListener("pointermove", move);
      el.removeEventListener("pointerup", end);
      el.removeEventListener("pointercancel", end);
    };
  }, [curved]);

  // A card tap / click opens THAT mission (as the old gallery did).
  const pick = (k) => {
    const btn = track.current?.querySelector(`.mrow-card[data-id="${IDS[k]}"]`);
    openRegisterPage(IDS[k], btn || stage.current);
  };

  /* -------------------------------------------------------------- row mode */

  // The progress bar and the arrows' ends follow the row's own sideways scroll.
  useEffect(() => {
    if (curved) return undefined;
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
  }, [curved]);

  // Mouse: drag the row sideways (touch already swipes natively). Snap is off while dragging.
  useEffect(() => {
    if (curved) return undefined;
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
  }, [curved]);

  const scrollRow = (dir) => {
    const t = track.current;
    const card = t.querySelector(".mrow-item");
    const gap = parseFloat(getComputedStyle(t).columnGap) || 0;
    const w = card ? card.offsetWidth + gap : t.clientWidth * 0.8;
    t.scrollBy({ left: dir * w * MR.arrowCards, behavior: prefersReducedMotion() ? "auto" : "smooth" });
  };

  const arrow = (dir) => (curved ? stepBy(dir) : scrollRow(dir));

  const open = (e, id) => {
    if (e.timeStamp - draggedAt.current < MR.dragClickMs) return; // that press dragged the row (same clock as performance.now)
    openRegisterPage(id, e.currentTarget);
  };

  // Gallery mode: arrow keys anywhere in the section step; Tab onto a (hidden) card centres it.
  const onKeyDown = (e) => {
    if (!curved || e.target.closest?.("input, textarea")) return;
    if (e.key === "ArrowRight") stepBy(1);
    else if (e.key === "ArrowLeft") stepBy(-1);
    else return;
    e.preventDefault();
  };
  const onFocusCard = (k) => curved && setActive(k);

  const now = LIST[active];
  const atStart = curved ? active === 0 : edge.start;
  const atEnd = curved ? active === N - 1 : edge.end;

  return (
    <section id="programs" ref={root} className={`mrow${curved ? " mrow--gallery" : ""}`} aria-labelledby="mrow-title" onKeyDown={onKeyDown}>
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

      {curved && (
        <div ref={stage} className="mrow-stage">
          <MissionGallery ids={IDS} track={follow} onPick={pick} onStep={stepBy} onFail={() => setFailed(true)} />
          {/* Touch: the old index's quiet hint under the centre card. */}
          <p className="mindex-swipe-hint mrow-hint">{DCOPY.swipeHint}</p>
          {/* The centre mission at the foot of the stage, as the old index showed it: number, squad,
              the name rising out of its mask with its outline drawing on (StrokeText, once per
              mission), the facts line. */}
          <div className="mrow-now" aria-hidden="true" style={{ "--squad": catVar(now.squad) }}>
            <span className="index-meta">
              <span className="index-num">
                {pad(numberOf(now.id))} / {pad(TOTAL)}
              </span>
              <span className="index-tag">
                <span className="index-tag-dot" />
                {now.squad}
              </span>
            </span>
            <StrokeText key={now.id} className="index-name mrow-now-name" text={listName(now)} drawKey={`row:${now.id}`} gate={nameRisen}>
              <span className="index-name-in">{listName(now)}</span>
            </StrokeText>
            <span key={`f-${now.id}`} className="index-facts mrow-now-facts">
              {factsLine(now)}
            </span>
          </div>
        </div>
      )}

      <div className="mrow-rail">
        <ol ref={track} className="mrow-track" aria-label={ICOPY.rowLabel}>
          {LIST.map((p, k) => (
            <li key={p.id} className="mrow-item" style={{ "--squad": catVar(p.squad) }}>
              <button
                type="button"
                className="mrow-card"
                data-id={p.id}
                aria-label={`${p.name}, ${p.squad}, mission ${numberOf(p.id)} of ${TOTAL}. ${factsLine(p)}. ${COPY.open}`}
                onClick={(e) => open(e, p.id)}
                onFocus={() => onFocusCard(k)}
              >
                {!curved && (
                  <>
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
                  </>
                )}
              </button>
            </li>
          ))}
        </ol>
      </div>

      <div className="mrow-foot">
        <div className="mrow-progress" aria-hidden="true">
          <span ref={bar} className="mrow-progress-bar" />
        </div>
        {(mouse || curved) && (
          <div className="mrow-arrows">
            <button type="button" className="mrow-arrow" aria-label={ICOPY.prev} disabled={atStart} onClick={() => arrow(-1)}>
              ←
            </button>
            <button type="button" className="mrow-arrow" aria-label={ICOPY.next} disabled={atEnd} onClick={() => arrow(1)}>
              →
            </button>
          </div>
        )}
      </div>
    </section>
  );
}
