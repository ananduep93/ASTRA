# The emblem intro (plan V2, phase A)

About 6.5 seconds when the home page first opens: dark green fog, the ASTRA emblem
rises out of it with a light sweep and a glow, breaks into dots, and the dots fly into
"ASTRA 2027". It runs in the same three.js canvas and with the same dots as the hero,
so the dots that form the title are the dots that were the emblem.

## Timeline (seconds, `lib/motion.js` → `emblemIntro.full`)

| Beat | Time | What happens |
| --- | --- | --- |
| Fog | 0 – 0.9 | Dark green fog and a few ember specks fade in |
| Emerge | 1.0 – 2.4 | Emblem appears out of the fog, slow push-in (5%), glow behind it |
| Sweep | 1.4 – 2.45 | A band of light crosses the emblem |
| Swap | 2.5 – 2.88 | Cross-fade on the same pixels: dots fade in over the image (2.5 – 2.72), then the image fades out under them (2.62 – 2.88) |
| Hold | 2.88 – ~3.1 | The full emblem, now made of dots, holds still |
| Dissolve | 2.98 – 4.15 | Dots break away, outline first, with a drift and a soft brightness pulse |
| Form | 3.7 – 5.7 | Dots travel into "ASTRA 2027" (staggered, left side of the emblem goes left) |
| Settle | 5.7 – 6.5 | Title holds; fog is gone |
| Arrival | 5.7 – ~8.8 | The line types under the title, the logo crosses as a comet and lands on the HUD mark (`components/Story/Transmission.jsx`); then scrolling unlocks and the scroll cue shows |

Every value the layers draw comes from ONE pure function, `introFrame(t, variant)` in
`lib/intro.js`. Change a range in `lib/motion.js` and the canvas, the CSS poster and the
tests all follow.

## Variants (which intro a visitor gets)

Chosen before the first paint by a tiny inline script (`lib/introCss.js` → `introScript`),
written to `<html data-intro="...">`:

- `full`: first visit in this browser tab.
- `short` (2 s): a repeat visit in the same tab session. Set `emblemIntro.repeat` to
  `"none"` in `lib/motion.js` to skip the intro on repeat visits instead.
- `none`: reload or back/forward while scrolled down the page (no intro, no lock).
- `static` (decided in the browser): reduced motion, no WebGL or a low-end device. The
  still emblem shows for 0.8 s, then fades to the static hero.
- `stars`: the points file failed to load. The old star assembly plays instead.

## The pieces

| File | Job |
| --- | --- |
| `scripts/build-emblem-points.mjs` | Turns the logo into the dots file and the emblem image |
| `public/intro/emblem-points.bin` | 14,000 dots, 55 KB (format at the top of the script) |
| `public/intro/emblem.webp` | Crisp emblem image (poster and canvas), 56 KB |
| `lib/emblem-meta.json` | Aspect ratio, solid share (`fill`), image size, dot count (written by the script) |
| `lib/intro.js` | Shared state (`introStatus`), the timeline function, points loader |
| `lib/introCss.js` | Pre-paint script and the poster's CSS (keyframes sampled from the timeline) |
| `lib/scrollLock.js` | Blocks wheel, touch and scroll keys while the intro and the logo arrival play |
| `components/Story/ScrollCue.jsx` | The quiet "Scroll" hint once the lock lifts; gone on the first scroll |
| `components/Story/IntroPoster.jsx` | The still emblem in the first HTML, the scroll lock, the stall guards |
| `components/World/IntroLayer.jsx` | Fog, embers, emblem image, sweep and glow (one full-screen shader) |
| `components/World/HeroParticles.jsx` | The dots: emblem → dissolve → "ASTRA 2027" |

**Poster.** The server HTML already contains the emblem (no blank screen while three.js
loads). Its CSS animation copies the timeline and runs on the compositor, so it keeps moving
while the page starts up. The canvas picks up at the poster's own time (at most 2.4 s in),
then the poster fades out over 0.35 s. On slow devices the poster can reach 2.4 s first: the
emblem then holds its pose while a soft glow breathes behind it until the canvas is ready.

**Warm before the takeover.** The canvas only takes over when everything is ready AND the
main thread is calm (4 frames in a row under 25 ms):
- every shader is compiled in the background (`renderer.compileAsync`, IntroLayer);
- the emblem image is decoded off the main thread (`ImageBitmapLoader`) and uploaded with
  its mipmaps (`renderer.initTexture`);
- the dots are already placed on the emblem.
So nothing is compiled, decoded or uploaded while the intro plays (measured: 0 compiles,
0 uploads, at most 3 draw calls per frame from the takeover to the end).

