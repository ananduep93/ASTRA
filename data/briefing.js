/**
 * The MISSION BRIEFING section (components/Briefing/Briefing.jsx) and the hero countdown.
 *
 * Copy is EDITABLE. Every FACT is derived from data/programs.js and data/site.js, never typed here:
 * the mission count, the prize pool (confirmed prizes only), the day's times, rooms and contacts.
 * Unconfirmed values stay TBA. No squads, no FAQ, no sponsors (2026-12-14).
 */
import { programs, EVENT_DATE, EVENT_VENUE, TBA } from "./programs.js";
import { prizeTotal } from "../lib/prizes.js";
import { site } from "./site.js";

export const briefingCopy = {
  kicker: "Mission briefing", // EDITABLE
  title: ["One day.", "Every mission."], // EDITABLE: one entry per line
  // Facts only: the kind of fest, the college, the day.
  intro: `ASTRA 2027 is the inter-college arts and tech fest of ${EVENT_VENUE}. Every mission runs on one day: ${EVENT_DATE}.`,

  countdown: {
    label: `T-minus to ${EVENT_DATE}`, // EDITABLE
    units: ["Days", "Hrs", "Min", "Sec"],
    live: "Mission day is here",
    over: "ASTRA 2027 has landed. See you next year.",
    short: (days) => (days > 0 ? `${days} ${days === 1 ? "day" : "days"} to go` : "Mission day"), // the hero line
  },

  stats: {
    missions: "Missions",
    prizes: "In confirmed prizes",
    prizesNote: (n) => `${n} ${n === 1 ? "mission's" : "missions'"} prizes still to be announced.`,
  },

  join: {
    title: "How to join", // EDITABLE
    steps: [
      { k: "01", head: "Pick a mission", body: "Browse the missions above and open the one you want." },
      { k: "02", head: "Register", body: "Fill in your details. You get a reference code: save it." },
      { k: "03", head: "Pay the fee", body: "Online, or in cash at the ASTRA registration desk." },
      { k: "04", head: `Report on ${EVENT_DATE}`, body: "Show your QR pass at the desk and you are in." },
    ],
    cta: "Register now",
    status: "Check your registration",
  },

  schedule: {
    title: "The day's run sheet", // EDITABLE
    note: "Times, rooms and contacts are from the mission files. The organisers may still change them.",
    tba: "Time TBA",
    call: (name) => `Call the ${name} coordinator`,
    where: "Where",
    maps: "Open in Google Maps",
  },
};

/* ------------------------------------------------------------------ facts */

export const MISSION_COUNT = programs.length;

/** Confirmed prize money in rupees, and how many missions have no prize announced yet. */
export const PRIZE_POOL = programs.reduce((sum, p) => sum + prizeTotal(p), 0);
export const PRIZES_PENDING = programs.filter((p) => prizeTotal(p) === 0).length;

let inr = null;
export const rupees = (n) => {
  inr ??= new Intl.NumberFormat("en-IN");
  return `₹${inr.format(n)}`;
};

const TIME_RE = /(?:([A-Za-z][\w-]*)\s+)?(\d{1,2}):(\d{2})\s*([AP]M)/g;
const minutesOf = (h, m, ap) => ((Number(h) % 12) + (ap === "PM" ? 12 : 0)) * 60 + Number(m);
/** "Don Bosco College, Mampetta (Bosco Auditorium)" -> "Bosco Auditorium" (null: no room given). */
const roomOf = (venue) => venue?.match(/\(([^)]+)\)\s*$/)?.[1] ?? null;
/** "73061 15610" -> "tel:+917306115610" (null when not a 10-digit Indian number). */
const telOf = (c) => {
  const d = String(c ?? "").replace(/\D/g, "");
  return d.length === 10 ? `tel:+91${d}` : null;
};

/**
 * The run sheet: one row per start time (a mission with two times, like E-Sports' BGMI and
 * E-Football, gets two rows), sorted by time; missions without a confirmed time come last.
 */
export const RUN_SHEET = (() => {
  const timed = [];
  const untimed = [];
  for (const p of programs) {
    const base = {
      id: p.id,
      name: p.name,
      room: roomOf(p.venue),
      contact: p.contact && p.contact !== TBA ? p.contact : null,
      tel: telOf(p.contact),
    };
    const times = p.time && p.time !== TBA ? [...p.time.matchAll(TIME_RE)] : [];
    if (!times.length) {
      untimed.push({ ...base, key: p.id, time: null, part: null, at: Infinity });
      continue;
    }
    for (const [, part, h, m, ap] of times) {
      timed.push({ ...base, key: `${p.id}-${h}${m}${ap}`, time: `${Number(h)}:${m} ${ap}`, part: part ?? null, at: minutesOf(h, m, ap) });
    }
  }
  timed.sort((a, b) => a.at - b.at || a.name.localeCompare(b.name));
  return [...timed, ...untimed];
})();

/** The run sheet grouped by start time: [{ key, time, rows }]; the missions without a time last. */
export const RUN_SLOTS = RUN_SHEET.reduce((slots, r) => {
  const key = r.time ?? "tba";
  const last = slots[slots.length - 1];
  if (last && last.key === key) last.rows.push(r);
  else slots.push({ key, time: r.time, rows: [r] });
  return slots;
}, []);

export const LOCATION = site.location;
