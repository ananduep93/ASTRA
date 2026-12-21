# ASTRA homepage intro
The first eligible home entry loads the 37.98-second, muted ASTRA animation automatically. There is no Play or Replay button. **Skip intro**, Escape, or an intentional downward scroll hands off to the existing Next.js homepage. Deep links and reduced-motion preferences go straight to the page. The site's existing intro-memory and restored-scroll rules are retained.

The overlay is loaded only on an eligible homepage entry. The original program, registration, gallery and footer components stay in the page. No iframe or changes to the site's security headers are needed. Missing animation code falls back to the real homepage; the page is also released if rendering fails.

`public/intro/cinematic-v1/` contains resized ASTRA 2026 photos, silent excerpts from the existing ASTRA reels, and the existing Big Shoulders and Instrument Sans webfonts. The original ASTRA mark comes from `public/brand`. The opening does not embed the reference clip, its audio or its artwork. For media changes, use a new versioned asset path because these files are cached.

Local check: run `npm ci` and `npm run dev`, open the local homepage in a fresh tab, wait for the automatic intro, then test Skip and Escape on a new entry. Also check `/#programs`, `/programs`, and reduced motion. Use a fresh browser tab session (or clear the site's session storage) to repeat the first-entry behavior.
