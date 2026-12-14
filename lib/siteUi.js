/**
 * Small shared state for the site chrome (nav, menu, footer, intro skip), like
 * lib/scrollStore.js: plain objects read inside gsap.ticker, no React re-renders.
 * No three.js in here.
 */
import { scrollState, getLenis, startTrip } from "./scrollStore";
import { storyStatus } from "./storyStatus";
import { toVh, whitenessAt, toProgress, HERO_END, programsScrollY, indexLeash } from "./journey";

/** The footer's top edge in screen px (Infinity while it is below the screen). Footer.jsx writes it. */
/** `scale` / `originY`: the finale receding under the rising footer (1 = not receding); the 3D scene
 *  applies it as a camera view offset (components/World/Scene.jsx), the DOM as a transform. */
export const footerUi = { top: Infinity, scale: 1, originY: 0.5 };

/**
 * The menu's hold on the page while it is open (components/Menu/Menu.jsx writes it):
 *  paused  the 3D canvas does not render (components/World/Scene.jsx)
 *  frozen  DOM tickers that read element positions stand still (the page is tilted,
 *          so its rects are not real): mission index, footer
 */
export const menuUi = { paused: false, frozen: false };

/**
 * covering: the opaque "Last year at ASTRA" section fills the whole screen, so nothing of the 3D
 * scene shows and it skips its frames (components/Memories/Memories.jsx writes it).
 */
export const memoriesUi = { covering: false };

/** The same for the opaque "Mission briefing" section (components/Briefing/Briefing.jsx writes it). */
export const briefingUi = { covering: false };

/** Fired to end the opening at once (Skip intro, a menu jump): Transmission.jsx listens. */
export const SKIP_EVENT = "astra:skip-intro";

/**
 * "light" when the screen behind the top bar is white (the star-iris flash, or the
 * footer covering the bar), else "dark". `barPx` = how far down the bar reaches.
 */
export function chromeTone(barPx = 60) {
  const live = typeof document !== "undefined" && document.documentElement.dataset.world === "live";
  if (footerUi.top <= barPx * 0.5) return "light";
  return live && whitenessAt(toVh(scrollState.smooth)) > 0.5 ? "light" : "dark";
}

/**
 * Jump the page AND the scene somewhere at once (behind something opaque: the
 * menu panel, the skip veil). No glide, no pacing; the leash is skipped for that frame.
 */
export function jumpTo(y, sceneProgress) {
  // A jump is not a scroll: drop the mission index's leash (it may be stale, e.g. frozen under the
  // menu), or it would pull the page straight back. The index re-arms it on its next frame.
  indexLeash.on = false;
  const lenis = getLenis();
  if (lenis) lenis.scrollTo(y, { immediate: true, force: true });
  else window.scrollTo(0, y);
  startTrip(sceneProgress, 0.01, (t) => t);
}

/**
 * End the opening (comet + typed line) at once: the HUD mark shows, nothing replays.
 * { finish: true } (the Skip button during the logo arrival): the arrival plays out quickly instead.
 */
export function endIntro(opts = {}) {
  window.dispatchEvent(new CustomEvent(SKIP_EVENT, { detail: opts }));
  markIntroSeen();
}

/** Page y + scene progress of the mission index start (its header at the top, the scene held black). */
export const indexStart = () => ({ y: programsScrollY(), scene: toProgress(HERO_END) });

/* ------------------------------------------------------------ intro memory */
// sessionStorage can throw (private mode, blocked site data): every access is guarded.
const SEEN_KEY = "astra:intro-seen";
let seenCache = null;

/** True if the intro already played (or was skipped) in this browser tab session. Read once per load. */
export function introSeen() {
  if (seenCache !== null) return seenCache;
  try {
    seenCache = window.sessionStorage.getItem(SEEN_KEY) === "1";
  } catch {
    seenCache = false;
  }
  return seenCache;
}

/** Remember that the intro was seen (the NEXT load in this session gets the short version). */
export function markIntroSeen() {
  try {
    window.sessionStorage.setItem(SEEN_KEY, "1");
  } catch {
    /* storage blocked: the full intro plays again next time, nothing breaks */
  }
}

/** Debug / tests. */
export const introState = () => ({ seen: introSeen(), transmission: storyStatus.transmission });
