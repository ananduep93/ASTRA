"use client";

/**
 * MISSION INDEX: the home flow's programs part, right after the star-iris (a
 * normal page section; the canvas holds black behind it, see lib/journey.js).
 *  - a kinetic header (SplitText lines, state-based reveal)
 *  - all 15 programs in ONE stacked list: the name very large, "03 / 15" and a
 *    small squad tag. The row nearest the centre of the list area is ACTIVE
 *    (full white); the others dim (opacity only).
 *  - a large live SHAPE: the shared dot canvas (components/World/ProgramField.jsx)
 *    morphs into the active program's shape with its squad's signature, inside
 *    the sticky ".mindex-stage" box (desktop: the right half; phones: on top).
 *    This component only publishes which program and where (lib/missionIndex.js).
 *  - "Browse as cards" at the end: opens the old rails as an overlay.
 *
 * Normal page scrolling, nothing pinned (the stage is CSS sticky). The scroll map
 * boundaries (lib/journey.js) come from a ScrollTrigger bound to this element.
 * Static (low tier, no WebGL, reduced motion): a plain stacked list, each row with
 * its static halftone shape, no stage, no dimming.
 */
import { useEffect, useRef, useState } from "react";
import gsap from "gsap";
import { SplitText } from "gsap/SplitText";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { useGSAP } from "@gsap/react";
import { programsCopy as COPY, indexCopy as ICOPY } from "@/data/story";
import { ease, duration, stagger, missionIndex as MI, prefersReducedMotion } from "@/lib/motion";
import { setLayout, transitionDone, programsRevealed, partAt, toVh } from "@/lib/journey";
import { scrollState } from "@/lib/scrollStore";
import { stateReveal } from "@/lib/reveal";
import { openDetail, detailUi } from "@/lib/detail";
import { indexState, setIndexActive, overlayUi, setCards, CARDS_HASH } from "@/lib/missionIndex";
import { ORDERED, TOTAL } from "@/lib/programOrder";
import ShapeArt from "./ShapeArt";

const pad = (n) => String(n).padStart(2, "0");
const isLive = () => document.documentElement.dataset.world === "live";
const IDS = ORDERED.map((p) => p.id);

/** True on the static page (low tier, no WebGL, reduced motion): rows then show their static shape. */
function useStaticWorld() {
  const [on, setOn] = useState(false);
  useEffect(() => {
    const html = document.documentElement;
    const check = () => setOn(html.dataset.world === "static" || prefersReducedMotion());
    check();
    const mo = new MutationObserver(check);
    mo.observe(html, { attributes: true, attributeFilter: ["data-world"] });
    return () => mo.disconnect();
  }, []);
  return on;
}

