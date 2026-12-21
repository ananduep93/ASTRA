import { display, body } from "@/lib/fonts";
import { themeCssVars } from "@/lib/theme";
import { siteUrl } from "@/lib/siteUrl";
import "@/components/InMotion/base.css";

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
  themeColor: "#223cf5",
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({ children }) {
  return (
    <html lang="en" className={`${display.variable} ${body.variable}`} data-scroll-behavior="smooth">
      <head><style dangerouslySetInnerHTML={{ __html: themeCssVars() }} /></head>
      <body>{children}</body>
    </html>
  );
}
