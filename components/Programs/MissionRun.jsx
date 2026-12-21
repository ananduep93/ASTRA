"use client";

/**
 * The home page's PROGRAMS, 2026-12-21: the old comic mission posters with the NEW site's motion
 * (components/Fresh/ProgramRun.jsx on design-a): a sticky stage and a sideways run through every
 * mission as you keep scrolling DOWN. The track moves left by exactly the scroll, so nothing is
 * hijacked and it reverses on the way up.
 *
 *   [ 19 MISSIONS. PICK YOURS. ] [ ARTS ] [poster] [poster] ... [ TECH ] ... [ last poster ]
 *  The run then holds on its last screen while "How to join" slides up over it.
 *
 *  - The track leans with the scroll speed (skew, eased), each poster's picture drifts against it
 *    (parallax), the big outlined squad words drift too, and the counter / squad under the run
 *    follow the poster in the middle of the screen.
 *  - The heading's lines rise and the "19" counts up as the section arrives (held while the
 *    cinematic intro is up, so they play as its curtain lifts).
 *  - A poster opens that mission's registration panel (as the old row did).
 *  - Reduced motion / no JavaScript: the same posters in a native sideways row (CSS), no run.
 * It also publishes the story's scroll map (lib/journey.js) as MissionRow did: the 3D scene holds
 * black behind this section.
 */
import { Fragment, useEffect, useRef } from "react";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { programs, SQUADS, TBA } from "@/data/programs";
import { ORDERED, TOTAL, numberOf, listName } from "@/lib/programOrder";
import { programsCopy as COPY, indexCopy as ICOPY } from "@/data/story";
import { REDUCED_MOTION_QUERY } from "@/lib/motion";
import { setLayout, setIndexStart, finaleGate, indexLeash } from "@/lib/journey";
import { routeHeld } from "@/lib/route";
import { openRegisterPage } from "@/lib/registerRoute";
import { prizeRows } from "@/lib/prizes";
import { catVar } from "@/lib/category";
import { motifOf, MOTIF_WEB } from "@/lib/programMotif";
import { addScene, remeasure } from "@/lib/scenes";
import { useSceneCover } from "@/components/Memories/Memories";
import ProgramPoster from "./ProgramPoster";
import MotifWeb from "./MotifWeb";
import "./MissionRow.css";
import "./MissionRun.css";

const pad = (n) => String(n).padStart(2, "0");
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const easeOut = (t) => 1 - Math.pow(1 - t, 3);

const LIST = ORDERED.filter((p) => programs.some((q) => q.id === p.id));
const GROUPS = SQUADS.map((squad) => ({ squad, items: LIST.filter((p) => p.squad === squad) })).filter((g) => g.items.length);

/** "Entry ₹100 · 1st ₹2,000": data/programs.js only; unknown values read TBA. */
const factsLine = (p) => {
  const prize = prizeRows(p)[0];
  return `${COPY.entry} ${p.fee && p.fee !== TBA ? p.fee : TBA} · ${prize ? `${prize.place} ${prize.amount}` : COPY.prizeTba}`;
};

