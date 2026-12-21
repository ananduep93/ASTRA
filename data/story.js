/**
 * Every line of story copy on the site, in one place. Edit freely.
 *
 * EDITABLE = placeholder creative copy written for the mood; change it to
 * whatever the team wants. Nothing here is an event fact: dates, venues,
 * fees and rules stay "TBA" until the organisers confirm them.
 */
/* The programs section (right after the star-iris). */
export const programsCopy = {
  label: "Programs", // EDITABLE
  // Big kinetic headline: one array entry per line. The count comes from data/programs.js.
  headline: (count) => [`${count} programs.`, "Pick yours."], // EDITABLE
  // One short line under the title. Facts only: the college, the kind of fest, the year.
  subline: "Inter-college arts and tech fest, Don Bosco College, Mampetta, 2027.", // EDITABLE
  gridLabel: "All programs", // screen readers: the one grid of every mission (no category rows)
  open: "Register", // screen-reader hint on each card (a press opens the registration panel)
  entry: "Entry", // the facts line under each mission name: "Entry ₹100 · 1st ₹2,000"
  prizeTba: "Prize TBA", // ...when no prize is confirmed yet (short: one line at 360px)
};

/* The mission index (home flow): the featured programs, then a button to all of them. */
export const indexCopy = {
  label: "Programs", // EDITABLE
  subline: "Swipe the roster. Tap a program to register.", // EDITABLE
  sublineMouse: "Drag the roster. Click a program to register.", // EDITABLE (mouse screens)
  listLabel: "Featured programs",
  rowLabel: "All programs", // screen readers: the home row of every mission card
  prev: "Previous programs", // the row's arrow buttons (mouse screens)
  next: "Next programs",
  all: (n) => `All ${n} programs`, // the button after the last row (to /programs)
  browse: "Browse as cards", // opens the cards overlay
};

/* /programs: every mission, filterable by category. */
export const programsPageCopy = {
  title: (n) => `All ${n} programs`, // EDITABLE
  home: "Home",
  back: "Back", // the back button in the top bar's left corner (as the cards overlay's)
  homeCover: "ASTRA 2027", // the label on the transition cover going home
  filterLabel: "Filter by category",
  all: "All",
  listLabel: (cat) => (cat ? `${cat} programs` : "All programs"),
  count: (n) => `${n} ${n === 1 ? "program" : "programs"}`,
};

/* The cards overlay (Menu > Programs, or "Browse as cards"). */
export const cardsCopy = {
  label: "Programs, as cards",
  back: "Back",
  close: "Close the cards",
};

/* The program detail (a card expanded to full screen). Details stay TBA in data/programs.js. */
export const detailCopy = {
  label: "Programs",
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
  close: "Close program file",
  back: "Back", // touch screens: the Back button left of the mission number
  prev: "Previous program",
  next: "Next program",
  swipeHint: "Swipe for the next program", // EDITABLE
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
  programs: "Programs", // in the programs section
};

