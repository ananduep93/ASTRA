/**
 * PAGE CURTAIN (2026-12-21 redesign): a page change covers the screen with a stage-orange curtain
 * (components/Transition/PageCurtain.jsx, mounted in the root layout so it survives the switch
 * between the home layout and the /register layout), changes the page under it, then lifts.
 *
 *   goTo("/register?program=photography")  cover -> navigate -> lift (on the new path)
 *
 * Without the curtain mounted (or with reduced motion) it simply navigates.
 */
const EVENT = "astra:curtain";

export const curtainState = { busy: false };

/** Navigate to `href` behind the curtain. `label` shows small in the middle of the curtain. */
export function goTo(href, label = "") {
  if (typeof window === "undefined") return;
  if (curtainState.busy) return;
  window.dispatchEvent(new CustomEvent(EVENT, { detail: { href, label } }));
}

export const CURTAIN_EVENT = EVENT;
