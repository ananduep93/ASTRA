/**
 * Shared motion config. Every animation (GSAP tweens, CSS transitions, the 3D
 * camera) takes its easing, duration and stagger from here. Values come from
 * lib/theme.js so there is only one source.
 */
import { eases, durations, staggers, tones as TONE } from "./theme";

// GSAP-ready names: gsap.to(el, { ease: ease.out, duration: duration.base })
export const ease = Object.fromEntries(Object.entries(eases).map(([k, v]) => [k, v.gsap]));
export const cssEase = Object.fromEntries(Object.entries(eases).map(([k, v]) => [k, v.css]));
export const duration = durations;
export const stagger = staggers;

/**
 * SCROLL FEEL, in one place (Lenis + the scene pace + the mission index).
 * Measured before this pass (Playwright, 1280x720): one wheel notch (deltaY 100)
 * moved the page 200px; Lenis lerp 0.1, wheelMultiplier 1, touchMultiplier 1,
 * syncTouch false; scene cap 20 story vh/s = 144px of page per second of scene
 * time on desktop (182px on a 360px phone); an index row was 21vh of scroll
 * (14.5vh on phones); the finale was 260 story vh.
 */
export const scrollConfig = {
  // Share of the remaining distance covered each frame: lower = smoother, longer glide.
  // Phase C: back to Lenis' own default (0.1). Measured at 0.085: 90% of a wheel tick's
  // movement took ~460ms (it read as "the page hardly moves"); at 0.1 it is ~360ms.
  lerp: 0.1,
  // Phase C: 1 (Lenis' default): one wheel notch (deltaY 100) moves the page 100px.
  // At 0.7 a notch moved 70px, which made the first scrolls feel dead.
  wheelMultiplier: 1,
  // Only used where Lenis drives touch (syncTouch). Phones keep NATIVE touch scrolling
  // (syncTouch false), so their speed is set by the scroll lengths and the leash below.
  touchMultiplier: 1.1,
};

// Shared scroll value smoothing (used by both the DOM and the 3D scene).
export const scrollSmoothing = {
  damping: 8, // how fast the smoothed value catches the real one (higher = snappier)
  maxDelta: 0.1, // cap per-frame time (s) so a tab switch never causes a jump
};

/**
 * GUIDED PACE. The page scrolls freely, but the SCENE (canvas, text reveals,
 * HUD, menu state: everything that reads scrollState.smooth) plays back at
 * most this fast, so a hard flick can't race through the story unseen. It
 * catches up smoothly; the HUD shows a thin "syncing" line while it is behind.
 * Desktop and touch alike. Reduced motion: no pacing.
 */
export const pacing = {
  // Max scene speed in STORY vh per second (hero and finale). Given in vh, not as a
  // share of the page, so it stays the same whatever the page length: the hero
  // (journey.heroVh) takes at least ~9s, the finale (finale.vh) at least ~13s.
  maxVhPerSecond: 20,
  // The page is already past the transition while the scene is not: the star field
  // BEFORE the star-iris goes by this fast (story vh/s); the flash itself always plays
  // at maxVhPerSecond. Also the speed of a return from the finale to the programs.
  // The programs section itself is never paced: the scene holds there.
  catchUpVhPerSecond: 300,
  // Gap (scene progress) between where the scene is and where it belongs, above which the HUD shows "syncing".
  syncFrom: 0.004,
  syncFull: 0.08, // gap at which the syncing line is full width
};

/**
 * Touch devices (phones, tablets). Touch scrolling stays native (Lenis does
 * not take it over); we only make the page longer and the shared value calmer.
 * Detected with TOUCH_QUERY, the same media query used in globals.css.
 */
export const TOUCH_QUERY = "(pointer: coarse)";
export const touchScroll = {
  // Page scroll length on touch vs desktop (1 = same as desktop). 1.2 = 20% more finger
  // travel for the same story. Was 1.6, which felt too slow on a real phone.
  lengthMultiplier: 1.2,
  // How fast the story catches up with the finger (higher = more responsive). Desktop is 8.
  // Was 4 (twice the desktop smoothing); 6 halves that extra smoothing so swipes feel responsive.
  damping: 6,
  // (The scene speed cap is the same as desktop now: see `pacing` above.)
};

/**
 * HERO: on load the stars assemble "ASTRA 2027" by themselves (time-based
 * intro). Scroll then takes over from the assembled state: hold, camera flies
 * through, the star-iris turns the world white, and the flight ends exactly as
 * the white settles (the programs section is already rising by then).
 * Timeline ranges are [start, end] in HERO progress: 0 at the top of the page,
 * 1 when the hero flight ends (after journey.heroVh of scrolling).
 * Speeds are per SECOND (time-based: 60Hz and 120Hz screens look the same).
 */
export const hero = {
  intro: {
    duration: 2.5, // seconds for the stars to assemble ASTRA 2027 on load
    fadeIn: 0.8, // seconds for the stars to fade in at the start of the intro
    skipFadeIn: 0.35, // reloaded mid-page: no intro, dots just fade in at the right state
    skipAbove: 0.01, // scroll progress above which a reload skips the intro
    replayDuration: 1.8, // seconds: menu Home forms the headline again (full brightness from the first frame)
    redIn: [0.7, 1.0], // share of the intro over which the red accents appear
    shimmerIn: [0.75, 1.0], // share of the intro over which the shimmer starts
  },

  timeline: {
    hold: [0.0, 0.18], // assembled letters hold (scrolling here also finishes the intro)
    shimmerOut: [0.11, 0.29], // shimmer stops as the camera starts to push
    camera: [0.18, 1.0], // one eased camera move: through the letters, to where the camera rests
    stream: [0.18, 1.0], // letters dissolve and stream past the camera
    // The letters have streamed past the camera by about 0.52; the star-iris opens right
    // after (no dead black stretch), then the white fades evenly back to black. The hero
    // (and the paced story) ends where the fade ends; the camera's remaining flight is
    // never seen (the black programs section covers the canvas from there).
    invert: [0.54, 0.68], // background black -> white: the star-iris opens (about 1.2s at the normal pace)...
    fade: [0.68, 0.75], // ...then the white fades evenly back to black (about 0.6s): the hero ends here
    // Once the white has peaked, the fade to black PLAYS by time (this many seconds, linear in
    // story vh, eased by the tone curve), whatever the scroll does: stopping inside the fade
    // window used to hold a flat grey. Scrolling back above the peak plays it in reverse.
    fadeSeconds: 0.6,
  },

  particles: {
    ambientEvery: 8, // every 8th particle stays a background star (~12%)
    redEvery: 25, // every 25th letter particle turns red (~4%)
    size: 0.03, // world units; letters
    starSize: 0.024, // world units; background stars
    redSize: 0.05, // world units; red accents read a touch bigger
    maxPointPx: 24, // cap for points very close to the camera
  },

  scatter: {
    near: 5, // closest scattered star to the start camera (world units)
    far: 40, // furthest
    letterSize: 0.55, // letter particles are this much smaller while scattered...
    letterAlpha: 0.5, // ...and this much dimmer, so the opening sky stays calm
  },

  path: {
    stagger: 0.35, // share of the form range used to stagger particle departures
    curl: 0.9, // sideways bow on the way to the letter (world units)
    swirl: 1.4, // radians of spiral on the way in
  },

  idle: {
    driftAmp: 0.05, // world units the scattered stars float
    driftSpeed: 0.12, // radians per second of that float (one cycle ~ 52s)
    shimmerAmp: 0.012, // world units the assembled letters shimmer
    shimmerSpeed: 1.6, // radians per second of the shimmer
  },

  stream: {
    spread: 5, // how far letters scatter outward as the camera passes
    depth: 16, // how far they rush toward / past the camera
  },

  camera: { fov: 50, startZ: 10 },
  fog: { near: 12, far: 55 }, // points fade out between these distances

  resampleDebounceMs: 200, // re-sample letter / roster positions this long after a resize
  resampleRetryMs: 900, // until the letters have been sampled once, look for them this often (self-heal)
};

