"use client";

/**
 * ALL MISSIONS AS CARDS: shown inside the cards overlay (components/Programs/CardsOverlay.jsx:
 * Menu > Programs, or "Browse as cards" at the end of the mission index). It scrolls inside the overlay.
 *  - a kinetic header (SplitText lines, state-based reveal) and one short line
 *  - a band of every mission name, two rows drifting in opposite directions (faster while scrolling)
 *  - ONE grid of every mission (no squad rows): 2 columns on phones, 3 on tablets, 4-5 on desktop.
 *
 * Card ("mission tile"): the mission's picture (or its organiser poster) on top with a large
 * outlined number, then the name in display type and a line with its squad colour dot and fee.
 * Unannounced values read "TBA".
 *
 * Scroll motion (one gsap.ticker loop, layout measured on resize only; transforms / opacity /
 * clip-path only; the scroll itself is never taken over):
 *  - reveal per card (state-based, never resting half-way): it rises, its picture wipes up and
 *    settles from a zoom, the number slides out of the picture's edge, the name and meta follow;
 *  - the picture drifts inside its frame (parallax);
 *  - desktop: each column drifts at its own speed, so the grid ripples as it passes;
 *  - the grid leans a little with the scroll speed and settles back;
 *  - the header slides up slower than the page and fades.
 * Reduced motion or the static world: plain fades, nothing scroll-linked.
 *
 * Hover (mouse only), adapted from the React Bits ChromaGrid / TiltedCard ideas and rebuilt on our
 * motion config: the other cards fade back, the card lifts and tilts toward the cursor, and a
 * squad-colour glow follows the cursor inside it.
 * Each card is a real button: it opens registration.
 */
import { useEffect, useRef, useState } from "react";
import gsap from "gsap";
import { SplitText } from "gsap/SplitText";
import { useGSAP } from "@gsap/react";
import { programs, TBA } from "@/data/programs";
import { catVar } from "@/lib/category";
import { programsCopy as COPY } from "@/data/story";
import { ease, duration, stagger, programs as PGM, prefersReducedMotion } from "@/lib/motion";
import { overlayUi } from "@/lib/missionIndex";
import { stateReveal } from "@/lib/reveal";
import { detailUi } from "@/lib/detail";
import { ORDERED, numberOf, TOTAL } from "@/lib/programOrder";
import MotifWeb from "./MotifWeb";
import { motifOf, MOTIF_WEB } from "@/lib/programMotif";
import { openRegisterPage } from "@/lib/registerRoute";
import "./Programs.css";

const pad = (n) => String(n).padStart(2, "0");
const isStatic = () => document.documentElement.dataset.world === "static";
const known = (v) => (v == null || v === "" || v === TBA ? "TBA" : v);
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const NAMES = ORDERED.map((p) => p.name);

/* ------------------------------------------------------------------ card */

function MissionTile({ p }) {
  const [noImage, setNoImage] = useState(false);
  const n = pad(numberOf(p.id));
  const src = p.poster || p.image;
  return (
    <button
      type="button"
      className={p.poster ? "mtile mtile--poster" : "mtile"}
      data-id={p.id}
      aria-label={`${p.name}, ${p.squad}, mission ${numberOf(p.id)} of ${TOTAL}. ${COPY.open}`}
      style={{ "--squad": catVar(p.squad) }}
      onClick={(e) => openRegisterPage(p.id, e.currentTarget)}
    >
      <span className="mtile-media" aria-hidden="true">
        {/* pan: scroll parallax; zoom: the reveal's settle; the img itself: the hover zoom (CSS). */}
        <span className="mtile-pan">
          <span className="mtile-zoom">
            {!noImage ? (
              // eslint-disable-next-line @next/next/no-img-element -- one fixed WebP per mission, sized by the card
              <img src={src} alt="" draggable={false} loading="lazy" decoding="async" onError={() => setNoImage(true)} />
            ) : (
              <span className="mtile-fallback" />
            )}
          </span>
        </span>
        {p.poster && motifOf(p) === MOTIF_WEB && <MotifWeb />}
        <span className="mtile-num">{n}</span>
      </span>
      <span className="mtile-glow" aria-hidden="true" />
      <span className="mtile-info" aria-hidden="true">
        <span className="mtile-name">{p.name}</span>
        <span className="mtile-meta">
          <span className="mtile-squad">{p.squad}</span>
          <span className="mtile-fee">{known(p.fee)}</span>
        </span>
      </span>
      <span className="mtile-go" aria-hidden="true">
        →
      </span>
    </button>
  );
}

