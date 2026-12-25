# ASTRA homepage intro: the photo film

Swapped on 2026-12-25: `design-a` (the live site) plays this ~18 second photo film (v4), and branch `intro`
plays "Lights Up". Everything else is the same on both. It plays on every full load of `/`. Deep links (`/#programs`), back / forward and
reduced motion go straight to the page (`lib/introCss.js`).

Comic pages, then photo prints thrown onto a pile one at a time (`PRINTS` in `introFilm.js`: one per squad,
everyone, the trophy), the chrome ASTRA 2027 with a clip in every letter, then the letters land on the
hero's real title (measured from the page, on phones it is one line, like desktop). No Doom (removed 2026-12-23).

| File | What it does |
| --- | --- |
| `components/Story/introFilm.js` | The film |
| `components/Story/CinematicIntro.jsx` / `.css` | The overlay, the constellation loader, Skip, the hand-back to the page |
| `components/Story/introPreload.js` | Downloads the media with real progress |
| `public/intro/v3/` | Photos and clips |
| `components/Story/introStage.js`, `public/intro/stage/` | The "Lights Up" film. Not used on this branch; branch `intro` plays it |

## Swapping again

Both films' files are on both branches. Only `CinematicIntro.jsx`, `CinematicIntro.css` and this page decide
which one plays, so to swap, exchange those three files between `design-a` and `intro`.
