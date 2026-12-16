"use client";

/**
 * MISSION INDEX: the home flow's programs part, right after the star-iris (the
 * canvas holds black behind it, see lib/journey.js).
 *  - a kinetic header (SplitText lines, state-based reveal), about 60vh
 *  - a sticky DECK (CSS position: sticky, normal page scrolling, nothing hijacked):
 *    the list of the featured programs (lib/programOrder.js FEATURED; "All 15 missions" after the
 *    last row goes to /programs) and the live SHAPE box. While the deck is stuck,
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
import { programsCopy as COPY, indexCopy as ICOPY, detailCopy as DCOPY } from "@/data/story";
import { ease, duration, stagger, missionIndex as MI, detail as DET, prefersReducedMotion, TOUCH_QUERY } from "@/lib/motion";
import { setLayout, setIndexStart, transitionDone, programsRevealed, partAt, toVh, indexLeash, finaleGate } from "@/lib/journey";
import { exitState } from "@/lib/heroExit";
import { scrollState, getLenis } from "@/lib/scrollStore";
import { stateReveal } from "@/lib/reveal";
import { detailUi } from "@/lib/detail";
import { indexState, setIndexActive, overlayUi } from "@/lib/missionIndex";
import { menuUi } from "@/lib/siteUi";
import { routeState, routeHeld, SETTLED_EVENT } from "@/lib/route";
import Link from "next/link";
import { programs } from "@/data/programs";
import { FEATURED, ORDERED, TOTAL, numberOf, listName } from "@/lib/programOrder";
import { leaveTo } from "@/lib/pageTransition";
import { catVar } from "@/lib/category";
import ShapeArt from "./ShapeArt";
import PosterLanyard, { LANYARD_EVENT } from "./PosterLanyard";
import DecayPoster from "./DecayPoster";
import MissionGallery from "@/components/Programs/MissionGallery";
import ProgramPoster from "./ProgramPoster";
import MotifWeb from "./MotifWeb";
import { motifOf, MOTIF_WEB } from "@/lib/programMotif";
import { cardImageNow, cardImageUrl, warmCardImages } from "@/lib/cardImage";
import { decayAvailable } from "@/lib/decayShader";
import StrokeText from "@/components/StrokeText";
import { openRegisterPage } from "@/lib/registerRoute";
import { prizeRows } from "@/lib/prizes";
import { TBA } from "@/data/programs";

/** StrokeText gate: the name has risen out of its mask (the list's own reveal is done), so the
 *  outline never draws unseen (e.g. under the hero, or before the hero -> index transition ends). */
const nameRisen = (el) => {
  if (exitState.enabled && exitState.state !== "index") return false; // the hero still covers the list
  if (el.closest(".mindex")?.dataset.ready !== "true") return false; // the index is not shown yet
  const name = el.querySelector(".index-name-in");
  if (!name) return true;
  const a = name.getBoundingClientRect();
  return a.height > 0 && Math.abs(a.top - el.getBoundingClientRect().top) < a.height * 0.05;
};

const pad = (n) => String(n).padStart(2, "0");

/** "All 15 missions": a plain click plays the page transition; a new-tab click stays a normal link. */
function onAllClick(e) {
  if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
  e.preventDefault();
  leaveTo(e.currentTarget.getAttribute("href"), { firstId: ORDERED[0]?.id, label: ICOPY.all(TOTAL) });
}
const isLive = () => document.documentElement.dataset.world === "live";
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

/**
 * ids: the missions this list shows, in order (home: the six FEATURED). allHref: where the
 * "All 15 missions" button after the last row goes (null: no button), with the page transition
 * (lib/pageTransition.js: this page tilts back while the dots flow into /programs' first shape).
 * variant "home": the story's index (kinetic header, then the finale takes the dots over).
 * variant "all": /programs (no header and no finale; `bar` (title + filter chips) sits at the top of
 * the deck, which is stuck from the top of the page). Re-key the component when `ids` changes.
 */
/**
 * The row's facts line: "Entry ₹100 · 1st ₹2,000". Values from data/programs.js only: an unknown
 * fee or an unannounced prize reads TBA (lib/prizes.js prizeRows).
 */
const factsLine = (p) => {
  const prize = prizeRows(p)[0];
  return `${COPY.entry} ${p.fee && p.fee !== TBA ? p.fee : TBA} · ${prize ? `${prize.place} ${prize.amount}` : COPY.prizeTba}`;
};

