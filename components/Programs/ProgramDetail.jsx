"use client";

/**
 * PROGRAM DETAIL: a small cinematic moment, time-based (GSAP timelines with the
 * shared eases and lib/motion.js `detail` timings), never left half-played,
 * interruptible at any point.
 *
 * OPEN (about 1.1s, lib/motion.js `detail`), never a blank frame:
 *   0 - 0.3     the tapped card's SURFACE scales from the card to fill the screen
 *               (it becomes the background), its PRINT flies to the art area, the
 *               other cards fade out, all at once
 *   0.3 - 0.8   the dots take over exactly on the print's dots (same frame), burst a
 *               little and converge into the shape with the squad's signature
 *   0.35 - 1.1  the name reveals line by line, the badge, the TBA rows and the
 *               disabled Register button come in alongside the dots
 * PREV / NEXT (arrows, swipe, keys): a short turbulence melting into the next
 *   shape while the old name slides out and the new one slides in. Rapid presses
 *   overwrite each other (the dots continue from where they are).
 * CLOSE (X, Escape, browser Back), about 0.35s, the open in reverse: the other
 *   cards fade back from the first frame, the surface shrinks back into the card's
 *   slot (the rail shows around it all along), the dots fall back onto the card's
 *   printed dots, and for the last 0.1s surface and dots cross-fade into the real
 *   card underneath. No copy of the title or print, so nothing doubles or ghosts.
 *   Closing before the dots have taken over plays the open back in reverse.
 *
 * LAYERS (bottom to top): the page < the under-layer (z 64: the card surface and
 * its flying print) < the canvas when lifted (z 66, transparent: only the dots)
 * < the detail text and controls (z 70).
 *
 * While open: Lenis locked (no page scroll), the page behind aria-hidden, Tab
 * stays inside. Hash routing: #programs/photography opens it (also on reload),
 * #programs scrolls to the mission index; Back closes. It opens from a card in the
 * cards overlay (#programs/rails) or from a mission index row (the dots leave the
 * index shape and form the detail's).
 * No canvas (low tier) or reduced motion: the static halftone shape; reduced
 * motion gets simple fades only.
 */
import { useCallback, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import gsap from "gsap";
import { SplitText } from "gsap/SplitText";
import { programs } from "@/data/programs";
import { detailCopy as COPY } from "@/data/story";
import { ease, duration, detail as DET, missionIndex as MI, prefersReducedMotion } from "@/lib/motion";
import { cardImageUrl, warmCardImages } from "@/lib/cardImage";
import ProgramPoster from "./ProgramPoster";
import MotifWeb from "./MotifWeb";
import MotifFigure from "./MotifFigure";
import { motifOf, MOTIF_WEB } from "@/lib/programMotif";
import { getLenis, startTrip } from "@/lib/scrollStore";
import {
  DETAIL_EVENT,
  detailUi,
  detailState,
  showDetailShape,
  collapseDetailShape,
  hideDetailShape,
  returnDetailShape,
  warmDetailShape,
} from "@/lib/detail";
import { dotsOnScreen, contentSquare } from "@/lib/halftone";
import { numberOf, squadIdsOf } from "@/lib/programOrder";
import { toProgress, programsScrollY, HERO_END } from "@/lib/journey";
import { overlayUi, indexState, CARDS_HASH } from "@/lib/missionIndex";
import ShapeArt from "./ShapeArt";
import PosterLanyard, { LANYARD_EVENT } from "./PosterLanyard";
import { slugOf, shown as showing } from "@/lib/route";
import { programTitle } from "@/lib/programMeta";
import { useLivePrograms } from "@/lib/livePrograms";
import { openRegisterPage } from "@/lib/registerRoute";
import { catVar } from "@/lib/category";
import { prizeRows } from "@/lib/prizes";
import { accentWipe } from "@/lib/accentWipe";

if (typeof window !== "undefined") gsap.registerPlugin(SplitText);

const SW = DET.swap;
const DETAIL_WIPE_Z = 72; // just above the mission file (.detail, 70) and the lifted canvas (66)
const ALL = programs.map((p) => p.id);
const TOTAL = programs.length;
const POSTER_URLS = programs.filter((p) => p.poster).map((p) => p.poster); // warmed by the hanging card
const noSubscribe = () => () => {};
const pad = (n) => String(n).padStart(2, "0");
/** Rules as a list: one item per line, without its own "1." (the list numbers them). One line: null. */
const splitRules = (text) => {
  const lines = String(text ?? "")
    .split(/\n+/)
    .map((l) => l.replace(/^\s*\d+[.)]\s*/, "").trim())
    .filter(Boolean);
  return lines.length > 1 ? lines : null;
};
const liveCanvas = () => document.documentElement.dataset.world === "live" && !prefersReducedMotion();
const canvasEl = () => document.querySelector('[data-world="canvas"]');
/** The mission file's hanging card element (mounted while open, live world only). */
const lanyardIn = (root) => root?.querySelector(".detail-lanyard") ?? null;
/** `prog` shows the hanging card (not the dots' shape): cards mode (lib/motion.js missionIndex.cards:
 *  every mission, its poster or its drawn card picture, lib/cardImage.js), else a poster program;
 *  and the card exists and built. */
const cardShows = (root, prog) => {
  const el = lanyardIn(root);
  return !!prog && (MI.cards || !!prog.poster) && !!el && el.dataset.failed !== "true";
};
let lanyardWant = null; // the program last asked for (a slower picture never overrides a newer ask)
/** Show `prog`'s card picture on the hanging card (null: hide it). Resent until the card is listening. */
const sendLanyard = (root, prog, tries = 0) => {
  const el = lanyardIn(root);
  if (!el) return;
  if (!el.dataset.listening) {
    if (tries < 30) requestAnimationFrame(() => sendLanyard(root, prog, tries + 1));
    return;
  }
  lanyardWant = prog?.id ?? null;
  const send = (url) => el.dispatchEvent(new CustomEvent(LANYARD_EVENT, { detail: { url, shown: !!url } }));
  if (!prog) return send(null);
  if (!MI.cards) return send(prog.poster ?? null);
  cardImageUrl(prog.id).then((url) => {
    if (lanyardWant === prog.id && el.isConnected) send(url);
  });
};
/** What a program opens from / returns to: its card in the cards overlay (when open), else its mission index row. */
const cardFor = (id) =>
  showing(overlayUi.open ? `.cards-overlay .mtile[data-id="${id}"]` : `.index-row[data-id="${id}"]`);
