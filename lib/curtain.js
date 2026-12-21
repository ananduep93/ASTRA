/**
 * PAGE CURTAIN (2026-12-21 redesign): a page change covers the screen with a stage-orange curtain
 * (components/Transition/PageCurtain.jsx, mounted in the root layout so it survives the switch
 * between the home layout and the /register layout), changes the page under it, then lifts.
 *
 *   goTo("/register?program=photography")  cover -> navigate -> lift (on the new path)
 *
 * Without the curtain mounted (or with reduced motion) it simply navigates.
 */
import { markFromSite, REGISTER_PATH } from "./registerRoute";

const EVENT = "astra:curtain";

export const curtainState = { busy: false };

/** Navigate to `href` behind the curtain. `label` shows small in the middle of the curtain. */
export function goTo(href, label = "") {
  if (typeof window === "undefined") return;
  if (curtainState.busy) return;
  // Into /register from a page of this site: its Back and Close then return here (to the card
  // that was pressed), not to home.
  if (href.startsWith(REGISTER_PATH) && window.location.pathname !== REGISTER_PATH) markFromSite();
  window.dispatchEvent(new CustomEvent(EVENT, { detail: { href, label } }));
}

export const CURTAIN_EVENT = EVENT;