export default function MissionRun() {
  const root = useRef(null);
  const track = useRef(null);
  const counter = useRef(null);
  const squadName = useRef(null);
  const bar = useRef(null);
  const count = useRef(null);
  // Opaque and screen-filling for its whole run: the 3D scene behind it can rest meanwhile.
  useSceneCover(root);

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

  // The run.
  useEffect(() => {
    const el = root.current;
    const tr = track.current;
    if (window.matchMedia(REDUCED_MOTION_QUERY).matches) return undefined;
    el.dataset.run = "on";
    const g = { run: 1, cards: [], words: [], vw: 1, vh: 1 };
    let skew = 0;
    let shown = -1;
    let counted = false;

    const onMeasure = ({ vw, vh }) => {
      g.vw = vw;
      g.vh = vh;
      const run = Math.max(1, tr.scrollWidth - vw);
      g.run = run;
      // The run, then a last screen where the track holds at its end while the photos slide over it.
      const want = `${Math.round(run + vh + vh)}px`;
      if (el.style.height !== want) {
        el.style.height = want;
        remeasure();
        ScrollTrigger.refresh();
      }
      g.cards = [...tr.querySelectorAll(".mrun-card")].map((c) => ({
        el: c,
        art: c.querySelector(".mrow-poster img, .mrow-poster .pposter"),
        mid: c.offsetLeft + c.offsetWidth / 2,
        n: +c.dataset.n,
        squad: c.dataset.squad,
      }));
      g.words = [...tr.querySelectorAll(".mrun-squad-word")].map((w) => ({ el: w, mid: w.parentElement.offsetLeft + w.parentElement.offsetWidth / 2 }));
    };

    const countUp = () => {
      if (counted || !count.current) return;
      counted = true;
      const start = performance.now();
      const step = (now) => {
        const t = Math.min(1, (now - start) / 1100);
        if (count.current) count.current.textContent = String(Math.round(easeOut(t) * TOTAL));
        if (t < 1) requestAnimationFrame(step);
      };
      requestAnimationFrame(step);
    };

    const draw = (S) => {
      if (!counter.current || !bar.current) return;
      const tp = Math.min(1, Math.max(0, (S.raw * (g.run + g.vh)) / g.run));
      const x = -tp * g.run;
      skew += (clamp(S.v * 0.09, -8, 8) - skew) * 0.12;
      if (Math.abs(skew) < 0.01) skew = 0;
      tr.style.transform = `translate3d(${x.toFixed(1)}px,0,0) skewX(${(-skew).toFixed(3)}deg)`;
      const centre = g.vw / 2;
      let best = null;
      let bestD = Infinity;
      for (const c of g.cards) {
        const sx = c.mid + x;
        if (sx < -g.vw * 0.6 || sx > g.vw * 1.6) continue;
        const rel = (sx - centre) / g.vw;
        if (c.art) c.art.style.transform = `translate3d(${(-rel * 18).toFixed(1)}px,0,0) scale(1.1)`;
        const d = Math.abs(sx - centre);
        if (d < bestD) {
          bestD = d;
          best = c;
        }
      }
      for (const w of g.words) {
        const sx = w.mid + x;
        if (sx < -g.vw || sx > g.vw * 2) continue;
        w.el.style.transform = `translate3d(${(-(sx - centre) * 0.25).toFixed(1)}px,0,0)`;
      }
      if (best && best.n !== shown && tp > 0) {
        shown = best.n;
        counter.current.textContent = pad(best.n);
        squadName.current.textContent = best.squad;
      }
      if (tp <= 0 && shown !== 0 && g.cards[0]) {
        shown = 0;
        counter.current.textContent = pad(1);
        squadName.current.textContent = g.cards[0].squad;
      }
      bar.current.style.transform = `scaleX(${Math.max(0.02, tp).toFixed(4)})`;
      const entered = S.e > 0.55;
      el.dataset.entered = entered ? "true" : "false";
      if (entered && !document.documentElement.dataset.astraCinematic) countUp();
    };

    const off = addScene(el, draw, { onMeasure });
    return () => {
      off();
      delete el.dataset.run;
      el.style.height = "";
      tr.style.transform = "";
    };
  }, []);

  const open = (e, id) => {
    e.preventDefault();
    openRegisterPage(id, e.currentTarget);
  };

  const [first, ...rest] = COPY.headline(TOTAL);
  const firstWords = first.replace(String(TOTAL), "").trim();

  return (
    <section id="programs" ref={root} className="mrow mrun" aria-labelledby="mrun-title">
      <div className="mrun-stage">
        <ol ref={track} className="mrun-track" aria-label={ICOPY.rowLabel}>
          <li className="mrun-intro">
            <p className="mrow-label mrun-fade">
              <span className="programs-dot" aria-hidden="true" />
              {ICOPY.label}
            </p>
            <h2 id="mrun-title" className="mrow-title mrun-title" tabIndex={-1}>
              <span className="mrun-line">
                <span>
                  <em ref={count}>{TOTAL}</em> {firstWords}
                </span>
              </span>
              {rest.map((line) => (
                <span key={line} className="mrun-line">
                  <span>{line}</span>
                </span>
              ))}
            </h2>
            <p className="mrow-sub mrun-fade">{COPY.subline}</p>
            <p className="mrun-hint mrun-fade" aria-hidden="true">
              Keep scrolling <i>→</i>
            </p>
          </li>

          {GROUPS.map((grp) => (
            <Fragment key={grp.squad}>
              <li className="mrun-squad" aria-hidden="true" style={{ "--squad": catVar(grp.squad) }}>
                <span className="mrun-squad-n">{pad(grp.items.length)}</span>
                <span className="mrun-squad-word">{grp.squad}</span>
              </li>
              {grp.items.map((p) => {
                const n = numberOf(p.id);
                return (
                  <li key={p.id} className="mrun-item" style={{ "--squad": catVar(p.squad) }}>
                    <a
                      href={`/register?program=${encodeURIComponent(p.id)}`}
                      className="mrow-card mrun-card"
                      data-id={p.id}
                      data-n={n}
                      data-squad={p.squad}
                      aria-label={`${p.name}, ${p.squad}, mission ${n} of ${TOTAL}. ${factsLine(p)}. ${COPY.open}`}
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
                          {pad(n)} / {pad(TOTAL)}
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
                    </a>
                  </li>
                );
              })}
            </Fragment>
          ))}

          <li className="mrun-tail" aria-hidden="true" />
        </ol>

        <div className="mrun-hud" aria-hidden="true">
          <span className="mrun-hud-count">
            <b ref={counter}>01</b> / {pad(TOTAL)}
          </span>
          <span className="mrun-hud-bar">
            <span ref={bar} />
          </span>
          <span ref={squadName} className="mrun-hud-squad">
            {GROUPS[0]?.squad ?? ""}
          </span>
        </div>
      </div>
    </section>
  );
}
