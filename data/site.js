/**
 * Site-wide text and links: the nav, the menu panel, the footer and the intro
 * skip. Edit freely. Nothing here is invented: every unconfirmed fact (date,
 * venue, fee, contacts, socials, sponsors) stays empty until the organisers
 * confirm it.
 *
 * EMPTY VALUES:
 *  - facts (date, venue): an empty value is SHOWN as "TBA"
 *  - contacts and socials: an empty `href` / `value` HIDES that entry
 *    (and the whole group when all of its entries are empty)
 *  - sponsors: empty list -> "Sponsors: coming soon"
 */
export const TBA = "TBA";

/**
 * Registration MASTER switch. While false every Register button is disabled ("Opens soon")
 * and /register only offers the status check. Each program must ALSO be opened in the
 * database (programs.registration_open), which needs its fee and team size confirmed.
 */
export const REGISTRATION_OPEN = true;
export const REGISTRATION_URL = "/register"; // our own form (app/register). Still off until REGISTRATION_OPEN = true.

/**
 * "Pay by UPI QR" (scan the college QR, then send the UTR). One switch for the site AND the server:
 * while it is false the pay step hides the choice and /api/register/payment refuses UTRs, so nobody
 * can send made-up ones (a sent UTR counts as a seat until an admin rejects it).
 */
export const UPI_QR_ON = false;

/** True when Register should be a real, working link. */
export const registrationLive = () => REGISTRATION_OPEN && REGISTRATION_URL.trim() !== "";

export const site = {
  name: "ASTRA 2027",
  college: "Don Bosco College, Mampetta",
  tagline: "Inter-college arts and tech fest · Don Bosco College, Mampetta",
  status: "Registration opens soon", // shown while REGISTRATION_OPEN is false

  register: {
    label: "Register",
    soon: "Opens soon",
    srSoon: "Register, opens soon (not available yet)", // screen readers, disabled state
  },

  // The countdown's target (components/Briefing/Countdown.jsx): the START of the event day in
  // India time. The day (February 5) is confirmed; the opening time is not, so it counts to midnight.
  eventStart: "2027-02-05T00:00:00+05:30",

  // Shown as "TBA" while empty. Fill in only once confirmed.
  facts: [
    { label: "Date", value: "February 5" },
    { label: "Venue", value: "Don Bosco College, Mampetta" },
    // No Fee row (removed 2026-12-12): each mission card shows its own fee.
  ],

  // Hidden while empty. Example once confirmed: { label: "Email", value: "astra@...", href: "mailto:astra@..." }
  contacts: [
    { label: "Email", value: "", href: "" },
    { label: "Phone", value: "", href: "" },
  ],

  // The college's full postal address, for the policy pages (data/legal.js; Razorpay checks it).
  // Shown as "TBA" while empty. Fill in only once confirmed.
  address: "",

  // Hidden while empty. Example: { label: "Instagram", href: "https://instagram.com/..." }
  socials: [
    { label: "Instagram", href: "" },
    { label: "YouTube", href: "" },
  ],

  // The fest coordinators (given by the organisers 2026-12-08). Names only: no phone numbers until
  // they are confirmed for publishing.
  coordinators: ["Liju Joseph", "Vidhya", "Akshaya", "Rabith", "Santhosh"],

  // Where: the college. A Google Maps search for its name (no street address is invented here).
  location: {
    name: "Don Bosco College",
    place: "Mampetta",
    query: "Don Bosco College, Mampetta",
    mapsHref: "https://www.google.com/maps/search/?api=1&query=Don+Bosco+College+Mampetta",
    embedHref: "https://www.google.com/maps?q=Don+Bosco+College+Mampetta&output=embed",
  },

  sponsors: [], // names, once confirmed
  sponsorsSoon: "Sponsors: coming soon",

  credits: "Made for ASTRA 2027.", // EDITABLE
};

/** Top bar text (components/Nav/NavBar.jsx). */
export const navCopy = {
  programs: "Programs", // EDITABLE: the link to every mission, left of Register
};

/** Menu panel text (the big item labels live in data/story.js `menu`). */
export const menuCopy = {
  label: "Menu", // the word next to the icon (desktop)
  closeLabel: "Close",
  squads: "The roster",
  squadJump: (squad) => `${squad} programs, on the all programs page`,
  // The briefing panel beside the menu items (dates, place, people): facts from `site` above only.
  briefing: "Briefing",
  when: "When",
  where: "Where",
  maps: "Open in Google Maps",
  coordinators: "Coordinators",
  contact: "Contact",
  follow: "Follow",
  status: "Check your registration",
  statusHint: "Reference code + mobile number",
  count: (n) => `${n} ${n === 1 ? "program" : "programs"}`,
};

/** Footer text. */
export const footerCopy = {
  squads: "The roster",
  details: "Program details",
  coordinators: "Coordinators",
  location: "Find us",
  maps: "Open in Google Maps",
  contact: "Contact",
  follow: "Follow",
  backToTop: "Back to top",
  count: (n) => `${n} ${n === 1 ? "program" : "programs"}`,
};

// The quiet hint under the hero once the intro has finished (components/Story/ScrollCue.jsx).
export const scrollCueCopy = {
  label: "Scroll", // EDITABLE
};

// The button under the emblem that starts the site (components/Story/EnterGate.jsx).
export const enterCopy = {
  label: "Enter ASTRA", // EDITABLE
  sr: "Enter ASTRA 2027",
};

/** Helpers: value or TBA; entries with content only. */
export const orTBA = (v) => (v && String(v).trim() ? v : TBA);
export const filled = (list, key = "href") => list.filter((x) => x[key] && String(x[key]).trim());