/** One row of the name band: the names twice, so it can loop seamlessly. */
function BandRow({ outline }) {
  const run = (k) => (
    <span className="mband-run" key={k}>
      {NAMES.map((name) => (
        <span key={name} className="mband-item">
          {name}
          <i className="mband-star" />
        </span>
      ))}
    </span>
  );
  return <span className={outline ? "mband-row mband-row--outline" : "mband-row"}>{[run(0), run(1)]}</span>;
}

/* ------------------------------------------------------------- hover */

/** Mouse hover: lift + tilt toward the cursor and a glow that follows it. Returns a cleanup. */
function wireHover(grid) {
  if (!window.matchMedia("(hover: hover) and (pointer: fine)").matches) return () => {};
  if (prefersReducedMotion() || isStatic()) return () => {};
  const T = PGM.tile;
  const offs = [...grid.querySelectorAll(".mtile")].map((card) => {
    const glow = card.querySelector(".mtile-glow");
    gsap.set(card, { transformPerspective: T.perspective });
    const rx = gsap.quickTo(card, "rotationX", { duration: duration.base, ease: ease.out });
    const ry = gsap.quickTo(card, "rotationY", { duration: duration.base, ease: ease.out });
    const gx = gsap.quickTo(glow, "x", { duration: duration.fast, ease: ease.out });
    const gy = gsap.quickTo(glow, "y", { duration: duration.fast, ease: ease.out });
    let box = null;
    const onEnter = () => {
      box = card.getBoundingClientRect();
      gsap.to(card, { y: T.lift, duration: duration.fast, ease: ease.out, overwrite: "auto" });
    };
    const onMove = (e) => {
      if (!box) box = card.getBoundingClientRect();
      const px = e.clientX - box.left;
      const py = e.clientY - box.top;
      ry((px / box.width - 0.5) * T.tiltMax * 2);
      rx(-(py / box.height - 0.5) * T.tiltMax * 2);
      const half = glow.offsetWidth / 2;
      gx(px - half);
      gy(py - half);
    };
    const onLeave = () => {
      box = null;
      rx(0);
      ry(0);
      gsap.to(card, { y: 0, duration: duration.base, ease: ease.out, overwrite: "auto" });
    };
    // The grid's skew / scroll can move a card under a still cursor: measure again on the next move.
    const onScroll = () => (box = null);
    const scroller = card.closest(".cards-overlay");
    card.addEventListener("pointerenter", onEnter);
    card.addEventListener("pointermove", onMove);
    card.addEventListener("pointerleave", onLeave);
    scroller?.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      card.removeEventListener("pointerenter", onEnter);
      card.removeEventListener("pointermove", onMove);
      card.removeEventListener("pointerleave", onLeave);
      scroller?.removeEventListener("scroll", onScroll);
    };
  });
  return () => offs.forEach((off) => off());
}

/* ---------------------------------------------------------------- section */

/** Distance from `el`'s top to the top of `stop`'s content (layout only, ignores transforms). */
function topWithin(el, stop) {
  let y = 0;
  for (let n = el; n && n !== stop; n = n.offsetParent) y += n.offsetTop;
  return y;
}

