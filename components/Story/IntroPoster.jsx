"use client";

/**
 * The intro's first paint and its safety net (plan V2, phase A).
 *
 * Poster: the dark page with the emblem, in the server HTML, so there is never a blank
 * screen while three.js loads. Its CSS animation (lib/introCss.js) copies the canvas
 * timeline's emblem reveal; the canvas picks the timeline up at the poster's own time
 * (lib/intro.js posterTime) and this poster fades out once the canvas has drawn.
 * No canvas (reduced motion, no WebGL, low tier): the emblem shows still for
 * emblemIntro.staticHold seconds, then the poster fades and the static hero is underneath.
 *
 * Controller (gsap.ticker, no re-renders):
 *  - locks scrolling (lib/scrollLock.js) from the first frame until the logo arrival under
 *    the hero has landed (Transmission: "done" or "skipped"), plan V2 phase B. It always lifts:
 *    emblemIntro.lockTimeout seconds after the dots have formed, an absolute cap, the tab
 *    coming back from hidden, a width or orientation change (these finish the opening at once);
 *  - then shows the scroll cue (introStatus.lock -> components/Story/ScrollCue.jsx);
 *  - (the "Enter ASTRA" hold is off since 2026-12-17: lib/intro.js gate starts "open", so the intro
 *    runs straight into the hero; the atGate() checks below are then never true);
 *  - a menu jump / a programmatic trip end the intro (settled hero);
 *  - stall guards: the canvas never starts (emblemIntro.pendingLimit) or the intro time
 *    stops moving while the tab is visible (emblemIntro.stallSeconds) -> settled hero.
 */
import { useEffect, useRef } from "react";
import { preload } from "react-dom";
import gsap from "gsap";
import { emblemIntro as E, prefersReducedMotion } from "@/lib/motion";
import {
  introStatus,
  introActive,
  introFormed,
  timelineFor,
  readVariant,
  skipEmblemIntro,
  emblemMeta,
  installIntroDebug,
  atGate,
} from "@/lib/intro";
import { lockScroll, unlockScroll } from "@/lib/scrollLock";
import { tripActive } from "@/lib/scrollStore";
import { SKIP_EVENT, endIntro } from "@/lib/siteUi";
import { storyStatus } from "@/lib/storyStatus";
import { SCROLL_KEY } from "@/lib/introCss";
import { startWarmup } from "@/lib/warmup";

const LOCK = "intro";