/**
 * STAR-IRIS: the hero's black -> white change (hero.timeline.invert) opens
 * through the ASTRA logo's silhouette instead of a circle: a small star at the
 * centre grows until white fills the screen, with a thin red edge glow and one
 * red shockwave ring. Values are shares of that invert range (0..1).
 */
export const iris = {
  startScale: 0.04, // logo height at the start, in screen heights
  endScale: 3.2, // ...and at the end: the logo just covers the whole screen (the flash peak), then the fade to black
  // < 1: the star's AREA grows evenly (area ~ scale^2), so the screen brightens smoothly
  // with no sudden jump (handoff.maxLumaStepPerFrame).
  growPower: 0.6,
  fill: [0.3, 0.95], // the logo's inner gaps close gradually as the star swells
  // (the aperture edge is cut at mask level 0.5, about one screen pixel wide, in the shader)
  glow: 0.9, // strength of the thin red edge line
  glowPx: 2.5, // its width in screen pixels (the same at every scale)
  glowFade: 0.75, // the line rises and fades over this first part of the transition
  ring: [0.12, 0.7], // the shockwave ring travels across this part of the transition
  ringWidth: 0.005, // in screen heights (thin)
  ringStrength: 0.75,
  ringReach: 1.3, // how far it travels (screen heights from the centre)
};

/**
 * HANDOFF hero -> programs: the star-iris is a short white flash (hero.timeline
 * invert, then fade) that settles into the black programs section.
 * Checked by the Playwright luminance scan (scripts in the verification notes):
 */
export const handoff = {
  // Max change of the screen's mean brightness (0..1) between two frames when the
  // scene moves at its normal pace (pacing.maxVhPerSecond at 60 fps): no hard cut.
  maxLumaStepPerFrame: 0.05,
  maxPlainWhiteVh: 15, // longest stretch of plain white (no shape, no text) allowed at the peak
  // The programs section starts rising this many story vh before the flash has faded to
  // black (scroll 1:1). It stays see-through and empty until then, so the flash plays
  // undisturbed behind it, and its header is already in place as the screen settles black.
  overlapVh: 62,
  revealAt: 0.5, // share of the fade after which the (white) header and rows may reveal
  // LEASH: the real scroll position may run at most this far (vh) ahead of where the
  // paced scene is allowed to be; a faster flick is stopped there until the scene
  // catches up, so nothing (the iris, the programs header) can be skipped.
  leashVh: 30,
};

/**
 * WORLD after the hero: the camera rests where the hero flight ends while the
 * programs section (a normal page section) is read, then glides to the finale.
 */
export const journey = {
  heroVh: 170, // scroll from the top until the end of the hero flight (= the white has settled, the programs start)
  holdCenter: [0, 0, -22], // the point the camera faces when the hero flight ends
  viewDistance: 6, // the camera holds this far in front of what it faces (also the detail shape plane)
  arcLift: 2.5, // the glide to the finale bows upward by this much at its midpoint
  programsTone: TONE.black, // background after the star-iris flash: the programs (and the detail) are black
  toneSwap: [0.3, 0.7], // part of the glide into the finale during which it turns black again

  // The shape dots (one point cloud: the finale logo and the program detail shapes).
  field: {
    size: 0.024, // world units per dot
    stagger: 0.3, // share of each morph used to stagger dots (so they don't all move at once)
    cloudRadius: 1.3, // the loose cloud a detail shape gathers from
    framePadding: 0.06, // empty margin inside the shape area
  },

  // How the dots arrive in the program detail: one personality per squad.
  signatures: {
    Arts: { curl: 0.16, swirl: 2.4 }, // a gentle ink-like curl (softened: it read as a wave)
    Tech: { grid: 0.14 }, // snap to a grid while a scan line sweeps across
    Gaming: { jitter: 0.5, pixel: 0.12, steps: 6 }, // blocky pixel glitch (square dots)
    Business: { stagger: 0.5 }, // drop to a baseline, then rise like bars, left to right
    Fun: { burst: 1.2, fall: 0.9 }, // confetti bursts out, falls and settles
    "Social Work": { curl: 0.1, swirl: 1.6 }, // a calmer version of the curl: the dots gather in gently
  },
};

/**
 * PROGRAMS: the section right after the star-iris, one horizontal rail per
 * squad. Normal page scrolling; the header and rows reveal from the REAL screen
 * position once the star-iris has finished.
 */
export const programs = {
  headAt: 0.95, // the header reveals once its top is this far down the screen (share of the height)
  revealAt: 0.92, // a card rises in once its top is this far down the screen
  cardStagger: staggers.tight * 1.5, // lead-in per grid column, so a row rises left to right
  // Mouse hover on a mission tile (never on touch; off with reduced motion):
  tile: {
    lift: -6, // px the card rises
    tiltMax: 5, // degrees toward the cursor at the card's edge
    perspective: 900, // px: depth of the tilt
  },
  // Scroll-linked motion on the all-missions page (transforms and opacity only; off with reduced motion):
  scroll: {
    rise: 64, // px a card rises as it reveals (phones: half)
    zoomFrom: 1.28, // a card's picture settles from this scale as it is wiped in
    imageShift: 9, // % the picture drifts inside its frame between the screen's bottom and top
    columnDrift: [0, 0.1, 0.04, 0.12, 0.02], // desktop only: per column, px of drift per px from the screen centre
    skewPerPxPerSecond: 0.0011, // the grid leans with the scroll speed...
    skewMax: 3, // ...up to this many degrees (phones: half)...
    skewSettle: 7, // ...and settles back this fast (per second)
    headLag: 0.35, // the header moves up at this share of the scroll (parallax) and fades out
    bandSpeed: 40, // px/s the name band drifts on its own...
    bandScroll: 0.6, // ...plus this share of the scroll distance
  },
};

/**
 * MISSION INDEX: the home flow's list of all 15 programs (after the star-iris).
 * Normal page scrolling. The row nearest the centre of the list area is active;
 * the live shape (shared dot canvas) morphs to its program with the squad's signature.
 */
// The home page's programs ROW (components/Programs/MissionRow.jsx, 2026-12-17): every mission's
// card in one sideways row (native scroll-snap: swipe on touch, drag or arrows with a mouse). It
// takes no page scroll of its own: scrolling up / down goes straight on to the next section.
export const missionRow = {
  dragClickMs: 250, // a mouse press that dragged the row is not a click for this long after
  dragPx: 6, // px a mouse must move before a press becomes a drag
  arrowCards: 2, // cards one arrow press moves
  // DRIFT (2026-12-18, the React Bits CircularGallery autoScroll idea): the home gallery glides through
  // the missions by itself, back and forth, while it is on screen. The page scroll never moves it.
  drift: {
    speed: 0.25, // cards per second (one mission every 4 s)
    resume: 3, // seconds after a swipe / drag / arrow / key before it drifts again
  },
};

