/** @type {import('next').NextConfig} */

// Security headers for every response.
// - script-src needs 'unsafe-inline': Next.js streams its page data in inline <script> tags and this
//   site is statically prerendered (a per-request nonce would make every page dynamic).
// - img-src allows blob:/data: (card prints, lib/halftone.js) and the Supabase host only for the
//   short-lived signed payment-proof URLs shown in /admin.
// - The browser never connects to Supabase: connect-src is 'self' (+ Razorpay's own checkout hosts).
// - Razorpay Checkout: its script from checkout.razorpay.com, its payment window is an iframe from
//   api.razorpay.com (the card / UPI details are typed THERE, never on this site). The UPI QR is an
//   image from this site.
const dev = process.env.NODE_ENV !== "production";
let supabaseOrigin = "";
try {
  supabaseOrigin = process.env.SUPABASE_URL ? new URL(process.env.SUPABASE_URL).origin : "";
} catch {
  supabaseOrigin = "";
}

const csp = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline' https://checkout.razorpay.com${dev ? " 'unsafe-eval'" : ""}`,
  "style-src 'self' 'unsafe-inline'",
  `img-src 'self' data: blob:${supabaseOrigin ? ` ${supabaseOrigin}` : ""}`,
  "font-src 'self' data:",
  // The intro's loader downloads the film's videos first and plays them from memory (blob: URLs
  // made by our own script, components/Story/introPreload.js).
  "media-src 'self' blob:",
  `connect-src 'self' https://api.razorpay.com https://lumberjack.razorpay.com${dev ? " ws: wss:" : ""}`,
  // The footer map is Google's embed (components/Footer/Footer.jsx).
  "frame-src https://api.razorpay.com https://checkout.razorpay.com https://www.google.com",
  "worker-src 'self' blob:",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join("; ");

const securityHeaders = [
  { key: "Content-Security-Policy", value: csp },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Permissions-Policy", value: 'camera=(), microphone=(), geolocation=(), payment=(self "https://api.razorpay.com" "https://checkout.razorpay.com")' },
];

const nextConfig = {
  cacheComponents: true,
  partialPrefetching: true,
  poweredByHeader: false,
  // app/global-not-found.js: a styled 404 for unmatched URLs (two root layouts, so no shared one).
  experimental: { globalNotFound: true },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
  // The mission file screen was removed (2026-12-11): an old /programs/<slug> link opens that
  // program's registration instead (temporary, so it can come back later).
  async redirects() {
    return [{ source: "/programs/:slug([a-z0-9-]+)", destination: "/register?program=:slug", permanent: false }];
  },
  async headers() {
    return [
      { source: "/:path*", headers: securityHeaders },
      // Media in public/ (2026-12-17): Next's default for public/ is "max-age=0" (ask the server every
      // time) with a weak ETag, and a browser cannot reuse a cached video for the player's byte-range
      // requests under those rules, so the reels the intro warmed (lib/warmup.js) downloaded twice.
      // Fresh for a day, then served stale while it re-checks. A file REPLACED under the same name can
      // show its old version for up to a day: give a new file a new name instead.
      {
        source: "/:dir(reels|memories|programs|intro|brand)/:file*",
        headers: [{ key: "Cache-Control", value: "public, max-age=86400, stale-while-revalidate=604800" }],
      },
      { source: "/admin/:path*", headers: [{ key: "X-Robots-Tag", value: "noindex, nofollow" }, { key: "Cache-Control", value: "no-store" }] },
      { source: "/api/register/:path*", headers: [{ key: "X-Robots-Tag", value: "noindex" }] },
      // The QR scanner at the registration desk (/admin/scan) needs the camera. A Permissions-Policy
      // belongs to the page the browser LOADED, and the admin moves between its pages without a
      // reload (sign in -> /admin -> "Scan QR" are all in-app navigations). So the camera has to be
      // allowed on every /admin page, or the scanner inherits camera=() from the page it came from
      // and the browser refuses the camera without asking. Only this site (self) may use it, and
      // the public pages keep camera=(). (A later rule with the same header name replaces the earlier.)
      { source: "/admin/:path*", headers: [{ key: "Permissions-Policy", value: "camera=(self), microphone=(), geolocation=(), payment=()" }] },
    ];
  },
};

export default nextConfig;
