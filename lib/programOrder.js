/**
 * The order programs are shown in: grouped by squad (Arts, Tech, Gaming,
 * Business, Fun), one rail per squad, so the numbers "01 / 15" run straight
 * down the page. Derived from data/programs.js (never edited here).
 */
import { programs, SQUADS, programsBySquad } from "@/data/programs";

/** All programs, squad by squad. */
export const ORDERED = SQUADS.flatMap((squad) => programsBySquad(squad));

/** Display number (1..15) of a program id. */
export const numberOf = (id) => ORDERED.findIndex((p) => p.id === id) + 1;

/** Ids of the programs in the same squad as `id`, in rail order (the detail's prev / next). */
export function squadIdsOf(id) {
  const program = programs.find((p) => p.id === id);
  return program ? programsBySquad(program.squad).map((p) => p.id) : [];
}

export const TOTAL = programs.length;

/**
 * The home page's mission index shows these six, in this order, then an "All 15 missions" button
 * to /programs. Ids from data/programs.js (checked below: a typo fails loudly in dev).
 */
export const FEATURED = ["photography", "theme-dance", "coding-competition", "mini-militia", "business-quiz", "fashion-show-group"];
if (process.env.NODE_ENV !== "production") {
  for (const id of FEATURED) if (!programs.some((p) => p.id === id)) throw new Error(`FEATURED: no program "${id}"`);
}

/**
 * The name a mission ROW shows (the list only; the detail and screen readers keep the full name):
 * a long name with a parenthesis would wrap to three lines on a 360px phone.
 */
const SHORT = { "e-sports": "E-Sports" };
export const listName = (p) => SHORT[p.id] ?? p.name;
