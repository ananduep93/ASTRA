# ASTRA homepage intro: the photo film (branch `intro`)

This branch plays an ~18 second film (v4) instead of "Lights Up", with everything else on the
site as on `design-a`. It plays on every full load of `/`. Deep links (`/#programs`), back / forward and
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
| `components/Story/introStage.js`, `public/intro/stage/` | The "Lights Up" film. Not used on this branch; it is the live intro on `design-a` |
