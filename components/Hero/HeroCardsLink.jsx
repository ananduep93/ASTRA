"use client";

/**
 * A quiet link on the hero to the cards view (#programs/rails: every mission as a poster card).
 * It is a shortcut, not the main way in: scrolling still plays the hero -> mission index story.
 *
 * - Its own fixed layer over the page (the index under the hero sheet would take the clicks);
 *   it sinks and fades as the hero sheet tilts away.
 * - Appears once the headline has formed (intro done or skipped, or the static page), and only
 *   takes clicks while the hero is at rest (html[data-hero="hero"]).
 * - A real link: without JavaScript (or with a modifier key) the hash still opens the cards view
 *   on load (components/Programs/CardsOverlay.jsx).
 */
import { useEffect, useRef } from "react";
import gsap from "gsap";
import { heroCopy } from "@/data/story";
import { programs } from "@/data/programs";
import { ease, duration } from "@/lib/motion";
import { introStatus } from "@/lib/intro";
import { setCards, CARDS_HASH } from "@/lib/missionIndex";

// The scroll cue comes first (ScrollCue: lock + 0.15 s); the browse link follows this much later.
const BROWSE_DELAY_MS = 1400;

const ready = () => {
  const html = document.documentElement;
  if (html.dataset.world && html.dataset.world !== "live") return true; // static page: no intro to wait for
  return introStatus.state === "done" || introStatus.state === "skipped" || !!introStatus.lock;
};

export default function HeroCardsLink() {
  const root = useRef(null);

  useEffect(() => {
    const el = root.current;
    const html = document.documentElement;
    let shown = false;
    let readySince = 0; // when the hero became ready: the browse link waits, so "Scroll" comes first
    const tick = () => {
      if (!ready()) readySince = 0;
      else readySince ||= performance.now();
      const waited = readySince && performance.now() - readySince > BROWSE_DELAY_MS;
      // Only on the hero itself: never further down the page (a jump, a reload mid-page, the footer).
      const want =
        !!waited && (!html.dataset.hero || html.dataset.hero === "hero") && window.scrollY < window.innerHeight * 0.5;
      if (want === shown) return;
      shown = want;
      el.dataset.on = want ? "true" : "false";
      gsap.killTweensOf(el);
      gsap.to(el, { autoAlpha: want ? 1 : 0, y: want ? 0 : 8, duration: want ? duration.base : duration.fast, ease: ease.out });
    };
    gsap.set(el, { autoAlpha: 0, y: 8 });
    gsap.ticker.add(tick);
    return () => {
      gsap.ticker.remove(tick);
      gsap.killTweensOf(el);
    };
  }, []);

  const onClick = (e) => {
    if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    e.preventDefault();
    setCards(true);
  };

  return (
    <a ref={root} href={CARDS_HASH} className="hero-cards-link" onClick={onClick}>
      <span className="hero-cards-grid" aria-hidden="true">
        <i />
        <i />
        <i />
        <i />
      </span>
      <span>{heroCopy.cards(programs.length)}</span>
      <span className="hero-cards-arrow" aria-hidden="true">
        →
      </span>
    </a>
  );
}
