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
| Swap | 2.6 – 2.78 | The crisp emblem image hands over to dots on the same pixels |
| Dissolve | 2.7 – 3.9 | Dots break away, outline first, with a drift and a brightness pulse |
| Form | 3.6 – 5.6 | Dots travel into "ASTRA 2027" (staggered, left side of the emblem goes left) |
| Settle | 5.6 – 6.5 | Title holds; fog is gone; scroll unlocks at 6.5 |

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
| `lib/emblem-meta.json` | Aspect ratio, image size, dot count (written by the script) |
| `lib/intro.js` | Shared state (`introStatus`), the timeline function, points loader |
| `lib/introCss.js` | Pre-paint script and the poster's CSS (keyframes sampled from the timeline) |
| `lib/scrollLock.js` | Blocks wheel, touch and scroll keys while the intro plays |
| `components/Story/IntroPoster.jsx` | The still emblem in the first HTML, the scroll lock, the stall guards |
| `components/World/IntroLayer.jsx` | Fog, embers, emblem image, sweep and glow (one full-screen shader) |
| `components/World/HeroParticles.jsx` | The dots: emblem → dissolve → "ASTRA 2027" |

**Poster.** The server HTML already contains the emblem (no blank screen while three.js
loads). Its CSS animation copies the timeline, and the canvas picks up at the poster's own
time (at most 2.2 s in), then the poster fades out over 0.35 s.

**Safety nets.** If the canvas never starts within 9 s, or the intro time stops moving
for 2.5 s while the tab is visible, the intro is skipped to the settled hero. If
JavaScript never runs, there is no poster at all. A hidden tab pauses the intro clock.

**Skip.** The Skip button appears with the poster. During the intro it ends the intro and
moves focus to the settled hero (`#top`). After the intro it keeps its old job (jump to
the program index).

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
- `staticHold`, `stallSeconds`, `pendingLimit`: the fallbacks.

## Testing hooks

- `?intro=full|short|none|stars` forces a variant.
- `?debug=1` installs `window.__astraIntro` with `status()`, `frame(t)`, `seek(t)`,
  `pause()`, `play()`, `stall()` and `replay(variant)`. The phase A tests used these to
  capture exact frames.
