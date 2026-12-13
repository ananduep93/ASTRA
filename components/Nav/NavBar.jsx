"use client";

/**
 * The top-right bar: [Programs] [Register].
 *
 * - Programs: every mission as a poster card. On home it opens the cards overlay
 *   (components/Programs/CardsOverlay.jsx), the same view the hero's old "Browse all
 *   missions" link opened. On /programs you are already looking at every mission, so it
 *   just marks itself as the current page. A real link: without JavaScript (or with a
 *   modifier key) the hash still opens the cards view on load.
 * - Register: components/Nav/RegisterPill.jsx.
 * - Both follow the background tone (black page / white flash / white footer).
 *
 * This replaced the Menu button (components/Menu/Menu.jsx, no longer mounted).
 */
import { useEffect, useRef, useState } from "react";
import gsap from "gsap";
import { navCopy } from "@/data/site";
import { setCards, CARDS_HASH } from "@/lib/missionIndex";
import { chromeTone } from "@/lib/siteUi";
import { onHome, ROUTE_EVENT } from "@/lib/route";
import RegisterPill from "@/components/Nav/RegisterPill";

export default function NavBar() {
  const bar = useRef(null);
  const [home, setHome] = useState(true);

  // Tone follows the background, read every frame (cheap: only writes when it changes).
  useEffect(() => {
    let last = "";
    const tick = () => {
      const tone = chromeTone();
      if (tone === last || !bar.current) return;
      last = tone;
      bar.current.dataset.tone = tone;
    };
    gsap.ticker.add(tick);
    return () => gsap.ticker.remove(tick);
  }, []);

  // Which page we are on (home or /programs), for aria-current.
  useEffect(() => {
    const sync = () => setHome(onHome());
    sync();
    window.addEventListener(ROUTE_EVENT, sync);
    return () => window.removeEventListener(ROUTE_EVENT, sync);
  }, []);

  const onPrograms = (e) => {
    if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    e.preventDefault();
    if (onHome()) setCards(true);
  };

  return (
    <div ref={bar} className="nav-register" data-tone="dark">
      <a
        href={CARDS_HASH}
        className="reg-pill reg-pill--nav nav-programs"
        onClick={onPrograms}
        aria-current={home ? undefined : "page"}
      >
        <span className="nav-programs-grid" aria-hidden="true">
          <i />
          <i />
          <i />
          <i />
        </span>
        <span className="reg-k">{navCopy.programs}</span>
      </a>
      <RegisterPill variant="nav" />
    </div>
  );
}