export default function MissionIndex() {
  const root = useRef(null);
  const staticWorld = useStaticWorld();

  /* Scroll map boundaries (as the rails section did): top at the bottom of the screen -> bottom at the bottom. */
  useEffect(() => {
    const el = root.current;
    const publish = (st) =>
      setLayout({ a: st.start, b: st.end, limit: Math.max(1, ScrollTrigger.maxScroll(window)), vh: window.innerHeight });
    const st = ScrollTrigger.create({ trigger: el, start: "top bottom", end: "bottom bottom", onRefresh: publish });
    publish(st);
    let lastH = el.offsetHeight;
    const ro = new ResizeObserver(() => {
      if (el.offsetHeight === lastH) return;
      lastH = el.offsetHeight;
      ScrollTrigger.refresh();
    });
    ro.observe(el);
    return () => {
      ro.disconnect();
      st.kill();
    };
  }, []);

  /* Reveals + the active row + the shape's place, from one ticker. */
  useGSAP(
    () => {
      const el = root.current;
      const reduced = prefersReducedMotion();
      const stage = el.querySelector(".mindex-stage");
      const rows = [...el.querySelectorAll(".index-row")];

      // Header: label, title lines, subline.
      let headTl = null;
      const headR = stateReveal(() => headTl);
      const split = SplitText.create(el.querySelector(".mindex-title"), {
        type: "lines",
        mask: "lines",
        autoSplit: true,
        onSplit(self) {
          const tl = gsap.timeline({ paused: true });
          tl.from(el.querySelector(".mindex-label"), { opacity: 0, yPercent: 40, duration: duration.base, ease: ease.out });
          if (reduced) tl.from(self.lines, { opacity: 0, duration: duration.base, ease: ease.out }, 0.1);
          else tl.from(self.lines, { yPercent: 110, duration: duration.slow, ease: ease.expo, stagger: stagger.loose }, 0.1);
          tl.from(el.querySelector(".mindex-sub"), { opacity: 0, yPercent: 40, duration: duration.base, ease: ease.out }, 0.3);
          tl.progress(headR.target);
          headTl = tl;
          return tl;
        },
      });

      // One reveal per row: the name rises out of its mask, the meta line fades in.
      const reveals = rows.map((row) => {
        const tl = gsap.timeline({ paused: true });
        const name = row.querySelector(".index-name-in");
        const meta = row.querySelector(".index-meta");
        if (reduced) tl.from([name, meta], { opacity: 0, duration: duration.base, ease: ease.out });
        else {
          tl.from(name, { yPercent: 105, duration: duration.slow, ease: ease.expo });
          tl.from(meta, { opacity: 0, duration: duration.base, ease: ease.out }, duration.fast);
        }
        return stateReveal(() => tl);
      });
      const tail = el.querySelector(".mindex-tail");
      const tailTl = gsap.timeline({ paused: true }).from(tail, { opacity: 0, duration: duration.base, ease: ease.out });
      const tailR = stateReveal(() => tailTl);

      // Layout, measured on resize only (no layout reads per frame except two rects).
      let centres = []; // each row's centre, px from the section's top
      let stuck = null; // the stage's box when stuck { left, top, width, height }
      let phone = false;
      const measure = () => {
        const top = el.getBoundingClientRect().top;
        centres = rows.map((r) => {
          const b = r.getBoundingClientRect();
          return b.top - top + b.height / 2;
        });
        const s = stage.getBoundingClientRect();
        const stuckTop = parseFloat(getComputedStyle(stage).top) || 0;
        // A full box (the Business signature reads `bottom`, sampling reads the rest).
        stuck =
          s.width > 0
            ? { left: s.left, top: stuckTop, width: s.width, height: s.height, right: s.left + s.width, bottom: stuckTop + s.height }
            : null;
        phone = window.innerWidth < 900;
        indexState.rect = stuck;
      };
      measure();
      const ro = new ResizeObserver(measure);
      ro.observe(el);
      document.fonts?.ready.then(measure);

      const last = rows.map(() => ""); // last state written per row: "a" active, "u" under the stage, "" dim
      const off = () => {
        indexState.on = false;
        indexState.near = false;
      };

      const tick = () => {
        if (detailUi.open || overlayUi.open) return off(); // the page is covered: nothing to do
        if (!isLive()) {
          off();
          el.dataset.ready = "true";
          headR.snap(true);
          reveals.forEach((r) => r.snap(true));
          tailR.snap(true);
          return;
        }
        const vh = window.innerHeight;
        const box = el.getBoundingClientRect();
        const stageTop = stage.getBoundingClientRect().top;
        const black = transitionDone();
        if (el.dataset.ready !== String(black)) el.dataset.ready = String(black);
        const ready = programsRevealed();
        const onScreen = box.bottom > 0 && box.top < vh;
        indexState.near = box.top < vh * 2.5 && box.bottom > -vh;

        // Reveals: real screen positions, after the flash is half way faded.
        headR.set(ready && box.top + (el.querySelector(".mindex-head")?.offsetTop ?? 0) < vh * MI.headAt);
        for (let i = 0; i < rows.length; i++) reveals[i].set(ready && box.top + centres[i] < vh * MI.revealAt + 40);
        tailR.set(ready && box.bottom < vh * 1.05);

        // Active row: the one nearest the centre of the list area (phones: below the shape).
        const stageBottom = stuck ? stuck.top + stuck.height : 0;
        const focus = phone && stuck ? (stageBottom + vh) / 2 : vh / 2;
        let best = 0;
        let bestD = Infinity;
        for (let i = 0; i < rows.length; i++) {
          const d = Math.abs(box.top + centres[i] - focus);
          if (d < bestD) {
            bestD = d;
            best = i;
          }
        }
        for (let i = 0; i < rows.length; i++) {
          const under = phone && box.top + centres[i] < stageTop + (stuck?.height ?? 0) - 8;
          const st = i === best ? "a" : under ? "u" : "";
          if (st === last[i]) continue;
          last[i] = st;
          const r = rows[i];
          if (st === "a") r.setAttribute("data-active", "");
          else r.removeAttribute("data-active");
          if (st === "u") r.setAttribute("data-under", "");
          else r.removeAttribute("data-under");
        }

        setIndexActive(IDS[best]);
        indexState.offsetY = stuck ? stageTop - stuck.top : 0;
        indexState.on = ready && onScreen && partAt(toVh(scrollState.smooth)) === "programs";
      };
      gsap.ticker.add(tick);
      return () => {
        gsap.ticker.remove(tick);
        ro.disconnect();
        split.revert();
        off();
      };
    },
    { scope: root }
  );

  const openCards = (e) => {
    e.preventDefault();
    setCards(true);
  };

  return (
    <section
      id="programs"
      ref={root}
      className="mindex"
      aria-labelledby="mindex-title"
      style={{ "--mi-dim": MI.dim, "--mi-under": MI.under }}
    >
      <header className="mindex-head">
        <p className="mindex-label">
          <span className="programs-dot" aria-hidden="true" />
          {ICOPY.label}
        </p>
        <h2 id="mindex-title" className="mindex-title">
          {COPY.headline(TOTAL).map((line) => (
            <span key={line} className="programs-line">
              {line}
            </span>
          ))}
        </h2>
        <p className="mindex-sub">{ICOPY.subline}</p>
      </header>

      {/* The live shape forms here (canvas behind the page); empty in the DOM. */}
      <div className="mindex-stage" aria-hidden="true" />

      <ol className="mindex-list" aria-label={ICOPY.listLabel}>
        {ORDERED.map((p, i) => (
          <li key={p.id}>
            <button
              type="button"
              className="index-row"
              data-id={p.id}
              aria-haspopup="dialog"
              aria-label={`${p.name}, ${p.squad} squad, mission ${i + 1} of ${TOTAL}. ${COPY.open}`}
              style={{ "--squad": `var(--squad-${p.squad})` }}
              onClick={(e) => openDetail(p.id, IDS, e.currentTarget)}
            >
              <span className="index-meta" aria-hidden="true">
                <span className="index-num">
                  {pad(i + 1)} / {pad(TOTAL)}
                </span>
                <span className="index-tag">
                  <span className="index-tag-dot" />
                  {p.squad}
                </span>
              </span>
              <span className="index-name" aria-hidden="true">
                <span className="index-name-in">{p.name}</span>
              </span>
              {staticWorld && <ShapeArt programId={p.id} className="index-art" />}
            </button>
          </li>
        ))}
      </ol>

      <p className="mindex-tail">
        <a className="mindex-cards" href={CARDS_HASH} onClick={openCards}>
          {ICOPY.browse}
        </a>
      </p>
    </section>
  );
}
