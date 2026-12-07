"use client";

/**
 * The HUD: a fixed, click-through frame over the whole story.
 *  - thin corner brackets
 *  - the logo mark top left (the opening comet lands here)
 *  - status top right: signal, then "Mission files" in the programs,
 *    "All missions: ..." in the finale
 *  - a slim progress line on the right edge, with one tick per part of the
 *    story (an ordered list for screen readers: "Programs, 2 of 3")
 *  - decorative coordinates bottom left (wide screens only), from scroll progress
 *  - a thin "syncing" line under the status while the scene is catching up
 *    with a fast scroll (guided pace, lib/motion.js `pacing`)
 * Colours flip with the background through data-tone + theme variables.
 * Everything updates from gsap.ticker; nothing re-renders. Hidden in static mode.
 */
import { useEffect, useRef } from "react";
import Image from "next/image";
import gsap from "gsap";
import { hudStatus, menu as LABELS } from "@/data/story";
import { brand } from "@/lib/theme";
import { ease, duration, finale as FIN, pacing } from "@/lib/motion";
import { scrollState } from "@/lib/scrollStore";
import { storyStatus } from "@/lib/storyStatus";
import { toVh, finaleProgress, partAt, onLayout, pageStarts } from "@/lib/journey";
import { chromeTone, footerUi } from "@/lib/siteUi";

/** The parts of the page marked on the progress line, and where each starts (share of the page). */
const PARTS = [
  { id: "programs", label: LABELS.programs, at: () => pageStarts().programs },
  { id: "finale", label: LABELS.finale, at: () => pageStarts().finale },
];

const pad = (n, w = 2) => String(Math.floor(n)).padStart(w, "0");

/** Decorative sky coordinates from progress (not real data). */
function coords(p) {
  const ra = p * 24; // hours
  const dec = -30 + p * 60; // degrees
  const m = (ra % 1) * 60;
  const dm = (Math.abs(dec) % 1) * 60;
  return `RA ${pad(ra)}h ${pad(m)}m · DEC ${dec < 0 ? "−" : "+"}${pad(Math.abs(dec))}° ${pad(dm)}′`;
}

function statusAt(s) {
  const part = partAt(s);
  // The finale status switches on the very frame the finale starts (finale progress > 0),
  // the same trigger as the dots (lib/journey.js finaleAt), never earlier or later.
  if (finaleProgress(s) > 0) return finaleProgress(s) >= FIN.merge[1] ? hudStatus.online : hudStatus.inbound;
  if (part === "programs") return hudStatus.programs;
  const t = storyStatus.transmission;
  // Once the line under the logo says "Signal detected.", the HUD says nothing more (no duplicate label).
  return t === "waiting" || t === "typing" ? hudStatus.searching : "";
}

