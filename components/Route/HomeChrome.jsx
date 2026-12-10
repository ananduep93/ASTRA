"use client";

/**
 * The home page's chrome that lives OUTSIDE #page-wrapper (fixed, never tilted by the menu):
 * the emblem intro's first paint, the Enter ASTRA button and the scroll cue.
 *  - IntroPoster / EnterGate only exist when this tab FIRST loaded home (the intro only
 *    plays then). They stay mounted after that (their state is per page load), hidden off home by
 *    CSS (html[data-page]).
 * (The hero gate, components/Story/HeroExit.jsx, is part of the home page itself: it writes to the
 * hero's DOM, so it must start only once that page has hydrated.)
 */
import { useState } from "react";
import { usePathname } from "next/navigation";
import EnterGate from "@/components/Story/EnterGate";
import IntroPoster from "@/components/Story/IntroPoster";
import ScrollCue from "@/components/Story/ScrollCue";
import { pageOf } from "@/lib/route";

export default function HomeChrome() {
  const pathname = usePathname();
  // Same value on the server and in the first client render (the pathname is known on both).
  const [firstHome] = useState(() => pageOf(pathname) === "home");
  return (
    <>
      {firstHome && <EnterGate />}
      {firstHome && <IntroPoster />}
      {/* Always mounted (CSS hides it off home): it shows whenever the hero is at rest. */}
      <ScrollCue />
    </>
  );
}
