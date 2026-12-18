"use client";

/**
 * /programs: all missions in the same design as home's mission index (components/Programs/
 * MissionIndex.jsx, variant "all": the shape on one side, the rows on the other, the same detail
 * panel and REGISTER sheet), with category chips (Arts, Tech, Gaming, Business, Fun, Social Work, from
 * data/programs.js) at the top of the deck. The chosen chip filters the rows and is kept in the URL
 * (/programs?cat=tech, replaceState: the filter is not a history step). A mission opens at
 * /programs/<slug> (components/Programs/ProgramDetail.jsx, path mode); `initialId` comes from a
 * direct load of that URL. The 3D canvas behind is the shared one (app/(site)/(world)/layout.js).
 */
import { useCallback, useEffect, useLayoutEffect, useMemo, useState, useSyncExternalStore } from "react";

const noSub = () => () => {};
import Link from "next/link";
import { createPortal } from "react-dom";
import { SQUADS, programsBySquad } from "@/data/programs";
import { ORDERED } from "@/lib/programOrder";
import { catSlug } from "@/lib/category";
import { programsPageCopy as COPY } from "@/data/story";
import { getLenis } from "@/lib/scrollStore";
import { CAT_EVENT, routeState } from "@/lib/route";
import { leaveTo } from "@/lib/pageTransition";
import MissionIndex from "./MissionIndex";
import CardsOverlay from "./CardsOverlay";

const CATS = SQUADS.filter((c) => programsBySquad(c).length > 0);
const slugCat = catSlug; // "Social Work" -> social-work
/** ?cat=tech -> "Tech" (null: all, or an unknown value). */
const catFromUrl = () => {
  const q = new URLSearchParams(window.location.search).get("cat");
  return CATS.find((c) => slugCat(c) === q?.toLowerCase()) ?? null;
};
// useLayoutEffect warns on the server; this page only reads the URL in the browser.
const useIsoLayoutEffect = typeof window === "undefined" ? useEffect : useLayoutEffect;

export default function ProgramsPage() {
  const [cat, setCat] = useState(null);
  // true in the browser, false on the server (no effect + setState round trip).
  const mounted = useSyncExternalStore(noSub, () => true, () => false);

  // The URL's filter, before the first paint (the server renders all of them: the full list for SEO).
  useIsoLayoutEffect(() => {
    setCat(catFromUrl());
    const onPop = () => setCat(catFromUrl());
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);

  const ids = useMemo(() => (cat ? programsBySquad(cat) : ORDERED).map((p) => p.id), [cat]);

  const choose = useCallback((next) => {
    setCat(next);
    const q = new URLSearchParams(window.location.search);
    if (next) q.set("cat", slugCat(next));
    else q.delete("cat");
    const qs = q.toString();
    history.replaceState(null, "", `/programs${qs ? `?${qs}` : ""}`);
    // The list starts over at its first row.
    const lenis = getLenis();
    if (lenis) lenis.scrollTo(0, { immediate: true, force: true });
    else window.scrollTo(0, 0);
  }, []);

  // The menu's category rows while this page shows.
  useEffect(() => {
    const onCat = (e) => choose(CATS.includes(e.detail?.cat) ? e.detail.cat : null);
    window.addEventListener(CAT_EVENT, onCat);
    return () => window.removeEventListener(CAT_EVENT, onCat);
  }, [choose]);

  /** Back: to the page this tab came from (the browser's Back, which the site animates), or the
      story's start when /programs was opened directly. A real link home without JavaScript. */
  const onBack = (e) => {
    if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    e.preventDefault();
    if (routeState.first !== "programs" && window.history.length > 1) window.history.back();
    else leaveTo("/", { label: COPY.homeCover });
  };

  const bar = (
    <div className="programs-bar">
      <h1 id="mindex-title" className="programs-bar-title" data-arrive>
        {COPY.title(ORDERED.length)}
      </h1>
      <p className="sr-only" aria-live="polite">
        {COPY.count(ids.length)}
      </p>
    </div>
  );

  // In the top bar's left corner, level with Register (fixed, like them). Once mounted it is placed
  // in <body> (a portal), beside the nav: inside the page's layer the glass navbar would cover it.
  const back = (
    <Link href="/" className="programs-back" onClick={onBack} data-arrive>
      <span className="programs-back-arrow" aria-hidden="true">
        ←
      </span>
      {COPY.back}
    </Link>
  );

  return (
    <>
      {mounted ? createPortal(back, document.body) : back}
      <main className="programs-page">
        {/* Re-keyed per filter: the index measures its rows once (lib/motion.js missionIndex). */}
        <MissionIndex key={cat ?? "all"} ids={ids} allHref={null} variant="all" bar={bar} listLabel={COPY.listLabel(cat)} />
      </main>
      {/* The Programs button opens the rails (the cards grid) here too. */}
      <CardsOverlay />
    </>
  );
}
