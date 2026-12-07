/**
 * Every line of story copy on the site, in one place. Edit freely.
 *
 * EDITABLE = placeholder creative copy written for the mood; change it to
 * whatever the team wants. Nothing here is an event fact: dates, venues,
 * fees and rules stay "TBA" until the organisers confirm them.
 */
/* Opening: types in under the ASTRA 2027 headline once the stars have formed it. */
export const transmission = {
  line: "Signal detected.", // EDITABLE
};

/* The programs section (right after the star-iris). */
export const programsCopy = {
  label: "Mission files", // EDITABLE
  // Big kinetic headline: one array entry per line. The count comes from data/programs.js.
  headline: (count) => [`${count} missions.`, "Pick yours."], // EDITABLE
  // One short line under the title. Facts only: the college, the kind of fest, the year.
  subline: "Inter-college arts and tech fest, Don Bosco College, Mampetta, 2027.", // EDITABLE
  // One rail per category: "Arts", "6 programs". (The key keeps its code name; the text never says "squad".)
  squadTitle: (squad) => `${squad}`,
  count: (n) => `${n} ${n === 1 ? "program" : "programs"}`,
  railLabel: (squad) => `${squad} programs, swipe or use the arrow keys`, // screen readers
  prev: (squad) => `Previous ${squad} program`,
  next: (squad) => `Next ${squad} program`,
  open: "Open mission file", // screen-reader hint on each card
};

/* The mission index (home flow): all 15 programs in one list. */
export const indexCopy = {
  label: "Mission index", // EDITABLE
  subline: "Scroll the roster. Tap a mission for its file.", // EDITABLE
  listLabel: "Featured missions",
  all: (n) => `All ${n} missions`, // the button after the last row (to /programs)
  browse: "Browse as cards", // opens the cards overlay
};

/* /programs: every mission, filterable by category. */
export const programsPageCopy = {
  title: (n) => `All ${n} missions`, // EDITABLE
  filterLabel: "Filter by category",
  all: "All",
  listLabel: (cat) => (cat ? `${cat} missions` : "All missions"),
  count: (n) => `${n} ${n === 1 ? "mission" : "missions"}`,
};

/* The cards overlay (Menu > Programs, or "Browse as cards"). */
export const cardsCopy = {
  label: "Mission files, as cards",
  back: "Back",
  close: "Close the cards",
};

/* The program detail (a card expanded to full screen). Details stay TBA in data/programs.js. */
export const detailCopy = {
  label: "Mission file",
  fields: [
    { key: "date", label: "Date" },
    { key: "venue", label: "Venue" },
    { key: "fee", label: "Fee" },
    { key: "rules", label: "Rules" },
  ],
  register: "Register",
  registerSoon: "Opens soon",
  close: "Close mission file",
  prev: "Previous mission",
  next: "Next mission",
  swipeHint: "Swipe or use the arrows for the next mission", // EDITABLE
};

/* Menu labels. */
export const menu = {
  open: "Open menu",
  close: "Close menu",
  title: "Navigate the story",
  home: "Home",
  programs: "Programs",
  finale: "Finale / Register",
};

/* HUD status text (top right). */
export const hudStatus = {
  searching: "Signal: searching", // before the opening line has played
  programs: "Mission files", // in the programs section
  inbound: "All missions: inbound", // finale, while the dots gather
  online: "All missions: online", // finale, once the wordmark has formed
};

/* The finale after the programs. */
export const finale = {
  line: "Fifteen missions. One sky.", // EDITABLE
  cta: "Registration opens soon", // stays disabled until the real form (Phase 7)
};