export const missionIndex = {
  // The stage beside the list shows a plain CARD for the active mission (components/Programs/
  // MissionCard.jsx); the dot shapes, lanyard and decay card are off (2026-12-10). false: back to dots.
  cards: true,
  // The mission GALLERY (components/Programs/MissionGallery.jsx, adapted from React Bits
  // CircularGallery): every mission's card on a gentle arc behind the section; the page scroll turns
  // it so the active mission's card rests in the centre. false: the single card beside the list.
  gallery: {
    on: true,
    itemSize: 0.92, // card height: this x 60% of the section's height (capped to fit the width)
    aspect: 0.75, // portrait 3:4, like the cards themselves
    gap: 0.16, // space between cards, a share of the card width
    bend: 2.2, // the arc: cards lower and turn away towards the edges
    radius: 0.035, // corner radius, a share of the card's shorter side
    centerY: 0.08, // the centre card sits this share of the height above the middle (names go under it)
    centerYTall: 0.15, // the same on tall (portrait, phone) screens: the card higher, more room for the text under it
    // /programs on tall (phone) screens: the card fits between the title + filter chips and the mission name.
    band: { gap: 16, hint: 56 }, // px under the chips; px kept above the name for the swipe hint
    follow: 0.14, // how fast the gallery catches up with the scroll each frame (0..1): its glide
    wave: 0.7, // the cards ripple a little while the gallery moves (none with reduced motion)
    fadeEdges: 0.1, // cards fade out towards the left / right edges
    shadow: 0.35, // soft shadow under each card
    sideDim: 0.45, // cards away from the centre are darkened up to this much...
    sideScale: 0.1, // ...and this much smaller
    intro: 1.2, // seconds: the cards glide in when the list first shows
    dpr: 1.75, // pixel-ratio cap (phones: 1.5)
    dprTouch: 1.5,
    // LIGHT RAYS behind the cards (adapted from React Bits "LightRays", drawn in the gallery's own
    // canvas: no extra GPU context). Beams of the accent fall from above the section.
    rays: {
      on: true,
      originY: -0.12, // the source: centred, this share of the height ABOVE the top edge
      spread: 0.5, // beam width (lower = a tighter cone; tighter since the section went black, 2026-12-11)
      length: 1.6, // how far the beams reach, a share of the width
      fade: 1.1, // where they fade out, a share of the width
      speed: 0.7, // how fast the beams shimmer
      distortion: 0.05, // a slight waver
      noise: 0.04, // fine grain
      glow: 0.12, // a soft halo at the source (a wide bell since 2026-12-16)
      intensity: 0.26, // overall strength (the background reads black; the beams are a hint)
      follow: 0.12, // desktop: the beams lean this much towards the mouse (0 = off)
      followEase: 0.06, // ...and glide there this fast each frame
      fps: 60, // redraws per second while only the rays move (the cards still draw at full rate)
      fpsTouch: 30,
    },
  },
  // Swipe sideways on the list (finger, or a mouse drag on the card) to step to the next / previous
  // mission: this many px, and clearly more sideways than up / down (swipeRatio).
  swipe: 50,
  swipeRatio: 1.4,
  dragSlop: 8, // px a mouse press may move and still count as a click on the card
  dragClickMs: 600, // a click this soon after a drag is ignored (it is the end of that drag)
  // The decay card (components/Programs/DecayPoster.jsx): a poster row shows its poster as a card
  // that tears apart and pulls itself back together each time the list moves to it, its edges
  // fraying slowly at rest. Values from the React Bits DecayCard settings chosen 2026-12-09.
  // (The stage takes no pointer, so the card's hover / tilt / travel settings do not apply here.)
  decay: {
    intensity: 1.35, // how far the card tears at full decay (0 to 2)
    burst: 0.6, // decay level the card starts from when a new mission shows (0 to 1)
    recovery: 0.3, // seconds to pull back together (was 0.6: the card felt slow, 2026-12-10)
    idle: 0.35, // the edges fray slowly at rest (0 to 1)
    grain: 0.25, // tear size: 0 broad melting shapes, 1 fine shards
    detail: 5, // noise layers in the tears (1 to 8)
    radius: 16, // px, the card's corners
    fadeIn: durations.fast, // seconds the card takes to appear
  },
  // Scroll per row (vh), desktop and phones alike: the list is a sticky "deck" that moves
  // one row per rowVh of scroll (normal page scrolling; CSS sticky, nothing hijacked).
  rowVh: 50, // was 60: less scrolling per mission (2026-12-08)
  // A row change at most this often (seconds): the shape never skips a row. A faster
  // flick is held by the leash (lib/journey.js indexLeash) until the shape has caught up.
  minStep: 0.12, // was 0.25: the shape keeps up with a fast scroll instead of holding the page
  // The leash held the page (Lenis stopped, wheel input dropped) until the shape caught up: it
  // read as the page getting stuck. Off since 2026-12-08: the page always moves with the input.
  leash: false,
  leashRows: 1.4, // (only with leash: true) how far (rows) the page may run ahead of / behind the shown row
  // The "All 15 missions" button is the deck's last stop: arriving from above, the page is held
  // there until the scroll has rested this long (seconds without wheel / touch input), so a fling
  // cannot carry past the button; the next scroll goes on into the finale.
  allRest: 0, // 0 = no hold at the All-missions stop (was 0.35 s: trackpad momentum kept it stuck)
  snap: 0.35, // seconds: after scrolling stops, ease to the nearest row centre
  snapIdle: 0.3, // seconds without scrolling before the snap starts (was 0.16: it pulled against slow scrolls)
  form: 0.18, // seconds: a new active row's shape is fully formed this fast (was 0.28: the list felt slow, 2026-12-10)
  // A small break at each program: around a row's centre the list holds still for this share of the
  // scroll between two rows, then glides to the next (transform only: the page itself is never held).
  dwell: 0.2, // (was 0.4: a shorter hold at each card, 2026-12-10)
  // Touch screens (2026-12-08): the list felt detached from the finger (a long swipe per row, the
  // list resting 40% of the way). Shorter travel per row, almost no rest, a calmer snap.
  touch: { rowVh: 34, dwell: 0.12, snapIdle: 0.45, snap: 0.45 },
  turbulence: 0.05, // world units of the short shimmer as one shape melts into the next
  fadeIn: 14, // per second: how fast the shape appears / disappears (exponential)
  dim: 0.26, // opacity of the rows that are not active
  under: 0.06, // phones: opacity of rows passing under the shape at the top
  revealAt: 0.92, // a row's name rises in once its top is this far down the screen
  headAt: 0.95,
  glow: 0.22, // the soft squad-colour glow behind the shape

  // LIST TEXT: every row is in one of three states (state-based tweens, never scrubbed, so a
  // row never rests half-way). Transform and opacity only (no blur, no letter-spacing reflow).
  text: {
    past: { y: -24, scale: 0.92, opacity: 0.25 }, // rows already passed: up, smaller, dim (the window mask fades the top edge)
    next: { y: 12, scale: 0.97, opacity: 0.45 }, // the row right after the active one: coming into focus
    later: { y: 24, scale: 0.94, opacity: 0.25 }, // rows further below: risen from below, dim
    move: 0.45, // seconds for a row to settle into its new state
    chars: { from: { opacity: 0.2, yPercent: 35 }, duration: 0.22, stagger: 0.014 }, // active name: sharp char-by-char reveal
    spread: 0.6, // px per character of extra spacing on the active name (as x offsets: transform only)
    meta: { x: -8, duration: 0.3 }, // the squad tag and "NN / 15" counter fade in beside the active name
  },

  // EXIT INTO THE FINALE (bound to the DOM, not to scene time):
  // the finale starts only once the BOTTOM of the last row has passed `exitAt` of the screen
  // height, and at least `tailSvh` of scroll after the last row reached the focus line
  // (the empty tail under the list, in CSS as --mi-tail).
  // Kept short (was 0.35 / 35svh, about 1 s of empty dark screen): the finale now starts while the
  // last row leaves, from the shape still on screen (MissionIndex keeps it from scrolling away).
  exitAt: 0.7,
  tailSvh: 8,
  // The rows fade out (this many seconds, eased) as the page reaches that point; the scene
  // may not enter the finale until they are fully gone, so rows and logo dots never overlap.
  // Back up: the rows fade back in once the scene is back at the hold.
  listFade: 0.3,
  handoverVh: 1, // the list stays this many screens past the finale start: the Memories section slides over it first
};

/**
 * PROGRAM DETAIL: a card expands to full screen (GSAP Flip); the program's
 * shape forms from dots in the shared canvas with its squad's signature.
 */