export default function Hud() {
  const root = useRef(null);

  useEffect(() => {
    const el = root.current;
    const status = el.querySelector(".hud-status");
    const mark = el.querySelector(".hud-mark");
    const fill = el.querySelector(".hud-rail-fill");
    const rail = el.querySelector(".hud-rail");
    const ticks = [...el.querySelectorAll(".hud-tick")];
    const coordEl = el.querySelector(".hud-coords");
    const sync = el.querySelector(".hud-sync");
    let lastSync = -1;

    // Each part's tick sits where it starts on the progress line (moves when the programs section resizes).
    const placeTicks = () => ticks.forEach((t, i) => t.style.setProperty("--at", String(PARTS[i].at())));
    placeTicks();
    const offLayout = onLayout(placeTicks);

    let shown = false;
    let markShown = false;
    let lastStatus = "";
    let lastTone = "";
    let lastActive = -2;
    let lastCoords = "";
    let lastFill = -1;
    let inFooter = false;

    const tick = () => {
      const t = storyStatus.transmission;
      if (!shown && t !== "waiting" && t !== "typing") {
        shown = true; // the frame appears as the comet launches (or at once when skipped)
        gsap.to(el, { opacity: 1, duration: duration.base, ease: ease.out });
      }
      if (!markShown && (t === "done" || t === "skipped")) {
        markShown = true;
        gsap.to(mark, { opacity: 1, duration: t === "done" ? 0.01 : duration.base, ease: ease.out });
      }

      // The footer is past the story: the HUD frame fades away while it covers the top bar.
      const footer = footerUi.top < 60;
      if (shown && footer !== inFooter) {
        inFooter = footer;
        gsap.to(el, { opacity: footer ? 0 : 1, duration: duration.fast, ease: ease.out, overwrite: true });
      }

      const s = toVh(scrollState.smooth);
      const text = statusAt(s);
      if (text !== lastStatus) {
        lastStatus = text;
        status.textContent = text;
        gsap.fromTo(status, { opacity: 0, yPercent: 40 }, { opacity: 1, yPercent: 0, duration: duration.fast, ease: ease.out, overwrite: true });
      }

      const tone = chromeTone(); // white flash or the off-white footer under the bar: dark ink
      if (tone !== lastTone) el.dataset.tone = lastTone = tone;

      const part = partAt(s);
      // CSS: no sky readout over the program cards (from the moment the section starts sliding in).
      const cards = String(part === "programs");
      if (el.dataset.cards !== cards) el.dataset.cards = cards;
      const a = PARTS.findIndex((item) => item.id === part);
      if (a !== lastActive) {
        ticks.forEach((m, i) => (i === a ? m.setAttribute("aria-current", "step") : m.removeAttribute("aria-current")));
        lastActive = a;
      }

      const p = Math.round(scrollState.progress * 1000) / 1000; // the page position (the scene holds in the programs)
      if (p !== lastFill) {
        lastFill = p;
        fill.style.transform = `scaleY(${p})`;
        rail.style.opacity = a >= 0 ? "1" : "0.5";
      }
      // Syncing: how far the scene is behind where it belongs.
      const gap = Math.abs(scrollState.target - scrollState.smooth);
      const g = gap < pacing.syncFrom ? 0 : Math.min(1, gap / pacing.syncFull);
      const gr = Math.round(g * 200) / 200;
      if (gr !== lastSync) {
        lastSync = gr;
        sync.style.transform = `scaleX(${Math.max(gr, 0.001)})`;
        sync.style.opacity = gr > 0 ? "1" : "0";
      }

      const c = coords(scrollState.smooth);
      if (c !== lastCoords) coordEl.textContent = lastCoords = c;
    };
    gsap.ticker.add(tick);
    return () => {
      gsap.ticker.remove(tick);
      offLayout();
    };
  }, []);

  return (
    <div ref={root} className="hud" data-tone="dark">
      <span className="hud-corner" data-corner="tl" aria-hidden="true" />
      <span className="hud-corner" data-corner="tr" aria-hidden="true" />
      <span className="hud-corner" data-corner="bl" aria-hidden="true" />
      <span className="hud-corner" data-corner="br" aria-hidden="true" />
      <Image
        className="hud-mark"
        src={brand.mark}
        width={brand.markSize[0]}
        height={brand.markSize[1]}
        alt=""
        aria-hidden="true"
        unoptimized
        priority
      />
      <p className="hud-status" aria-hidden="true">
        {hudStatus.searching}
      </p>
      <span className="hud-sync" aria-hidden="true" />
      <div className="hud-rail">
        <span className="hud-rail-fill" aria-hidden="true" />
        <ol className="hud-ticks" aria-label="Story progress">
          {PARTS.map((part, i) => (
            <li key={part.id} className="hud-tick">
              <span className="sr-only">
                {part.label}, {i + 1} of {PARTS.length}
              </span>
            </li>
          ))}
        </ol>
      </div>
      <p className="hud-coords" aria-hidden="true">
        {coords(0)}
      </p>
    </div>
  );
}