export default function Programs() {
  const root = useRef(null);

  useEffect(() => wireHover(root.current.querySelector(".mgrid")), []);

  useGSAP(
    () => {
      const el = root.current;
      const overlay = el.closest(".cards-overlay");
      const S = PGM.scroll;
      const reduced = prefersReducedMotion();
      const phone = () => window.innerWidth < 640;
      const desktop = () => window.innerWidth >= 1024;

      /* ---- header: SplitText lines, state-based reveal ---- */
      let headTl = null;
      const headR = stateReveal(() => headTl);
      // Split only once the overlay is on screen (lines measured while hidden would be wrong).
      let split = null;
      const makeSplit = () =>
        SplitText.create(el.querySelector(".programs-title"), {
          type: "lines",
          mask: "lines",
          autoSplit: true,
          onSplit(self) {
            const tl = gsap.timeline({ paused: true });
            tl.from(el.querySelector(".programs-label"), { opacity: 0, yPercent: 40, duration: duration.base, ease: ease.out });
            if (reduced) tl.from(self.lines, { opacity: 0, duration: duration.base, ease: ease.out }, 0.1);
            else tl.from(self.lines, { yPercent: 110, duration: duration.slow, ease: ease.expo, stagger: stagger.loose }, 0.1);
            tl.from(el.querySelector(".programs-sub"), { opacity: 0, yPercent: 40, duration: duration.base, ease: ease.out }, 0.3);
            tl.from(el.querySelector(".mband"), { opacity: 0, duration: duration.slow, ease: ease.out }, 0.4);
            tl.progress(headR.target);
            headTl = tl;
            return tl;
          },
        });

      /* ---- layout, measured on resize (never per frame) ---- */
      const head = el.querySelector(".programs-head");
      const grid = el.querySelector(".mgrid");
      const rows = [...el.querySelectorAll(".mband-row")];
      const cells = [...el.querySelectorAll(".mgrid-cell")];
      const L = { headH: 1, band: 1, cells: cells.map(() => ({ top: 0, h: 1, col: 0 })) };
      const measure = () => {
        L.headH = Math.max(1, head.offsetHeight);
        L.band = Math.max(1, rows[0]?.firstElementChild?.offsetWidth || 1); // one run = one loop
        const left0 = cells[0]?.offsetLeft || 0;
        cells.forEach((c, i) => {
          L.cells[i].top = topWithin(c, overlay); // from the top of the overlay's content
          L.cells[i].h = c.offsetHeight;
          L.cells[i].col = Math.round((c.offsetLeft - left0) / Math.max(1, c.offsetWidth));
        });
      };

      /* ---- one reveal per card (its column sets a small lead-in: a row rises left to right) ---- */
      let cards = null;
      const buildCards = () =>
        cells.map((cell, i) => {
          const inner = cell.firstElementChild;
          const q = (s) => inner.querySelector(s);
          const tl = gsap.timeline({ paused: true });
          const at = L.cells[i].col * PGM.cardStagger;
          if (reduced) {
            tl.fromTo(inner, { opacity: 0 }, { opacity: 1, duration: duration.base, ease: ease.out }, at);
          } else {
            const rise = phone() ? S.rise / 2 : S.rise;
            tl.fromTo(inner, { opacity: 0, y: rise }, { opacity: 1, y: 0, duration: duration.slow, ease: ease.expo }, at)
              .fromTo(
                q(".mtile-media"),
                { clipPath: "inset(100% 0% 0% 0%)" },
                { clipPath: "inset(0% 0% 0% 0%)", duration: duration.slow, ease: ease.expo },
                at + 0.05
              )
              .fromTo(q(".mtile-zoom"), { scale: S.zoomFrom }, { scale: 1, duration: duration.epic, ease: ease.expo }, at + 0.05)
              .fromTo(q(".mtile-num"), { yPercent: 105 }, { yPercent: 0, duration: duration.slow, ease: ease.expo }, at + 0.22)
              .fromTo(
                [q(".mtile-name"), q(".mtile-meta")],
                { opacity: 0, y: 14 },
                { opacity: 1, y: 0, duration: duration.base, ease: ease.out, stagger: stagger.base },
                at + 0.28
              );
          }
          tl.progress(0);
          return {
            r: stateReveal(() => tl),
            pan: gsap.quickSetter(q(".mtile-pan"), "yPercent"),
            drift: gsap.quickSetter(cell, "y", "px"),
          };
        });

      /* ---- scroll-linked setters ---- */
      const setSkew = gsap.quickSetter(grid, "skewY", "deg");
      const setHeadY = gsap.quickSetter(head, "y", "px");
      const setHeadO = gsap.quickSetter(head, "opacity");
      const setRow = rows.map((r) => gsap.quickSetter(r, "x", "px"));
      let lastTop = 0;
      let lastT = 0;
      let vel = 0;
      let skew = 0;
      let drift = 0; // the band's own drift (px)
      const resetScroll = () => {
        setSkew(0);
        setHeadY(0);
        setHeadO(1);
        setRow.forEach((s) => s(0));
        cards?.forEach((c) => {
          c.pan(0);
          c.drift(0);
        });
      };

      const ro = new ResizeObserver(measure);
      ro.observe(el);

      el.dataset.ready = "true";
      let wasOpen = false;
      let openedAt = 0;
      const tick = (time) => {
        // Closed: everything goes back to hidden, so the next open reveals again.
        if (!overlayUi.open) {
          if (wasOpen) {
            wasOpen = false;
            openedAt = 0;
            lastT = 0;
            headR.snap(false);
            cards?.forEach(({ r }) => r.snap(false));
            resetScroll();
          }
          return;
        }
        if (!split) {
          if (!el.offsetWidth) return;
          measure();
          split = makeSplit();
        }
        wasOpen = true;
        if (!cards) cards = buildCards();
        if (detailUi.open) return; // a detail covers the overlay: nothing to reveal, no layout reads
        if (isStatic() || reduced) {
          headR.snap(true);
          cards.forEach(({ r }) => r.snap(true));
          return;
        }

        const vh = overlay.clientHeight;
        const top = overlay.scrollTop;
        const dt = Math.min(0.1, lastT ? time - lastT : 1 / 60);
        lastT = time;
        const v = (top - lastTop) / Math.max(dt, 1e-3);
        lastTop = top;
        vel += (v - vel) * (1 - Math.exp(-10 * dt));

        // Header: reveal once, then parallax up and fade as the page leaves it.
        headR.set(true);
        if (!openedAt) openedAt = performance.now();
        if (headTl && headTl.progress() < 1 && performance.now() - openedAt > (headTl.duration() + 0.8) * 1000) headR.snap(true);
        const hp = clamp(top / L.headH, 0, 1);
        setHeadY(top * S.headLag);
        setHeadO(1 - hp * 0.85);

        // Name band: its own drift plus the scroll, the rows in opposite directions.
        drift += S.bandSpeed * dt;
        const off = (drift + top * S.bandScroll) % L.band;
        setRow[0]?.(-off);
        setRow[1]?.(off - L.band);

        // Grid lean with the scroll speed.
        const maxSkew = phone() ? S.skewMax / 2 : S.skewMax;
        const targetSkew = clamp(vel * S.skewPerPxPerSecond, -maxSkew, maxSkew);
        skew += (targetSkew - skew) * (1 - Math.exp(-S.skewSettle * dt));
        setSkew(Math.abs(skew) < 0.01 ? 0 : skew);

        // Cards: reveal state, picture parallax, column drift (desktop).
        const wave = desktop();
        cards.forEach((c, i) => {
          const m = L.cells[i];
          const y = m.top - top; // the card's top on screen (layout, no transforms)
          c.r.set(y < vh * PGM.revealAt);
          if (y > vh * 1.2 || y + m.h < -vh * 0.2) return; // off screen: nothing to write
          const d = (y + m.h / 2 - vh / 2) / vh; // -0.5 (top) .. 0.5 (bottom), roughly
          c.pan(clamp(d, -0.75, 0.75) * S.imageShift);
          c.drift(wave ? (y + m.h / 2 - vh / 2) * (S.columnDrift[m.col] || 0) : 0);
        });
      };
      gsap.ticker.add(tick);
      return () => {
        gsap.ticker.remove(tick);
        ro.disconnect();
        split?.revert();
      };
    },
    { scope: root }
  );

  return (
    <section id="programs-cards" ref={root} className="programs" aria-labelledby="programs-title">
      <header className="programs-head">
        <p className="programs-label">
          <span className="programs-dot" aria-hidden="true" />
          {COPY.label}
        </p>
        <h2 id="programs-title" className="programs-title">
          {COPY.headline(programs.length).map((line) => (
            <span key={line} className="programs-line">
              {line}
            </span>
          ))}
        </h2>
        <p className="programs-sub">{COPY.subline}</p>
      </header>

      <div className="mband" aria-hidden="true">
        <BandRow />
        <BandRow outline />
      </div>

      <ul className="mgrid" aria-label={COPY.gridLabel}>
        {ORDERED.map((p) => (
          <li key={p.id} className="mgrid-cell">
            <div className="mgrid-in">
              <MissionTile p={p} />
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