export const detail = {
  // OPEN, about 1.1s (seconds from the tap), never a blank frame:
  expand: 0.3, // 0 - 0.3: the card's surface scales to fill the screen (it becomes the background),
  //              its print flies to the art area, the other cards fade out, all at once
  form: 0.5, // 0.3 - 0.8: the dots take over exactly on the print's dots and converge into the shape
  textAt: 0.35, // 0.35 - 1.1: name lines, badge, the TBA rows, Register: alongside the dots
  textStagger: 0.07, // between those text parts
  burst: 0.22, // world units the dots fly outward before converging (open only)
  glow: 0.3, // strength of the soft squad-colour glow behind the shape (additive, one quad)
  // PREV / NEXT:
  switchForm: 0.85, // seconds: turbulence (first ~0.3s) melting straight into the next shape
  turbulence: 0.12, // world units of that turbulence
  nameSlide: 0.35, // seconds for the old name to slide out and the new one in
  // CLOSE, about 0.35s, the open in reverse (the rail shows around the card from the first frame):
  collapse: 0.35, // the surface shrinks back into the card's slot, the other cards fade back
  collapseDots: 0.28, // the dots fall back onto the card's printed dots...
  handover: 0.1, // ...and for this last part the surface and the dots cross-fade into the real card
  accentShare: 0.15, // share of dots in the squad colour (the rest white on black)
  halo: 0.35, // a faint soft halo around each dot (additive blending on black, detail only)
  // POSTER PRINT (programs with a poster, detail and mission index): once the dots have formed the
  // poster, a sweep runs down it; behind the sweep most dots fade and the sharp poster shows
  // (clip-path, top to bottom), a few fly out onto a thin frame around it. Any change (next,
  // close, another row) dissolves the poster back into dots first, from where they are.
  print: {
    hold: 0.06, // seconds the formed dot poster holds before the print starts (was 0.15)
    sweep: 0.55, // seconds for the sweep from top to bottom (was 0.9: read as slow)
    band: 0.22, // share of the poster's height the sweep's soft edge spans
    keep: 0.08, // share of the dots that fly out to the frame (the rest fade)
    gap: 0.028, // the frame sits this share of the poster's half height outside it
  },
  // THE LANYARD (components/Programs/PosterLanyard.jsx, adapted from React Bits' Lanyard): in the
  // mission index a poster program's print reveals a card hanging on a strap at exactly the dots'
  // poster box; it sways in a light breeze (mouse and touch: drag, throw, tap to flip).
  lanyard: {
    // Where the hanging card lives: "detail" (the mission file's hero card; the list's dots print
    // the poster instead) or "index" (the list's stage; the mission file's dots print it). 2026-12-09: detail.
    place: "detail",
    gravity: 1, // how strongly the card falls (0 = none)
    damping: 0.62, // 0 = a long sway, 1 = a quick settle
    elasticity: 0.5, // how hard the strap snaps the card back
    breeze: 0.3, // the ever-changing wind that keeps it alive
    maxDpr: 2, // desktop pixel ratio cap
    maxDprTouch: 1.5, // phones
    short: { scale: 0.8, drop: 0.08 }, // phones on /programs: card size share, and how far lower it hangs (share of the stage)
    buildWithin: 0.9, // seconds: the card is built in idle time, at the latest this long after its page shows
  },
  swipe: 50, // px of horizontal swipe that moves to the next / previous program
  // LIST <-> DETAIL SWAP (Phase E; opened from a mission index row, home and /programs alike).
  // Desktop: the shape (dots) travels from the list's stage on the right to the detail's art on
  // the left while the text slides in from the left to the right. Phones: the shape slides up
  // while the text drops down. Transform and opacity only; reduced motion: plain fades.
  swap: {
    open: 0.85, // seconds: the dots' flight from the list shape into the detail shape (ease-in-out)
    textDelay: 0.1, // the text starts this long after the shape (80-120 ms: a swap, not a jump cut)
    text: 0.75, // seconds for the text's slide
    shiftX: 0.3, // desktop: the text starts this share of the screen width to the left
    shiftY: 0.1, // phones: the text starts this share of the screen height above
    surface: 0.35, // seconds for the dark surface to fade in under it all
    close: 0.55, // the reverse: dots fly back onto the list shape, text slides back, surface fades
    step: 0.45, // prev / next: the text cross-slides in the direction of travel
    stepShift: 0.16, // ...by this share of the screen width
    phone: "(max-width: 899px)", // the detail's one-column layout (globals.css .detail-inner)
  },
};

/**
 * LOGO ARRIVAL: once the dots have formed ASTRA 2027 (after Enter), small dots gather from
 * around the headline into the top-left HUD mark, which then lights up in their middle.
 * Time-based, once per page load (components/Story/Transmission.jsx). Transform and opacity only.
 * Skipped (mark shown at once) when the page is reloaded mid-scroll or the visit is a repeat.
 */
export const transmission = {
  delay: 0.2, // seconds after the headline has formed
  dots: 22, // small dots that gather into the mark
  spread: [0.18, 0.62], // each dot starts this far from the mark (share of the screen diagonal, min..max)
  gather: 0.85, // seconds for one dot's flight into the mark
  stagger: 0.025, // between the dots' departures
  markIn: 0.4, // seconds: the mark scales up out of the gathered dots
  redEvery: 4, // every 4th dot is the accent colour
};

/**
 * FINALE: after the programs. The camera glides to an open spot of sky; the last
 * shape's dots dissolve and gather into the "ASTRA 2027" wordmark (the footer's, which
 * rises next), then the call to action rises.
 * Ranges are fractions [start, end] of `vh`.
 */
export const finale = {
  // Scroll length of the finale (story vh; was 260): 100vh of scroll on desktop, 120vh on touch
  // (touchScroll.lengthMultiplier). At the scene pace (pacing.maxVhPerSecond) the dots
  // gather in merge * vh / 20 = 1.5s.
  vh: 100,
  center: [0, 0, -52], // world position of the wordmark
  tone: 0, // background: black world
  cameraArrives: 0.3, // the glide from the programs lands here (the dots ride in front of the camera)
  field: [0, 0.02], // the dots are already on screen (the last shape): nothing pops in
  merge: [0, 0.3], // the last shape dissolves into drifting dots, which gather into the wordmark
  dissolve: 0.5, // world units the shape's dots drift outward first (eased, staggered)
  cta: [0.3, 0.44], // the disabled "Registration opens soon" fades up beneath it
  size: 0.03, // dot size (bigger than the program shapes: the wordmark is large, its strokes must read solid on phones)
  stagger: 0.35, // share of the morph used to stagger the dots
  mergePath: [0.4, 6], // [curl, swirl] while the dots travel into the wordmark
  scatter: 1.15, // how far the scattered dots spread, as a share of the view
  redShare: 0.04, // share of dots in the red accent
};

/**
 * MENU, "page tilt-away": the whole page (#page-wrapper) tilts from its bottom-left
 * corner and slides down and left like a sheet lifted away, revealing the off-white
 * menu behind it; the items rise out of their masks line by line.
 * Close = reverse. Static page (low tier, reduced motion): a plain fade.
 * The page's offset is MEASURED (components/Menu/Menu.jsx tiltFor): only a thin
 * sliver of it stays on screen, at the bottom-left, whatever the screen size.
 */
export const menuMotion = {
  // OPEN, about 1.1s
  page: 0.95, // seconds: the page tilts away (ease.sheet)
  dim: 0.5, // how dark the page gets while it is away
  sliver: 0.1, // share of the screen height the page's highest visible corner keeps (10svh)
  tilt: {
    // cornerX: where the page's top-right corner ends up, as a share of the screen width
    desktop: { rotation: -7, scale: 0.96, cornerX: 0.36 },
    phone: { rotation: -4, scale: 0.96, cornerX: 0.42 },
  },
  itemsAt: 0.4, // seconds: items begin rising
  itemIn: 0.6, // each item's rise (ease.expo)
  itemStagger: 0.07,
  // CLOSE, about 0.8s
  itemsOut: 0.2, // items drop out fast
  backAt: 0.12, // seconds: the page starts swinging back...
  back: 0.68, // ...and is in place by backAt + back (ease.sheet, no bounce)
  fade: durations.fast, // static page: plain fade in / out
  // Scroll trip: grows with distance (story vh), between min and max seconds.
  tripMin: 0.9,
  tripPerVh: 0.0009, // seconds per story vh travelled
  tripMax: 2.6,
};

