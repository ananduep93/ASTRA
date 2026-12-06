// Server component: no "use client" here. All client logic lives in
// components/Providers.jsx and components/World/*.
import { Big_Shoulders, Instrument_Sans } from "next/font/google";
import Providers from "@/components/Providers";
import { themeCssVars, colors } from "@/lib/theme";
import { staticCss, noscriptCss } from "@/lib/staticCss";
import { introScript, introCss } from "@/lib/introCss";
import "./globals.css";

const display = Big_Shoulders({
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

const body = Instrument_Sans({
  subsets: ["latin"],
  weight: "variable",
  variable: "--font-instrument-sans",
  display: "swap",
});

// Icons and the share image come from files in app/ (icon.png, apple-icon.png,
// favicon.ico, opengraph-image.png), built by scripts/make-brand.py.
export const metadata = {
  title: "ASTRA 2027",
  description: "ASTRA 2027, the inter-college arts and tech fest of Don Bosco College, Mampetta.",
  // Placeholder until the real domain is known: lets Next build absolute og:image URLs.
  metadataBase: new URL(process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000"),
};

export const viewport = {
  themeColor: colors.black,
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({ children }) {
  return (
    // suppressHydrationWarning: the inline intro script below sets html[data-intro] before React hydrates.
    <html lang="en" className={`${display.variable} ${body.variable}`} suppressHydrationWarning>
      <head>
        {/* Before the first paint: which intro plays (full, short on a repeat visit, none after a reload down the page). */}
        <script dangerouslySetInnerHTML={{ __html: introScript() }} />
        {/* The first-paint emblem poster (components/Story/IntroPoster.jsx), keyframes from the intro timeline. */}
        <style dangerouslySetInnerHTML={{ __html: introCss() }} />
        {/* Theme tokens from lib/theme.js, defined once */}
        <style dangerouslySetInnerHTML={{ __html: themeCssVars() }} />
        {/* Static mode (low tier / no WebGL / reduced motion): one rule list, lib/staticCss.js */}
        <style dangerouslySetInnerHTML={{ __html: staticCss() }} />
        {/* No JavaScript means no stars: the same static layout. */}
        <noscript dangerouslySetInnerHTML={{ __html: `<style>${noscriptCss()}.intro-poster{display:none}</style>` }} />
      </head>
      <body>
        {/* The page (canvas + content, #page-wrapper) and the chrome outside it are laid out in app/page.js. */}
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
