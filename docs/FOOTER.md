# The footer entrance (plan V2, phase G)

## Diagnosis: the stutter before the footer

Measured with Chrome traces (Playwright, mid tier, desktop 1280x720 and phone 390x844, CPU 1x and 4x)
while scrolling at a steady pace from two screens above the footer to the page end and back.

**Root cause: a GPU stall, not JavaScript.** About 1.4 screens before the footer's edge, the finale
layer turns visible and paints its comet streak (`.finale-sweep`) for the first time. The streak was a
gradient bar with rounded ends inside a rotated `overflow: hidden` box. Drawing that shape needed a
new GPU program, and building it blocked the GPU process:

| run | longest frame | main thread in that frame | GPU process in that frame |
| --- | --- | --- | --- |
| desktop 1x, before | 383 ms | about 3 ms | 406 ms (`RasterDecoderImpl::DoEndRasterCHROMIUM::Flush`) |
| phone 390, 1x, before | 300 ms | about 5 ms | 287 ms |

A/B by hiding one thing at a time (desktop 1x, longest frame): as shipped 383 ms; no wordmark 300;
no footer at all 300; no canvas 300; **no streak 16.8**; no rotated clip 283; no rounded ends 67;
solid colour 67; square ends on their own layer, no clip **16.8**.

**Fix:** no clipping box, square ends, its own layer while the finale shows (`Finale.jsx` sets
`will-change`). The streak now fades by the share of it still inside the logo's box, instead of being
clipped, so it looks the same.

Two smaller causes found on the way:
- The footer read `getBoundingClientRect()` twice per frame (two tickers). It now caches the footer's
  page offset at ScrollTrigger refresh and uses the shared scroll value: no layout reads per frame.
- An animated element that also has a CSS `filter` (the new emblem, `brightness()`) cost 45-126 ms GPU
  stalls per frame while it animated. The filter now sits on a still image inside a moving wrapper.

## The entrance

All from one per-frame value: the footer's top (`Footer.jsx`).
- **Recede** (live world only, `footerMotion.recede`): the 3D scene shrinks to 0.92 about a point 40%
  down the screen (a camera view offset in `Scene.jsx`, no DOM transform on the canvas), the finale's
  DOM follows with a transform, a black veil darkens it, and a bone mat with rounded corners closes in,
  so the last screen becomes a card on the footer's paper. The mat is one static ring that is only
  scaled. No blur.
- **Shaped edge**: a static `clip-path` ledge with cut corners and a centre notch (measured free). Its
  two accent-deep lines draw outward from the notch and a dot lights in it (`footerMotion.edge`).
- **Content**: emblem, wordmark, blocks, with a short stagger once the footer's top passes 62% of the
  screen (after the edge has settled). Safe-area insets on the sides.
- **Canvas pause**: once the footer covers the whole screen, the 3D scene stops rendering.
- Reduced motion / static page: no recede; the edge and content just fade.

## Measured after (frames over budget = longer than 20 ms; budget 16.7 ms)

| run | before | after |
| --- | --- | --- |
| desktop 1x, longest frame | 283-383 ms | 16.8 ms, 0 frames over |
| desktop 4x, all zones | 16 over, max 183 ms | 2 over, max 33 ms |
| phone 390 1x, all zones | 71 over, max 217 ms | 57 over, max 33.5 ms |
| phone 390 4x, "footer entering" | 10-25% over (3 runs) | 24-29% over (5 runs), max 33-83 ms |

Phone 4x is noisy (the same old code gave 10.4%, 16.5% and 24.8%). The new code does less main-thread
work per frame there (13.2 ms against 14.7-15.4 ms), but its miss rate is not lower. That is the open
item: check it on the real phone.

Tests: `test-results/footer/` (traces, frame times, frame sheets).
