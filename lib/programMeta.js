/**
 * Page titles and descriptions for /programs and /programs/<slug> (SEO), built only from
 * data/programs.js: every unconfirmed detail there is "TBA", and it stays "TBA" here.
 * Used by the server pages (generateMetadata) and by the detail panel (document.title while open).
 */
import { programs, TBA } from "@/data/programs";

export const SITE = "ASTRA 2027";
export const PROGRAMS_TITLE = `All missions | ${SITE}`;
export const PROGRAMS_DESCRIPTION = `All ${programs.length} missions of ${SITE}, the inter-college arts and tech fest of Don Bosco College, Mampetta: arts, tech, gaming, business and fun.`;

export const programById = (id) => programs.find((p) => p.id === id) ?? null;

export const programTitle = (p) => `${p.name} | ${SITE}`;

/** One sentence from the real fields: "Date: TBA. Venue: TBA. Fee: TBA." when nothing is confirmed. */
export function programDescription(p) {
  const v = (x) => (x == null || x === "" ? TBA : String(x));
  return `${p.name}: a mission in the ${p.squad} category at ${SITE}, Don Bosco College, Mampetta. Date: ${v(p.date)}. Venue: ${v(p.venue)}. Fee: ${v(p.fee)}.`;
}
