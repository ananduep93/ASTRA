"use client";

/**
 * /programs as comic pages: each squad is a page of comic panels. The first panel of a page is wide,
 * the next ones half width, so the page reads like a comic spread. Every panel IS the program's card
 * (ProgramPoster, or the organiser's poster where one exists). A press registers when that program is
 * open (lib/livePrograms), else it opens the mission file. Panels rise in with a short stagger; with
 * reduced motion they simply show.
 */
import { useMemo } from "react";
import { ORDERED, numberOf, TOTAL } from "@/lib/programOrder";
import { catVar } from "@/lib/category";
import { programsPageCopy as COPY } from "@/data/story";
import { openDetail } from "@/lib/detail";
import { openRegisterPage } from "@/lib/registerRoute";
import { useLivePrograms } from "@/lib/livePrograms";
import ProgramPoster from "./ProgramPoster";

const pad = (n) => String(n).padStart(2, "0");

/** The ids grouped by squad, in the page order (ORDERED is squad-ordered already). */
function pagesOf(ids) {
  const want = new Set(ids);
  const pages = [];
  for (const p of ORDERED) {
    if (!want.has(p.id)) continue;
    const last = pages[pages.length - 1];
    if (last && last.squad === p.squad) last.items.push(p);
    else pages.push({ squad: p.squad, items: [p] });
  }
  return pages;
}

export default function ComicPrograms({ ids, bar }) {
  const live = useLivePrograms();
  const isOpen = (id) => !!live.programs.find((x) => x.id === id)?.open;
  const pages = useMemo(() => pagesOf(ids), [ids]);
  let step = 0; // stagger index across the whole list

  const press = (p, el, list) => (isOpen(p.id) ? openRegisterPage(p.id, el) : openDetail(p.id, list, el));

  return (
    <div className="comic">
      {bar}
      {pages.map((page) => {
        const list = page.items.map((p) => p.id);
        return (
          <section key={page.squad} className="comic-page" style={{ "--squad": catVar(page.squad) }} aria-label={`${page.squad}, ${COPY.count(page.items.length)}`}>
            <header className="comic-caption">
              <span className="comic-tag">{page.squad}</span>
              <span className="comic-count">{COPY.count(page.items.length)}</span>
            </header>
            <ul className="comic-grid">
              {page.items.map((p, k) => {
                const wide = k % 3 === 0;
                const delay = step++;
                return (
                  <li key={p.id} className={wide ? "comic-cell comic-cell--wide" : "comic-cell"} style={{ "--i": delay }}>
                    <button
                      type="button"
                      className={p.poster ? "comic-panel comic-panel--poster" : "comic-panel"}
                      data-id={p.id}
                      aria-haspopup="dialog"
                      aria-label={`${p.name}, ${p.squad}, mission ${numberOf(p.id)} of ${TOTAL}. ${isOpen(p.id) ? "Register" : "Open mission file"}`}
                      onClick={(e) => press(p, e.currentTarget, list)}
                    >
                      <span className="comic-no" aria-hidden="true">
                        {pad(numberOf(p.id))}
                      </span>
                      {p.poster ? (
                        // eslint-disable-next-line @next/next/no-img-element -- a fixed 3:4 poster, sized by the panel
                        <img className="comic-poster" src={p.poster} alt="" draggable={false} loading="lazy" decoding="async" />
                      ) : (
                        <ProgramPoster p={p} />
                      )}
                    </button>
                  </li>
                );
              })}
            </ul>
          </section>
        );
      })}
    </div>
  );
}