/**
 * HERO -> INDEX (plan V2 phase C). Not scroll-scrubbed: the first scroll gesture after the
 * intro lock lifts PLAYS this timeline (seconds), and a scroll up at the very top of the index
 * plays it backwards. One progress value p (0 = the hero, 1 = the index) drives everything:
 *  - the hero page (DOM #top + the transmission line, and the letter dots riding it) tilts and
 *    drops away about its bottom-left corner, like the menu's page sheet, fading as it goes;
 *  - the letter dots peel off the sheet and flow on curved paths into the FIRST program's shape
 *    on the right of the index (lib/heroExit.js, components/World/HeroParticles.jsx), then the
 *    index's own dots (ProgramField) cross-fade in on exactly the same points;
 *  - the index rows rise out of their masks one after another (MissionIndex listTl).
 * Ranges are [start, end] shares of p. The whole hero takes no scroll distance at all.
 */
export const heroExit = {
  duration: 1.25, // seconds, forward and back (the plan asks for 1.1-1.4)
  // Mode "scroll" (the default): as the hero scrolls away, its dots BREAK APART, scrubbed by the
  // scroll (no lock, no hijack): each leaves at its own moment, flies outward and toward the camera
  // on a curl, a share flashes with the intro's charge, and all are gone before the programs land.
  burst: {
    range: [0.02, 0.55], // share of the hero's scroll room: gone before the text reaches the bar
    spread: 3.2, // world units outward from the text centre
    depth: 6, // world units toward the camera
    curl: 0.7, // sideways swirl
    spark: 0.22, // share of dots that flash as they break away
  },
  // RISE (2026-12-11, replaces the tilt-away): like the footer, the Mission Files deck rises from
  // under the screen's bottom edge as a black sheet, while the hero recedes behind it (scales back
  // a little, lifts, darkens). Both on ease.sheet over `sheet`; the deck over `rise`.
  sheet: [0, 0.8], // the hero recedes (ease.sheet)...
  sheetFade: [0.3, 0.82], // ...and darkens out (its text, frame and the dots still riding it)
  rise: [0, 0.9], // the deck slides up from 100% of the screen height to its place...
  riseEase: "power2.out", // ...moving from the first frame (it answers the scroll at once), settling softly
  recede: {
    desktop: { scale: 0.9, lift: 0.05 }, // end scale (about the centre); lift: share of the height it moves up
    phone: { scale: 0.93, lift: 0.035 },
  },
  // A hairline frame shows the page's edge as it lifts. Square, like the menu's sheet: animating
  // rounded corners cost a ~200ms GPU raster stall on the first play (measured, Chrome/Dawn).
  frameIn: [0, 0.12],
  dim: 0.5, // how much the riding dots darken with the sheet (menuMotion.dim)
  // The sheet's end pose, as the menu's tilt (menuMotion.tilt: rotation about the bottom-left
  // corner, scale, the top-right corner's end x as a share of the width) but falling further:
  // its top-right corner ends `drop` screen heights below the top.
  tilt: {
    desktop: { rotation: -8, scale: 0.9, cornerX: 0.42, drop: 0.92 },
    phone: { rotation: -5, scale: 0.92, cornerX: 0.5, drop: 0.9 },
  },
  // Dots: each leaves the sheet at start + lead * spread (lead 0 = the dots nearest the shape),
  // then flies for `flight` (easeInOutCubic) on an arc bowed `arc` x the distance.
  release: { start: 0.0, spread: 0.3, flight: 0.52 },
  arc: 0.22,
  handoff: [0.8, 1.0], // the hero dots hand over to the index's own dots (cross-fade, same points)
  rows: [0.42, 1.0], // the index rows' masked reveal (and the header, if on screen) plays over this
  // ?transition=tilt (and the static page: low tier / no WebGL): tilt + fade only, no dot flow;
  // the index shape fades in where it stands over this range.
  tiltHandoff: [0.5, 1.0],
  // Reduced motion: a plain cross-fade, this many seconds.
  fade: durations.fast,
  // Scroll up at the top of the index plays it back only on a NEW gesture: wheel events more
  // than `gestureGap` ms apart, or after resting at the top for `topRest` ms (momentum that hits
  // the top never flips straight back into the hero).
  gestureGap: 180,
  topRest: 450,
  touchSlop: 8, // px of finger travel that counts as a swipe
};

/**
 * PAGE TRANSITION home <-> /programs (lib/pageTransition.js): the page's own DOM tilts back like the
 * hero sheet (heroExit.tilt, the menu's page-sheet language) while the dots, on the one canvas that
 * never leaves, flow into the new page's first shape. Back plays it in reverse.
 */
export const pageTransition = {
  out: 0.9, // seconds: the leaving page tilts away and fades (heroExit.tilt end pose)
  fadeAt: [0.25, 0.85], // share of `out` over which it fades
  navAt: 0.72, // share of `out` at which the new page is asked for (it is prefetched)
  in: 0.7, // seconds: the arriving page fades / rises in (Back: tilts back in from the same pose)
  coverIn: 0.75, // seconds: the cover wipes up over the leaving page (clip-path), its label rises
  coverHold: 0.12, // seconds: the cover rests on the new page before it lifts
  coverOut: 0.8, // seconds: the cover lifts off upward, uncovering the new page
  stagger: 0.07, // seconds between the new page's [data-arrive] parts rising in
  fade: durations.fast, // reduced motion: a plain cross-fade each way
};

/**
 * ACCENT WIPE (lib/accentWipe.js): the accent panel that sweeps across ahead of every page cover.
 * Its cover + hold should end about when the cover under it has closed (coverIn / grow above).
 */
export const accentWipe = {
  cover: 0.42, // seconds: the panel sweeps across until it fills the screen (ease.sheet)
  hold: 0.06, // seconds it rests full
  clear: 0.45, // seconds: it slides off the far side, uncovering the page cover under it
  maxStep: 0.08, // seconds: the most it advances in one frame (a long frame holds it, never skips it; a slow phone still finishes in ~12 frames)
};

/**
 * REGISTRATION PAGE (lib/registerRoute.js, components/Register/RegisterCover.jsx): /register is its
 * own full-screen page. Opening: the pressed Register button grows into a full-screen cover
 * (clip-path, from the button's own box) that names the mission; under it the page changes; then
 * the cover slides up off the form, which rises in. Closing / Back: the cover rises from the
 * bottom, the page underneath changes back, the cover slides up off it. Transform, opacity and
 * clip-path only. Reduced motion: the cover just fades in and out.
 */
/**
 * THE GLASS NAVBAR (components/Nav/NavBar.jsx): once the page leaves the top, a frosted bar slides
 * down behind the logo and the pills, so nothing that scrolls under them collides with them.
 */
export const navGlass = {
  showAfter: 40, // px of page scroll before the bar appears
  inDur: 0.9, // the capsule drops in and spreads to full width (a drop of liquid landing)
  outDur: 0.35,
  fromScaleX: 0.42, // its width as it starts to drop in
  fromY: -18, // px above its place
  edgeDelay: 0.25, // the emerald rim light, after the glass lands
  edgeDur: 0.8,
  sheenDur: 1.2, // one light sweep across the glass as it arrives
  // The liquid lens (lib/liquidGlass.js, Chromium only; elsewhere a frosted blur).
  liquid: {
    radius: 30, // px: the capsule's corner (half its height = a full pill)
    edge: 0.6, // width of the bending rim, a share of the shorter side
    soft: 9, // px: how softly the rim fades into the calm middle
    calm: 0.9, // 0..1 how still the middle stays
    scale: -100, // how hard the rim bends what is behind it (negative pulls inward)
    fringe: [0, 5, 10], // extra bend for red, green, blue: the colour fringes at the rim
    frost: 0.6, // px: softens the light through the glass a little
    saturate: 1.5,
  },
};