export default function IntroPoster() {
  const root = useRef(null);
  // Start the points download with the HTML (the canvas needs them ~1s in).
  preload(emblemMeta.points.src, { as: "fetch", crossOrigin: "anonymous" });

  useEffect(() => {
    const el = root.current;
    const html = document.documentElement;
    el.dataset.managed = ""; // JavaScript runs: cancel the CSS bail-out (lib/introCss.js)
    if (new URLSearchParams(window.location.search).get("debug") === "1") installIntroDebug();

    introStatus.variant = readVariant();
    let locked = false; // this load holds the intro scroll lock (plan V2 phase B)
    const playing = introStatus.variant === "full" || introStatus.variant === "short";
    if (!playing) introStatus.state = "done";
    else if (prefersReducedMotion()) {
      introStatus.variant = "static"; // CSS shows the emblem briefly; no canvas, no lock
      introStatus.state = "done";
    } else if (window.scrollY > 40) {
      introStatus.state = "skipped"; // the browser restored a position down the page
    } else {
      lockScroll(LOCK);
      locked = true;
    }
    // The pre-paint lock (lib/introCss.js introScript) held until now: lib/scrollLock.js has it from
    // here, or nothing does (reduced motion, restored position, no intro).
    window.__astraEarlyUnlock?.();

    const mounted = performance.now();
    let formedAt = 0;
    const arrived = () =>
      storyStatus.transmission === "done" || storyStatus.transmission === "skipped" || html.dataset.world === "static";
    const release = (why) => {
      if (!locked) return;
      locked = false;
      unlockScroll(LOCK);
      // at: page time (ms since navigation) the scroll came back; why: what lifted it.
      introStatus.lock = { at: Math.round(performance.now()), why };
    };
    // A safety net fired: finish the opening at once (settled hero, HUD mark), then unlock.
    // Never while it waits for "Enter ASTRA": the visitor is in control there (EnterGate).
    const finish = (why) => {
      if (!locked || atGate()) return;
      if (introActive() || !arrived()) endIntro();
      release(why);
    };
    let gone = !playing;
    let lastT = -1;
    let lastMove = mounted;
    let hiddenSince = 0;
    let fadeTimer = 0;
    let holdTimer = 0;

    // Fade (opacity only), then take it out of the picture entirely.
    const hide = () => {
      if (gone) return;
      gone = true;
      el.dataset.gone = "";
      fadeTimer = window.setTimeout(() => (el.style.visibility = "hidden"), E.posterFade * 1000 + 60);
    };
    // No canvas: the still emblem holds briefly, then fades to the static hero.
    const holdThenHide = () => {
      if (!holdTimer) holdTimer = window.setTimeout(hide, E.staticHold * 1000);
    };
    if (introStatus.variant === "static") holdThenHide();

    const tick = () => {
      const now = performance.now();
      if (introActive()) {
        // The page went static after all (low tier, WebGL failed): CSS plays the static poster.
        if (html.dataset.world === "static") {
          introStatus.variant = "static";
          introStatus.state = "done";
          holdThenHide();
        }
        // A menu jump or trip moves the page: the intro ends (settled hero behind it).
        else if (tripActive()) skipEmblemIntro();
        else if (introStatus.state === "pending" && (now - mounted) / 1000 > E.pendingLimit) skipEmblemIntro();
        else if (introStatus.state === "running" && !introStatus.paused && !document.hidden) {
          if (atGate()) lastMove = now; // holding for Enter on purpose: not a stall
          else if (introStatus.t !== lastT) {
            lastT = introStatus.t;
            lastMove = now;
          } else if ((now - lastMove) / 1000 > E.stallSeconds) skipEmblemIntro();
        }
      }
      if (introStatus.state === "running" && introStatus.drawn) {
        hide();
        // The intro is the loading screen: its canvas is up (its own files are in), so the rest of
        // the site starts downloading behind it (lib/warmup.js; runs once).
        startWarmup();
      }
      if (!introActive() && introStatus.variant !== "static") hide();
      if (locked) {
        if (!introActive() && arrived()) release("arrival");
        else if (!(introActive() && introStatus.gate === "closed")) {
          // (While the intro waits for "Enter ASTRA" nothing times out: the safety cap counts from the press.)
          const from = introStatus.gate === "open" ? introStatus.gateOpenedAt : mounted;
          if (!formedAt && introFormed()) formedAt = now;
          if (formedAt && (now - formedAt) / 1000 > E.lockTimeout) finish("timeout");
          else if ((now - from) / 1000 > E.pendingLimit + timelineFor(introStatus.variant).duration + E.lockTimeout)
            finish("cap");
        }
      }
    };
    gsap.ticker.add(tick);

    // Hidden tab: the intro clock pauses (HeroParticles), so the stall timer must too.
    const onVisibility = () => {
      if (document.hidden) hiddenSince = performance.now();
      else if (hiddenSince) {
        lastMove += performance.now() - hiddenSince;
        finish("visibility"); // back from another tab: never come back to a locked page
      }
    };
    document.addEventListener("visibilitychange", onVisibility);
    // A width change or a rotation (not the phone's address bar, which only changes the height).
    let lastWidth = window.innerWidth;
    const onResize = () => {
      if (Math.abs(window.innerWidth - lastWidth) < 2) return;
      lastWidth = window.innerWidth;
      finish("resize");
    };
    const onOrientation = () => finish("orientation");
    window.addEventListener("resize", onResize);
    screen.orientation?.addEventListener?.("change", onOrientation);
    window.addEventListener("orientationchange", onOrientation);
    const onSkip = () => skipEmblemIntro();
    window.addEventListener(SKIP_EVENT, onSkip);
    // Remember the position, so a reload down the page skips the intro (lib/introCss.js introScript).
    const onPageHide = () => {
      try {
        sessionStorage.setItem(SCROLL_KEY, String(Math.round(window.scrollY)));
      } catch {
        /* storage blocked: a reload may show the poster briefly, nothing breaks */
      }
    };
    window.addEventListener("pagehide", onPageHide);

    return () => {
      gsap.ticker.remove(tick);
      clearTimeout(fadeTimer);
      clearTimeout(holdTimer);
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener(SKIP_EVENT, onSkip);
      window.removeEventListener("pagehide", onPageHide);
      window.removeEventListener("resize", onResize);
      screen.orientation?.removeEventListener?.("change", onOrientation);
      window.removeEventListener("orientationchange", onOrientation);
      unlockScroll(LOCK);
    };
  }, []);

  return (
    <div ref={root} className="intro-poster" aria-hidden="true">
      {/* Plain img: it must paint with the HTML (no loader) and expose its CSS animation. */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        className="intro-poster-emblem"
        src={emblemMeta.texture.src}
        width={emblemMeta.texture.width}
        height={emblemMeta.texture.height}
        alt=""
        fetchPriority="high"
        decoding="async"
      />
    </div>
  );
}
