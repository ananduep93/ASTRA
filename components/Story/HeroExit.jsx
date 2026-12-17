"use client";

/**
 * HERO -> INDEX (plan V2 phase C), the DOM side. Mounts the gate (lib/heroExit.js), advances its
 * ONE progress value on the shared gsap.ticker (first in the frame, so the DOM and the canvas
 * draw the same p), and writes the hero sheet's pose: #top (the hero section, a fixed sheet over
 * the index) and the transmission line tilt and drop away about the bottom-left corner like the
 * menu's page sheet, a hairline frame shows the page's edge, and it all fades.
 * Transform + opacity only; will-change only while it plays. Renders nothing.
 */
import { useEffect } from "react";
import gsap from "gsap";
import { exitState, startGate, stepExit, seekExit, playOut, playIn, snapHero, snapIndex, followScroll } from "@/lib/heroExit";
import { scrollState } from "@/lib/scrollStore";
import { prefersReducedMotion, missionIndex as MI } from "@/lib/motion";
import { programs } from "@/data/programs";

// The first mission has a poster: it shows as the hanging card only (components/Programs/
// PosterLanyard.jsx), so the hero's dots do not fly into a dot poster; they ride the sheet away.
// Cards mode (missionIndex.cards): there is no dot shape to fly into either.
const FIRST_IS_POSTER = MI.cards || !!programs.find((p) => p.id === exitState.firstId)?.poster;

// 2026-12-17: the hero scrolls away with the page (no transition). ?transition=gate: the old gate.
const GATE = () => new URLSearchParams(window.location.search).get("transition") === "gate";

const modeNow = () => {
  if (!GATE()) return { mode: "scroll", live: document.documentElement.dataset.world === "live" };
  if (prefersReducedMotion()) return "fade";
  const q = new URLSearchParams(window.location.search).get("transition");
  const live = document.documentElement.dataset.world === "live";
  return { mode: q === "tilt" || !live || FIRST_IS_POSTER ? "tilt" : "flow", live };
};

export default function HeroExit() {
  useEffect(() => {
    const first = modeNow();
    const stop = startGate(typeof first === "string" ? { mode: first, live: false } : first);
    const sheet = document.getElementById("top");
    const line = document.querySelector(".transmission");
    const frame = sheet?.querySelector(".hero-sheet-frame");
    const html = document.documentElement;
    let last = "";
    let playing = false;
    // The Mission Files deck rises over the hero (exitState.rise). Written to the CSS `translate`
    // property, not `transform`: the memories handover (Memories.jsx) owns the deck's transform.
    let deck = null;
    const deckEl = () => (deck?.isConnected ? deck : (deck = document.querySelector(".mindex:not(.mindex--all) .mindex-deck")));

    const tick = (time, deltaMs) => {
      // The canvas decides late (it loads lazily): pick the mode while nothing plays.
      if (!exitState.dir) {
        const m = modeNow();
        if (typeof m === "string") exitState.mode = m;
        else Object.assign(exitState, m);
      }
      stepExit(Math.min(deltaMs, 100) / 1000);
      const { sheet: S, state, p } = exitState;
      const key = `${state}|${p.toFixed(4)}|${exitState.mode}`;
      if (key === last) return;
      last = key;
      if (html.dataset.hero !== state) html.dataset.hero = state; // CSS + tests
      const riseMode = exitState.mode === "fade" ? "false" : "true"; // CSS: the rising deck (not with reduced motion)
      if (html.dataset.heroRise !== riseMode) html.dataset.heroRise = riseMode;
      const moving = state === "out" || state === "in";
      if (moving !== playing) {
        playing = moving;
        for (const el of [sheet, line]) if (el) el.style.willChange = moving ? "transform, opacity" : "";
      }
      // At rest on the hero the sheet has NO transform (the letter sampler reads its layout).
      const tf = p <= 0 ? "" : `translate(${S.x.toFixed(2)}px, ${S.y.toFixed(2)}px) rotate(${S.rotation.toFixed(3)}deg) scale(${S.scale.toFixed(4)})`;
      if (sheet) {
        sheet.style.transform = tf;
        sheet.style.opacity = p <= 0 ? "" : String(S.opacity);
      }
      if (line) {
        line.style.transform = tf;
        // Live: Transmission.jsx writes its opacity (times the sheet's). Static: it is written here.
        if (!exitState.live) line.style.opacity = p <= 0 ? "" : String(S.opacity);
      }
      if (frame) frame.style.opacity = String(S.frame);
      const d = deckEl();
      if (d) {
        const r = exitState.rise;
        // At rest (index: in place; hero: out of sight below) the inline value goes, CSS decides.
        d.style.translate = r >= 1 ? "" : `0 ${((1 - r) * 100).toFixed(3)}svh`;
        d.style.willChange = moving ? "translate" : "";
      }
    };
    gsap.ticker.add(tick, false, true); // prioritized: before Lenis and the canvas this frame
    // Mode "scroll": after Lenis (not prioritized), so the hero moves by THIS frame's scroll, in step
    // with the page under it. The tick above then writes the pose (next frame: same value, no change).
    const room = document.querySelector(".hero-room");
    const follow = () => {
      if (exitState.mode !== "scroll") return;
      followScroll(scrollState.scroll ?? window.scrollY, room?.offsetHeight || window.innerHeight);
      tick(0, 0);
    };
    gsap.ticker.add(follow);

    // Tests / debug (?debug=1).
    if (new URLSearchParams(window.location.search).get("debug") === "1") {
      window.__astraExit = {
        state: () => ({ state: exitState.state, p: exitState.p, mode: exitState.mode, live: exitState.live, startedAt: exitState.startedAt, plays: exitState.plays }),
        seek: (v) => seekExit(v),
        play: () => playOut(),
        back: () => playIn(),
        hero: () => snapHero(),
        index: () => snapIndex(),
      };
    }
    return () => {
      gsap.ticker.remove(tick);
      gsap.ticker.remove(follow);
      stop();
      delete html.dataset.hero;
      delete html.dataset.heroRise;
      delete window.__astraExit;
      for (const el of [sheet, line]) if (el) Object.assign(el.style, { transform: "", opacity: "", willChange: "" });
      if (deck) Object.assign(deck.style, { translate: "", willChange: "" });
    };
  }, []);

  return null;
}
