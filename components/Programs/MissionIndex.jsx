"use client";

/**
 * MISSION INDEX: the home flow's programs part, right after the star-iris (the
 * canvas holds black behind it, see lib/journey.js).
 *  - a kinetic header (SplitText lines, state-based reveal), about 60vh
 *  - a sticky DECK (CSS position: sticky, normal page scrolling, nothing hijacked):
 *    the list of all 15 programs and the live SHAPE box. While the deck is stuck,
 *    every missionIndex.rowVh of scroll moves the list one row; the row at the focus
 *    line is ACTIVE (full white), the others dim (opacity only).
 *  - the shape: the shared dot canvas (components/World/ProgramField.jsx) morphs
 *    into the active program's shape inside ".mindex-stage" (desktop: right half;
 *    phones: on top, the list below it, so text never runs under the shape).
 *
 * Feel (lib/motion.js missionIndex): the shown row changes at most once per minStep;
 * the leash (lib/journey.js indexLeash) holds the page within leashRows of the
 * shown row, both ways, so a flick can never skip a row; after scrolling stops the
 * page eases to the nearest row centre (snap).
 * Static (low tier, no WebGL, reduced motion): a plain stacked list, each row with
 * its static halftone shape, no deck, no stage, no dimming.
 */
import { useEffect, useRef, useState } from "react";
import gsap from "gsap";
import { SplitText } from "gsap/SplitText";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { useGSAP } from "@gsap/react";
import { programsCopy as COPY, indexCopy as ICOPY } from "@/data/story";
import { ease, duration, stagger, missionIndex as MI, prefersReducedMotion } from "@/lib/motion";
import { setLayout, transitionDone, programsRevealed, partAt, toVh, indexLeash } from "@/lib/journey";
import { scrollState, getLenis } from "@/lib/scrollStore";
import { stateReveal } from "@/lib/reveal";
import { openDetail, detailUi } from "@/lib/detail";
import { indexState, setIndexActive, overlayUi } from "@/lib/missionIndex";
import { ORDERED, TOTAL } from "@/lib/programOrder";
import ShapeArt from "./ShapeArt";

