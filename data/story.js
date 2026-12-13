/**
 * Every line of story copy on the site, in one place. Edit freely.
 *
 * EDITABLE = placeholder creative copy written for the mood; change it to
 * whatever the team wants. Nothing here is an event fact: dates, venues,
 * fees and rules stay "TBA" until the organisers confirm them.
 */
/* The hero: a shortcut to the cards view (the scroll story stays the main way in). Not shown since
   2026-12-13: the top bar's "All programs" button does this now (components/Nav/TopNav.jsx). */
export const heroCopy = {
  cards: (n) => `Browse all ${n} missions`, // EDITABLE
};

/* The top bar (components/Nav/TopNav.jsx): [All programs] [Register]. */
export const navCopy = {
  label: "Main", // screen readers: "Main navigation"
  programs: "All programs", // EDITABLE
};

/* The programs section (right after the star-iris). */
export const programsCopy = {
  label: "Mission files", // EDITABLE
  // Big kinetic headline: one array entry per line. The count comes from data/programs.js.
  headline: (count) => [`${count} missions.`, "Pick yours."], // EDITABLE
  // One short line under the title. Facts only: the college, the kind of fest, the year.
  subline: "Inter-college arts and tech fest, Don Bosco College, Mampetta, 2027.", // EDITABLE
  gridLabel: "All missions", // screen readers: the one grid of every mission (no category rows)
  open: "Register", // screen-reader hint on each card (a press opens the registration panel)
};

/* The mission index (home flow): the featured programs, then a button to all of them. */
export const indexCopy = {
  label: "Mission index", // EDITABLE
  subline: "Scroll the roster. Tap a mission to register.", // EDITABLE
  listLabel: "Featured missions",
  all: (n) => `All ${n} missions`, // the button after the last row (to /programs)
  browse: "Browse as cards", // opens the cards overlay
};

/* /programs: every mission, filterable by category. */
export const programsPageCopy = {
  title: (n) => `All ${n} missions`, // EDITABLE
  home: "Home",
  back: "Back", // the back button in the top bar's left corner (as the cards overlay's)
  homeCover: "ASTRA 2027", // the label on the transition cover going home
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
    { key: "prizes", label: "Prizes" }, // 1st / 2nd rows from data/programs.js (lib/prizes.js)
    { key: "rules", label: "Rules" },
  ],
  prizesSoon: "Prizes announced soon",
  hostedBy: (who) => `Hosted by ${who}`,
  register: "Continue to register",
  caseFile: "Case file", // EDITABLE: the dossier head on phones ("Case file 03 · Arts")
  registerSoon: "Opens soon",
  close: "Close mission file",
  back: "Back", // touch screens: the Back button left of the mission number
  prev: "Previous mission",
  next: "Next mission",
  swipeHint: "Swipe for the next mission", // EDITABLE
};

/* Menu labels. */
export const menu = {
  open: "Open menu",
  close: "Close menu",
  title: "Navigate the story",
  home: "Home",
  programs: "Programs",
};

/* HUD status text (top right). */
export const hudStatus = {
  searching: "Connecting…", // until the logo has arrived in the corner
  programs: "Mission files", // in the programs section
};