export const registerRoute = {
  grow: 0.38, // seconds: the button's box grows to the full screen (ease.sheet); full before the accent wipe clears
  labelAt: 0.3, // share of `grow` when the mission name starts to rise in
  label: 0.45, // seconds: the eyebrow + mission name rise (ease.expo)
  hold: 0.04, // seconds the full cover holds before the page is asked for (it is prefetched)
  lift: 0.62, // seconds: the cover slides up off the new page (ease.sheet)
  rise: 0.72, // seconds: the new page's content rises in under the lifting cover (ease.expo)
  riseY: 36, // px it rises from (phones: riseYPhone)
  riseYPhone: 22,
  riseAt: 0.1, // seconds after the lift starts
  closeIn: 0.38, // seconds: closing, the cover rises from the bottom (ease.sheet), under the accent wipe
  fade: durations.fast, // reduced motion: the cover fades in / out
  failsafe: 8, // seconds: if the new page never arrives, the cover lifts anyway (no stuck screen)
  backWait: 0.6, // seconds Close / Back waits for the browser to go back before it goes home instead
};

/**
 * SLIDE TO PAY (components/SlideCommit, adapted from React Bits "SlideCommit"): drag the handle to
 * the end of the track to start the payment. Let go early and it slides back.
 */
export const slideCommit = {
  threshold: 0.86, // share of the track: let go past this and it commits
  finish: 0.22, // seconds: past the threshold, the handle runs on to the end (ease.out)
  back: durations.base, // seconds: let go early (or a cancelled payment), it slides back (ease.expo)
  nudge: 0.16, // a plain tap: the handle nudges this share of the way and back (a hint to slide)
  nudgeTime: durations.fast, // seconds each way
  pad: 4, // px between the handle and the track's edge
};

/** SECTION BACKGROUNDS (components/World/SectionBackdrop.jsx): slow, transform/opacity only. */
export const backdropMotion = {
  swap: durations.slow, // seconds: one section's layer fades into the next
  gridDrift: 28, // seconds for the grid to drift one cell
  tint: durations.slow, // seconds: the category tint cross-fade
  mesh: [34, 41, 47], // seconds per blob loop (out of step, so it never repeats visibly)
};

/**
 * ENTER: the intro holds on the formed emblem (emblemIntro.*.gateAt) until the visitor presses
 * "Enter ASTRA" (components/Story/EnterGate.jsx, or the Enter / Space key); then the emblem's dots
 * stream into ASTRA 2027. Replaces the old Skip button: the visitor sets the pace.
 */
export const enterGate = {
  showAt: 0.15, // seconds after the hold starts before the button rises in
  rise: durations.slow, // the button rises out of its mask (ease.expo)
  press: 0.12, // the press: a quick squeeze...
  out: 0.35, // ...then it drops away and fades
};

/**
 * EMBLEM INTRO (plan V2, phase A): one deterministic, seekable timeline in SECONDS.
 * Fog -> the emblem emerges with a light sweep -> it swaps to its own dots, which break
 * away and stream into "ASTRA 2027" -> settle. Same canvas, same dots as the hero.
 * Ranges are [start, end] seconds. Built by lib/intro.js (introFrame), drawn by
 * components/World/IntroLayer.jsx (fog, image, sweep, glow, embers) and
 * components/World/HeroParticles.jsx (the dots). The first-paint poster
 * (components/Story/IntroPoster.jsx) copies `emerge` / `push` in CSS (lib/introCss.js).
 */
export const emblemIntro = {
  // A repeat visit in the same tab session: "short" (emblem flash, dots to text) or "none" (settled hero).
  repeat: "short",
  // The emblem box: its height is at most this share of the screen height, and its width at most this share of the width.
  box: { height: 0.46, width: 0.74 },
  full: {
    duration: 7.7, // the timeline ends here: the hero is settled
    fogIn: [0, 0.9], // dark-green fog and a few embers fade in
    fogOut: [5.1, 6.6], // ...and fade out as the dots reach the letters
    emerge: [1.0, 2.4], // the emblem comes out of the fog (noise-shaped reveal)
    push: [1.0, 3.6], // slow push-in (scale 1 -> pushScale)
    pushScale: 1.05,
    sweep: [1.4, 2.45], // one narrow light band crosses the emblem
    glow: [1.1, 5.0], // the soft glow behind it breathes once (peaks inside the portal)
    // THE IRIS PORTAL (after ENTER): a ring of light opens around the emblem and rushes outward past
    // the screen edges, light streaks fly out of it, and the emblem turns into a real 3D object
    // (public/intro/emblem3d.glb, baked in Blender) that swings, catches the light and comes back to
    // face the screen on exactly the pixels of the flat image. Parameters: `portal` below.
    // Removed (3D animation off): null = no ring, streaks, flash or 3D emblem after ENTER. The settings
    // in `portal` below are kept so it can be turned back on by putting the range [2.5, 3.7] here again.
    portal: null,
    // The swap, a true cross-fade on the same pixels: the dots fade in OVER the crisp image, which
    // fades out underneath once they cover it (both visible for ~0.2 s), then the full emblem made of
    // dots holds still for a moment before anything moves.
    // ELECTRIC (2026-12-18): emerald lightning crackles along the emblem's outline once it is revealed,
    // and dies as the dots take over (strengths: emblemIntro.electric).
    electric: [1.9, 4.1], // ends with the image (imageOut): the dots carry the charge from there
    // ...then the CHARGE stays in the dots (emblemIntro.spark): random dots flash as the emblem breaks
    // up and streams, fewer as they fly, and one bright surge runs across "ASTRA 2027" as it lands.
    spark: [3.8, 6.95], // crackling dots
    surge: [6.75, 7.55], // the surge across the finished text (before duration 7.7)
    dotsIn: [3.72, 3.94],
    imageOut: [3.84, 4.1],
    dissolve: [4.2, 5.37], // the dots break away, outline first (curl drift, a soft brightness pulse)
    form: [4.92, 6.92], // the dots stream into "ASTRA 2027"
    // The ENTER hold: the clock stops here (the emblem fully revealed, the light band done, just
    // before the portal opens) until "Enter ASTRA" is pressed (motion.js enterGate).
    gateAt: 2.48,
  },
  short: {
    duration: 2.0,
    fogIn: [0, 0.01],
    fogOut: [0.6, 1.4],
    emerge: [0, 0.3],
    push: [0, 0.9],
    pushScale: 1.02,
    sweep: null,
    glow: [0, 1.2],
    dotsIn: [0.38, 0.52],
    imageOut: [0.45, 0.62],
    dissolve: [0.7, 1.15],
    form: [0.8, 1.8],
    gateAt: 0.36, // the ENTER hold (see full.gateAt)
  },
  // The iris portal (components/World/IntroLayer.jsx; shapes in lib/intro.js introFrame). Sizes are in
  // screen heights from the centre of the screen; strengths are small because the light is ADDED on
  // top of the scene (0.1 already reads as very bright).
  portal: {
    ringFrom: 1.12, // ring radius when it appears: this x the emblem's half-diagonal (just outside it)...
    ringTo: 1.15, // ...and when it has rushed past the corners: this x the screen's half-diagonal (any shape of screen)
    ringWidth: 0.012, // thickness of the bright line
    ringStrength: 0.5,
    blades: 9, // curved iris blades inside the ring
    bladeStrength: 0.11,
    spin: 3.2, // radians the blades turn while it opens
    streaks: { desktop: 84, phone: 44 }, // light streaks that fly out of the ring (lanes around the circle)
    streakStrength: 0.55,
    flash: 0.03, // a short green-white wash as the ring passes the screen edge
    // The 3D emblem: swing (radians), nod, pop towards the camera (share of its size), perspective.
    yaw: 0.62,
    pitch: 0.12,
    roll: 0.05,
    pop: 0.1,
    persp: 0.3,
    specStrength: 0.9, // sweeping highlight on the bevels and sides
    rimStrength: 0.55, // emerald light on the sides as it turns
    fadeIn: 0.12, // seconds: flat image -> 3D emblem (same pixels)
    fadeOut: 0.16, // seconds: 3D emblem -> flat image, just before the dots take over
  },
  // The dots' paths in the emblem -> text move (the star intro keeps hero.path).
  path: { stagger: 0.5, curl: 0.35, swirl: 0.25 },
  dissolve: { drift: 0.15, turbulence: 0.022, pulse: 0.25, edgeFirst: 0.55 },
  // The dots while they still form the emblem: sized from the emblem's solid area so that N dots
  // cover it like the solid image (spacing x cover), harder-edged, at the image's brightness.
  // They shrink and soften to the letters' dots as each one starts its flight (no pop).
  // cover: dot size in dot spacings; hardness: the dot's solid core radius (0.12 soft .. 0.5 hard disc);
  // edgeOver: CSS px an outline dot may reach past the emblem's edge (smaller = a thinner outline).
  emblemDots: { cover: 2.35, hardness: 0.47, maxPx: 12, edgeOver: 0.6 },
  sweepWidth: 0.07, // light band width, in emblem widths
  sweepStrength: 0.85,
  sweepHalo: 0.35, // the band also lights a soft halo just outside the emblem's edges
  // The emblem image's brightness (1 = pure white). Below 1 so the light band can visibly brighten it.
  // The poster uses the same level (lib/introCss.js), so the handoff matches.
  imageLevel: 0.84,
  // From the very first frame the emblem is already faintly there (this share of its reveal), a
  // silhouette in the dark that the fog and the reveal then grow from. It also makes the poster's
  // emblem the page's first large paint (Largest Contentful Paint) instead of later small text.
  faint: 0.1,
  // Additive light in LINEAR colour (three.js colour management): small numbers, the screen stays near-black.
  // The electric outline (components/World/IntroLayer.jsx, adapted from React Bits ElectricLogo into the
  // intro's own shader: no second canvas, no extra library). Light is ADDED, so small numbers are bright.
  electric: {
    strength: 1.3, // the crackling line along the outline
    arcs: 0.75, // the loose arcs just outside it
    amp: 0.03, // how far the line jumps off the true edge (share of the emblem box)
    rate: 16, // new lightning shapes per second (jumpy, like real arcs)
    // The charge in the dots (HeroParticles): share of dots lit at once, at the break-up and in flight.
    sparkBreak: 0.14,
    sparkFlight: 0.05,
    sparkRate: 14, // dots re-pick this many times a second
    sparkSize: 1.0, // a lit dot grows by this share
    surgeWidth: 0.11, // the surge's band, a share of the screen width
    surgeShare: 0.55, // share of the dots inside the band that light up
    fadeIn: 0.25, // seconds
    fadeOut: 0.35, // seconds, ending as the dots cover the emblem
  },
  glowStrength: 0.05, // emerald glow behind the emblem at its peak
  fogStrength: 0.035, // dark-green fog
  // Ember specks in the fog: off (share 0), the background stays clean behind the emblem.
  embers: { rowsDesktop: 9, rowsPhone: 6, share: 0 }, // ember grid rows across the screen height, share of cells lit
  // Poster handoff: the canvas picks the timeline up where the CSS poster is, but never later than this
  // (just before the dots appear). The poster's CSS animation runs on the compositor, so it keeps
  // moving while the main thread is busy starting up.
  handoffMax: { full: 2.4, short: 0.35 },
  // The canvas takes over only when it is warm (shaders compiled, emblem image decoded and uploaded,
  // dots in place) AND the main thread is calm: this many frames in a row shorter than calmFrameMs.
  calmFrames: 4,
  calmFrameMs: 25,
  posterFade: 0.35, // seconds for the poster to fade out once the canvas is drawing
  staticHold: 0.8, // static page (reduced motion, no WebGL, low tier): the emblem shows this long, then fades (posterFade)
  assetWait: 4, // the letters are ready but the emblem points / image are not after this long -> the star intro
  stallSeconds: 2.5, // no intro progress for this long (tab visible) -> jump to the settled hero
  pendingLimit: 9, // the canvas never started the intro within this many seconds -> settled hero
  // Plan V2 phase B: scrolling stays locked until the logo arrival (typed line + comet) has landed.
  // Safety: this many seconds after the dots have formed "ASTRA 2027", the lock always lifts
  // (the intro itself has its own guards above; an absolute cap of pendingLimit + intro + lockTimeout
  // covers everything else).
  lockTimeout: 8,
};

