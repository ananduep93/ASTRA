/**
 * Shared state of the MISSION INDEX and the CARDS overlay, without React state
 * (like lib/detail.js). No three.js in here.
 *
 * indexState is written every frame by components/Programs/MissionIndex.jsx and
 * read by components/World/ProgramField.jsx:
 *  on        the index is on screen and readable: the live shape should show
 *  id        the active program (the row nearest the centre of the list area)
 *  rect      the shape area as it sits when stuck { left, top, width, height } (screen px):
 *            shapes are sampled for this box (so the cache hits on every later visit)
 *  offsetY   px the shape area is away from its stuck place right now (entering / leaving)
 *  version   bumps when `id` changes (tests read `formed` against it)
 *  formed    the canvas sets this to `version` once that shape is fully formed
 *  near      the index is on screen or about to be: the canvas pre-samples the 15 shapes
 */
// lanyard: the stage's hanging poster card runs (components/Programs/PosterLanyard.jsx): poster rows show it, not dots.
export const indexState = { on: false, id: null, rect: null, offsetY: 0, version: 0, formed: -1, near: false, lanyard: false, decay: false, pos: 0, drag: 0 }; // pos: where the list is, in rows (float; MissionGallery follows it); drag: a finger's sideways pull, px (touch)

/** Set the active program (bumps the version only on a real change). */
export function setIndexActive(id) {
  if (id === indexState.id) return;
  indexState.id = id;
  indexState.version += 1;
}

/** The cards overlay (the old rails, under Menu > Programs): open or not. */
export const overlayUi = { open: false };

export const CARDS_EVENT = "astra:cards";
export const CARDS_HASH = "#programs/rails";

/** Ask the cards overlay to open (true) or close (false). */
export function setCards(open) {
  window.dispatchEvent(new CustomEvent(CARDS_EVENT, { detail: { open } }));
}
