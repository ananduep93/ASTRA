"use client";

/**
 * DUMMY PROGRAM CARDS on the main page: one simple placeholder card for every program
 * (all 15, grouped by order), between "Last year at ASTRA" and the footer.
 * Only confirmed facts are shown; anything not announced says TBA. A card opens the program detail.
 * Colours come from the squad (--squad) and the theme variables; no animation beyond a hover lift.
 */
import { programs, TBA } from "@/data/programs";
import { catVar } from "@/lib/category";
import { openDetail } from "@/lib/detail";
import { numberOf, TOTAL } from "@/lib/programOrder";

const pad = (n) => String(n).padStart(2, "0");
const known = (v) => (v == null || v === "" || v === TBA ? "TBA" : v);
const ids = programs.map((p) => p.id);

export default function ProgramGrid() {
  return (
    <section className="pgrid" aria-labelledby="pgrid-title">
      <div className="pgrid-inner">
        <h2 id="pgrid-title" className="pgrid-title">
          The roster
        </h2>
        <ul className="pgrid-list">
          {programs.map((p) => (
            <li key={p.id}>
              <button
                type="button"
                className="pgrid-card"
                style={{ "--squad": catVar(p.squad) }}
                aria-haspopup="dialog"
                aria-label={`${p.name}, ${p.squad}, mission ${numberOf(p.id)} of ${TOTAL}. Open briefing`}
                onClick={(e) => openDetail(p.id, ids, e.currentTarget)}
              >
                <span className="pgrid-num" aria-hidden="true">
                  {pad(numberOf(p.id))}
                </span>
                <span className="pgrid-squad">{p.squad}</span>
                <span className="pgrid-name">{p.name}</span>
                <span className="pgrid-meta">
                  <span>Fee: {known(p.fee)}</span>
                  <span>First prize: {known(p.prizeFirst)}</span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
