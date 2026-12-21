/**
 * ASTRA 2027 theme: the ONE place where colours, fonts, type, spacing and
 * motion values are defined. Everything else reads from here.
 *
 * - CSS gets these values as custom properties (see `themeCssVars`, injected
 *   by app/layout.js), and Tailwind maps them to utilities in globals.css.
 * - JS (GSAP, three.js) imports this file directly.
 */

/* ------------------------------------------------------------------ colour */
import { catKey } from "./category.js";

export const colors = {
  // Deep green-black page background (and ink on light sections).
  black: "#0B0B0C", // 2026-12-21 redesign: neutral ink (was green-black #06100B)
  white: "#F4F0E8", // warm paper white
  // Pure (neutral) black: the Mission Files and "Last year at ASTRA" backgrounds.
  pitch: "#0A0A0A",
  // THE DOOM PALETTE (2026-12-21, Anandu: "our main character is Doom, and Doom's colour is green").
  // The accent is Doom's cloak green (was electric blue #4DA3FF). Glows, shapes, rules, buttons;
  // black ink on it reads well (9.9:1). Steel (his armour) and gold (his cloak clasp) go with it:
  // steel for quiet details, gold only as a rare second colour. Never green text on bone paper.
  accent: "#2FD173",
  accentHover: "#6BE39D",
  // Deep green: the accent on LIGHT surfaces (focus rings, dots on bone). 5.9:1 on bone.
  accentDeep: "#11663A",
  // Doom's armour: cool steel. Secondary lines, quiet labels, metal sheens.
  steel: "#AEB8BC",
  // Doom's clasp and belt: old gold. Sparingly: one highlight per screen at most.
  gold: "#D4A94A",
  // Background tones between black and white.
  nearBlack: "#161517",
  offWhite: "#EEEEEE",
  // Raised green-black surfaces: the menu panel, overlays, program cards.
  panel: "#151416",
  card: "#151416",
  // The footer: bone paper with deep green-black ink.
  bone: "#F2EDE4",
  boneInk: "#0B0B0C",
  // Errors only (the red alert boxes and invalid fields): never decoration, never body text on black.
  // danger on black #06100B: 5.6:1 (borders, the "!" mark). dangerDeep on white: 6.5:1 (admin panel).
  danger: "#FF5A52",
  dangerDeep: "#B42318",
  // Shape dots: white with a faint (6%) emerald cast. 0.94 x #FAFAFA + 0.06 x #19E06A.
  shapeDot: "#EEF0F4",
};

/**
 * Section backgrounds (components/World/SectionBackdrop.jsx): CSS layers over the canvas' backdrop,
 * under the page text. Emerald shades only (no other hue), low alpha so the dots stay readable.
 */
export const backdrops = {
  fogDeep: "rgba(6, 26, 15, 0.55)", // hero: the low fog bank
  fogHigh: "rgba(47, 209, 115, 0.07)", // hero: a faint lift near the top
  gridLine: "rgba(237, 248, 241, 0.045)", // program list: the grid
  scanLine: "rgba(237, 248, 241, 0.025)", // program list: scan lines
  gridSize: "56px",
  // Program list tint per category: emerald shades, from deep to bright.
  tints: {
    Arts: "rgba(47, 209, 115, 0.10)",
    Tech: "rgba(174, 184, 188, 0.08)",
    Gaming: "rgba(107, 227, 157, 0.08)",
    Business: "rgba(212, 169, 74, 0.09)",
    Fun: "rgba(17, 102, 58, 0.16)",
    "Social Work": "rgba(47, 209, 115, 0.09)",
  },
  // /programs gradient mesh: three slow blobs.
  mesh: ["rgba(47, 209, 115, 0.10)", "rgba(212, 169, 74, 0.08)", "rgba(174, 184, 188, 0.06)"],
};

/** The red used ONLY by the per-program (Arts) glow: kept from before the green theme. */
const GLOW_RED = "#E5484D";

/* ---------------------------------------------------------- squad colours */
/**
 * One colour per squad, behind a switch: refined, slightly desaturated hues
 * (premium, not neon). Used only for accents: the card's number tab (black type
 * on it), its thin top line and its glow when active, the rail's progress dots,
 * the row emblem, about 10% of a card's printed dots, the flood when a card
 * opens, and 15% of the dots in a program detail. Never as body text on black.
 * Black type on each: Arts 5.06, Tech 6.49, Gaming 11.6, Business 10.3, Fun 7.44.
 * SQUAD_COLOURS = false: every squad falls back to the single accent.
 */
