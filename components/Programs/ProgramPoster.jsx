"use client";

/**
 * THE PROGRAM CARD for every mission without its own poster. It is built to match the look of the
 * Photography poster (the reference): a picture rising out of the top, then a dark panel with a
 * neon squad-colour frame holding the event line, the name, the squad, the prizes, the entry fee
 * and the date and venue along the foot.
 *  - Pure HTML and CSS, sized with container units (cqw) so every text scales with the card.
 *  - The picture is /programs/<id>.webp. If it is missing, the squad-colour glow and the number carry the card.
 *  - Unannounced values show "TBA" (never an invented fact).
 *  - Colours come from the squad (--squad) and the theme variables only.
 */
import { useState } from "react";
import { numberOf, TOTAL } from "@/lib/programOrder";
import { TBA } from "@/data/programs";

const pad = (n) => String(n).padStart(2, "0");
const known = (v) => (v == null || v === "" || v === TBA ? "TBA" : v);

export default function ProgramPoster({ p }) {
  const [noImage, setNoImage] = useState(false);
  const n = pad(numberOf(p.id));
  const where = [p.date, p.venue].filter((v) => v && v !== TBA).join("  •  ") || "TBA";

  return (
    <span className="pposter" aria-hidden="true">
      <span className="pposter-art">
        {!noImage && p.image ? (
          // eslint-disable-next-line @next/next/no-img-element -- one fixed WebP per mission, sized by the card
          <img src={p.image} alt="" draggable={false} loading="lazy" decoding="async" onError={() => setNoImage(true)} />
        ) : (
          <span className="pposter-num">{n}</span>
        )}
      </span>
      <span className="pposter-panel">
        <span className="pposter-event">
          ASTRA 2027 <i>/</i> EVENT {n} / {pad(TOTAL)}
        </span>
        <span className="pposter-name">{p.name}</span>
        <span className="pposter-cat">{p.squad}</span>
        <span className="pposter-prizes">
          <span>
            <small>First prize</small>
            {known(p.prizeFirst)}
          </span>
          <span>
            <small>Second prize</small>
            {p.prizeSecond === null ? "—" : known(p.prizeSecond)}
          </span>
        </span>
        <span className="pposter-fee">
          <small>Entry fee</small>
          <b>{known(p.fee)}</b>
        </span>
        <span className="pposter-foot">{where}</span>
      </span>
    </span>
  );
}