/** The scroll cue: shown once the intro lock lifts, gone on the first scroll (never comes back). */
export const scrollCue = {
  delay: 0.15, // seconds after the lock lifts
  fadeIn: durations.base,
  fadeOut: durations.fast,
  travel: 2.4, // seconds for the light to run down the line (loop; none with reduced motion)
  goneAfter: 4, // px scrolled that count as "the first scroll"
};

/** FOOTER: off-white, after the finale. Its top edge rising over the finale is the wipe (scroll-driven, no tween). */
/**
 * FOOTER WORDMARK PRESSURE (components/Footer/FooterWordmark.jsx): the "ASTRA 2027" letters
 * thin out under the mouse, like a thumb pressing into them, and a click sends a ripple through
 * them. Adapted from React Bits' TextPressure (MIT) on our own display font (Big Shoulders: a
 * weight axis only, so weight is the one thing that changes). Each letter sits in a cell fixed to
 * its resting width, so a lighter letter never moves its neighbours (no layout shift).
 * Mouse only; touch and reduced motion keep the still wordmark.
 */
export const footerPressure = {
  restWeight: 800, // the wordmark's weight (globals.css .footer-word)
  pressedWeight: 160, // a letter right under the pointer
  radius: 0.32, // reach of the pointer, as a share of the wordmark's width
  smoothing: 0.11, // seconds the pressure point takes to follow the pointer
  ripple: true, // a click sends a ripple outward through the letters
  rippleLife: 1.3, // seconds a ripple travels
  rippleSpeed: 1.25, // wordmark widths per second
  maxRipples: 6,
};

export const footerMotion = {
  mapIdleMs: 350, // the Google map starts once the page has been still this long with the map on screen
  mapKeepPx: 1500, // ...and is removed once it is this far off screen (it keeps using CPU while mounted)
  edgeAt: 0.95, // the shaped top edge draws its lines once the footer's top is this far down the screen
  revealAt: 0.62, // then the content (emblem, wordmark, blocks) enters, once the edge has settled
  rise: durations.slow, // the wordmark rises out of its mask (ease.expo)
  stagger: staggers.base,
  toneAt: 0.5, // the nav switches to dark-on-light once the footer covers this share of the bar (px below)
  // The finale RECEDES as the footer rises (scroll-driven, live world only; transform + opacity only):
  // the canvas and the finale scale down about a point 40% down the screen, a black veil darkens them,
  // and a bone mat with rounded corners closes in around them (one static layer, only scaled).
  recede: {
    scale: 0.92, // content scale once the footer's top reaches the top of the screen
    originY: 0.4, // the scale's centre, as a share of the screen height (the logo sits high)
    dim: 0.55, // veil opacity at the end
    radius: { phone: 18, desktop: 28 }, // px, the mat's inner corners at the end (phone: < 640px wide)
    curve: "power2.out", // footer progress -> recede (fast at first, settles as the footer covers)
  },
  edge: {
    draw: durations.slow, // the two edge lines draw outward from the notch (ease.expo)
    beaconAt: 0.35, // seconds into the draw: the notch dot appears
    contentDelay: 0.15, // the content starts this long after its trigger (the edge has settled by then)
  },
};

/** AMBIENT GLOW: a big, very soft squad-colour light behind the index shape (3D, one quad, dithered). */
export const ambientGlow = {
  alpha: 0.16, // peak strength at the centre (additive on black)
  scale: 7.5, // size: this many half-widths of the shape box
  crossfade: 0.5, // seconds to ease from one squad colour to the next
};

/** STROKE TEXT (components/StrokeText.jsx, the mission list's program names): the outline draws on
 *  once, when a row first enters (half of it on screen), then the fill wipes in from the
 *  left and the real HTML title takes over. Solid outline only (no dashes, dots or shadow). */
