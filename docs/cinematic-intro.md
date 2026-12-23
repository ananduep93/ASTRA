# ASTRA homepage intro: the Doom film (branch `intro`)

This branch plays the earlier ~20 second film (v3) instead of "Lights Up", with everything else on the
site as on `design-a`. It plays on every full load of `/`. Deep links (`/#programs`), back / forward and
reduced motion go straight to the page (`lib/introCss.js`).

Doom wakes, comic pages, the gallery ring, the chrome ASTRA 2027 with a clip in every letter, then the
letters land on the hero's real title (measured from the page, so it also fits the phone hero).

| File | What it does |
| --- | --- |
| `components/Story/introFilm.js` | The film |
| `components/Story/CinematicIntro.jsx` / `.css` | The overlay, the constellation loader, Skip, the hand-back to the page |
| `components/Story/introPreload.js` | Downloads the media with real progress |
| `public/intro/v3/` | Photos, clips and the mask |
| `components/Story/introStage.js`, `public/intro/stage/` | The "Lights Up" film. Not used on this branch; it is the live intro on `design-a` |
