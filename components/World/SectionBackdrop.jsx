"use client";

/**
 * SECTION BACKGROUNDS: cheap CSS layers between the 3D canvas' own backdrop (z 0) and the page's
 * text (z 10), so every section has its own air without a second WebGL context:
 *   hero      dark green fog (gradients) + a very subtle film grain (a 4.5 KB tile, stepped)
 *   list      the mission index: a faint grid drifting slowly + scan lines, and a tint per
 *             category (emerald shades only, cross-faded by opacity)
 *   programs  /programs: a slowly moving gradient mesh (three soft blobs, transform only)
 * Only the active section's layer shows; the others sit at opacity 0 with their animations
 * paused (CSS, [data-bg]). Nothing shows over the finale, the footer, the detail or the cards.
 * Transform + opacity only. Reduced motion: no movement (globals.css), the layers still fade.
 * Colours: lib/theme.js backdrops; timings: lib/motion.js backdropMotion.
 */
import { useEffect, useRef } from "react";
import gsap from "gsap";
import { backdropMotion as BM } from "@/lib/motion";
import { routeState, routeHeld } from "@/lib/route";
import { exitState } from "@/lib/heroExit";
import { partAt, toVh } from "@/lib/journey";
import { scrollState } from "@/lib/scrollStore";
import { indexState, overlayUi } from "@/lib/missionIndex";
import { detailUi } from "@/lib/detail";
import { programs, SQUADS } from "@/data/programs";

const squadOf = (id) => programs.find((p) => p.id === id)?.squad ?? null;

/** Which section's background belongs on screen now. */
function modeNow(prev) {
  if (detailUi.open || overlayUi.open) return "none";
  // During a page transition keep what's showing: the next section's layer first paints after
  // the new page has settled, not in the same frame as the route render (the busiest one).
  if (routeState.leaving || routeHeld()) return prev || "none";
  if (routeState.page === "programs") return "programs";
  if (exitState.enabled && exitState.state !== "index") return exitState.p < 0.5 ? "hero" : "list";
  return partAt(toVh(scrollState.smooth)) === "programs" ? "list" : "none";
}

export default function SectionBackdrop() {
  const root = useRef(null);
  useEffect(() => {
    const el = root.current;
    // ?bg=off: no section backgrounds (A/B frame-time measurements).
    if (new URLSearchParams(window.location.search).get("bg") === "off") return;
    let mode = "";
    let cat = "";
    const tick = () => {
      const m = modeNow(mode);
      if (m !== mode) {
        mode = m;
        el.dataset.bg = m;
      }
      const c = m === "list" || m === "programs" ? (squadOf(indexState.id) ?? "") : cat;
      if (c !== cat) {
        cat = c;
        el.dataset.cat = c;
      }
    };
    gsap.ticker.add(tick);
    return () => gsap.ticker.remove(tick);
  }, []);

  return (
    <div
      ref={root}
      className="section-bg"
      aria-hidden="true"
      data-bg="none"
      data-cat=""
      style={{
        "--bg-swap": `${BM.swap}s`,
        "--bg-grain-step": `${BM.grainStep}s`,
        "--bg-grid-drift": `${BM.gridDrift}s`,
        "--bg-tint-swap": `${BM.tint}s`,
        "--bg-mesh-1-t": `${BM.mesh[0]}s`,
        "--bg-mesh-2-t": `${BM.mesh[1]}s`,
        "--bg-mesh-3-t": `${BM.mesh[2]}s`,
      }}
    >
      <div className="section-bg-hero">
        <i className="section-bg-grain" />
      </div>
      <div className="section-bg-list">
        <i className="section-bg-grid" />
        <i className="section-bg-scan" />
        {SQUADS.map((s) => (
          <i key={s} className="section-bg-tint" data-tint={s} style={{ "--tint": `var(--bg-tint-${s})` }} />
        ))}
      </div>
      <div className="section-bg-mesh">
        <i />
        <i />
        <i />
      </div>
    </div>
  );
}