export default function MissionIndex({ ids = FEATURED, allHref = "/programs", variant = "home", bar = null, listLabel = ICOPY.listLabel }) {
  // The lanyard card (poster programs): only where the live 3D world runs (it is revealed by the
  // dots' print). Decided after hydration; static pages keep the flat posters.
  const [lanyard, setLanyard] = useState(false);
  // Else the decay card (DecayPoster: WebGL2, no reduced motion); else the dots print the poster.
  const [decay, setDecay] = useState(false);
  // Else (first choice in cards mode) the mission GALLERY behind the list (MissionGallery: WebGL2).
  const [gallery, setGallery] = useState(false);
  const [galleryFailed, setGalleryFailed] = useState(false);
  useEffect(() => {
    const html = document.documentElement;
    // Only when the card hangs here (lib/motion.js detail.lanyard.place); else the dots print the poster.
    const check = () => {
      const live = html.dataset.world === "live" && !prefersReducedMotion();
      const hang = !MI.cards && DET.lanyard.place === "index" && live;
      const wantGallery = MI.cards && MI.gallery.on && live;
      setLanyard(hang);
      setGallery(wantGallery);
      setDecay(!hang && !wantGallery && live && decayAvailable());
    };
    check();
    const mo = new MutationObserver(check);
    mo.observe(html, { attributes: true, attributeFilter: ["data-world"] });
    return () => mo.disconnect();
  }, []);
  const root = useRef(null);
  const stepRef = useRef(null); // the tick setup's stepTo (MissionGallery's mouse drag steps with it)
  const galleryOn = gallery && !galleryFailed;
  // Cards mode with the decay card: draw the list's card pictures in idle time, before they are needed.
  useEffect(() => {
    if (MI.cards && decay) warmCardImages(ids);
  }, [decay, ids]);
  const home = variant === "home";
  const IDS = ids;
  const N = IDS.length;
  // Deck stops: one per row, plus the "All 15 missions" button as the last stop (home), so the deck
  // comes to rest on it like on a row and a fling cannot carry past it (missionIndex.allRest).
  const S = N + (allHref ? 1 : 0);
  const list = IDS.map((id) => programs.find((p) => p.id === id)).filter(Boolean);
  const programsShown = list; // the tick setup below shadows `list` with the list element
  const staticWorld = useStaticWorld();

  /*
   * Scroll map boundaries, all from the DOM:
   *  a  the section's top reaches the bottom of the screen
   *  b  the FINALE starts: the bottom of the last row (where it rests once the deck has let go,
   *     marked by .mindex-mark) has passed missionIndex.exitAt of the screen height, and at
   *     least the tail (.mindex-tail, missionIndex.tailSvh) after the last row reached the focus line.
   *     Static page (no deck): the section's bottom reaching the bottom of the screen, as before.
   */
  useEffect(() => {
    if (!home) return; // /programs: no finale after the list
    const el = root.current;
    const mark = el.querySelector(".mindex-mark");
    const tail = el.querySelector(".mindex-tail");
    const probe = el.querySelector(".mindex-svh");
    let st = null;
    let markSt = null;
    let endSt = null;
    const publish = () => {
      if (!st || !markSt || !endSt) return;
      // Home kept hidden while /programs shows (Next keeps the page you left, display: none): its
      // boxes measure 0 then, never publish that as the story's map (lib/route.js shown).
      if (!el.getClientRects().length || routeHeld()) return;
      const b = isLive() ? Math.max(markSt.start, endSt.start + tail.offsetHeight) : st.end;
      el.dataset.exitY = String(Math.round(b)); // read by the deck's tick and by tests
      setLayout({ a: st.start, b, limit: Math.max(1, ScrollTrigger.maxScroll(window)), vh: probe.offsetHeight || window.innerHeight });
    };
    st = ScrollTrigger.create({ trigger: el, start: "top bottom", end: "bottom bottom", onRefresh: publish });
    markSt = ScrollTrigger.create({ trigger: mark, start: `top ${MI.exitAt * 100}%`, onRefresh: publish });
    endSt = ScrollTrigger.create({ trigger: el.querySelector(".mindex-track"), start: "bottom bottom", onRefresh: publish });
    publish();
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
      markSt.kill();
      endSt.kill();
    };
  }, [home]);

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
      const cards = [...el.querySelectorAll(".mindex-card")]; // cards mode: one per row, same order
      const allLink = el.querySelector(".mindex-all");
      const stops = allLink ? [...rows, allLink] : rows; // S of them

      // Header: label, title lines, subline (home only; /programs has its bar inside the deck).
      let headTl = null;
      const headR = stateReveal(() => headTl);
      const titleEl = el.querySelector(".mindex-title");
      const split = titleEl && SplitText.create(titleEl, {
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
      const M = { trackTop: 0, rowPx: 1, centres: [], focus: 0, stuck: null, ok: false, mark: -1 };
      const measure = () => {
        // Hidden (the other page shows) or held by a page transition: keep the last measure.
        if (!el.getClientRects().length || routeHeld()) return;
        if (!isLive()) {
          M.ok = false;
          setIndexStart(el.getBoundingClientRect().top + window.scrollY); // static: the section's top
          return;
        }
        const sy = window.scrollY;
        const travel = track.offsetHeight - deck.offsetHeight;
        M.trackTop = track.getBoundingClientRect().top + sy;
        // The index "starts" with its deck stuck, row 1 on the focus line and its shape on the right:
        // where the hero -> index transition lands (lib/heroExit.js). (Home only: the story's map.)
        if (home) setIndexStart(M.trackTop);
        M.rowPx = Math.max(1, travel / Math.max(1, S - 1));
        M.centres = stops.map((r) => r.offsetTop + r.offsetHeight / 2); // inside the (untransformed) list
        M.focus = win.clientHeight / 2; // focus line: the window's middle (the list starts at its top)
        const d = deck.getBoundingClientRect();
        const s = stage.getBoundingClientRect();
        const top = s.top - d.top; // where the stage sits once the deck is stuck (deck top at 0)
        // A full box (the Business signature reads `bottom`, sampling reads the rest).
        M.stuck = s.width > 0 ? { left: s.left, top, width: s.width, height: s.height, right: s.left + s.width, bottom: top + s.height } : null;
        M.ok = true;
        indexState.rect = M.stuck;
        if (!home) return;
        // Where the last stop's bottom (the "All 15 missions" button) rests once the deck lets go
        // (px from the track's top): the deck's final offset + the window's top in the deck + the
        // focus line + half the stop.
        const last = stops[S - 1];
        const winTop = win.getBoundingClientRect().top - d.top;
        const mk = Math.round(travel + winTop + M.focus + (last.offsetTop + last.offsetHeight - M.centres[S - 1]));
        if (mk !== M.mark) {
          M.mark = mk;
          el.querySelector(".mindex-mark").style.top = `${mk}px`;
          ScrollTrigger.refresh(); // the finale start (lib/journey.js layout.b) follows the mark
        }
      };
      /** Page scroll (px) where row k sits on the focus line. */
      const rowY = (k) => M.trackTop + k * M.rowPx;
      indexState.scrollFor = (id) => (M.ok ? rowY(Math.max(0, IDS.indexOf(id))) : null);
      measure();
      const ro = new ResizeObserver(measure);
      ro.observe(el);
      // The window and the list change size on their own too (the gallery layout: a shorter window, smaller names).
      ro.observe(win);
      ro.observe(list);
      window.addEventListener(SETTLED_EVENT, measure);
      document.fonts?.ready.then(measure);
      const mo = new MutationObserver(() => requestAnimationFrame(measure)); // live <-> static
      mo.observe(document.documentElement, { attributes: true, attributeFilter: ["data-world"] });

      // Touch: no snap while a finger is down. Any wheel / touch input counts as "still scrolling"
      // for the All-missions stop below (a held page does not move, but the gesture goes on).
      let touching = false;
      let lastInput = 0;
      const now = () => gsap.ticker.time;
      const onTouchStart = () => {
        touching = true;
        lastInput = now();
      };
      const onTouchEnd = () => {
        touching = false;
        lastInput = now();
      };
      const onInput = () => (lastInput = now());
      const coarse = window.matchMedia(TOUCH_QUERY); // touch screen: no All-missions hold (below)
      window.addEventListener("touchstart", onTouchStart, { passive: true });
      window.addEventListener("touchend", onTouchEnd, { passive: true });
      window.addEventListener("touchcancel", onTouchEnd, { passive: true });
      window.addEventListener("touchmove", onInput, { passive: true });
      window.addEventListener("wheel", onInput, { passive: true });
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

      // SWIPE between missions: a sideways swipe on the deck (touch) or a sideways mouse drag on the
      // card steps one mission (left = next, right = previous) by scrolling the page to that row, the
      // same way the list moves when you scroll. Up / down swipes still scroll the page as always.
      const stepTo = (dir) => {
        if (!M.ok) return false;
        const k = clamp(shown + dir, 0, S - 1);
        if (k === shown) return false;
        const lenis = getLenis();
        if (lenis) lenis.scrollTo(rowY(k), { duration: coarse.matches ? MI.touch.snap : MI.snap, force: true });
        else window.scrollTo(0, rowY(k));
        return true;
      };
      stepRef.current = stepTo;
      const sideways = (dx, dy) => Math.abs(dx) >= MI.swipe && Math.abs(dx) > Math.abs(dy) * MI.swipeRatio;
      // Touch: the cards follow the finger while it pulls sideways (indexState.drag, read by
      // MissionGallery), then the release steps one mission. The step starts a frame later: Lenis
      // handles the same touchend after us and stops any scroll animation running at that moment
      // (that is why swipes did nothing on phones).
      let sw = null;
      const onSwipeStart = (e) => {
        const t = e.touches[0];
        sw = e.touches.length === 1 && !e.target.closest(".mindex-all") ? { x: t.clientX, y: t.clientY, side: false } : null;
      };
      const onSwipeMove = (e) => {
        if (!sw) return;
        const t = e.touches[0];
        const dx = t.clientX - sw.x;
        const dy = t.clientY - sw.y;
        if (!sw.side) {
          if (Math.abs(dx) < MI.dragSlop) return;
          if (Math.abs(dx) <= Math.abs(dy) * MI.swipeRatio) {
            sw = null; // an up / down scroll: leave it to the page
            return;
          }
          sw.side = true;
        }
        // Resistance past the first and last mission.
        const edge = (dx > 0 && shown === 0) || (dx < 0 && shown === S - 1);
        indexState.drag = edge ? dx * 0.25 : dx;
      };
      const onSwipeEnd = (e) => {
        indexState.drag = 0;
        if (!sw) return;
        const t = e.changedTouches[0];
        const dx = t.clientX - sw.x;
        const dy = t.clientY - sw.y;
        sw = null;
        if (sideways(dx, dy)) requestAnimationFrame(() => stepTo(dx < 0 ? 1 : -1));
      };
      const onSwipeCancel = () => {
        sw = null;
        indexState.drag = 0;
      };
      deck.addEventListener("touchstart", onSwipeStart, { passive: true });
      deck.addEventListener("touchmove", onSwipeMove, { passive: true });
      deck.addEventListener("touchend", onSwipeEnd, { passive: true });
      deck.addEventListener("touchcancel", onSwipeCancel, { passive: true });
      // Mouse: drag the card sideways (a plain click still opens the mission file). A press that
      // moved more than a few px is a drag, not a click: the card's onClick reads data-drag-at.
      const opener = el.querySelector(".mindex-stage-open");
      let drag = null;
      const onDown = (e) => {
        if (e.pointerType !== "mouse" || e.button !== 0) return;
        drag = { x: e.clientX, y: e.clientY };
      };
      const onUp = (e) => {
        if (!drag) return;
        const dx = e.clientX - drag.x;
        const dy = e.clientY - drag.y;
        drag = null;
        if (Math.hypot(dx, dy) > MI.dragSlop && opener) opener.dataset.dragAt = String(performance.now());
        if (sideways(dx, dy)) requestAnimationFrame(() => stepTo(dx < 0 ? 1 : -1));
      };
      opener?.addEventListener("pointerdown", onDown);
      window.addEventListener("pointerup", onUp, true);

      /* Row text states (missionIndex.text): past / active / next / later. State-based tweens
         (transform + opacity only), so a row never rests half-way. The active name reveals
         char by char (SplitText chars); its squad tag and counter fade in beside it.
         Reduced motion never gets here as a deck (static list): no char reveal. */
      const T = MI.text;
      const charSplits = reduced ? [] : names.map((n) => SplitText.create(n, { type: "words,chars" }));
      const charsOf = (k) => charSplits[k]?.chars ?? [];
      const metaBits = rows.map((r) => [r.querySelector(".index-num"), r.querySelector(".index-tag"), r.querySelector(".index-facts")]);
      const look = { past: T.past, next: T.next, later: T.later, active: { y: 0, scale: 1, opacity: 1 } };
      const rowState = rows.map(() => null);
      // Rows whose letters have been animated (the only ones that need clearing later). A row seen
      // for the first time has its letters at rest already: no tween for them (on /programs that was
      // ~300 letter tweens started in the page transition, measured 2026-12-14).
      const touched = new Set();
      let styled = false;
      const stateFor = (k, act) => (k === act ? "active" : k < act ? "past" : k === act + 1 ? "next" : "later");
      /** Extra spacing as x offsets (transform only): grows along each line of the name. */
      const spreadX = (chars) => {
        let line = 0;
        let top = null;
        return chars.map((c) => {
          // The screen position, not offsetTop: SplitText's words are position: relative, so a char's
          // offsetTop is 0 on every line and the second line kept the first line's spacing (indent).
          const y = Math.round(c.getBoundingClientRect().top);
          if (top === null || Math.abs(y - top) > 4) {
            top = y;
            line = 0;
          } else line += 1;
          return line * T.spread;
        });
      };
      const applyStates = (act, instant) => {
        styled = true;
        for (let k = 0; k < N; k++) {
          const st = stateFor(k, act);
          if (st === rowState[k]) continue;
          const was = rowState[k];
          rowState[k] = st;
          const dur = instant ? 0 : T.move;
          gsap.to(rows[k], { ...look[st], duration: dur, ease: ease.out, overwrite: "auto" });
          const chars = charsOf(k);
          if (st === "active" && chars.length) touched.add(k);
          if (st === "active") {
            gsap.fromTo(metaBits[k], { opacity: 0, x: T.meta.x }, { opacity: 1, x: 0, duration: instant ? 0 : T.meta.duration, ease: ease.out, overwrite: true });
            if (chars.length) {
              const xs = spreadX(chars);
              if (instant) gsap.set(chars, { opacity: 1, yPercent: 0, x: (i) => xs[i], overwrite: true });
              else
                gsap.fromTo(chars, { ...T.chars.from }, {
                  opacity: 1,
                  yPercent: 0,
                  x: (i) => xs[i],
                  duration: T.chars.duration,
                  stagger: T.chars.stagger,
                  ease: ease.out,
                  overwrite: true,
                });
            }
          } else if (was === null) {
            // First sight: the counter starts hidden; the letters are at rest already.
            gsap.set(metaBits[k], { opacity: 0, x: 0, overwrite: true });
          } else if (was === "active") {
            gsap.to(metaBits[k], { opacity: 0, x: 0, duration: dur * 0.6, ease: ease.out, overwrite: true });
            if (chars.length) gsap.to(chars, { opacity: 1, yPercent: 0, x: 0, duration: dur, ease: ease.out, overwrite: true });
          }
        }
      };
      const clearStates = () => {
        if (!styled) return;
        styled = false;
        rowState.fill(null);
        const all = [...rows, ...metaBits.flat(), ...[...touched].flatMap((k) => charsOf(k))];
        touched.clear();
        gsap.killTweensOf(all);
        gsap.set(all, { clearProps: "transform,opacity" });
      };

      /* The list fades out (missionIndex.listFade) as the page reaches the finale start; the
         scene may not enter the finale until it has (lib/journey.js finaleGate). */
      let listOut = false;
      let listFadeTw = null;
      const setListOut = (out, instant) => {
        if (out === listOut) return;
        listOut = out;
        listFadeTw?.kill();
        listFadeTw = gsap.to(win, { opacity: out ? 0 : 1, duration: instant ? 0 : MI.listFade, ease: ease.out });
      };

      let shown = 0; // the stop the deck shows (changes at most once per MI.minStep); the shape shows row min(shown, N - 1)
      let allOpen = true; // past the All-missions stop: false while it holds the page (arrived from above)
      let lastStep = 0;
      let lastY = -1;
      let lastMove = 0;
      let snapUntil = 0;
      let lastTy = NaN;
      let wasOn = false;
      const snapEase = gsap.parseEase(ease.out);
      const stateOf = rows.map(() => false);

      // The lanyard card (poster rows): shown with the active poster row while the index is on.
      let lanEl = null;
      let lanId = null;
      let lanEar = null; // the card's listener the last request went to
      // It counts from the moment its slot exists (the card itself is built in idle time and shows
      // the last request once ready), so a poster never forms from dots first; only a failed build
      // (no WebGL) hands the poster back to the dots.
      const setLan = (id) => {
        if (!lanEl?.isConnected) {
          // A new card element (it mounts once the world is live): it has heard nothing yet.
          lanEl = el.querySelector(".mindex-lanyard");
          lanId = null;
        }
        indexState.lanyard = !!lanEl && lanEl.dataset.failed !== "true";
        // Not listening yet (its effect runs after the first paint): ask again on a later tick. A new
        // listener (the card was rebuilt: a remount, dev double effects) has heard nothing: send again.
        const ear = lanEl?.dataset.listening;
        if (!indexState.lanyard || !ear) return;
        if (ear !== lanEar) {
          lanEar = ear;
          lanId = undefined;
        }
        if (id === lanId) return;
        lanId = id;
        const prog = id ? programsShown.find((p) => p.id === id) : null;
        lanEl.dispatchEvent(new CustomEvent(LANYARD_EVENT, { detail: { url: prog?.poster ?? null, shown: !!id } }));
      };

      // The decay card (poster rows): MissionIndex writes the poster to show into its data-url.
      let decEl = null;
      const setDec = (id) => {
        if (!decEl?.isConnected) decEl = el.querySelector(".mindex-decay");
        indexState.decay = !!decEl && decEl.dataset.failed !== "true";
        if (!indexState.decay) return;
        // Cards mode: every mission (its poster, or its drawn card: lib/cardImage.js). A card not drawn
        // yet keeps the last one up until it is ready (asked for here, picked up on a later tick).
        let url = "";
        if (id) {
          url = MI.cards ? cardImageNow(id) : programsShown.find((p) => p.id === id)?.poster || "";
          if (MI.cards && !url) {
            cardImageUrl(id);
            return;
          }
        }
        if (decEl.dataset.url !== url) decEl.dataset.url = url;
      };

      const off = () => {
        setLan(null);
        setDec(null);
        indexState.on = false;
        indexState.near = false;
        indexLeash.on = false;
        finaleGate.hold = false;
        wasOn = false;
      };

      const tick = (time) => {
        // The cards overlay covers the page: freeze everything as it is (the shape stays formed,
        // hidden by the canvas while the overlay is open), so closing it shows no empty frame.
        if (overlayUi.open) return;
        // The menu has the page tilted away: its rects are not real, so hold everything as it is.
        // Same while a page transition carries this page off (lib/pageTransition.js).
        if (menuUi.frozen || routeState.leaving || routeHeld()) return;
        // The detail takes the dots over; while it closes, the list follows the page again (under
        // the fading surface), so it is already on the program shown when the surface is gone.
        if (detailUi.open && !detailUi.closing) return off();
        if (!isLive() || !M.ok) {
          off();
          clearStates();
          if (listOut || win.style.opacity) {
            listOut = false;
            listFadeTw?.kill();
            win.style.opacity = "";
          }
          if (!Number.isNaN(lastTy)) {
            list.style.transform = "";
            lastTy = NaN;
          }
          el.dataset.ready = "true";
          if (!home) indexState.offsetY = 0;
          headR.snap(true);
          listR.snap(true);
          return;
        }
        const vh = window.innerHeight;
        const y = window.scrollY;
        const box = el.getBoundingClientRect();
        const deckTop = deck.getBoundingClientRect().top;
        // The hero -> index transition (lib/heroExit.js) plays: the list shows while it plays, its rows
        // (and the header, if on screen) rise out of their masks on the transition's own progress.
        const heroOn = exitState.enabled && exitState.state !== "index";
        const black = transitionDone() || (heroOn && exitState.state !== "hero");
        if (el.dataset.ready !== String(black)) el.dataset.ready = String(black);
        const ready = programsRevealed() && !heroOn;
        const onScreen = box.bottom > 0 && box.top < vh;
        indexState.near = box.top < vh * 2.5 && box.bottom > -vh;

        if (heroOn) {
          headR.drive(exitState.rowsP);
          listR.drive(exitState.rowsP);
        } else {
          headR.set(ready && box.top + (el.querySelector(".mindex-head")?.offsetTop ?? 0) < vh * MI.headAt);
          listR.set(ready && deckTop < vh * 0.85);
        }

        // Where the scroll is in rows (float), and the list's position: continuous, transform only.
        const raw = clamp((y - M.trackTop) / M.rowPx, 0, S - 1);
        const i = Math.max(0, Math.min(S - 2, Math.floor(raw)));
        // The small break (MI.dwell): the list rests on each row for part of the way, then glides on.
        const dwell = coarse.matches ? MI.touch.dwell : MI.dwell;
        const u = clamp((raw - i - dwell / 2) / (1 - dwell), 0, 1);
        const t = i + u * u * (3 - 2 * u);
        const c = S > 1 ? M.centres[i] + (M.centres[i + 1] - M.centres[i]) * (t - i) : M.centres[0];
        const ty = Math.round((M.focus - c) * 10) / 10;
        indexState.pos = Math.min(t, N - 1); // MissionGallery glides after this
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
          if (cards[k]) {
            if (on) cards[k].setAttribute("data-active", "");
            else cards[k].removeAttribute("data-active");
          }
        }
        applyStates(shown, !styled || !ready);

        // Exit into the finale: out once the page is at the finale start (or the scene is
        // already in the finale); back in once both are before it again.
        if (home) {
          const exitY = Number(el.dataset.exitY) || Infinity;
          // The list stays while "Last year at ASTRA" slides over it (components/Memories, the
          // handover) and goes once that section covers the screen.
          const outY = exitY + vh * MI.handoverVh;
          setListOut(y >= outY - 1 || partAt(toVh(scrollState.smooth)) === "finale", !ready);
          finaleGate.hold = Number(gsap.getProperty(win, "opacity")) > 0.001;
        }

        setIndexActive(IDS[Math.min(shown, N - 1)]);
        // The deck is stuck at the top: 0. Coming in from below the shape follows the stage box; once
        // the deck lets go after the last row, the shape STAYS where it is (it never scrolls away with
        // the list), so the finale takes its dots over on screen: no empty frame between the two.
        // /programs has no finale: there the shape simply rides the deck (it is stuck from the top anyway).
        indexState.offsetY = home ? Math.max(0, deckTop) : deckTop;
        const active = ready && onScreen && (!home || partAt(toVh(scrollState.smooth)) === "programs");
        indexState.on = active;
        const shownId = IDS[Math.min(shown, N - 1)];
        setLan(active && programsShown.find((p) => p.id === shownId)?.poster ? shownId : null);
        setDec(active ? shownId : null);

        // Leash: the page stays within leashRows of the shown stop (both ways) while the deck is in play.
        const end = S - 1;
        const inDeck = y > M.trackTop - vh && y < rowY(end) + vh * 0.5;
        indexLeash.on = MI.leash && active && inDeck;
        indexLeash.min = shown > 0 ? rowY(shown - MI.leashRows) : -Infinity;
        let max = shown < end ? rowY(shown + MI.leashRows) : Infinity;
        if (allLink && !coarse.matches && MI.allRest > 0) {
          // Wheel / trackpad only. On touch screens the stop does not hold (2026-12-08): the hold
          // waited for the finger to lift and rest, so a second swipe was swallowed whole on phones;
          // a touch flick now goes on with the finger (its momentum is the phone's own).
          // The All-missions stop: arriving from above, the page is held with the button on the focus
          // line until the scroll has come to rest there (MI.allRest without input, no finger down);
          // the next scroll goes on into the finale. A jump (menu, reload) lands past it as it is.
          if (!wasOn || jumped) allOpen = y > rowY(end) + 2;
          else if (y < rowY(end - 1) + M.rowPx * 0.5) allOpen = false;
          else if (!allOpen && !touching && Math.abs(y - rowY(end)) < 3 && time - Math.max(lastMove, lastInput) >= MI.allRest) allOpen = true;
          if (!allOpen) max = Math.min(max, rowY(end));
        }
        indexLeash.max = max;
        wasOn = active;

        // Snap-assist: still for a moment, between two rows -> ease to the nearest row centre.
        if (Math.abs(y - lastY) > 0.5) lastMove = time;
        lastY = y;
        const lenis = getLenis();
        const goal = rowY(target);
        if (
          active && lenis && !lenis.isStopped && !lenis.isLocked && !touching &&
          time - lastMove > (coarse.matches ? MI.touch.snapIdle : MI.snapIdle) && time > snapUntil &&
          y > M.trackTop - 2 && y < rowY(S - 1) + 2 && Math.abs(y - goal) > 1.5
        ) {
          const snapFor = coarse.matches ? MI.touch.snap : MI.snap;
          snapUntil = time + snapFor + 0.1;
          lenis.scrollTo(goal, { duration: snapFor, easing: snapEase });
        }
      };
      gsap.ticker.add(tick);
      return () => {
        gsap.ticker.remove(tick);
        ro.disconnect();
        window.removeEventListener(SETTLED_EVENT, measure);
        mo.disconnect();
        window.removeEventListener("touchstart", onTouchStart);
        window.removeEventListener("touchend", onTouchEnd);
        window.removeEventListener("touchcancel", onTouchEnd);
        window.removeEventListener("touchmove", onInput);
        window.removeEventListener("wheel", onInput);
        list.removeEventListener("focusin", onFocus);
        deck.removeEventListener("touchstart", onSwipeStart);
        deck.removeEventListener("touchend", onSwipeEnd);
        deck.removeEventListener("touchmove", onSwipeMove);
        deck.removeEventListener("touchcancel", onSwipeCancel);
        indexState.drag = 0;
        opener?.removeEventListener("pointerdown", onDown);
        window.removeEventListener("pointerup", onUp, true);
        clearStates();
        charSplits.forEach((x) => x.revert());
        listFadeTw?.kill();
        split?.revert();
        // Leaving for the other page: the shape stays up (the dots flow on into the new page's
        // first shape); the new page's index takes indexState over when it mounts.
        if (!routeState.leaving) off();
        else indexLeash.on = false;
        indexState.scrollFor = null;
      };
    },
    { scope: root }
  );

  return (
    <section
      id="programs"
      ref={root}
      className={`${home ? "mindex" : "mindex mindex--all"}${galleryOn ? " mindex--gallery" : ""}`}
      aria-labelledby="mindex-title"
      style={{ "--mi-dim": MI.dim, "--mi-travel": `${(S - 1) * MI.rowVh}svh`, "--mi-travel-touch": `${(S - 1) * MI.touch.rowVh}svh`, "--mi-tail": `${MI.tailSvh}svh` }}
    >
      {home && (
      <header className="mindex-head">
        <p className="mindex-label">
          <span className="programs-dot" aria-hidden="true" />
          {ICOPY.label}
        </p>
        <h2 id="mindex-title" className="mindex-title" tabIndex={-1}>
          {COPY.headline(TOTAL).map((line) => (
            <span key={line} className="programs-line">
              {line}
            </span>
          ))}
        </h2>
        <p className="mindex-sub">{ICOPY.subline}</p>
      </header>
      )}

      <div className="mindex-track">
        <div className="mindex-deck">
          {bar}
          {/* The live shape forms here (canvas behind the page). A poster program: the dots form its
              poster, then print it: the hanging lanyard card (live 3D), else the sharp image
              (ProgramField reveals either with the sweep). */}
          <div className="mindex-stage" aria-hidden="true">
            {/* Cards mode (lib/motion.js missionIndex.cards): one card per mission, the active row's
                shows (data-active, set by the tick). A poster program shows its poster; the rest use
                the poster-style card built from their own facts (unknown values read TBA). */}
            {MI.cards &&
              list.map((p) => (
                <div key={p.id} className="mindex-card" data-id={p.id} style={{ "--squad": catVar(p.squad) }}>
                  {p.poster ? (
                    <span className="pposter pposter--image">
                      {/* eslint-disable-next-line @next/next/no-img-element -- a fixed 3:4 poster, served as WebP already */}
                      <img className="card-poster" src={p.poster} alt="" draggable={false} decoding="async" width={810} height={1080} />
                      {motifOf(p) === MOTIF_WEB && <MotifWeb />}
                    </span>
                  ) : (
                    <ProgramPoster p={p} />
                  )}
                </div>
              ))}
            {/* Touch screens: a quiet hint that the list swipes sideways too. */}
            {MI.cards && <p className="mindex-swipe-hint">{DCOPY.swipeHint}</p>}
            {/* The gallery: every card on an arc, turned by the page scroll; a card click opens it. */}
            {galleryOn && (
              <MissionGallery
                ids={IDS}
                onPick={(k) => root.current?.querySelectorAll(".index-row")[k]?.click()}
                onStep={(dir) => stepRef.current?.(dir)}
                onFail={() => setGalleryFailed(true)}
              />
            )}
            {/* The card itself opens the active mission's file (the row's own button does the work). */}
            {MI.cards && !galleryOn && (
              <button
                type="button"
                className="mindex-stage-open"
                tabIndex={-1}
                aria-hidden="true"
                onClick={(e) => {
                  // Just dragged sideways (to step missions): that press is not a click.
                  const at = Number(e.currentTarget.dataset.dragAt || 0);
                  if (performance.now() - at < MI.dragClickMs) return;
                  root.current?.querySelector(".index-row[data-active]")?.click();
                }}
              />
            )}
            {lanyard && <PosterLanyard className="mindex-lanyard" urls={list.filter((p) => p.poster).map((p) => p.poster)} />}
            {decay && <DecayPoster className="mindex-decay" />}
            {!MI.cards && list.filter((p) => p.poster).map((p) => (
              // eslint-disable-next-line @next/next/no-img-element -- a fixed-size poster, served as WebP already
              <img key={p.id} className="mindex-poster" data-id={p.id} src={p.poster} alt="" draggable={false} decoding="async" width={810} height={1080} />
            ))}
          </div>
          <div className="mindex-window">
            <ol className="mindex-list" aria-label={listLabel}>
              {list.map((p) => (
                <li key={p.id}>
                  <button
                    type="button"
                    className="index-row"
                    data-id={p.id}
                    aria-label={`${p.name}, ${p.squad}, mission ${numberOf(p.id)} of ${TOTAL}. ${factsLine(p)}. ${COPY.open}`}
                    style={{ "--squad": catVar(p.squad) }}
                    // A card press always goes to the registration panel for that program (the
                    // mission file screen was removed 2026-12-11). A closed program shows its
                    // "registration closed" note there.
                    onClick={(e) => openRegisterPage(p.id, e.currentTarget)}
                  >
                    <span className="index-meta" aria-hidden="true">
                      <span className="index-num">
                        {pad(numberOf(p.id))} / {pad(TOTAL)}
                      </span>
                      <span className="index-tag">
                        <span className="index-tag-dot" />
                        {p.squad}
                      </span>
                    </span>
                    {/* The name's outline draws on once when the row first enters, then fills (StrokeText). */}
                    <StrokeText className="index-name" aria-hidden="true" text={listName(p)} drawKey={`row:${p.id}`} gate={nameRisen}>
                      <span className="index-name-in">{listName(p)}</span>
                    </StrokeText>
                    <span className="index-facts" aria-hidden="true">
                      {factsLine(p)}
                    </span>
                    {staticWorld && <ShapeArt programId={p.id} className="index-art" />}
                  </button>
                </li>
              ))}
              {/* Inside the list: it rides the list's transform, right under the last row. */}
              {allHref && (
                <li className="mindex-all-item">
                  <Link href={allHref} className="mindex-all" onClick={onAllClick}>
                    <span>{ICOPY.all(TOTAL)}</span>
                    <span aria-hidden="true">→</span>
                  </Link>
                </li>
              )}
            </ol>
          </div>
        </div>
        {/* Where the last row's bottom rests once the deck lets go (placed by measure()): the finale start. */}
        {home && <div className="mindex-mark" aria-hidden="true" />}
      </div>
      {/* Empty scroll after the last row before the finale (live only). */}
      {home && <div className="mindex-tail" aria-hidden="true" />}
      {/* 100svh in px (the layout's screen height, stable while the mobile address bar moves). */}
      <div className="mindex-svh" aria-hidden="true" />
    </section>
  );
}
