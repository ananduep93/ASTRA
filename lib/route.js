/**
 * Which page of the one-canvas site is showing, without React state (like lib/detail.js).
 *
 * The site has two pages that share ONE fixed 3D canvas (app/(site)/(world)/layout.js keeps it
 * mounted across both, it is never remounted):
 *   "home"      /            the story (hero, featured mission index, finale, footer)
 *   "programs"  /programs    all 15 missions (+ /programs/<slug>: the same page with that detail open)
 *   "register"  /register    registration, a full-screen page over the rest (lib/registerRoute.js)
 *
 * components/Route/RouteSync.jsx keeps routeState current and registers `navigate` (Next's router).
 * lib/journey.js reads `page`: off home the scene simply holds (no hero, no finale).
 * No three.js here.
 */
function pageOfPath(pathname) {
  if (pathname?.startsWith("/programs")) return "programs";
  if (pathname?.startsWith("/register")) return "register";
  return "home";
}
const startPage = typeof window === "undefined" ? "home" : pageOfPath(window.location.pathname);

export const routeState = {
  page: startPage, // "home" | "programs" | "register"
  first: startPage, // the page this tab first loaded (the emblem intro only ever plays on a first load of home)
  homeY: 0, // scroll y on home when it was left (Back restores it)
  programsY: 0, // scroll y on /programs when it was left
  lastNav: "push", // "pop" once the browser's Back / Forward fires (popstate), "push" again after RouteSync reads it
  leaving: false, // a page transition is playing out (lib/pageTransition.js)
  arriving: null, // { at, from } set when a new page has just mounted (the transition's second half)
  after: null, // something to do once home has laid out ("finale": the menu's Finale item from /programs)
  navigate: null, // (href, { replace }) => void, registered by RouteSync (Next's router)
};

export const ROUTE_EVENT = "astra:route";
/** The page transition let go of the page (lib/pageTransition.js): real layout again, measure now. */
export const SETTLED_EVENT = "astra:route-settled";
/**
 * True while a page transition holds the page's DOM as a fixed, tilted sheet: boxes measured
 * then are not the page's real layout (sections must not publish them).
 */
export const routeHeld = () => typeof document !== "undefined" && document.documentElement.classList.contains("route-held");

/**
 * Each page's scroll y, kept current while it shows (Back restores it). Read continuously because
 * Next swaps the page inside its own popstate handler, before any listener here could run.
 */
if (typeof window !== "undefined") {
  // Back / Forward: the browser's own signal, not a guess from timing (a slow phone can take
  // seconds to swap a page, which used to read as Back and restore an old scroll position).
  // A step inside the same page (the cards view's #hash) is not a page change: left alone.
  window.addEventListener("popstate", () => {
    if (pageOfPath(window.location.pathname) !== routeState.page) routeState.lastNav = "pop";
  });
  window.addEventListener(
    "scroll",
    () => {
      if (routeState.leaving || document.documentElement.classList.contains("route-held")) return;
      if (routeState.page === "home") routeState.homeY = window.scrollY;
      else if (routeState.page === "programs") routeState.programsY = window.scrollY;
      // /register scrolls inside its own screen: the window keeps the page behind it as it was.
    },
    { passive: true }
  );
}

/** The menu's category rows while on /programs: { cat } ("Tech", ...), the page changes its filter. */
export const CAT_EVENT = "astra:cat";

/** "/programs", "/programs/<slug>" -> "programs"; "/register" -> "register"; everything else in this group -> "home". */
export const pageOf = (pathname) => pageOfPath(pathname);

export const onHome = () => routeState.page === "home";

/** /programs/<slug> -> slug (or null). */
export function slugOf(pathname) {
  const m = /^\/programs\/([^/?#]+)/.exec(pathname ?? "");
  return m ? decodeURIComponent(m[1]) : null;
}

/**
 * The SHOWING element for a selector. Next keeps the page you left mounted but hidden
 * (display: none, React Activity), so home and /programs can both be in the DOM: a plain
 * querySelector may return the hidden page's copy (same ids and classes).
 */
export function shown(selector) {
  if (typeof document === "undefined") return null;
  for (const el of document.querySelectorAll(selector)) if (el.getClientRects().length) return el;
  return null;
}
/** Every showing element for a selector (see shown). */
export const allShown = (selector) => [...document.querySelectorAll(selector)].filter((el) => el.getClientRects().length);