const pad = (n) => String(n).padStart(2, "0");
const isLive = () => document.documentElement.dataset.world === "live";
const IDS = ORDERED.map((p) => p.id);
const N = IDS.length;
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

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

  /* Scroll map boundaries: top at the bottom of the screen -> bottom at the bottom (= the last row). */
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

  useGSAP(
    () => {
      const el = root.current;
      const reduced = prefersReducedMotion();
      const track = el.querySelector(".mindex-track");
      const deck = el.querySelector(".mindex-deck");
      const stage = el.querySelector(".mindex-stage");
      const win = el.querySelector(".mindex-window");
      const list = el.querySelector(".mindex-list");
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

      // The list: names rise out of their masks in turn as the deck comes in.
      const listTl = gsap.timeline({ paused: true });
      const names = rows.map((r) => r.querySelector(".index-name-in"));
      const metas = rows.map((r) => r.querySelector(".index-meta"));
      if (reduced) listTl.from([...names, ...metas], { opacity: 0, duration: duration.base, ease: ease.out });
      else {
        listTl.from(names, { yPercent: 105, duration: duration.slow, ease: ease.expo, stagger: stagger.tight });
        listTl.from(metas, { opacity: 0, duration: duration.base, ease: ease.out, stagger: stagger.tight }, duration.fast);
      }
      const listR = stateReveal(() => listTl);

      /* Layout, measured on resize only. */
      const M = { trackTop: 0, rowPx: 1, centres: [], focus: 0, stuck: null, ok: false };
      const measure = () => {
        if (!isLive()) {
          M.ok = false;
          return;
        }
        const sy = window.scrollY;
        const travel = track.offsetHeight - deck.offsetHeight;
        M.trackTop = track.getBoundingClientRect().top + sy;
        M.rowPx = Math.max(1, travel / (N - 1));
        M.centres = rows.map((r) => r.offsetTop + r.offsetHeight / 2); // inside the (untransformed) list
        M.focus = win.clientHeight / 2; // focus line: the window's middle (the list starts at its top)
        const d = deck.getBoundingClientRect();
        const s = stage.getBoundingClientRect();
        const top = s.top - d.top; // where the stage sits once the deck is stuck (deck top at 0)
        // A full box (the Business signature reads `bottom`, sampling reads the rest).
        M.stuck = s.width > 0 ? { left: s.left, top, width: s.width, height: s.height, right: s.left + s.width, bottom: top + s.height } : null;
        M.ok = true;
        indexState.rect = M.stuck;
      };
      /** Page scroll (px) where row k sits on the focus line. */
      const rowY = (k) => M.trackTop + k * M.rowPx;
      indexState.scrollFor = (id) => (M.ok ? rowY(Math.max(0, IDS.indexOf(id))) : null);
      measure();
      const ro = new ResizeObserver(measure);
      ro.observe(el);
      document.fonts?.ready.then(measure);
      const mo = new MutationObserver(() => requestAnimationFrame(measure)); // live <-> static
      mo.observe(document.documentElement, { attributes: true, attributeFilter: ["data-world"] });

      // Touch: no snap while a finger is down.
      let touching = false;
      const onTouchStart = () => (touching = true);
      const onTouchEnd = () => (touching = false);
      window.addEventListener("touchstart", onTouchStart, { passive: true });
      window.addEventListener("touchend", onTouchEnd, { passive: true });
      window.addEventListener("touchcancel", onTouchEnd, { passive: true });
      // Keyboard: tabbing onto a row brings it to the focus line (the list window clips the rest).
      const onFocus = (e) => {
        const k = rows.indexOf(e.target);
        if (k < 0 || !M.ok) return;
        win.scrollTop = 0; // focus() may scroll the clipped window itself: undo
        const lenis = getLenis();
        if (lenis) lenis.scrollTo(rowY(k), { duration: MI.snap, force: true });
        else window.scrollTo(0, rowY(k));
      };
      list.addEventListener("focusin", onFocus);

      let shown = 0; // the row the shape shows (changes at most once per MI.minStep)
      let lastStep = 0;
      let lastY = -1;
      let lastMove = 0;
      let snapUntil = 0;
      let lastTy = NaN;
      let wasOn = false;
      const snapEase = gsap.parseEase(ease.out);
      const stateOf = rows.map(() => false);

      const off = () => {
        indexState.on = false;
        indexState.near = false;
        indexLeash.on = false;
        wasOn = false;
      };

      const tick = (time) => {
        if (detailUi.open || overlayUi.open) return off(); // the page is covered: nothing to do
        if (!isLive() || !M.ok) {
          off();
          if (!Number.isNaN(lastTy)) {
            list.style.transform = "";
            lastTy = NaN;
          }
          el.dataset.ready = "true";
          headR.snap(true);
          listR.snap(true);
          return;
        }
        const vh = window.innerHeight;
        const y = window.scrollY;
        const box = el.getBoundingClientRect();
        const deckTop = deck.getBoundingClientRect().top;
        const black = transitionDone();
        if (el.dataset.ready !== String(black)) el.dataset.ready = String(black);
        const ready = programsRevealed();
        const onScreen = box.bottom > 0 && box.top < vh;
        indexState.near = box.top < vh * 2.5 && box.bottom > -vh;

        headR.set(ready && box.top + (el.querySelector(".mindex-head")?.offsetTop ?? 0) < vh * MI.headAt);
        listR.set(ready && deckTop < vh * 0.85);

        // Where the scroll is in rows (float), and the list's position: continuous, transform only.
        const t = clamp((y - M.trackTop) / M.rowPx, 0, N - 1);
        const i = Math.min(N - 2, Math.floor(t));
        const c = M.centres[i] + (M.centres[i + 1] - M.centres[i]) * (t - i);
        const ty = Math.round((M.focus - c) * 10) / 10;
        if (ty !== lastTy) {
          list.style.transform = `translate3d(0, ${ty}px, 0)`;
          lastTy = ty;
        }

        // The shown row: follows the nearest row, one step at a time (a jump moves at once).
        const target = Math.round(t);
        const jumped = lastY >= 0 && Math.abs(y - lastY) > M.rowPx * 1.5;
        if (!wasOn || jumped) shown = target;
        else if (target !== shown && time - lastStep >= MI.minStep) {
          shown += Math.sign(target - shown);
          lastStep = time;
        }
        for (let k = 0; k < N; k++) {
          const on = k === shown;
          if (on === stateOf[k]) continue;
          stateOf[k] = on;
          if (on) rows[k].setAttribute("data-active", "");
          else rows[k].removeAttribute("data-active");
        }

        setIndexActive(IDS[shown]);
        indexState.offsetY = deckTop; // the deck is stuck at the top: 0
        const active = ready && onScreen && partAt(toVh(scrollState.smooth)) === "programs";
        indexState.on = active;

        // Leash: the page stays within leashRows of the shown row (both ways) while the deck is in play.
        const inDeck = y > M.trackTop - vh && y < rowY(N - 1) + vh * 0.5;
        indexLeash.on = active && inDeck;
        indexLeash.min = shown > 0 ? rowY(shown - MI.leashRows) : -Infinity;
        indexLeash.max = shown < N - 1 ? rowY(shown + MI.leashRows) : Infinity;
        wasOn = active;

        // Snap-assist: still for a moment, between two rows -> ease to the nearest row centre.
        if (Math.abs(y - lastY) > 0.5) lastMove = time;
        lastY = y;
        const lenis = getLenis();
        const goal = rowY(target);
        if (
          active && lenis && !lenis.isStopped && !lenis.isLocked && !touching &&
          time - lastMove > MI.snapIdle && time > snapUntil &&
          y > M.trackTop - 2 && y < rowY(N - 1) + 2 && Math.abs(y - goal) > 1.5
        ) {
          snapUntil = time + MI.snap + 0.1;
          lenis.scrollTo(goal, { duration: MI.snap, easing: snapEase });
        }
      };
      gsap.ticker.add(tick);
      return () => {
        gsap.ticker.remove(tick);
        ro.disconnect();
        mo.disconnect();
        window.removeEventListener("touchstart", onTouchStart);
        window.removeEventListener("touchend", onTouchEnd);
        window.removeEventListener("touchcancel", onTouchEnd);
        list.removeEventListener("focusin", onFocus);
        split.revert();
        off();
        indexState.scrollFor = null;
      };
    },
    { scope: root }
  );

  return (
    <section
      id="programs"
      ref={root}
      className="mindex"
      aria-labelledby="mindex-title"
      style={{ "--mi-dim": MI.dim, "--mi-travel": `${(N - 1) * MI.rowVh}vh` }}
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

      <div className="mindex-track">
        <div className="mindex-deck">
          {/* The live shape forms here (canvas behind the page); empty in the DOM. */}
          <div className="mindex-stage" aria-hidden="true" />
          <div className="mindex-window">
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
          </div>
        </div>
      </div>
    </section>
  );
}