**The swap.** The dots start exactly on the image's pixels (same box, same push-in scale,
no swirl at the start of their path), each sized from the emblem's solid area
(`lib/emblem-meta.json` → `fill`, `emblemDots.cover`) with a firmer edge and the image's
brightness in their colour, so the dot emblem reads as solid as the image. They shrink,
soften and brighten to the letters' dots as each one starts its flight.

**Matching the image at the swap.** The image is drawn by an additive layer, so its white
sits on top of the green-black backdrop and the backdrop's tint shows through. The dots are
opaque and would hide that tint, so the dot shader adds the backdrop colour back in (screen
values, after the colour-space step) and also adds the same centre glow the image layer
uses. Outline dots are sized from their distance to the emblem's edge
(`emblem-meta.json` → `edgeDepth`, `rasterHeight`) and may reach only
`emblemDots.edgeOver` CSS px past it, so the outline is as thin as the image's on a phone.
Measured at the swap: core tint G−R 14.5 (image) vs 14.5–15.1 (dots), core brightness
within about 3%, spill outside the edge 1.9–3.1% desktop and 5.9–6.9% at 390 px.

**Safety nets.** If the canvas never starts within 9 s, or the intro time stops moving
for 2.5 s while the tab is visible, the intro is skipped to the settled hero. If
JavaScript never runs, there is no poster at all. A hidden tab pauses the intro clock.

**Scroll lock (phase B).** Scrolling is locked from the first paint until the logo has
landed on the HUD mark: wheel, trackpad, touch swipes and the scroll keys (Space, Page Up/Down,
arrows, Home/End) do nothing, and nothing is queued for later.
- Before React has loaded, a few lines in the pre-paint script (`lib/introCss.js`) hold the lock;
  `lib/scrollLock.js` takes over when the page mounts.
- A gesture still running when the lock lifts (finger still down, trackpad momentum) is swallowed
  to its end; the next gesture scrolls normally.
- Lenis is not stopped (that flashes the scrollbar); the gestures never reach it instead.
- It always lifts: 8 s after the dots have formed (`lockTimeout`), an absolute cap
  (`pendingLimit` + intro + `lockTimeout`), the tab coming back from hidden, a width change or a
  rotation. These finish the opening at once (settled hero, line, HUD mark), then unlock.
- A reload or back/forward while scrolled down plays no intro and never locks.
- Measured: the lock lifts ~3.1 s after the dots finish (~8.9 s after load) on the full intro.

**Skip.** A small round skip-forward sign at the bottom centre, shown with the poster.
- During the emblem intro: ends it and moves focus to the settled hero (`#top`).
- During the logo arrival: the rest of the arrival plays in 0.35 s (`transmission.quickFinish`),
  then scrolling unlocks.
- After that: its old job (jump to the program index).

## Swapping in the SVG emblem

1. Save it as `public/brand/astra-emblem-source.svg` (white artwork, transparent background).
2. Run `node --disable-warning=MODULE_TYPELESS_PACKAGE_JSON scripts/build-emblem-points.mjs`.
3. Check the previews in `test-results/intro/points-*.png`.
4. Commit `public/intro/*` and `lib/emblem-meta.json`.

The script prefers the SVG automatically. Nothing else changes.

## Tuning knobs (`lib/motion.js` → `emblemIntro`)

- `full` / `short`: the timelines above.
- `box`: how much of the screen the emblem may fill (46% of height, 74% of width).
- `sweepStrength`, `sweepWidth`, `sweepHalo`: the light band.
- `glowStrength`, `fogStrength`: keep these small. The light is added on top of the
  scene, so 0.1 already reads as very bright.
- `imageLevel`: emblem brightness (0.84, so the sweep shows on top of it).
- `dissolve`, `path`: how loose and swirly the dots are on their way.
- `emblemDots`: dot size (`cover`, in dot spacings), edge (`hardness`), size cap (`maxPx`) and how far an outline dot may reach past the edge (`edgeOver`, CSS px).
- `calmFrames`, `calmFrameMs`: how calm the page must be before the canvas takes over.
- `staticHold`, `stallSeconds`, `pendingLimit`: the fallbacks.
- `lockTimeout`: the scroll lock's safety net (seconds after the dots have formed).
- `scrollCue` (its own block): the cue's fade times and the light's loop.
- `transmission.cometStart`, `cometDuration`, `quickFinish`: the arrival's pace.

## Testing hooks

- `?intro=full|short|none|stars` forces a variant.
- `?debug=1` installs `window.__astraIntro` with `status()`, `frame(t)`, `seek(t)`,
  `pause()`, `play()`, `stall()`, `replay(variant)` and `lockTimeout(seconds)`. The phase A tests used these to
  capture exact frames.
