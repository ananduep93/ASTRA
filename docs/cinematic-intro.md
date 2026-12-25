# ASTRA homepage intro: "Lights Up"

Swapped on 2026-12-25: this film plays on branch `intro`; `design-a` (the live site) plays the photo film.

A ~16 second, silent, real-time 3D shot on a dark stage (Three.js, no video files). It plays on every
full load of `/`, a refresh included. Deep links (`/#programs`), back / forward and reduced motion go
straight to the page (`lib/introCss.js`).

1. **Blackout, then five spotlights.** Each hits one letter of ASTRA, one per squad (Arts, Tech,
   Gaming, Business, Fun): the LED wall behind shows that squad's photo from last year. No names on screen.
2. **The crowd.** The camera swings behind the letters: the audience hold up phone lights, and the
   lights link into a constellation. "Don Bosco College, Mampetta".
3. **Lights up.** Back to the front: 2027 rises out of the stage, with beams and confetti.
4. **The hold.** Two seconds among the audience, phones up, the lit stage behind; then the stage lights
   go down and the people slowly fade.
5. **Landing.** The letters land exactly on the hero's title, which is measured from the page.

**Skip intro** or a downward scroll jumps to the title; again (or Escape) opens the page. If WebGL or
the code fails, the page simply shows.

| File | What it does |
| --- | --- |
| `components/Story/introStage.js` | The film: set, lights, camera path (`buildPath`), beats (`T`), squads and photos (`SQUADS`) |
| `components/Story/CinematicIntro.jsx` / `.css` | The overlay, the lamp loader, Skip, the hand-back to the page |
| `components/Story/introPreload.js` | Downloads the photos with real progress |
| `public/intro/stage/` | The six photos (ASTRA 2026) |
| `public/intro/cinematic-v1/` | The two webfonts (also used by the hero) |

To change a photo, add a file with a NEW name (these files are cached) and point `SQUADS` at it.
On phones the hero is the same card as on desktop: emblem, ASTRA 2027 on one line, date, Scroll. The film
measures that title, and its upright camera (`buildPath`: `back`, `seat`, `lens`) keeps the whole line in view.
`public/home/crowd*.webp` belonged to the earlier phone hero and are not used now.

In development, `window.__astraFilm(6.2)` holds the film at 6.2 seconds. Reload to play it again.

## Swapping again

Both films' files are on both branches (the photo film: `introFilm.js`, `public/intro/v3/`). Only
`CinematicIntro.jsx`, `CinematicIntro.css` and this page decide which one plays, so to swap, exchange those
three files between `design-a` and `intro`.
