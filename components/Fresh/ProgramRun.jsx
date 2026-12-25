"use client";

/**
 * PROGRAMS (2026-12-21 redesign): a paper sheet that slides up over the hero, then a sideways run
 * through every program as you keep scrolling DOWN (a sticky stage; the track moves left by
 * exactly the scroll, so nothing is hijacked and it reverses on the way up).
 *
 *   [ 19 ways to take the stage ] [ ARTS 06 ] [card] [card] ... [ TECH 02 ] ... [ Found yours? ]
 *
 *  - The track leans with the scroll speed (skew, eased), each card's art drifts against it
 *    (parallax), and the counter / category under it follow the card in the middle of the screen.
 *  - Phones and tablets: a sideways swipe goes card to card too (swipe.js); it moves the same scroll.
 *  - A card opens /register for that program behind the page curtain (lib/curtain.js).
 *  - Fees, open / closed: live from the admin panel (lib/livePrograms.js), like the old site.
 *    Prizes: data/programs.js only. Unknown values read TBA, never guessed.
 *  - Reduced motion / no JavaScript: the same cards as a plain grid (CSS), no sticky run.
 */
import { Fragment, useEffect, useMemo, useRef } from "react";
import { SQUADS, TBA } from "@/data/programs";
import { ORDERED, listName } from "@/lib/programOrder";
import { useLivePrograms } from "@/lib/livePrograms";
import { prizeRows } from "@/lib/prizes";
import { catSlug } from "@/lib/category";
import { goTo } from "@/lib/curtain";
import { cardFx } from "@/lib/cardFx";
import { REDUCED_MOTION_QUERY } from "@/lib/motion";
import { addScene, readY, remeasure, scrollYFor } from "./engine";
import { addSwipe } from "./swipe";
import { COPY, CATEGORY_LABEL } from "./copy";

const pad = (n) => String(n).padStart(2, "0");
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

function Art({ kind, seed, image, fx }) {
  // The program's own picture (public/programs/<id>.webp, the same as on the old site) where it has
  // one; otherwise the CSS shapes below.
  if (image) {
    return (
      <span className="fxp-art fxp-art--img fxp-art--char" data-fx={fx ?? undefined} aria-hidden="true">
        {fx && <span className="fxp-fx" />}
        <span className="fxp-art-in">
          {/* eslint-disable-next-line @next/next/no-img-element -- 1280 px WebPs, sized by CSS */}
          <img src={image} alt="" loading="lazy" decoding="async" draggable={false} />
        </span>
        <span className="fxp-art-num">{pad(seed)}</span>
      </span>
    );
  }
  // Pure CSS shapes per category (fresh.css .fxp-art[data-kind]); the seed turns / shifts them and
  // picks one of three colour orders (data-v), so cards of one category still differ.
  return (
    <span
      className="fxp-art"
      data-kind={kind}
      data-v={seed % 3}
      style={{ "--r": `${(seed * 47) % 360}deg`, "--o": `${20 + ((seed * 13) % 50)}%` }}
      aria-hidden="true"
    >
      <span className="fxp-art-in">
        <i />
        <i />
        <i />
      </span>
      <span className="fxp-art-num">{pad(seed)}</span>
    </span>
  );
}

