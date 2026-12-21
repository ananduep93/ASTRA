// Server component: no "use client" here. All client logic lives in
// components/Providers.jsx and components/World/*.
import { display, body, grotesk } from "@/lib/fonts";
import PageCurtain from "@/components/Transition/PageCurtain";
import Providers from "@/components/Providers";
import { themeCssVars, colors } from "@/lib/theme";
import { siteUrl } from "@/lib/siteUrl";
import { staticCss, noscriptCss } from "@/lib/staticCss";
import { introScript, introCss } from "@/lib/introCss";
import { EARLY as FRESH_EARLY } from "@/components/Fresh/early";
import "./globals.css";

const SHARE_IMAGE = { url: "/opengraph-image.png", width: 1200, height: 630, alt: "ASTRA 2027 emblem" };

// Icons and the share image come from files in app/ (icon.png, apple-icon.png,
// favicon.ico, opengraph-image.png), built by scripts/make-brand.py.
export const metadata = {
  title: "ASTRA 2027",
  description: "ASTRA 2027, the inter-college arts and tech fest of Don Bosco College, Mampetta.",
  // Absolute og:image / canonical URLs: lib/siteUrl.js (NEXT_PUBLIC_SITE_URL, else Vercel's production domain).
  metadataBase: new URL(siteUrl()),
  applicationName: "ASTRA 2027",
  // Declaring openGraph / twitter here replaces the automatic tags from app/opengraph-image.png,
  // so the share image is listed explicitly (same file, 1200 x 630, emblem on #06100B).
  openGraph: { siteName: "ASTRA 2027", type: "website", locale: "en_IN", images: [SHARE_IMAGE] },
  twitter: { card: "summary_large_image", images: [SHARE_IMAGE] },
};

export const viewport = {
  themeColor: colors.black,
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({ children }) {
  return (
    // suppressHydrationWarning: the inline intro script below sets html[data-intro] before React hydrates.
    <html lang="en" className={`${display.variable} ${body.variable} ${grotesk.variable}`} suppressHydrationWarning>
      <head>
        {/* Before the first paint: which intro plays (full, short on a repeat visit, none after a reload down the page). */}
        <script dangerouslySetInnerHTML={{ __html: introScript() }} />
        {/* The new pages' scroll layouts (components/Fresh/early.js). */}
        <script dangerouslySetInnerHTML={{ __html: FRESH_EARLY }} />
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
        {/* The pages sharing the one canvas (/ and /programs) are laid out in app/(site)/(world)/layout.js. */}
        <Providers>
          {children}
          {/* The page-change curtain (home <-> register): lives here so it survives the layout swap. */}
          <PageCurtain />
        </Providers>
      </body>
    </html>
  );
}
