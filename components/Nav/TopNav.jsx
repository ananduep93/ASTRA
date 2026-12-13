"use client";

/**
 * The top-right bar: [All programs] [Register]. Replaces the old menu button (2026-12-13):
 * the bar now has just these two pills.
 *
 *  - All programs: on home it opens the cards view (#programs/rails: every mission as a poster
 *    card), as the hero's old "Browse all N missions" link did. From /register it goes to
 *    /programs. On /programs itself it is hidden (that page already is every program).
 *  - Register: components/Nav/RegisterPill.jsx, unchanged.
 * The tone follows the background (black page / white flash / white footer), like the menu did.
 * Everything else the menu held (date, venue, map, coordinators, contacts) is in the footer.
 */
import { useEffect, useRef } from "react";
import gsap from "gsap";
import { navCopy } from "@/data/story";
import { chromeTone } from "@/lib/siteUi";
import { setCards, CARDS_HASH } from "@/lib/missionIndex";
import { onHome, routeState } from "@/lib/route";
import RegisterPill from "@/components/Nav/RegisterPill";

export default function TopNav() {
  const root = useRef(null);

  // Tone follows what is behind the bar (read every frame, written only on change).
  useEffect(() => {
    let last = "";
    const tick = () => {
      const tone = chromeTone();
      if (tone === last || !root.current) return;
      last = tone;
      root.current.dataset.tone = tone;
    };
    gsap.ticker.add(tick);
    return () => gsap.ticker.remove(tick);
  }, []);

  const onPrograms = (e) => {
    if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    e.preventDefault();
    if (onHome()) setCards(true);
    else routeState.navigate?.("/programs");
  };

  return (
    <nav ref={root} className="nav-register site-nav" data-tone="dark" aria-label={navCopy.label}>
      {/* Without JavaScript the link still opens the cards view on home (its hash). */}
      <a className="reg-pill reg-pill--nav nav-programs" href={`/${CARDS_HASH}`} onClick={onPrograms}>
        <span className="nav-programs-grid" aria-hidden="true">
          <i />
          <i />
          <i />
          <i />
        </span>
        <span className="reg-k">{navCopy.programs}</span>
      </a>
      <RegisterPill variant="nav" />
    </nav>
  );
}