export default function ProgramRun() {
  const section = useRef(null);
  const stage = useRef(null);
  const track = useRef(null);
  const counter = useRef(null);
  const catName = useRef(null);
  const bar = useRef(null);
  const { programs, open } = useLivePrograms();

  const byId = useMemo(() => new Map(programs.map((p) => [p.id, p])), [programs]);
  const list = useMemo(() => ORDERED.map((p) => byId.get(p.id)).filter(Boolean), [byId]);
  const groups = useMemo(
    () => SQUADS.map((sq) => ({ squad: sq, items: list.filter((p) => p.squad === sq) })).filter((g) => g.items.length),
    [list]
  );
  const total = list.length;

  useEffect(() => {
    const el = section.current;
    const tr = track.current;
    const live = () =>
      document.documentElement.classList.contains("fx-js") && !window.matchMedia(REDUCED_MOTION_QUERY).matches;
    const g = { run: 1, cards: [], cats: [], vw: 1, vh: 1 };
    let skew = 0;
    let shown = -1;
    let near = null;
    let entered = "";

    const onMeasure = ({ vw, vh }) => {
      g.vw = vw;
      g.vh = vh;
      if (!live()) {
        el.style.height = "";
        return;
      }
      const run = Math.max(1, tr.scrollWidth - vw);
      g.run = run;
      // The run, then one more screen where the track holds at its end while the photos slide over it.
      const want = `${Math.round(run + vh + vh)}px`;
      if (el.style.height !== want) {
        el.style.height = want;
        remeasure();
      }
      g.cards = [...tr.querySelectorAll(".fxp-card")].map((c) => ({
        el: c,
        art: c.querySelector(".fxp-art-in"),
        img: !!c.querySelector(".fxp-art--img"),
        mid: c.offsetLeft + c.offsetWidth / 2,
        n: +c.dataset.n,
        cat: c.dataset.cat,
      }));
      g.cats = [...tr.querySelectorAll(".fxp-cat-word")].map((w) => ({ el: w, mid: w.parentElement.offsetLeft + w.parentElement.offsetWidth / 2 }));
    };

    const draw = (S) => {
      // A last tick can arrive after the page has left (in-app navigation): nothing to draw into.
      if (!live() || !counter.current || !bar.current) return;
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
        c.art.style.transform = c.img
          ? `translate3d(${(-rel * 14).toFixed(1)}px,0,0) scale(1.08)`
          : `translate3d(${(-rel * 70).toFixed(1)}px,0,0) rotate(${(rel * 8).toFixed(2)}deg)`;
        const d = Math.abs(sx - centre);
        if (d < bestD) {
          bestD = d;
          best = c;
        }
      }
      for (const w of g.cats) {
        const sx = w.mid + x;
        if (sx < -g.vw || sx > g.vw * 2) continue;
        w.el.style.transform = `translate3d(${(-(sx - centre) * 0.25).toFixed(1)}px,0,0)`;
      }
      if (best && best.n !== shown) {
        shown = best.n;
        counter.current.textContent = pad(best.n);
        catName.current.textContent = best.cat;
      }
      // The card in the middle plays its character effect (fresh.css [data-near]).
      if (best?.el !== near) {
        if (near) delete near.dataset.near;
        near = best?.el ?? null;
        if (near) near.dataset.near = "";
      }
      if (tp <= 0 && shown !== 0 && g.cards[0]) {
        // Before the run starts: the first card's numbers.
        shown = 0;
        counter.current.textContent = pad(1);
        catName.current.textContent = g.cards[0].cat;
      }
      bar.current.style.transform = `scaleX(${Math.max(0.02, tp).toFixed(4)})`;
      const now = S.e > 0.55 ? "true" : "false";
      if (now !== entered) el.dataset.entered = entered = now;
    };

    const off = addScene(el, draw, { onMeasure });
    // One px of track is one px of scroll, so the cards stay under the finger. It rests on the title,
    // on each card in the middle of the screen, and on the end panel.
    const offSwipe = addSwipe(stage.current, () => {
      if (!live() || !g.cards.length) return null;
      const top = scrollYFor(el);
      const mids = g.cards.map((c) => c.mid - g.vw / 2).filter((s) => s > 0 && s < g.run);
      return { pos: clamp(readY() - top, 0, g.run), stops: [0, ...mids, g.run], gain: 1, toY: (pos) => top + pos };
    });
    return () => {
      off();
      offSwipe();
    };
  }, [groups]);

  // Get the graphics card ready for the cards while the page (or the intro's loader) comes up: the title,
  // a squad word and the first card are drawn once, too faint to see. Without it the first scroll froze for ~0.3 s.
  useEffect(() => {
    if (window.matchMedia(REDUCED_MOTION_QUERY).matches) return undefined;
    const warm = document.createElement("div");
    warm.className = "fxp-warm";
    warm.inert = true;
    warm.setAttribute("aria-hidden", "true");
    for (const part of [".fxp-intro", ".fxp-cat", ".fxp-card"]) {
      const copy = track.current.querySelector(part)?.cloneNode(true);
      if (!copy) continue;
      copy.querySelectorAll("[id]").forEach((n) => n.removeAttribute("id")); // ids stay unique
      warm.append(copy);
    }
    document.getElementById("fx-root")?.append(warm);
    const timer = setTimeout(() => warm.remove(), 1500);
    return () => {
      clearTimeout(timer);
      warm.remove();
    };
  }, []);

  const pick = (p) => (e) => {
    e.preventDefault();
    goTo(`/register?program=${encodeURIComponent(p.id)}`, listName(p));
  };

  // Running numbers 01..N in display order (computed, not counted during render).
  const numberOfId = new Map(list.map((p, i) => [p.id, i + 1]));
  return (
    <section id="programs" ref={section} className="fxp" data-tone="light" aria-labelledby="fxp-title">
      <div ref={stage} className="fxp-stage">
        <div ref={track} className="fxp-track">
          <div className="fxp-intro">
            <p className="fx-eyebrow">
              {COPY.programs.eyebrow} · {total}
            </p>
            <h2 id="fxp-title" className="fxp-title">
              <span className="fxp-title-line">
                <span>
                  <em>{total}</em> {COPY.programs.headline[0]}
                </span>
              </span>
              {COPY.programs.headline.slice(1).map((l) => (
                <span key={l} className="fxp-title-line">
                  <span>{l}</span>
                </span>
              ))}
            </h2>
            <p className="fxp-lead">{COPY.programs.lead}</p>
            <p className="fxp-hint" aria-hidden="true">
              <span className="fxp-hint-scroll">{COPY.programs.hint}</span>
              <span className="fxp-hint-swipe">{COPY.programs.hintTouch}</span> <i>→</i>
            </p>
          </div>

          {groups.map((grp) => (
            <Fragment key={grp.squad}>
              <div className="fxp-cat" aria-hidden="true">
                <span className="fxp-cat-n">{pad(grp.items.length)}</span>
                <span className="fxp-cat-word">{CATEGORY_LABEL[grp.squad] ?? grp.squad}</span>
              </div>
              {grp.items.map((p) => {
                const n = numberOfId.get(p.id);
                const prize = prizeRows(p)[0];
                const fee = p.fee && p.fee !== TBA ? p.fee : TBA;
                const isOpen = open && p.open;
                return (
                  <a
                    key={p.id}
                    href={`/register?program=${encodeURIComponent(p.id)}`}
                    className="fxp-card"
                    data-n={n}
                    data-cat={CATEGORY_LABEL[p.squad] ?? p.squad}
                    onClick={pick(p)}
                    aria-label={`${p.name}, ${p.squad}. ${COPY.programs.entry} ${fee}. ${prize ? `${COPY.programs.firstPrize} ${prize.amount}` : COPY.programs.prizeSoon}. ${isOpen ? COPY.programs.register : COPY.programs.soon}`}
                  >
                    <span className="fxp-card-top" aria-hidden="true">
                      <span className="fxp-card-n">{pad(n)}</span>
                      <span className="fxp-card-cat">{CATEGORY_LABEL[p.squad] ?? p.squad}</span>
                    </span>
                    <Art kind={catSlug(p.squad)} seed={n} image={p.card} fx={cardFx(p.id)} />
                    <span className="fxp-card-name" aria-hidden="true">
                      {listName(p)}
                    </span>
                    <span className="fxp-card-facts" aria-hidden="true">
                      <span>
                        <small>{COPY.programs.entry}</small>
                        {fee}
                      </span>
                      <span>
                        <small>{COPY.programs.firstPrize}</small>
                        {prize ? prize.amount : TBA}
                      </span>
                    </span>
                    <span className={`fxp-card-go${isOpen ? "" : " is-soon"}`} aria-hidden="true">
                      {isOpen ? COPY.programs.register : COPY.programs.soon}
                      <i>→</i>
                    </span>
                  </a>
                );
              })}
            </Fragment>
          ))}

          <div className="fxp-end">
            <h3 className="fxp-end-title">
              {COPY.programs.endTitle.map((l) => (
                <span key={l}>{l}</span>
              ))}
            </h3>
            <p className="fxp-lead">{COPY.programs.endText}</p>
            <div className="fxp-end-actions">
              <a
                href="/register"
                className="fx-btn"

                onClick={(e) => {
                  e.preventDefault();
                  goTo("/register", COPY.nav.register);
                }}
              >
                {COPY.programs.endCta} <i>→</i>
              </a>
              <a
                href="/status"
                className="fx-link"
                onClick={(e) => {
                  e.preventDefault();
                  goTo("/status", COPY.programs.status);
                }}
              >
                {COPY.programs.status}
              </a>
            </div>
          </div>
        </div>

        <div className="fxp-hud" aria-hidden="true">
          <span className="fxp-hud-count">
            <b ref={counter}>01</b> / {pad(total)}
          </span>
          <span className="fxp-hud-bar">
            <span ref={bar} />
          </span>
          <span ref={catName} className="fxp-hud-cat">
            {CATEGORY_LABEL[groups[0]?.squad] ?? ""}
          </span>
        </div>
      </div>
    </section>
  );
}
