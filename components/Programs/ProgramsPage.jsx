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
import { useCallback, useEffect, useLayoutEffect, useMemo, useState } from "react";
import Link from "next/link";
import { SQUADS, programsBySquad } from "@/data/programs";
import { ORDERED } from "@/lib/programOrder";
import { catSlug, catVar } from "@/lib/category";
import { programsPageCopy as COPY } from "@/data/story";
import { PROGRAMS_TITLE } from "@/lib/programMeta";
import { getLenis } from "@/lib/scrollStore";
import { CAT_EVENT, routeState } from "@/lib/route";
import { leaveTo } from "@/lib/pageTransition";
import MissionIndex from "./MissionIndex";
import ProgramDetail from "./ProgramDetail";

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

  /** Arrow keys move between the chips (one tab stop for the group, like a toolbar). */
  const onChipKey = (e) => {
    if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(e.key)) return;
    const chips = [...e.currentTarget.querySelectorAll("button")];
    const k = chips.indexOf(document.activeElement);
    if (k < 0) return;
    e.preventDefault();
    const n = chips.length;
    const to = e.key === "Home" ? 0 : e.key === "End" ? n - 1 : (k + (e.key === "ArrowRight" ? 1 : -1) + n) % n;
    chips[to].focus();
  };

  /** Back: to the page this tab came from (the browser's Back, which the site animates), or the
      story's start when /programs was opened directly. A real link home without JavaScript. */
  const onBack = (e) => {
    if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    e.preventDefault();
    if (routeState.first !== "programs" && window.history.length > 1) window.history.back();
    else leaveTo("/", { label: COPY.homeCover });
  };

  const options = [null, ...CATS];
  const bar = (
    <div className="programs-bar">
      <h1 id="mindex-title" className="programs-bar-title" data-arrive>
        {COPY.title(ORDERED.length)}
      </h1>
      <div className="programs-chips" role="toolbar" aria-label={COPY.filterLabel} onKeyDown={onChipKey} data-arrive>
        {options.map((c) => {
          const on = c === cat;
          return (
            <button
              key={c ?? "all"}
              type="button"
              className="programs-chip"
              aria-pressed={on}
              tabIndex={on ? 0 : -1}
              style={c ? { "--squad": catVar(c) } : undefined}
              onClick={() => !on && choose(c)}
            >
              <span className="programs-chip-label">{c ?? COPY.all}</span>
              <span className="programs-chip-n" aria-hidden="true">
                {(c ? programsBySquad(c) : ORDERED).length}
              </span>
            </button>
          );
        })}
      </div>
      <p className="sr-only" aria-live="polite">
        {COPY.count(ids.length)}
      </p>
    </div>
  );

  return (
    <>
      {/* In the top bar's empty left corner, level with Register and the menu (fixed, like them). */}
      <Link href="/" className="programs-back" onClick={onBack} data-arrive>
        <span className="programs-back-arrow" aria-hidden="true">
          ←
        </span>
        {COPY.back}
      </Link>
      <main className="programs-page">
        {/* Re-keyed per filter: the index measures its rows once (lib/motion.js missionIndex). */}
        <MissionIndex key={cat ?? "all"} ids={ids} allHref={null} variant="all" bar={bar} listLabel={COPY.listLabel(cat)} />
      </main>
      {/* Outside <main>: the detail makes <main> inert while open, never itself. */}
      <ProgramDetail basePath="/programs" title={PROGRAMS_TITLE} />
    </>
  );
}
