"use client";

/**
 * PROGRAMS (2026-12-21, v2): every program on one screenful or two, no pinned sideways run.
 * Anandu: the long sideways run held the page until you had scrolled through all 19, which wastes
 * time. Now the page scrolls on normally:
 *
 *  - a heading, then the roster (2026-12-21, v3): every program as one ruled row, no category
 *    chips (Anandu: not needed). Desktop: number, name, fees, picture, arrow. Phones: picture left.
 *    Each row plays its entrance once on screen: the rule draws, number and name slide up out of a
 *    mask, the picture opens like an iris, the fees and arrow come in from the right.
 *  - A row opens /register for that program behind the page curtain (lib/curtain.js).
 *  - Fees and open / closed are live from the admin panel (lib/livePrograms.js); prizes come from
 *    data/programs.js. Unknown values read TBA, never guessed.
 *
 * Reduced motion / no JavaScript: the same list with no rise-in (fresh.css).
 */
import { Fragment, useEffect, useMemo, useRef } from "react";
import { TBA } from "@/data/programs";
import { ORDERED, listName } from "@/lib/programOrder";
import { useLivePrograms } from "@/lib/livePrograms";
import { prizeRows } from "@/lib/prizes";
import { catSlug } from "@/lib/category";
import { goTo } from "@/lib/curtain";
import { remeasure } from "./engine";
import { site } from "@/data/site";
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
  const count = useRef(null);

  const byId = useMemo(() => new Map(programs.map((p) => [p.id, p])), [programs]);
  const ordered = useMemo(() => ORDERED.map((p) => byId.get(p.id)).filter(Boolean), [byId]);

  // Each row plays its entrance once, when it comes on screen (rows arriving together go one after
  // another). The intro must be gone first: fresh.css holds every row while html[data-astra-cinematic].
  useEffect(() => {
    const rows = [...list.current.querySelectorAll(".fxo-row:not(.is-in)")];
    const io = new IntersectionObserver(
      (entries) => {
        let k = 0;
        for (const e of entries) {
          if (!e.isIntersecting) continue;
          e.target.style.setProperty("--dl", `${Math.min(k++, 6) * 110}ms`);
          e.target.classList.add("is-in");
          io.unobserve(e.target);
        }
      },
      { rootMargin: "0px 0px -10% 0px" }
    );
    rows.forEach((r) => io.observe(r));
    // The section's height changed: the sections below must re-measure their scroll stretches.
    remeasure();
    return () => io.disconnect();
  }, [ordered.length]);

  // The heading's number counts up once, when the heading comes on screen.
  useEffect(() => {
    const el = count.current;
    if (!el || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return undefined;
    const end = ordered.length;
    let raf = 0;
    const io = new IntersectionObserver(([e]) => {
      if (!e.isIntersecting) return;
      io.disconnect();
      const t0 = performance.now();
      const step = (t) => {
        const k = Math.min(1, (t - t0) / 1100);
        el.textContent = String(Math.round(end * (1 - Math.pow(1 - k, 3))));
        if (k < 1) raf = requestAnimationFrame(step);
      };
      raf = requestAnimationFrame(step);
    });
    io.observe(el);
    return () => {
      io.disconnect();
      cancelAnimationFrame(raf);
    };
  }, [ordered.length]);

  const pick = (p) => (e) => {
    e.preventDefault();
    goTo(`/register?program=${encodeURIComponent(p.id)}`, listName(p));
  };
  const total = ordered.length;

  return (
    <section id="programs" className="fxg" data-tone="light" aria-labelledby="fxg-title">
      <div className="fxg-inner">
        <header id="top" tabIndex={-1} className="fxg-head">
          <p className="fx-eyebrow fxg-rise" style={{ "--d": 0 }}>
            <i className="fx-dot" /> {site.name} · {site.facts[0].value} · {site.college}
          </p>
          <h2 id="fxg-title" className="fxg-title" aria-label={`${total} ${COPY.programs.headline.join(" ")}`}>
            <span className="fxg-w" style={{ "--d": 1 }} aria-hidden="true">
              <em ref={count}>{total}</em>
            </span>{" "}
            {COPY.programs.headline
              .join(" ")
              .split(" ")
              .map((w, i) => (
                <Fragment key={i}>
                  <span className="fxg-w" style={{ "--d": i + 2 }} aria-hidden="true">
                    {w}
                  </span>{" "}
                </Fragment>
              ))}
          </h2>
          <p className="fxp-lead fxg-rise" style={{ "--d": 7 }}>
            {COPY.programs.lead}
          </p>
        </header>

        {/* The roster: one row per program, ruled like a call sheet. */}
        <ul ref={list} className="fxo-list">
          {ordered.map((p, i) => {
            const prize = prizeRows(p)[0];
            const fee = p.fee && p.fee !== TBA ? p.fee : TBA;
            const isOpen = open && p.open;
            return (
              <li key={p.id} className="fxo-row">
                <a
                  href={`/register?program=${encodeURIComponent(p.id)}`}
                  className="fxo-link"
                  onClick={pick(p)}
                  aria-label={`${p.name}, ${p.squad}. ${COPY.programs.entry} ${fee}. ${prize ? `${COPY.programs.firstPrize} ${prize.amount}` : COPY.programs.prizeSoon}. ${isOpen ? COPY.programs.register : COPY.programs.soon}`}
                >
                  <span className="fxo-rule" aria-hidden="true" />
                  <span className="fxo-n" aria-hidden="true">
                    <span className="fxo-mask">
                      <span className="fxo-up">{pad(i + 1)}</span>
                    </span>
                  </span>
                  <span className="fxo-title" aria-hidden="true">
                    <span className="fxo-mask">
                      <span className="fxo-up fxo-cat">{CATEGORY_LABEL[p.squad] ?? p.squad}</span>
                    </span>
                    <span className="fxo-mask">
                      <span className="fxo-up fxo-name">{listName(p)}</span>
                    </span>
                  </span>
                  <span className="fxo-facts" aria-hidden="true">
                    <span>
                      {COPY.programs.entry} <b>{fee}</b>
                    </span>
                    <span>
                      {COPY.programs.firstPrize} <b>{prize ? prize.amount : TBA}</b>
                    </span>
                  </span>
                  <span className="fxo-thumb" aria-hidden="true">
                    <Art kind={catSlug(p.squad)} seed={i + 1} image={p.image} />
                  </span>
                  <span className={`fxo-go${isOpen ? "" : " is-soon"}`} aria-hidden="true">
                    <span className="fxo-go-label">{isOpen ? COPY.programs.register : COPY.programs.soon}</span>
                    <i>→</i>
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