const hashId = () => {
  const m = window.location.hash.match(/^#programs\/([\w-]+)$/);
  return m && ALL.includes(m[1]) ? m[1] : null;
};
/** Path mode (/programs): the program in the URL, /programs/<slug> (or null). */
const pathId = (base) => {
  const id = slugOf(window.location.pathname);
  return base && id && ALL.includes(id) ? id : null;
};
const onScreen = (el) => {
  const r = el?.getBoundingClientRect();
  return !!r && r.width > 0 && r.bottom > 0 && r.right > 0 && r.top < window.innerHeight && r.left < window.innerWidth;
};
/** Bring a card to the centre of its rail at once (so it is where the detail grows from / returns to). */
function centreCard(card) {
  const rail = card?.closest(".rail");
  const cell = card?.closest(".rail-cell");
  if (rail && cell) rail.scrollLeft = cell.offsetLeft + cell.offsetWidth / 2 - rail.clientWidth / 2;
}
/** The other cards of `card`'s rail (they fade out while a card is open, and back in). */
function others(card) {
  const cell = card?.closest(".rail-cell");
  return cell ? [...cell.parentElement.children].filter((c) => c !== cell) : [];
}
/** Every card of `card`'s rail (after prev / next the card closed on may itself have been faded). */
function railCells(card) {
  const cell = card?.closest(".rail-cell");
  return cell ? [...cell.parentElement.children] : [];
}
/**
 * Place an element exactly over a screen box (layout box; transforms cleared). The box
 * is written straight to style: gsap.set would first read the computed left / width
 * etc., and such a read right after a write forces a layout of the whole page.
 */
function place(node, r) {
  const st = node.style;
  st.left = `${r.left}px`;
  st.top = `${r.top}px`;
  st.width = `${r.width}px`;
  st.height = `${r.height}px`;
  st.opacity = "1";
  gsap.set(node, { x: 0, y: 0, scaleX: 1, scaleY: 1 });
}
/** Fill the whole screen with CSS sizes (not px): it stays full screen through a resize / rotation. */
function cover(node) {
  const st = node.style;
  st.left = "0";
  st.top = "0";
  st.width = "100%";
  st.height = "100%";
  st.opacity = "1";
  gsap.set(node, { x: 0, y: 0, scaleX: 1, scaleY: 1 });
}
/** The transform that makes a box placed at `r` (origin top left) cover the whole screen. */
const fullScreenFrom = (r) => ({ x: -r.left, y: -r.top, scaleX: window.innerWidth / r.width, scaleY: window.innerHeight / r.height });
/** The transform that moves a square box placed at `a` onto the square box `b` (uniform). */
const squareOnto = (a, b) => ({ x: b.left - a.left, y: b.top - a.top, scaleX: b.width / a.width, scaleY: b.width / a.width });
/** Opened from (and closing back to) a mission index row: the list <-> detail swap. */
const isRow = (el) => !!el?.classList?.contains("index-row");
const phoneLayout = () => window.matchMedia(SW.phone).matches;
/** Where the swap's text comes from / goes back to: the left on desktop, above on phones. */
const textAway = () => (phoneLayout() ? { x: 0, y: -SW.shiftY * window.innerHeight } : { x: -SW.shiftX * window.innerWidth, y: 0 });
/** ...and where the static (no canvas) shape comes from: the list's stage, right / below. */
const artAway = () => (phoneLayout() ? { x: 0, y: SW.shiftY * window.innerHeight } : { x: SW.shiftX * window.innerWidth, y: 0 });

/** Call `fn` once the canvas has drawn detail change `version` (or after a short timeout). */
function whenShown(version, fn) {
  const t0 = performance.now();
  const tick = () => {
    if (detailState.shown >= version || performance.now() - t0 > 300) {
      gsap.ticker.remove(tick);
      fn();
    }
  };
  gsap.ticker.add(tick);
  return () => gsap.ticker.remove(tick);
}

/** True when the programs section fills the screen (so the rails stay exactly where they are). */
function sectionOnScreen() {
  if (overlayUi.open) return true; // the cards overlay is the "section" now
  const r = showing("#programs")?.getBoundingClientRect();
  return !!r && r.top <= 1 && r.bottom >= window.innerHeight - 1;
}

/** Scroll (instantly) to the programs section (or to a card's row): hash links and reloads. */
function jumpToPrograms(card, pathMode = false) {
  if (overlayUi.open) return; // the cards overlay scrolls on its own
  if (pathMode) {
    // /programs: the row's place in the list (its deck is stuck from the top of the page).
    const y = (card?.dataset.id && indexState.scrollFor?.(card.dataset.id)) ?? 0;
    const lenis = getLenis();
    if (lenis) lenis.scrollTo(y, { immediate: true, force: true });
    else window.scrollTo(0, y);
    return;
  }
  const section = showing("#programs");
  if (!section) return;
  const live = document.documentElement.dataset.world === "live";
  let y = live ? programsScrollY() : section.getBoundingClientRect().top + window.scrollY;
  if (card?.classList.contains("index-row")) {
    // The program's row on the index's focus line (so the index shows its shape when the detail closes).
    const at = live ? indexState.scrollFor?.(card.dataset.id) : null;
    const r = card.getBoundingClientRect();
    y = at ?? Math.max(y, r.top + window.scrollY + r.height / 2 - window.innerHeight / 2);
  }
  const lenis = getLenis();
  if (lenis) lenis.scrollTo(y, { immediate: true, force: true });
  else window.scrollTo(0, y);
  startTrip(toProgress(HERO_END), 0.01, (t) => t); // the scene is at the hold on the next frame
}

/**
 * basePath: null on home (hash routing, #programs/<id>); "/programs" on the programs page (path
 * routing: /programs/<id>, the filter's ?cat= kept; a direct load of /programs/<id> opens it).
 * title: the page's own document title (restored when the detail closes in path mode).
 */
export default function ProgramDetail({ basePath = null, title = null }) {
  const [view, setView] = useState({ id: null, list: ALL });
  const pathMode = !!basePath;
  /** The URL for a program (or for the page itself when id is null). */
  const urlFor = useCallback(
    (id) => (pathMode ? `${basePath}${id ? `/${id}` : ""}${window.location.search}` : id ? `#programs/${id}` : overlayUi.open ? CARDS_HASH : "#programs"),
    [pathMode, basePath]
  );
  const idInUrl = useCallback(() => (pathMode ? pathId(basePath) : hashId()), [pathMode, basePath]);
  // <body> once on the client (null while server-rendering): the portal target below.
  const onClient = useSyncExternalStore(noSubscribe, () => true, () => false);
  const host = onClient ? document.body : null;
  const panel = useRef(null);
  const returnTo = useRef(null);
  const pushed = useRef(false); // we added a history entry (so Close goes Back)
  const phase = useRef(null); // null | "opening" | "open" | "closing"
  const openTl = useRef(null);
  const liftAt = useRef(0); // time in openTl where the canvas takes over
  const stopWait = useRef(null);
  const split = useRef(null);
  const swipe = useRef(null);
  const linkTimer = useRef(0); // a pending open from a #programs/<id> link
  const under = useRef(null); // the under-layer: the card surface and its flying print
  const tapped = useRef(null); // the card's boxes, measured at the tap (before React changes anything)
  const artRect = useRef(null); // the detail's art area, measured once per open
  const swapped = useRef(false); // this open is the list <-> detail swap (it closes the same way)
  const unlift = useRef(null); // a pending "canvas back under the surface" (after the dots fade out)

  /*
   * THE LANYARD in the mission file (lib/motion.js detail.lanyard.place = "detail"): a poster
   * program's card drops in on its strap in the art area and swings there (drag, tap to flip);
   * the dots do not form the poster. Programs without a poster keep their dot shape. Only where
   * the live 3D world runs and motion is allowed; if the card cannot be built, the dots return.
   */
  const [lanyardOk, setLanyardOk] = useState(false);
  useEffect(() => {
    const html = document.documentElement;
    const check = () => setLanyardOk(DET.lanyard.place === "detail" && html.dataset.world === "live" && !prefersReducedMotion());
    check();
    const mo = new MutationObserver(check);
    mo.observe(html, { attributes: true, attributeFilter: ["data-world"] });
    return () => mo.disconnect();
  }, []);

  // Cards mode: every mission's card picture is drawn in idle time, ready before a file opens.
  useEffect(() => {
    if (MI.cards && lanyardOk) warmCardImages(ALL);
  }, [lanyardOk]);

  const program = programs.find((p) => p.id === view.id);
  // Path mode: the tab title follows the open program (the server sets it on a direct load too).
  useEffect(() => {
    if (!pathMode || !title) return;
    document.title = program ? programTitle(program) : title;
  }, [pathMode, title, program]);
  // Live fee / open state from Supabase (stays "TBA" until confirmed; static list if offline).
  const { programs: livePrograms } = useLivePrograms();
  // While closed the panel keeps a program rendered (hidden): the last one shown, or the
  // first, rendered once the page is idle. Opening then only updates text, instead of
  // mounting the whole panel in the tap's frame.
  const [shell, setShell] = useState(null);
  useEffect(() => {
    const idle = window.requestIdleCallback ?? ((fn) => setTimeout(fn, 1500));
    const cancel = window.cancelIdleCallback ?? clearTimeout;
    const h = idle(() => setShell(ALL[0]), { timeout: 5000 });
    return () => cancel(h);
  }, []);
  const shown = program ?? programs.find((p) => p.id === (view.last ?? shell));
  const index = view.id ? view.list.indexOf(view.id) : -1;
  /** The detail's phase, mirrored on the panel as data-phase (CSS hooks, tests). */
  const setPhase = useCallback((v) => {
    phase.current = v;
    detailUi.open = !!v;
    detailUi.closing = v === "closing";
    if (panel.current) panel.current.dataset.phase = v ?? "";
  }, []);

  /* ---------------------------------------------------------- lock page */
  /*
   * While open: Lenis is LOCKED (it cancels every wheel and touch scroll, so the page
   * cannot move), the page behind is hidden from assistive tech (aria-hidden) and Tab
   * is trapped inside. Deliberately no `inert` and no overflow change on <html>: both
   * force a full restyle and relayout of the long page (a 100-200ms stall on a phone).
   */
  const lock = useCallback((on) => {
    const main = showing("main");
    const menuButton = document.querySelector(".site-nav"); // the top bar (was the menu button)
    const cards = document.querySelector(".cards-overlay");
    for (const el of [main, menuButton, cards]) {
      if (!el) continue;
      if (on) el.setAttribute("aria-hidden", "true");
      else if (el !== main || !overlayUi.open) el.removeAttribute("aria-hidden"); // the overlay keeps the page hidden
    }
    const lenis = getLenis();
    if (lenis) lenis.isLocked = on;
    else document.documentElement.style.overflow = on || overlayUi.open ? "hidden" : ""; // reduced motion: no Lenis, native scroll
  }, []);

  const lift = (on) => {
    const c = canvasEl();
    if (c) c.style.zIndex = on ? "66" : ""; // the canvas above the page and the surface, under the detail
    detailUi.lifted = on; // the canvas draws no backdrop while lifted (transparent)
  };
  const parts = (el) => ({
    surface: under.current.querySelector(".detail-surface"),
    print: under.current.querySelector(".detail-print"),
    inner: el.querySelector(".detail-inner"),
    art: el.querySelector(".detail-art"),
  });

  /* ------------------------------------------------------------ open */
  const openNow = useCallback((id, list, from) => {
    returnTo.current = from ?? cardFor(id);
    // Measure the card now, while the page layout is clean (reads after React's commit
    // and our own writes would force a layout of the whole page).
    const card = returnTo.current;
    const cardArt = card?.querySelector(".card-art");
    tapped.current =
      onScreen(card) && onScreen(cardArt)
        ? { card: card.getBoundingClientRect(), art: contentSquare(cardArt.getBoundingClientRect()) }
        : null;
    setView({ id, list: list?.length ? list : squadIdsOf(id), first: true });
  }, []);

  // After React shows the program: the first open (the full sequence) or a switch (the text part).
  useLayoutEffect(() => {
    const el = panel.current;
    if (!view.id || !el) return;
    const prog = programs.find((p) => p.id === view.id);
    const reduced = prefersReducedMotion();
    const { surface, print, inner, art } = parts(el);

    const splitName = () => {
      split.current?.revert();
      split.current = SplitText.create(el.querySelector(".detail-name"), { type: "lines", mask: "lines" });
      return split.current.lines;
    };

    if (!view.first) {
      splitName();
      // Prev / next: the new text cross-slides in from the side it travels from (the old text is
      // sliding out the other way as a ghost). Interrupted presses start from wherever it is.
      const info = el.querySelector(".detail-info");
      const dx = (view.dir ?? 1) * SW.stepShift * window.innerWidth;
      if (reduced) gsap.fromTo(info, { opacity: 0 }, { opacity: 1, duration: SW.step, ease: ease.out });
      else gsap.fromTo(info, { x: dx, opacity: 0 }, { x: 0, opacity: 1, duration: SW.step, ease: ease.out });
      return;
    }

    // First open. The card was measured at the tap. Show the panel (it is contained, so
    // laying it out never touches the page), split the name into its real lines and
    // measure the art area: one small layout. Every other write comes after.
    const live = liveCanvas();
    const card = returnTo.current;
    const cardArt = card?.querySelector(".card-art");
    const fromCard = !reduced && !!tapped.current;
    const swap = !reduced && !fromCard && isRow(card);
    swapped.current = swap;
    const cardBox = fromCard ? tapped.current.card : null;
    const artBox = fromCard ? tapped.current.art : null;
    el.hidden = false;
    under.current.hidden = false;
    const lines = splitName();
    artRect.current = art.getBoundingClientRect();
    const target = contentSquare(artRect.current); // where the print lands (the detail's art area)
    setPhase("opening");
    lock(true);
    under.current.style.setProperty("--squad", catVar(prog.squad));
    const printDots = fromCard ? dotsOnScreen(prog, target) : null; // the dots start on the landed print

    // Text parts start hidden; they come in alongside the dots.
    const texts = [
      el.querySelector(".detail-rule"),
      el.querySelector(".detail-sub"),
      ...el.querySelectorAll(".detail-facts > div"),
      el.querySelector(".detail-register"),
      el.querySelector(".detail-nav"),
      el.querySelector(".detail-hint"),
      el.querySelector(".detail-top"),
    ].filter(Boolean);
    gsap.set(inner, { opacity: 1 });
    gsap.set(texts, { opacity: 0 });
    gsap.set(lines, reduced ? { opacity: 0 } : { yPercent: 110 });

    const tl = gsap.timeline({
      onComplete: () => {
        if (!el.contains(document.activeElement)) el.querySelector(".detail-close")?.focus({ preventScroll: true });
      },
    });
    openTl.current = tl;
    // The site's page-change signature: the accent wipe sweeps across as the file opens, and slides
    // off onto the file already forming under it (lib/accentWipe.js; reduced motion: nothing).
    accentWipe({ z: DETAIL_WIPE_Z, dir: "right" });
    if (swap) {
      // THE SWAP (desktop): the shape flies from the list's stage (right) into the art area (left)
      // while the text slides in from the left; phones: the shape rises, the text drops in. The
      // dark surface fades in under it all. Focus moves into the panel at once.
      el.querySelector(".detail-close")?.focus({ preventScroll: true });
      cover(surface);
      gsap.set(print, { opacity: 0 });
      tl.fromTo(surface, { opacity: 0 }, { opacity: 1, duration: SW.surface, ease: ease.out }, 0);
      const block = [el.querySelector(".detail-info"), el.querySelector(".detail-nav"), el.querySelector(".detail-hint")].filter(Boolean);
      const away = textAway();
      gsap.set(block, { ...away, opacity: 0 });
      tl.to(block, { x: 0, y: 0, duration: SW.text, ease: ease.inOut }, SW.textDelay);
      tl.to(block, { opacity: 1, duration: SW.text * 0.6, ease: ease.out }, SW.textDelay);
      if (!live) tl.fromTo(art, { ...artAway(), opacity: 0 }, { x: 0, y: 0, opacity: 1, duration: SW.open, ease: ease.inOut }, 0);
      liftAt.current = 0;
    } else if (fromCard) {
      // 0 - 0.3, all at once: the card's surface grows from the card to fill the screen (it
      // fades in over the card's own type), its print flies to the art area, the others fade.
      place(surface, cardBox);
      gsap.set(surface, { opacity: 0 });
      print.src = cardArt.currentSrc || cardArt.src || "";
      place(print, artBox);
      tl.to(surface, { opacity: 1, duration: DET.expand * 0.4, ease: "none" }, 0);
      tl.to(surface, { ...fullScreenFrom(cardBox), duration: DET.expand, ease: ease.inOut }, 0);
      tl.to(print, { ...squareOnto(artBox, target), duration: DET.expand, ease: ease.inOut }, 0);
      tl.to(others(card), { opacity: 0, duration: DET.expand, ease: ease.out }, 0);
      if (live) tl.call(() => warmDetailShape(prog.id, artRect.current), null, DET.expand * 0.4); // a quiet frame
      liftAt.current = DET.expand;
    } else {
      // No card on screen (a link) or reduced motion: the surface simply fades in, full screen.
      cover(surface);
      gsap.set(print, { opacity: 0 });
      tl.fromTo(surface, { opacity: 0 }, { opacity: 1, duration: duration.fast, ease: ease.out }, 0);
      liftAt.current = duration.fast;
    }

    // The canvas takes over: the dots start on the printed dots, burst and converge.
    tl.call(
      () => {
        setPhase("open");
        if (!live) {
          gsap.set(print, { opacity: 0 }); // the static shape (same place) shows instead
          return;
        }
        if (cardShows(el, prog)) {
          // The card drops in on its strap; the flown print fades as it comes. The canvas stays
          // under the surface, so the list's dots poster simply goes behind it (no second poster).
          sendLanyard(el, prog);
          gsap.to(print, { opacity: 0, duration: duration.fast, ease: ease.out });
          return;
        }
        lift(true);
        showDetailShape({
          programId: prog.id,
          squad: prog.squad,
          rect: artRect.current, // measured at the open (nothing moved since)
          phase: fromCard ? "open" : "cloud",
          from: printDots,
        });
        const v = detailState.version;
        stopWait.current = whenShown(v, () => gsap.set(print, { opacity: 0 })); // the dots are on the print now
      },
      null,
      liftAt.current
    );

    // Text: name lines, then the badge, the rows, Register, the rest.
    const at = swap ? SW.textDelay + 0.12 : fromCard ? DET.textAt : liftAt.current + 0.05;
    if (swap) {
      // Inside the sliding block: the name rises line by line, the rest fades in after it.
      gsap.set(texts.filter((t) => !t.matches(".detail-nav, .detail-hint")), { opacity: 0 });
      tl.to(lines, { yPercent: 0, duration: 0.5, ease: ease.expo, stagger: 0.05 }, at);
      tl.to(
        texts.filter((t) => !t.matches(".detail-nav, .detail-hint")),
        { opacity: 1, duration: 0.3, ease: ease.out, stagger: DET.textStagger * 0.5 },
        at + 0.15
      );
    } else if (reduced) {
      tl.to(lines, { opacity: 1, duration: duration.base, ease: ease.out }, at);
      tl.to(texts, { opacity: 1, duration: duration.base, ease: ease.out }, at);
    } else {
      tl.to(lines, { yPercent: 0, duration: 0.3, ease: ease.expo, stagger: 0.05 }, at);
      tl.to(texts, { opacity: 1, duration: 0.25, ease: ease.out, stagger: DET.textStagger * 0.5 }, at + DET.textStagger * 1.5);
    }
  }, [view, lock, setPhase]);

  /* ----------------------------------------------------------- close */
  const finish = useCallback(
    (card) => {
      const el = panel.current;
      // The page went away while the close played (the panel unmounted): nothing left to reset.
      if (!el || !under.current) return;
      const { surface, print, inner } = parts(el);
      stopWait.current?.();
      el.hidden = true;
      under.current.hidden = true;
      // Inline styles are cleared directly: GSAP's clearProps reads the computed transform
      // first, which forces a layout of the whole page (a ~100ms frame on a slow phone).
      for (const node of [surface, print, inner]) node.removeAttribute("style");
      for (const node of el.querySelectorAll(".detail-info, .detail-nav, .detail-hint, .detail-top, .detail-art")) node.removeAttribute("style");
      swapped.current = false;
      unlift.current?.kill();
      unlift.current = null;
      print.removeAttribute("src");
      for (const cell of railCells(card)) cell.style.opacity = "";
      lift(false);
      lock(false);
      split.current?.revert();
      split.current = null;
      el.querySelectorAll(".detail-ghost").forEach((g) => g.remove());
      setPhase(null);
      openTl.current = null;
      setView((v) => ({ ...v, id: null, last: v.id ?? v.last }));
      card?.focus({ preventScroll: true });
    },
    [lock, setPhase]
  );

  const closeNow = useCallback(() => {
    const el = panel.current;
    if (!el || !phase.current || phase.current === "closing") return;
    const was = phase.current;
    clearTimeout(linkTimer.current);
    setPhase("closing");
    stopWait.current?.();
    const { surface, print, inner } = parts(el);
    const card = returnTo.current;
    const prog = programs.find((p) => p.id === card?.dataset.id) ?? program;
    const tl0 = openTl.current;

    // Still growing (the dots have not taken over): play the open back, faster.
    if (was === "opening" && tl0 && tl0.time() < liftAt.current) {
      gsap.to(inner, { opacity: 0, duration: duration.fast * 0.5 });
      tl0.eventCallback("onReverseComplete", () => finish(card));
      tl0.eventCallback("onComplete", null);
      tl0.timeScale(2).reverse();
      return;
    }
    tl0?.kill();
    openTl.current = null;
    gsap.killTweensOf(el.querySelectorAll(".detail-name *, .detail-inner > *"));
    gsap.killTweensOf([surface, print]);
    stopWait.current?.();
    gsap.set(print, { opacity: 0 });

    if (swapped.current && !prefersReducedMotion()) {
      // THE SWAP, reversed: the text slides back to the left (up on phones), the dots fly back
      // onto the list's shape on the right, the surface fades: the list is there again, as it was.
      // After prev / next the list moves (under the surface) to the program now shown.
      const id = view.id ?? card?.dataset.id;
      const row = cardFor(id) ?? card;
      returnTo.current = row;
      el.querySelectorAll(".detail-ghost").forEach((g) => g.remove());
      const block = [el.querySelector(".detail-info"), el.querySelector(".detail-nav"), el.querySelector(".detail-hint")].filter(Boolean);
      const tl = gsap.timeline({ onComplete: () => finish(row) });
      // A frame later: closing by Back restores the old scroll position right after popstate.
      if (row && indexState.id !== id) tl.call(() => jumpToPrograms(row, pathMode), null, 0.05);
      tl.to(block, { ...textAway(), duration: SW.close, ease: ease.inOut }, 0);
      tl.to(block, { opacity: 0, duration: SW.close * 0.6, ease: ease.out }, 0);
      tl.to(el.querySelector(".detail-top"), { opacity: 0, duration: SW.close * 0.4, ease: ease.out }, 0);
      tl.to(surface, { opacity: 0, duration: SW.close, ease: ease.inOut }, 0);
      if (liveCanvas() && detailState.open) {
        returnDetailShape();
        tl.call(() => hideDetailShape({ toIndex: true }), null, SW.close);
      } else {
        const art = el.querySelector(".detail-art");
        tl.to(art, { ...artAway(), opacity: 0, duration: SW.close, ease: ease.inOut }, 0);
      }
      return;
    }

    centreCard(card);
    const cardArt = card?.querySelector(".card-art");
    const toCard = !prefersReducedMotion() && onScreen(card) && onScreen(cardArt);
    const rest = others(card);
    const own = card?.closest(".rail-cell");
    if (own) own.style.opacity = ""; // the card closed on is in its slot, under the surface
    const tl = gsap.timeline({ onComplete: () => finish(card) });
    tl.to(inner, { opacity: 0, duration: 0.12, ease: ease.out }, 0);
    if (rest.length) tl.to(rest, { opacity: 1, duration: DET.collapse, ease: ease.out }, 0); // the rail is back from frame one

    if (toCard) {
      // The surface (full screen) shrinks back into this card's slot; it hands over to the
      // real card in the last part. (After prev / next it is another card: re-placed first.)
      const cardBox = card.getBoundingClientRect();
      place(surface, cardBox);
      gsap.set(surface, fullScreenFrom(cardBox));
      tl.to(surface, { x: 0, y: 0, scaleX: 1, scaleY: 1, duration: DET.collapse, ease: ease.inOut }, 0);
      tl.to(surface, { opacity: 0, duration: DET.handover, ease: "none" }, DET.collapse - DET.handover);
      if (liveCanvas() && detailState.open) {
        // The dots fall back onto the card's own printed dots, then fade into the real print.
        collapseDetailShape(dotsOnScreen(prog, contentSquare(cardArt.getBoundingClientRect())));
        tl.call(() => hideDetailShape({ fade: true }), null, DET.collapse - DET.handover);
      }
    } else {
      // Nothing to land on (reduced motion, card off screen): everything fades.
      if (detailState.open) hideDetailShape({ fade: true });
      tl.to(surface, { opacity: 0, duration: duration.base * 0.6, ease: ease.out }, 0);
    }
  }, [finish, program, setPhase, view.id, pathMode]);

  /** Close from the UI: go Back if we added the history entry (popstate closes it), else close here. */
  const requestClose = useCallback(() => {
    if (!phase.current || phase.current === "closing") return;
    if (pushed.current) {
      pushed.current = false;
      history.back();
    } else {
      history.replaceState(null, "", urlFor(null));
      closeNow();
    }
  }, [closeNow, urlFor]);

  /* ------------------------------------------------------ next / previous */
  const step = useCallback(
    (dir) => {
      const el = panel.current;
      if (phase.current !== "open" || !view.id || view.list.length < 2) return;
      const list = view.list;
      const next = list[(list.indexOf(view.id) + dir + list.length) % list.length];
      const prog = programs.find((p) => p.id === next);

      // The current text slides out the way we travel (a ghost copy, from wherever it is now);
      // earlier ghosts go at once, so rapid presses always show the latest target.
      el.querySelectorAll(".detail-ghost").forEach((g) => g.remove());
      const old = el.querySelector(".detail-info");
      if (old) {
        gsap.killTweensOf(old);
        gsap.killTweensOf(old.querySelectorAll("*"));
        const ghost = old.cloneNode(true);
        ghost.classList.add("detail-ghost");
        ghost.setAttribute("aria-hidden", "true");
        ghost.inert = true;
        ghost.querySelectorAll("[id]").forEach((n) => n.removeAttribute("id"));
        const st = ghost.style;
        st.position = "absolute";
        st.left = `${old.offsetLeft}px`;
        st.top = `${old.offsetTop}px`;
        st.width = `${old.offsetWidth}px`;
        st.height = `${old.offsetHeight}px`; // phones: the panel's height, so the ghost never grows past it
        st.margin = "0";
        old.parentElement.appendChild(ghost);
        const reduced = prefersReducedMotion();
        gsap.to(ghost, {
          ...(reduced ? {} : { x: -dir * SW.stepShift * window.innerWidth }),
          opacity: 0,
          duration: SW.step * 0.8,
          ease: ease.inOut,
          onComplete: () => ghost.remove(),
        });
      }
      // The shape: turbulence, then the next shape (from wherever the dots are now).
      if (liveCanvas()) {
        if (cardShows(el, prog)) {
          // To a poster: the dots (a shape program) fade, the card drops in with the new poster.
          // Once faded, the canvas goes back under the surface (unless a shape came back meanwhile).
          if (detailState.open) {
            hideDetailShape({ fade: true });
            unlift.current?.kill();
            unlift.current = gsap.delayedCall(duration.base, () => {
              if (!detailState.open) lift(false);
            });
          }
          sendLanyard(el, prog);
        } else {
          // To a shape: the card goes; the dots melt into the next shape (or form it from a cloud).
          sendLanyard(el, null);
          unlift.current?.kill();
          const rect = el.querySelector(".detail-art").getBoundingClientRect();
          if (detailState.open) showDetailShape({ programId: next, squad: prog.squad, rect, phase: "switch" });
          else {
            lift(true);
            showDetailShape({ programId: next, squad: prog.squad, rect, phase: "cloud" });
          }
        }
      }
      returnTo.current = cardFor(next);
      history.replaceState(null, "", urlFor(next));
      setView({ id: next, list, first: false, dir });
    },
    [view, urlFor]
  );

  // Once the page is quiet, the canvas prepares the previous and next missions' shapes, so a
  // prev / next press never samples a shape in its own frame. Same box as the open (artRect).
  useEffect(() => {
    const list = view.list;
    if (!view.id || !list || list.length < 2) return;
    const idle = window.requestIdleCallback ?? ((fn) => setTimeout(fn, 400));
    const cancel = window.cancelIdleCallback ?? clearTimeout;
    const h = idle(
      () => {
        if (!liveCanvas() || !detailState.open) return;
        const i = list.indexOf(view.id);
        for (const d of [1, -1]) warmDetailShape(list[(i + d + list.length) % list.length], artRect.current);
      },
      { timeout: 1500 }
    );
    return () => cancel(h);
  }, [view.id, view.list]);

  /* ------------------------------------------------ events and routing */
  // A link opens a program after a short delay (the scroll lands first). Any newer
  // open or close cancels that pending open, so it can never reopen a closed detail.
  const cancelLink = () => clearTimeout(linkTimer.current);
  const openFromLink = useCallback(
    (id) => {
      const card = cardFor(id);
      centreCard(card);
      jumpToPrograms(card, pathMode);
      cancelLink();
      linkTimer.current = setTimeout(() => !phase.current && openNow(id, squadIdsOf(id), card), 450);
    },
    [openNow, pathMode]
  );

  useEffect(() => {
    // A card asks to open.
    const onOpen = (e) => {
      const { programId, list, returnTo: from } = e.detail;
      if (phase.current) return;
      cancelLink();
      history.pushState(null, "", urlFor(programId));
      pushed.current = true;
      openNow(programId, list, from);
    };
    // Browser Back / Forward, or a #programs link followed while on the page.
    const onPop = () => {
      const id = idInUrl();
      cancelLink();
      if (id && !phase.current) {
        pushed.current = false;
        if (!sectionOnScreen()) openFromLink(id);
        else openNow(id, squadIdsOf(id), cardFor(id));
      } else if (!id && phase.current) {
        pushed.current = false;
        closeNow();
      } else if (!pathMode && window.location.hash === "#programs" && !sectionOnScreen()) {
        jumpToPrograms();
      }
    };
    window.addEventListener(DETAIL_EVENT, onOpen);
    window.addEventListener("popstate", onPop);
    return () => {
      window.removeEventListener(DETAIL_EVENT, onOpen);
      window.removeEventListener("popstate", onPop);
    };
  }, [openNow, closeNow, openFromLink, idInUrl, urlFor, pathMode]);

  // Reload / shared link (#programs or #programs/<id>): once, when the page has laid out.
  useEffect(() => {
    if (pathMode ? !pathId(basePath) : !window.location.hash.startsWith("#programs") || window.location.hash === CARDS_HASH) return;
    const timer = setTimeout(() => {
      const id = idInUrl();
      if (id) openFromLink(id);
      else jumpToPrograms();
    }, 600);
    return () => {
      clearTimeout(timer);
      cancelLink();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- on mount only (openFromLink is stable)
  }, []);

  // Keyboard: Escape closes, arrows move, Tab stays inside.
  useEffect(() => {
    if (!view.id) return;
    const onKey = (e) => {
      if (e.key === "Escape") {
        e.preventDefault();
        requestClose();
      } else if (e.key === "ArrowRight") step(1);
      else if (e.key === "ArrowLeft") step(-1);
      else if (e.key === "Tab") {
        const f = [...panel.current.querySelectorAll("button:not([disabled])")];
        if (!f.length) return;
        const first = f[0];
        const last = f[f.length - 1];
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        } else if (!panel.current.contains(document.activeElement)) {
          e.preventDefault();
          first.focus();
        }
      }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [view.id, requestClose, step]);

  // Swipe: a mostly horizontal drag of DET.swipe px moves to the next / previous program.
  // A drag that grabbed the hanging card moves the card only (PosterLanyard marks it).
  // Fingers use touch events: a pointer gesture the browser starts panning (a slightly diagonal
  // swipe over the scrolling rules) is cancelled with no pointerup, so phones lost those swipes.
  const swipeEnd = (x, y) => {
    const s = swipe.current;
    swipe.current = null;
    if (!s) return;
    const dx = x - s.x;
    const dy = y - s.y;
    if (Math.abs(dx) > DET.swipe && Math.abs(dx) > Math.abs(dy) * 1.5) step(dx < 0 ? 1 : -1);
  };
  const onPointerDown = (e) => {
    if (e.pointerType === "touch") {
      swipe.grab = !!e.nativeEvent.astraLanyardGrab; // pointerdown comes before touchstart
      return;
    }
    swipe.current = e.nativeEvent.astraLanyardGrab ? null : { x: e.clientX, y: e.clientY };
  };
  const onPointerUp = (e) => {
    if (e.pointerType !== "touch") swipeEnd(e.clientX, e.clientY);
  };
  const onTouchStart = (e) => {
    const t = e.touches[0];
    swipe.current = e.touches.length === 1 && !swipe.grab ? { x: t.clientX, y: t.clientY } : null;
    swipe.grab = false;
  };
  const onTouchEnd = (e) => {
    const t = e.changedTouches[0];
    if (t) swipeEnd(t.clientX, t.clientY);
  };

  const n = shown ? numberOf(shown.id) : 0;
  // Rendered straight into <body> (a portal): the page wrapper is its own layer
  // (z-index 10), and the detail must sit above the lifted canvas (66).
  if (!host) return null;
  return createPortal(
    <>
      {/* Under the lifted canvas: the card's surface (it grows into the background) and its
          print (it flies to the art area, where the dots take over). */}
      <div ref={under} className="detail-under" hidden aria-hidden="true">
        <div className="detail-surface" />
        {/* eslint-disable-next-line @next/next/no-img-element -- the card's generated print, reused */}
        <img className="detail-print" alt="" draggable={false} />
      </div>
    <div
      ref={panel}
      className="detail"
      role="dialog"
      aria-modal="true"
      aria-labelledby="detail-name"
      hidden
      onPointerDown={onPointerDown}
      onPointerUp={onPointerUp}
      onTouchStart={onTouchStart}
      onTouchEnd={onTouchEnd}
      style={shown ? { "--squad": catVar(shown.squad) } : undefined}
    >
      {shown && (
        <div className="detail-inner">
          <div className="detail-top">
            {/* Touch screens: a Back button where iPhone users expect it (iOS has no Back gesture
                in a home-screen app, and the edge swipe is easy to miss). Same as Close. */}
            <button type="button" className="back-btn" onClick={requestClose}>
              <span className="back-btn-arrow" aria-hidden="true">←</span>
              {COPY.back}
            </button>
            <p className="detail-label">
              {COPY.label} {pad(n)} / {pad(TOTAL)}
            </p>
            <button type="button" className="detail-close" aria-label={COPY.close} onClick={requestClose}>
              <span aria-hidden="true" />
              <span aria-hidden="true" />
            </button>
          </div>
          {/* The shape forms from dots here (canvas); the static halftone shape without a canvas. */}
          <div className="detail-art" aria-hidden="true" data-poster={shown.poster || MI.cards ? "" : undefined}>
            {MI.cards && !shown.poster ? (
              // Cards mode: the mission's own card (shown as it is where the hanging card cannot run).
              <span key={shown.id} className="detail-poster detail-card" data-id={shown.id}>
                <ProgramPoster p={shown} />
              </span>
            ) : shown.poster ? (
              // The sharp poster: the dots form it, then print it (ProgramField reveals it with the
              // print sweep, clip-path); without the live canvas it simply shows.
              // eslint-disable-next-line @next/next/no-img-element -- a fixed-size poster, served as WebP already
              <>
                <img key={shown.id} className="detail-poster" data-id={shown.id} src={shown.poster} alt="" draggable={false} decoding="async" width={810} height={1080} />
                {motifOf(shown) === MOTIF_WEB && <MotifWeb />}
                {motifOf(shown) === MOTIF_WEB && <MotifFigure />}
              </>
            ) : (
              <ShapeArt programId={shown.id} className="detail-static-art" />
            )}
            {/* The hanging card (poster programs): mounted only while the file is open, so its GPU
                context is given back on close (phones allow only a few at once). */}
            {lanyardOk && view.id && <PosterLanyard className="detail-lanyard" urls={POSTER_URLS} />}
          </div>
          <div className="detail-info">
            {/* The dossier's head (phones: the mission file reads as a case file). */}
            <p className="detail-dossier" key={`dossier-${shown.id}`} aria-hidden="true">
              <span className="detail-dossier-case">
                {COPY.caseFile} {pad(numberOf(shown.id))} · {shown.squad}
              </span>
            </p>
            <h2 id="detail-name" className="detail-name" key={shown.id}>
              {shown.name}
            </h2>
            <span className="detail-rule" aria-hidden="true" />
            {(shown.subtitle || shown.hostedBy) && (
              <p className="detail-sub">
                {shown.subtitle && <span>{shown.subtitle}</span>}
                {shown.hostedBy && <span>{COPY.hostedBy(shown.hostedBy)}</span>}
              </p>
            )}
            {/* data-lenis-prevent: on phones this list scrolls inside the panel (Lenis leaves the wheel to it). */}
            <dl className="detail-facts" data-lenis-prevent="" key={`facts-${shown.id}`}>
              {COPY.fields.map((f, i) => {
                const live = livePrograms.find((p) => p.id === shown.id) ?? shown;
                if (f.key === "prizes") {
                  const rows = prizeRows(live);
                  return (
                    <div key={f.key} data-key={f.key} style={{ "--i": i }}>
                      <dt>{f.label}</dt>
                      <dd>
                        {rows.length ? (
                          <ul className="detail-prizes">
                            {rows.map((r) => (
                              <li key={r.place}>
                                <span className="detail-prize-place">{r.place}</span> {r.amount}
                              </li>
                            ))}
                          </ul>
                        ) : (
                          COPY.prizesSoon
                        )}
                      </dd>
                    </div>
                  );
                }
                // Rules written one per line ("1. ...", "2. ...") read as a numbered briefing list.
                const ruleLines = f.key === "rules" ? splitRules(live.rules) : null;
                return (
                  <div key={f.key} data-key={f.key} style={{ "--i": i }}>
                    <dt>{f.label}</dt>
                    {/* Long rules scroll inside their own box (data-lenis-prevent: the wheel scrolls it). */}
                    <dd data-lenis-prevent={f.key === "rules" ? "" : undefined}>
                      {ruleLines ? (
                        <ol className="detail-rules">
                          {ruleLines.map((line, n) => (
                            <li key={n}>{line}</li>
                          ))}
                        </ol>
                      ) : (
                        live[f.key]
                      )}
                    </dd>
                  </div>
                );
              })}
            </dl>
            {/* Cards mode: Continue always goes on to the registration page (it says itself when a
                program's registration has not opened yet). */}
            {MI.cards || livePrograms.find((p) => p.id === shown.id)?.open ? (
              <button type="button" className="detail-register" data-live="true" onClick={(e) => openRegisterPage(shown.id, e.currentTarget)}>
                <span className="detail-register-k">{COPY.register}</span>
                <span className="detail-register-go" aria-hidden="true">
                  <span className="detail-register-arrow">→</span>
                </span>
              </button>
            ) : (
              <button type="button" className="detail-register" disabled aria-disabled="true">
                <span className="detail-register-k">{COPY.register}</span>
                <span className="detail-register-soon">
                  <span className="detail-register-dot" aria-hidden="true" />
                  {COPY.registerSoon}
                </span>
              </button>
            )}
          </div>
          {view.list.length > 1 && (
            <div className="detail-nav">
              <p className="detail-count" aria-live="polite">
                {index + 1} / {view.list.length}
              </p>
            </div>
          )}
          <p className="detail-hint">{COPY.swipeHint}</p>
        </div>
      )}
    </div>
    </>,
    host
  );
}