export const strokeText = {
  drawDuration: 0.9, // seconds for one letter's outline
  stagger: 0.03, // between letters
  fillDelay: 0.1, // after the outline, before the fill wipes in
  fill: 0.45, // seconds for the fill wipe
  outlineFade: 0.25, // the outline fades as the fill lands; then the HTML title shows
  strokeWidth: 1.25, // px, desktop
  strokeWidthPhone: 1, // px, phones (< 640px)
  // Entry: at least half of the title is visible above the bottom 6% of the screen. (Not "top at
  // 82%": on phones the mission list sits low, under the shape, and its active row stays below 82%.)
  enterMargin: "0px 0px -6% 0px",
  enterShare: 0.5,
};

/** POINTER FIELD: dots lean away from the mouse, and a click / tap sends a ripple through them
 *  (components/World/pointerField.js; a clip-space nudge in the dot shaders). Distances are in
 *  screen heights, so it feels the same on any screen. Off for reduced motion. */
export const pointerField = {
  radius: 0.12, // how far the mouse's push reaches (gaussian width)
  push: 0.045, // how far a dot right under the mouse moves aside
  follow: 0.12, // seconds: the push trails the mouse a little (smooth, never jittery)
  fade: 0.35, // seconds to fade the push in when the mouse moves / out when it leaves
  idle: 2.5, // seconds without movement before the push relaxes
  ripple: { speed: 0.9, width: 0.05, push: 0.04, life: 0.9 }, // a ring: screen heights/s, width, push, seconds
};

/** Seconds for a menu / keyboard trip of `distanceVh` story vh (grows with distance, capped). */
export const tripDuration = (distanceVh) =>
  Math.min(menuMotion.tripMax, menuMotion.tripMin + Math.abs(distanceVh) * menuMotion.tripPerVh);

export const REDUCED_MOTION_QUERY = "(prefers-reduced-motion: reduce)";

/** True when the visitor asked the OS for less motion. Safe on the server. */
export function prefersReducedMotion() {
  if (typeof window === "undefined") return false;
  return window.matchMedia(REDUCED_MOTION_QUERY).matches;
}

/**
 * MASKED HEADING (components/Motion/MaskedHeading.jsx, adapted from React Bits): a big heading whose
 * letters are windows onto a photo or a looping video. Transform only: the letters rise into place
 * once as the heading reaches the screen; on a mouse, the picture slides a little under the letters.
 */
export const maskedHeading = {
  duration: durations.slow + 0.2, // each word's rise (s)
  stagger: staggers.loose, // between words (s); "scale" steps letter by letter at a third of it
  ease: "expo", // a key of `ease` above
  revealAt: 0.35, // share of the heading on screen before it plays
  fillScale: 1.25, // the picture is this much bigger than the heading (room for the parallax)
  parallax: 26, // px the picture slides under the letters as the mouse moves
  follow: 0.18, // seconds the picture takes to catch the mouse
  brightness: 0.9, // the picture, dimmed a touch so the white outline still reads
  outlineAlpha: 0.35, // the thin letter outline, visible before the picture arrives (white, this alpha)
};

/**
 * SCROLL REVEAL (components/Motion/ScrollReveal.jsx, adapted from React Bits): a paragraph whose
 * words brighten one after another as you scroll through it (opacity only; scrubbed, so scrolling
 * back dims them again). Reduced motion: the text is simply there.
 */
export const scrollReveal = {
  baseOpacity: 0.16, // a word before its turn
  span: 0.5, // share of the scroll range one word takes to brighten
  gap: 0.05, // offset between words (higher = one at a time, lower = a soft wave)
  start: "top 85%", // the first word starts when the paragraph's top passes this line
  end: "bottom 55%", // the last word is fully bright when its bottom passes this line
};

/** MEMORIES (footer, "Last year at ASTRA"): the image trail over the 2026 posters, and the reels. */
/**
 * MISSION BRIEFING (components/Briefing): the dark section between "Last year at ASTRA" and the
 * footer. Blocks rise in once as they reach the screen (transform + opacity); reduced motion: fades.
 */
export const briefing = {
  rise: 28, // px each block travels up as it enters (phones: half)
  enter: durations.base, // ease.out
  stagger: staggers.base, // between the items inside a block
  start: "top 82%", // a block reveals once its top passes this line
  tick: 1, // seconds between countdown updates
};

export const memories = {
  trail: {
    threshold: 90, // px the pointer travels before the next image appears
    lifetime: 0.45, // seconds an image holds before it leaves
    appearScale: 0.6, // starts this size, grows to 1
    zoom: 1.6, // the photo starts zoomed in, settles inside its frame
    exitScale: 0.4,
    rotation: 6, // random tilt, degrees
    lerp: 0.1, // how closely the spawn point follows the pointer, per frame
    enter: durations.base, // ease.out
    exit: durations.fast, // ease.out
  },
  reelPlayAt: 0.5, // a reel plays once this share of it is on screen
  reelStagger: 0.3, // seconds between reels starting on their own: three decoders starting in one frame was a ~500 ms stall
  // The handover from the missions: as this section rises, the mission deck sinks back (smaller,
  // dimmer, its corners rounding in) and this section opens from a rounded card to the full screen.
  // Scrubbed by the scroll (transform, opacity and clip-path only; no blur, it costs frames on phones).
  handover: {
    deckScale: 0.86, // the mission deck shrinks to this
    deckHold: 0.85, // share of its scroll-away the deck cancels (1 = it stays put under the rising section)
    deckOpacity: 0.15,
    deckInset: 4, // % the deck's corners pull in (clip-path)
    inset: 7, // % this section starts inset at the sides (5 on phones, below)
    insetPhone: 3,
    round: 36, // px corner radius at the start
    titleY: 60, // % the title starts below its line
  },
  // The phone poster carousel (components/Memories/FlexCarousel.jsx, from React Bits).
  carousel: {
    idleBuildMs: 1500, // the poster carousel builds once the page has been still this long (not mid-scroll)
    intro: { rise: durations.epic, bloom: durations.epic, spin: durations.epic, deal: durations.slow, fade: durations.fast },
    maxDpr: 1.5, // phones: a sharp enough image at a fraction of the pixels
    pixelBudget: 2.2e6, // the most canvas pixels drawn per frame
    cardHeight: 0.62, // of the box height
    gap: 12,
    radius: 14,
    squeeze: 0.2,
  },
  // The ASTRA 2026 photos ring (components/Memories/CircularCarousel.jsx, adapted from React Bits'
  // CircularCarousel, 2026-12-17). CSS 3D transforms only: no canvas, works without WebGL.
  ring: {
    preset: "panorama", // the camera sits inside the ring
    intro: "rise", // cards slide in one by one once the photos load
    cardWidth: 220, // px (the ring scales down to fit its box)
    aspectRatio: 0.75, // width / height: portrait cards, photos cropped to fill
    tilt: 0,
    perspective: 1800,
    speed: 14, // drift, degrees per second
    scrollRestMs: 200, // the drift holds while the page scrolls; resumes once it has been still this long
    segments: 8, // strips per bent card (desktop)
    segmentsPhone: 5, // phones: fewer layers to composite
    introMs: { assemble: durations.epic * 1000, rise: durations.epic * 900, spin: durations.epic * 1100, none: 0 },
    swapMs: durations.base * 1000 + 100, // crossfade when the photo list changes
  },
  reelHoverDelay: 0.12, // seconds the pointer rests on a reel before it plays with sound (desktop)
  // The reels tear apart where the mouse moves fast, then pull back together (desktop only;
  // adapted from React Bits' DecayCard, drawing the playing video).
  decay: {
    intensity: 0.5, // how far the frame tears at full decay (0 to 2)
    sensitivity: 0.5, // how little pointer speed reaches full decay (0 to 1)
    hoverDecay: 0.05, // decay that stays while the pointer rests on a reel
    recovery: durations.base, // seconds to pull back together
    idle: 0.35, // the edges fray slowly while nobody interacts (0 to 1)
    grain: 0.25, // tear size: 0 broad melting shapes, 1 fine shards
    detail: 5, // noise layers in the tears (1 to 8)
    travel: 40, // px a reel drifts toward the pointer
    tilt: 6, // degrees a reel turns as the pointer moves sideways
    follow: 0.16, // seconds the drift and tilt take to follow
    radius: 14, // px, the frame's corners
  },
};
