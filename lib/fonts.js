// The site's two fonts (next/font, self-hosted). Shared by the root layout and the global 404 page.
import { Big_Shoulders, Instrument_Sans, Bricolage_Grotesque } from "next/font/google";

export const display = Big_Shoulders({
  subsets: ["latin"],
  weight: "variable",
  axes: ["opsz"],
  variable: "--font-big-shoulders",
  display: "swap",
  // next/font has no metrics for this family, so skip its auto fallback
  // (silences a build warning) and name a plain fallback instead.
  adjustFontFallback: false,
  fallback: ["sans-serif"],
});

export const body = Instrument_Sans({
  subsets: ["latin"],
  weight: "variable",
  variable: "--font-instrument-sans",
  display: "swap",
});

// The home page's display face (2026-12-21 redesign): Bricolage Grotesque, a variable grotesk with
// width (75-100) and optical size axes. Used by the new home (app/(site)/(fresh)) only for now.
export const grotesk = Bricolage_Grotesque({
  subsets: ["latin"],
  weight: "variable",
  axes: ["opsz", "wdth"],
  variable: "--font-grotesk",
  display: "swap",
});