export const SQUAD_COLOURS = false; // 2026-12-04: off, every program uses the emerald accent (no red)
export const squadAccents = {
  Arts: GLOW_RED, // per-program glow: unchanged by the green theme
  Tech: "#6F8FF2",
  Gaming: "#A6D47E",
  Business: "#E3B365",
  Fun: "#E57EA9",
  "Social Work": colors.accent, // added 2026-12-08: no new hue, the emerald accent
};

/** The accent for a squad (the single accent when the switch is off). */
export const squadAccent = (squad) => (SQUAD_COLOURS ? (squadAccents[squad] ?? colors.accent) : colors.accent);

/** WCAG relative luminance and contrast ratio (for picking readable text on an accent). */
const channel = (v) => {
  const c = v / 255;
  return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
};
const luminance = (hex) => {
  const n = parseInt(hex.slice(1), 16);
  return 0.2126 * channel((n >> 16) & 255) + 0.7152 * channel((n >> 8) & 255) + 0.0722 * channel(n & 255);
};
export const contrast = (a, b) => {
  const [x, y] = [luminance(a), luminance(b)].sort((m, n) => n - m);
  return (x + 0.05) / (y + 0.05);
};
/** Ink or white: whichever reads better on `hex` (text on a selected chip). */
export const onAccent = (hex) => (contrast(hex, colors.black) >= contrast(hex, colors.white) ? colors.black : colors.white);

/**
 * The four background tones as "whiteness" (0 = black, 1 = white), derived
 * from the colours above, so the 3D background (a mix of black and white) and
 * the dots that take the opposite tone agree with these exact colours.
 */
// The 3D background mixes black and white in LINEAR light (three.js colour
// management), so the levels are computed from linear luminance too.
const whiteness = (hex) => (luminance(hex) - luminance(colors.black)) / (luminance(colors.white) - luminance(colors.black));
export const tones = {
  black: 0,
  nearBlack: whiteness(colors.nearBlack),
  offWhite: whiteness(colors.offWhite),
  white: 1,
};

/* ------------------------------------------------------------------- fonts */
// The font files are loaded with next/font in app/layout.js; these are the
// CSS variables next/font exposes. Display: Big Shoulders (tall, condensed,
// bold). Body: Instrument Sans (calm, readable at small sizes).
export const fonts = {
  // 2026-12-21 redesign: Bricolage Grotesque everywhere (was Big Shoulders, var(--font-big-shoulders)).
  display: "var(--font-grotesk)",
  body: "var(--font-instrument-sans)",
};

/* ------------------------------------------------------------- type scale */
// Fluid sizes: grow linearly from a 360px screen to a 1440px screen.
const VW_MIN = 360;
const VW_MAX = 1440;
const rem = (px) => `${+(px / 16).toFixed(4)}rem`;

/** clamp() that goes from `minPx` at 360px wide to `maxPx` at 1440px wide. */
export function fluid(minPx, maxPx) {
  const slope = (maxPx - minPx) / (VW_MAX - VW_MIN);
  const base = minPx - slope * VW_MIN;
  return `clamp(${rem(minPx)}, ${rem(base)} + ${+(slope * 100).toFixed(4)}vw, ${rem(maxPx)})`;
}

export const typeScale = {
  small: fluid(13, 14),
  body: fluid(16, 18),
  lead: fluid(19, 24),
  h3: fluid(26, 40),
  h2: fluid(40, 80),
  h1: fluid(64, 160),
  display: fluid(88, 280),
};

export const lineHeights = {
  display: 0.86,
  heading: 0.95,
  body: 1.55,
};

/* ----------------------------------------------------------------- spacing */
export const space = {
  "3xs": fluid(4, 4),
  "2xs": fluid(8, 8),
  xs: fluid(12, 14),
  sm: fluid(16, 20),
  md: fluid(24, 32),
  lg: fluid(40, 64),
  xl: fluid(64, 112),
  "2xl": fluid(96, 192),
  gutter: fluid(16, 48), // page side padding (16px on a 360px phone)
};

