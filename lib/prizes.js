/**
 * Prizes as rows for the mission file: [{ place: "1st", amount: "₹2,000" }, ...].
 * - No confirmed 1st prize (TBA / empty)     -> [] (the UI shows "Prizes announced soon")
 * - prizeSecond null                         -> no 2nd row (the program has a 1st prize only)
 * - prizeSecond "TBA" while 1st is known     -> a 2nd row that says TBA (never guessed)
 * Values come from data/programs.js (or the admin panel once a program is confirmed).
 */
import { TBA } from "../data/programs.js";

const known = (v) => v != null && String(v).trim() !== "" && v !== TBA;

export function prizeRows(p) {
  if (!p || !known(p.prizeFirst)) return [];
  const rows = [{ place: "1st", amount: p.prizeFirst }];
  if (p.prizeSecond !== null) rows.push({ place: "2nd", amount: known(p.prizeSecond) ? p.prizeSecond : TBA });
  return rows;
}

/** "₹2,000" -> 2000 (whole rupees); null when not a confirmed amount. */
export const rupeesOf = (v) => (known(v) ? Number(String(v).replace(/[^\d]/g, "")) || null : null);

/** Total prize money of one program in rupees (0 when none is announced). */
export const prizeTotal = (p) => prizeRows(p).reduce((sum, r) => sum + (rupeesOf(r.amount) ?? 0), 0);
