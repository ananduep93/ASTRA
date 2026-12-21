"use client";

/**
 * The home page's chrome that lives OUTSIDE #page-wrapper (fixed, never tilted by the menu):
 * the emblem intro's first paint and the scroll cue.
 *  - IntroPoster only exists when this tab FIRST loaded home (the intro only
 *    plays then). They stay mounted after that (their state is per page load), hidden off home by
 *    CSS (html[data-page]).
 * (The hero gate, components/Story/HeroExit.jsx, is part of the home page itself: it writes to the
 * hero's DOM, so it must start only once that page has hydrated.)
 */
import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import CinematicIntro from "@/components/Story/CinematicIntro";
import IntroPoster from "@/components/Story/IntroPoster";
import ScrollCue from "@/components/Story/ScrollCue";
import { introStatus } from "@/lib/intro";
import { pageOf } from "@/lib/route";

export default function HomeChrome() {
  const pathname = usePathname();
  // Same value on the server and in the first client render (the pathname is known on both).
  const [firstHome] = useState(() => pageOf(pathname) === "home");
  // Not first loaded on home: no intro this visit. (introStatus starts as "full" / "pending" and only
  // IntroPoster resets it; without this, coming home later, e.g. Close on /register, played the emblem
  // and held it at the ENTER gate with no button to press.)
  useEffect(() => {
    if (firstHome) return;
    introStatus.variant = "none";
    if (introStatus.state === "pending") introStatus.state = "done";
  }, [firstHome]);
  return (
    <>
      {/* No "Enter ASTRA" button (2026-12-17): the intro runs straight into the hero (lib/intro.js
          introStatus.gate starts "open"). components/Story/EnterGate.jsx is kept, not mounted. */}
      {/* The cinematic intro (PR #13 by Vivek, 2026-12-21): plays over the page on a fresh home load. */}
      {firstHome && (
        <>
          <IntroPoster />
          <CinematicIntro />
        </>
      )}
      {/* Always mounted (CSS hides it off home): it shows whenever the hero is at rest. */}
      <ScrollCue />
    </>
  );
}