/* ------------------------------------------------------------------ motion */
// Each ease has a GSAP name and its CSS cubic-bezier twin, so DOM transitions
// and GSAP tweens feel identical.
export const eases = {
  out: { gsap: "power3.out", css: "cubic-bezier(0.215, 0.61, 0.355, 1)" },
  inOut: { gsap: "power2.inOut", css: "cubic-bezier(0.455, 0.03, 0.515, 0.955)" },
  expo: { gsap: "expo.out", css: "cubic-bezier(0.19, 1, 0.22, 1)" },
  // The menu's page sheet: lifts away and swings back, settling with no bounce.
  sheet: { gsap: "power3.inOut", css: "cubic-bezier(0.645, 0.045, 0.355, 1)" },
  scrub: { gsap: "none", css: "linear" }, // scroll-scrubbed motion
  type: { gsap: "steps(1)", css: "step-end" }, // typewriter: each character snaps on
};

// Seconds (GSAP uses seconds; CSS vars get "s" added).
export const durations = {
  fast: 0.3,
  base: 0.6,
  slow: 1.0,
  epic: 1.6,
};

export const staggers = {
  tight: 0.04,
  base: 0.08,
  loose: 0.14,
  type: 0.035, // seconds between typed characters
};

/* ------------------------------------------------------------------- brand */
// The logo files (built from public/brand/astra-logo-white.png by
// scripts/make-brand.py) and how the white logo is shown on white sections.
export const brand = {
  mark: "/brand/astra-mark.webp", // cropped white logo, 512 x 421
  markSize: [512, 421],
  iris: "/brand/astra-iris.png", // soft logo mask: the star-iris transition after the headline
  irisSize: [384, 316],
  // White logo -> #0A0A0A on white backgrounds (255 x 0.04 = 10 = 0x0A). No second file.
  onLight: "brightness(0.04)",
};

/* --------------------------------------------------------------------- hud */
export const hud = {
  inset: "10px", // corner brackets sit this far from the screen edge (or the safe area)
  lineOpacity: 0.35, // thin HUD lines and the progress track
};

/* ------------------------------------------------------ CSS variable dump */
/** All tokens as a `:root { ... }` CSS string. Injected once by layout.js. */
export function themeCssVars() {
  const vars = {
    "--astra-black": colors.black,
    "--astra-white": colors.white,
    "--astra-pitch": colors.pitch,
    "--astra-accent": colors.accent,
    "--astra-accent-hover": colors.accentHover,
    "--astra-accent-deep": colors.accentDeep,
    "--astra-steel": colors.steel,
    "--astra-gold": colors.gold,
    "--astra-danger": colors.danger,
    "--astra-danger-deep": colors.dangerDeep,
    "--astra-panel": colors.panel,
    "--astra-bone": colors.bone,
    "--astra-bone-ink": colors.boneInk,
    "--astra-font-display": fonts.display,
    "--astra-font-body": fonts.body,
    "--astra-lh-display": lineHeights.display,
    "--astra-lh-heading": lineHeights.heading,
    "--astra-lh-body": lineHeights.body,
    "--astra-logo-on-light": brand.onLight,
    "--astra-offwhite": colors.offWhite,
    "--astra-card": colors.card,
    "--astra-hud-inset": hud.inset,
    "--astra-hud-line": hud.lineOpacity,
  };
  vars["--bg-fog-deep"] = backdrops.fogDeep;
  vars["--bg-fog-high"] = backdrops.fogHigh;
  vars["--bg-grid-line"] = backdrops.gridLine;
  vars["--bg-scan-line"] = backdrops.scanLine;
  vars["--bg-grid-size"] = backdrops.gridSize;
  for (const [k, v] of Object.entries(backdrops.tints)) vars[`--bg-tint-${catKey(k)}`] = v;
  backdrops.mesh.forEach((v, i) => (vars[`--bg-mesh-${i + 1}`] = v));
  for (const sq of Object.keys(squadAccents)) {
    vars[`--squad-${catKey(sq)}`] = squadAccent(sq);
    vars[`--squad-on-${catKey(sq)}`] = onAccent(squadAccent(sq));
  }
  for (const [k, v] of Object.entries(typeScale)) vars[`--astra-text-${k}`] = v;
  for (const [k, v] of Object.entries(space)) vars[`--astra-space-${k}`] = v;
  for (const [k, v] of Object.entries(eases)) vars[`--astra-ease-${k}`] = v.css;
  for (const [k, v] of Object.entries(durations)) vars[`--astra-dur-${k}`] = `${v}s`;
  for (const [k, v] of Object.entries(staggers)) vars[`--astra-stagger-${k}`] = `${v}s`;

  const body = Object.entries(vars)
    .map(([k, v]) => `${k}:${v};`)
    .join("");
  return `:root{${body}}`;
}

const theme = { colors, tones, fonts, typeScale, lineHeights, space, eases, durations, staggers, brand, hud };
export default theme;
