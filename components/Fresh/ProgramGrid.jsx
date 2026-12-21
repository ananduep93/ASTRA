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
import { Fragment, useEffect, useMemo, useRef, useState } from "react";
import { SQUADS, TBA } from "@/data/programs";
import { ORDERED, listName } from "@/lib/programOrder";
import { useLivePrograms } from "@/lib/livePrograms";
import { prizeRows } from "@/lib/prizes";
import { catSlug } from "@/lib/category";
import { goTo } from "@/lib/curtain";
import { getLenis } from "@/lib/scrollStore";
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
  const [cat, setCat] = useState("all");
  const chips = useRef(null);
  const count = useRef(null);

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
          e.target.style.setProperty("--dl", `${Math.min(k++, 8) * 70}ms`);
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

  // The active chip's pill slides to the chip you tap (one shared pill, not one per chip).
  useEffect(() => {
    const row = chips.current;
    if (!row) return undefined;
    const place = () => {
      const on = row.querySelector('[aria-pressed="true"]');
      if (!on) return;
      row.style.setProperty("--pill-x", `${on.offsetLeft}px`);
      row.style.setProperty("--pill-w", `${on.offsetWidth}px`);
      row.style.setProperty("--pill-y", `${on.offsetTop}px`);
      row.style.setProperty("--pill-h", `${on.offsetHeight}px`);
      row.dataset.pill = "1";
    };
    place();
    const ro = new ResizeObserver(place);
    ro.observe(row);
    return () => ro.disconnect();
  }, [cat, squads.length]);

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

  const choose = (sq) => {
    if (sq === cat) return;
    setCat(sq);
    // Keep the chips and the first cards in view when a filter makes the list shorter.
    const row = chips.current;
    if (row && row.getBoundingClientRect().top < 0) {
      const lenis = getLenis();
      const y = window.scrollY + row.getBoundingClientRect().top - 90;
      if (lenis) lenis.scrollTo(y, { duration: 0.6 });
      else window.scrollTo({ top: y, behavior: "smooth" });
    }
  };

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

        <div ref={chips} className="fxg-chips fxg-rise" style={{ "--d": 8 }} role="group" aria-label={COPY.programs.filterLabel}>
          {["all", ...squads].map((sq) => {
            const n = sq === "all" ? total : ordered.filter((p) => p.squad === sq).length;
            const label = sq === "all" ? COPY.programs.all : CATEGORY_LABEL[sq] ?? sq;
            return (
              <button
                key={sq}
                type="button"
                className="fxg-chip"
                aria-pressed={cat === sq}
                onClick={() => choose(sq)}
              >
                {label} <span>{n}</span>
              </button>
            );
          })}
        </div>

        <ul ref={list} key={cat} className="fxg-list">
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
