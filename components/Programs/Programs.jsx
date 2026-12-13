"use client";

/**
 * ALL MISSIONS AS CARDS: shown inside the cards overlay (components/Programs/CardsOverlay.jsx:
 * Menu > Programs, or "Browse as cards" at the end of the mission index). It scrolls inside the overlay.
 *  - a kinetic header (SplitText lines, state-based reveal) and one short line
 *  - ONE grid of every mission (no squad rows): 2 columns on phones, 3 on tablets, 4-5 on desktop.
 *
 * Card ("mission tile"): the mission's picture (or its organiser poster) on top with a large
 * outlined number, then the name in display type and a line with its squad colour dot and fee.
 * Unannounced values read "TBA".
 *
 * Hover (mouse only), adapted from the React Bits ChromaGrid / TiltedCard ideas and rebuilt on our
 * motion config: the other cards fade back (opacity), the card lifts and tilts toward the cursor,
 * and a squad-colour glow follows the cursor inside it. Transforms and opacity only.
 * Reduced motion or the static world: no tilt and no moving glow, only the fades.
 *
 * Every reveal is state-based (never resting half-way): each card rises in once its top is on
 * screen, staggered by its column. Each card is a real button: it opens registration.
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

const pad = (n) => String(n).padStart(2, "0");
const isStatic = () => document.documentElement.dataset.world === "static";
const known = (v) => (v == null || v === "" || v === TBA ? "TBA" : v);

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
        {!noImage ? (
          // eslint-disable-next-line @next/next/no-img-element -- one fixed WebP per mission, sized by the card
          <img src={src} alt="" draggable={false} loading="lazy" decoding="async" onError={() => setNoImage(true)} />
        ) : (
          <span className="mtile-fallback" />
        )}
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

/* ------------------------------------------------------------- hover */

/** Mouse hover: lift + tilt toward the cursor and a glow that follows it. Returns a cleanup. */
function wireHover(grid) {
  if (!window.matchMedia("(hover: hover) and (pointer: fine)").matches) return () => {};
  const calm = prefersReducedMotion() || isStatic();
  const T = PGM.tile;
  const offs = [...grid.querySelectorAll(".mtile")].map((card) => {
    const glow = card.querySelector(".mtile-glow");
    if (calm) return () => {};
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
      const u = px / box.width - 0.5; // -0.5..0.5
      const v = py / box.height - 0.5;
      ry(u * T.tiltMax * 2);
      rx(-v * T.tiltMax * 2);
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
    card.addEventListener("pointerenter", onEnter);
    card.addEventListener("pointermove", onMove);
    card.addEventListener("pointerleave", onLeave);
    return () => {
      card.removeEventListener("pointerenter", onEnter);
      card.removeEventListener("pointermove", onMove);
      card.removeEventListener("pointerleave", onLeave);
    };
  });
  return () => offs.forEach((off) => off());
}

/* ---------------------------------------------------------------- section */

export default function Programs() {
  const root = useRef(null);

  useEffect(() => wireHover(root.current.querySelector(".mgrid")), []);

  /* Header + card reveals: state-based, from real screen positions inside the overlay. */
  useGSAP(
    () => {
      const el = root.current;
      const reduced = prefersReducedMotion();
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
            tl.progress(headR.target);
            headTl = tl;
            return tl;
          },
        });

      // One reveal per card. Its column (measured once the overlay has a size) sets a small lead-in,
      // so a row of cards rises left to right. The inner wrapper moves; the button keeps its hover transform.
      const cells = [...el.querySelectorAll(".mgrid-cell")];
      let cards = null;
      const buildCards = () =>
        cells.map((cell) => {
          const col = Math.round(cell.offsetLeft / Math.max(1, cell.offsetWidth));
          const inner = cell.firstElementChild;
          const tl = gsap.timeline({ paused: true });
          const at = col * PGM.cardStagger;
          if (reduced) tl.fromTo(inner, { opacity: 0 }, { opacity: 1, duration: duration.base, ease: ease.out }, at);
          else
            tl.fromTo(
              inner,
              { opacity: 0, yPercent: 10 },
              { opacity: 1, yPercent: 0, duration: duration.slow, ease: ease.expo },
              at
            );
          tl.progress(0);
          return { cell, r: stateReveal(() => tl) };
        });

      el.dataset.ready = "true";
      let wasOpen = false;
      let openedAt = 0;
      const tick = () => {
        // Closed: everything goes back to hidden, so the next open reveals again.
        if (!overlayUi.open) {
          if (wasOpen) {
            wasOpen = false;
            openedAt = 0;
            headR.snap(false);
            cards?.forEach(({ r }) => r.snap(false));
          }
          return;
        }
        wasOpen = true;
        if (!split) {
          if (!el.offsetWidth) return;
          split = makeSplit();
        }
        if (!cards) cards = buildCards();
        if (detailUi.open) return; // a detail covers the overlay: nothing to reveal, no layout reads
        if (isStatic() || reduced) {
          headR.snap(true);
          cards.forEach(({ r }) => r.snap(true));
          return;
        }
        const vh = window.innerHeight;
        headR.set(true);
        // Safety: the headline is never left part-way (a re-split or a dropped tween mid-reveal).
        if (!openedAt) openedAt = performance.now();
        if (headTl && headTl.progress() < 1 && performance.now() - openedAt > (headTl.duration() + 0.8) * 1000) headR.snap(true);
        cards.forEach(({ cell, r }) => r.set(cell.getBoundingClientRect().top < vh * PGM.revealAt));
      };
      gsap.ticker.add(tick);
      return () => {
        gsap.ticker.remove(tick);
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
