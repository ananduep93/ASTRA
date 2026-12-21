"use client";

/**
 * PROGRAMS (2026-12-21, v2): every program on one screenful or two, no pinned sideways run.
 * Anandu: the long sideways run held the page until you had scrolled through all 19, which wastes
 * time. Now the page scrolls on normally:
 *
 *  - a heading, then category chips (All, Arts, Tech, ...) that filter the cards in place;
 *  - the cards: a compact row each on phones (picture left, name, fee and prize, Register), a
 *    grid of cards on wider screens. Each card rises in once as it comes on screen (small motion).
 *  - A card opens /register for that program behind the page curtain (lib/curtain.js).
 *  - Fees and open / closed are live from the admin panel (lib/livePrograms.js); prizes come from
 *    data/programs.js. Unknown values read TBA, never guessed.
 *
 * Reduced motion / no JavaScript: the same list with no rise-in (fresh.css).
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { SQUADS, TBA } from "@/data/programs";
import { ORDERED, listName } from "@/lib/programOrder";
import { useLivePrograms } from "@/lib/livePrograms";
import { prizeRows } from "@/lib/prizes";
import { catSlug } from "@/lib/category";
import { goTo } from "@/lib/curtain";
import { remeasure } from "./engine";
import { COPY, CATEGORY_LABEL } from "./copy";

const pad = (n) => String(n).padStart(2, "0");

function Art({ kind, seed, image }) {
  // The program's own picture (public/programs/<id>.webp) where it has one; otherwise CSS shapes.
  if (image) {
    return (
      <span className="fxp-art fxp-art--img fxg-art" aria-hidden="true">
        <span className="fxp-art-in">
          {/* eslint-disable-next-line @next/next/no-img-element -- 1280 px WebPs, sized by CSS */}
          <img src={image} alt="" loading="lazy" decoding="async" draggable={false} />
        </span>
      </span>
    );
  }
  return (
    <span
      className="fxp-art fxg-art"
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
    </span>
  );
}

export default function ProgramGrid() {
  const list = useRef(null);
  const { programs, open } = useLivePrograms();
  const [cat, setCat] = useState("all");

  const byId = useMemo(() => new Map(programs.map((p) => [p.id, p])), [programs]);
  const ordered = useMemo(() => ORDERED.map((p) => byId.get(p.id)).filter(Boolean), [byId]);
  const squads = useMemo(() => SQUADS.filter((sq) => ordered.some((p) => p.squad === sq)), [ordered]);
  const numberOfId = useMemo(() => new Map(ordered.map((p, i) => [p.id, i + 1])), [ordered]);
  const shown = cat === "all" ? ordered : ordered.filter((p) => p.squad === cat);

  // Rise in once on screen. A filter change shows its cards at once (they are already in view).
  useEffect(() => {
    const cards = [...list.current.querySelectorAll(".fxg-card:not(.is-in)")];
    const io = new IntersectionObserver(
      (entries) => {
        let k = 0;
        for (const e of entries) {
          if (!e.isIntersecting) continue;
          e.target.style.transitionDelay = `${Math.min(k++, 6) * 60}ms`;
          e.target.classList.add("is-in");
          io.unobserve(e.target);
        }
      },
      { rootMargin: "0px 0px -8% 0px" }
    );
    cards.forEach((c) => io.observe(c));
    // The section's height changed: the sections below must re-measure their scroll stretches.
    remeasure();
    return () => io.disconnect();
  }, [shown.length, cat]);

  const pick = (p) => (e) => {
    e.preventDefault();
    goTo(`/register?program=${encodeURIComponent(p.id)}`, listName(p));
  };
  const total = ordered.length;

  return (
    <section id="programs" className="fxg" data-tone="light" aria-labelledby="fxg-title">
      <div className="fxg-inner">
        <header className="fxg-head">
          <p className="fx-eyebrow">
            <i className="fx-dot" /> {COPY.programs.eyebrow} · {total}
          </p>
          <h2 id="fxg-title" className="fxg-title">
            <em>{total}</em> {COPY.programs.headline.join(" ")}
          </h2>
          <p className="fxp-lead">{COPY.programs.lead}</p>
        </header>

        <div className="fxg-chips" role="group" aria-label={COPY.programs.filterLabel}>
          {["all", ...squads].map((sq) => {
            const n = sq === "all" ? total : ordered.filter((p) => p.squad === sq).length;
            const label = sq === "all" ? COPY.programs.all : CATEGORY_LABEL[sq] ?? sq;
            return (
              <button
                key={sq}
                type="button"
                className="fxg-chip"
                aria-pressed={cat === sq}
                onClick={() => setCat(sq)}
              >
                {label} <span>{n}</span>
              </button>
            );
          })}
        </div>

        <ul ref={list} className="fxg-list">
          {shown.map((p) => {
            const n = numberOfId.get(p.id);
            const prize = prizeRows(p)[0];
            const fee = p.fee && p.fee !== TBA ? p.fee : TBA;
            const isOpen = open && p.open;
            return (
              <li key={p.id}>
                <a
                  href={`/register?program=${encodeURIComponent(p.id)}`}
                  className="fxg-card"
                  onClick={pick(p)}
                  aria-label={`${p.name}, ${p.squad}. ${COPY.programs.entry} ${fee}. ${prize ? `${COPY.programs.firstPrize} ${prize.amount}` : COPY.programs.prizeSoon}. ${isOpen ? COPY.programs.register : COPY.programs.soon}`}
                >
                  <Art kind={catSlug(p.squad)} seed={n} image={p.image} />
                  <span className="fxg-body" aria-hidden="true">
                    <span className="fxg-top">
                      <span className="fxg-n">{pad(n)}</span>
                      <span className="fxg-cat">{CATEGORY_LABEL[p.squad] ?? p.squad}</span>
                    </span>
                    <span className="fxg-name">{listName(p)}</span>
                    <span className="fxg-facts">
                      {COPY.programs.entry} <b>{fee}</b>
                      <span className="fxg-sep">·</span>
                      {COPY.programs.firstPrize} <b>{prize ? prize.amount : TBA}</b>
                    </span>
                    <span className={`fxg-go${isOpen ? "" : " is-soon"}`}>
                      {isOpen ? COPY.programs.register : COPY.programs.soon} <i>→</i>
                    </span>
                  </span>
                </a>
              </li>
            );
          })}
        </ul>

        <div className="fxg-end">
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
    </section>
  );
}
